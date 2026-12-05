"""Eedi maths knowledge tracing: controlled 5 vs 10 answer comparison.

Run from the accompanying Colab notebook. PyTorch 2.5+; Python 3.10+.
Question images are presentation assets, not CNN inputs.
"""
from __future__ import annotations

import copy
import hashlib
import io
import json
import platform
import random
import shutil
import struct
import time
import zipfile
import zlib
from dataclasses import asdict, dataclass
from pathlib import Path

import numpy as np
import pandas as pd
import requests
import sklearn
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (accuracy_score, average_precision_score, brier_score_loss,
                             f1_score, log_loss, roc_auc_score)
import torch
from torch import nn
from torch.utils.data import DataLoader, Dataset

DATA_URL = 'https://dqanonymousdata.blob.core.windows.net/neurips-public/data.zip'
PAPER_URL = 'https://proceedings.mlr.press/v133/wang21a.html'
MAX_HISTORY = 10


def write_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False, allow_nan=False), encoding='utf-8')


@dataclass
class Config:
    split_seed: int = 42
    seeds: tuple = (42, 43, 44)
    lengths: tuple = (5, 10)
    max_epochs: int = 15
    patience: int = 3
    batch_size: int = 1024
    learning_rate: float = 0.001
    weight_decay: float = 0.0001
    embedding_dim: int = 32
    channels: int = 64
    dropout: float = 0.2
    max_students: int | None = None  # None = all; small integer only for smoke checks.


class RemoteZip:
    """Fetch selected public ZIP members; validate HTTP ranges and member CRCs."""
    def __init__(self, url=DATA_URL):
        self.url = url
        self.session = requests.Session()
        head = self.session.head(url, timeout=60)
        head.raise_for_status()
        self.size = int(head.headers['Content-Length'])
        start = max(0, self.size - 131072)
        tail = self.read(start, self.size-1)
        p = tail.rfind(b'PK\x05\x06')
        if p < 0:
            raise ValueError('ZIP end directory not found')
        end = struct.unpack('<4s4H2LH', tail[p:p+22])
        directory_size, directory_offset = end[5:7]
        central = self.read(directory_offset, directory_offset+directory_size-1)
        self.directory_offset = directory_offset
        # zipfile adjusts offsets for this central-directory-only in-memory ZIP.
        self.index = zipfile.ZipFile(io.BytesIO(central+tail[p:]))

    def read(self, start, end):
        for attempt in range(4):
            try:
                r = self.session.get(self.url, headers={'Range': f'bytes={start}-{end}'}, timeout=180)
                r.raise_for_status()
                if r.status_code != 206 or len(r.content) != end-start+1:
                    raise ValueError('Server did not return the requested byte range')
                return r.content
            except (requests.RequestException, ValueError):
                if attempt == 3:
                    raise
                time.sleep(2**attempt)

    def position(self, item):
        return item.header_offset + self.directory_offset

    @staticmethod
    def unpack(item, blob, position=0):
        header = blob[position:position+30]
        fields = struct.unpack('<4s5H3L2H', header)
        if fields[0] != b'PK\x03\x04':
            raise ValueError('Invalid ZIP member header')
        start = position + 30 + fields[-2] + fields[-1]
        payload = blob[start:start+item.compress_size]
        if item.compress_type == zipfile.ZIP_DEFLATED:
            raw = zlib.decompress(payload, -15)
        elif item.compress_type == zipfile.ZIP_STORED:
            raw = payload
        else:
            raise ValueError('Unsupported ZIP compression')
        if len(raw) != item.file_size or zlib.crc32(raw) != item.CRC:
            raise ValueError('ZIP member integrity check failed')
        return raw

    def extract(self, name, output):
        item = self.index.getinfo(name)
        output = Path(output)
        if output.exists():
            raw = output.read_bytes()
            if len(raw) == item.file_size and zlib.crc32(raw) == item.CRC:
                return output
        pos = self.position(item)
        header = self.read(pos, pos+29)
        fields = struct.unpack('<4s5H3L2H', header)
        end = pos+30+fields[-2]+fields[-1]+item.compress_size-1
        raw = self.unpack(item, self.read(pos, end))
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_bytes(raw)
        return output

    def images(self, folder):
        folder = Path(folder)
        folder.mkdir(parents=True, exist_ok=True)
        items = [i for i in self.index.infolist()
                 if i.filename.startswith('data/images/') and i.filename.lower().endswith('.jpg')]
        missing = [i for i in items if not (folder/Path(i.filename).name).exists()]
        if missing:
            # Images occupy a contiguous block; one HTTP request avoids 948 requests.
            start = min(self.position(i) for i in missing)
            end = max(self.position(i)+30+len(i.filename.encode('utf-8'))+65535+i.compress_size
                      for i in missing)
            block = self.read(start, min(end, self.size-1))
            for item in missing:
                raw = self.unpack(item, block, self.position(item)-start)
                (folder/Path(item.filename).name).write_bytes(raw)
        for item in items:
            raw = (folder/Path(item.filename).name).read_bytes()
            if len(raw) != item.file_size or zlib.crc32(raw) != item.CRC:
                raise ValueError(f'Invalid question image: {item.filename}')
        return len(items)


def download_data(root, include_images=True):
    root = Path(root)
    remote = RemoteZip()
    manifest = {'source': DATA_URL, 'paper': PAPER_URL, 'archive_bytes': remote.size, 'files': {}}
    for member in ('data/train_data/train_task_3_4.csv',
                   'data/metadata/answer_metadata_task_3_4.csv',
                   'data/metadata/question_metadata_task_3_4.csv'):
        print('Checking/downloading', member, flush=True)
        path = remote.extract(member, root/Path(member).name)
        manifest['files'][member] = {'bytes': path.stat().st_size,
                                    'sha256': hashlib.sha256(path.read_bytes()).hexdigest()}
    if include_images:
        manifest['question_images'] = remote.images(root/'images')
    write_json(root/'download_manifest.json', manifest)
    return manifest


def prepare_data(data_root, output_root, config):
    """Retain first attempts; histories contain only strictly earlier timestamps."""
    data_root, output_root = Path(data_root), Path(output_root)
    frame = pd.read_csv(data_root/'train_task_3_4.csv')
    metadata = pd.read_csv(data_root/'answer_metadata_task_3_4.csv', usecols=['AnswerId', 'DateAnswered'])
    required = {'QuestionId', 'UserId', 'AnswerId', 'IsCorrect', 'CorrectAnswer', 'AnswerValue'}
    if not required.issubset(frame.columns) or not frame['AnswerId'].is_unique:
        raise ValueError('Unexpected response schema or duplicate AnswerId')
    if not frame['IsCorrect'].isin([0, 1]).all():
        raise ValueError('Non-binary outcomes')
    if not (frame['IsCorrect'] == (frame['AnswerValue'] == frame['CorrectAnswer']).astype(int)).all():
        raise ValueError('Correctness labels disagree with the answer keys')
    original_rows = len(frame)
    key_counts = frame.groupby('QuestionId')['CorrectAnswer'].nunique()
    inconsistent_questions = [int(q) for q in key_counts[key_counts != 1].index]
    inconsistent_rows = int(frame['QuestionId'].isin(inconsistent_questions).sum())
    # Four source questions have conflicting keys. Exclude rather than invent a key.
    # This is a source-quality rule, independent of any model or held-out score.
    frame = frame[~frame['QuestionId'].isin(inconsistent_questions)].copy()
    frame = frame.merge(metadata, on='AnswerId', how='left', validate='one_to_one')
    frame['DateAnswered'] = pd.to_datetime(frame['DateAnswered'], errors='coerce')
    missing_dates = int(frame['DateAnswered'].isna().sum())
    frame = frame.dropna(subset=['DateAnswered'])
    frame = frame.sort_values(['UserId', 'DateAnswered', 'AnswerId'], kind='stable')
    before = len(frame)
    frame = frame.drop_duplicates(['UserId', 'QuestionId'], keep='first').reset_index(drop=True)
    repeated = before-len(frame)
    # Remove learners that cannot possibly supply ten earlier responses.
    counts = frame.groupby('UserId').size()
    users = np.sort(counts[counts > MAX_HISTORY].index.to_numpy())
    rng = np.random.default_rng(config.split_seed)
    users = rng.permutation(users)
    if config.max_students is not None:
        users = users[:config.max_students]
    if len(users) < 20:
        raise ValueError('At least 20 eligible students are needed for this experiment')
    n_train, n_valid = int(len(users)*0.7), int(len(users)*0.15)
    split_users = {'train': users[:n_train], 'validation': users[n_train:n_train+n_valid],
                   'test': users[n_train+n_valid:]}
    assert not (set(split_users['train']) & set(split_users['test']))
    assert not (set(split_users['validation']) & set(split_users['test']))
    assert not (set(split_users['train']) & set(split_users['validation']))
    frame = frame[frame['UserId'].isin(users)].copy().reset_index(drop=True)
    train_mask = frame['UserId'].isin(split_users['train'])
    # No test/validation outcomes or question IDs are used to fit vocab/statistics.
    question_ids = sorted(int(x) for x in frame.loc[train_mask, 'QuestionId'].unique())
    qmap = {str(q): i+1 for i, q in enumerate(question_ids)}
    frame['qidx'] = frame['QuestionId'].astype(str).map(qmap).fillna(0).astype('int64')
    q = frame['qidx'].to_numpy()
    y = frame['IsCorrect'].to_numpy(dtype=np.float32)
    dates = frame['DateAnswered'].astype('int64').to_numpy()
    history, targets = [], []
    for _, group in frame.groupby('UserId', sort=False):
        idx = group.index.to_numpy()
        stamps = dates[idx]
        # A tie is NOT ordered by AnswerId: all same-minute responses are excluded.
        prior_end = np.searchsorted(stamps, stamps, side='left')
        local_targets = np.flatnonzero(prior_end >= MAX_HISTORY)
        if len(local_targets):
            target_rows = idx[local_targets]
            hist_rows = idx[prior_end[local_targets, None] + np.arange(-MAX_HISTORY, 0)]
            assert (dates[hist_rows] < dates[target_rows, None]).all()
            assert not (hist_rows == target_rows[:, None]).any()
            history.append(hist_rows)
            targets.append(target_rows)
    if not targets:
        raise ValueError('No eligible sequences after excluding timestamp ties')
    hist_rows = np.concatenate(history)
    target_rows = np.concatenate(targets)
    datasets = {}
    coverage = {}
    for split, ids in split_users.items():
        mask = frame.loc[target_rows, 'UserId'].isin(ids).to_numpy()
        h, t = hist_rows[mask], target_rows[mask]
        known = (q[t] > 0) & (q[h] > 0).all(axis=1)
        coverage[split] = {'candidate_examples': len(t),
                           'examples_excluded_for_unseen_question': int((~known).sum())}
        h, t = h[known], t[known]
        if not len(t) or len(np.unique(y[t])) != 2:
            raise ValueError(f'{split} needs examples of both correctness classes')
        datasets[split] = {'history_q': q[h], 'history_y': y[h], 'target_q': q[t],
                           'y': y[t], 'user': frame.loc[t, 'UserId'].to_numpy(),
                           'answer_id': frame.loc[t, 'AnswerId'].to_numpy()}
    # Fit question baseline on every cleaned TRAIN response, including warm-up rows.
    tr = frame[train_mask.loc[frame.index]]
    global_rate = float(tr['IsCorrect'].mean())
    stats = tr.groupby('qidx')['IsCorrect'].agg(['sum', 'count'])
    rates = np.full(len(qmap)+1, global_rate, dtype=np.float32)
    rates[stats.index] = ((stats['sum'] + 10*global_rate)/(stats['count']+10)).to_numpy()
    summaries = {s: {'students': len(np.unique(d['user'])), 'examples': len(d['y']),
                     'positive_rate': float(d['y'].mean()),
                     'unknown_target_fraction': float((d['target_q'] == 0).mean())}
                 for s, d in datasets.items()}
    audit = {'source_rows': original_rows,
             'inconsistent_answer_key_questions_excluded': inconsistent_questions,
             'inconsistent_answer_key_rows_removed': inconsistent_rows,
             'missing_timestamp_rows_removed': missing_dates,
             'repeated_student_question_rows_removed': repeated,
             'retained_response_rows': len(frame), 'question_vocab_size': len(qmap),
             'protocol': '70/15/15 disjoint students; first attempts only; strictly earlier timestamps; '
                         'identical targets with >=10 prior answers for both history lengths',
             'split_seed': config.split_seed, 'splits': summaries,
             'known_question_coverage': coverage,
             'limitation': 'Minute-level timestamp ties excluded from target histories; tied historical '
                           'events ordered by AnswerId for reproducibility, not proven within-minute order.'}
    output_root.mkdir(parents=True, exist_ok=True)
    write_json(output_root/'data_audit.json', audit)
    write_json(output_root/'split_students.json', {s: [int(v) for v in ids] for s, ids in split_users.items()})
    write_json(output_root/'question_map.json', qmap)
    np.savez_compressed(output_root/'evaluation_target_ids.npz',
                        validation=datasets['validation']['answer_id'], test=datasets['test']['answer_id'])
    question_meta = pd.read_csv(data_root/'question_metadata_task_3_4.csv')
    subjects = dict(zip(question_meta['QuestionId'], question_meta['SubjectId']))
    keys = frame[train_mask.loc[frame.index]].groupby('QuestionId')['CorrectAnswer'].first()
    bank = [{'question_id': int(qid), 'correct_answer': int(keys.loc[int(qid)]),
             'image': f'images/{qid}.jpg', 'subject_ids': json.loads(subjects.get(int(qid), '[]')),
             'train_correct_rate_smoothed': float(rates[qmap[qid]])} for qid in qmap]
    write_json(output_root/'question_bank.json', bank)
    print(json.dumps(audit, indent=2), flush=True)
    return datasets, qmap, rates, global_rate


class Attempts(Dataset):
    def __init__(self, data, length):
        self.q = torch.as_tensor(np.ascontiguousarray(data['history_q'][:, -length:]), dtype=torch.long)
        self.a = torch.as_tensor(np.ascontiguousarray(data['history_y'][:, -length:]), dtype=torch.long)
        self.target = torch.as_tensor(data['target_q'], dtype=torch.long)
        self.y = torch.as_tensor(data['y'], dtype=torch.float32)

    def __len__(self):
        return len(self.y)

    def __getitem__(self, idx):
        return self.q[idx], self.a[idx], self.target[idx], self.y[idx]


class KnowledgeCNN(nn.Module):
    def __init__(self, num_questions, embedding_dim=32, channels=64, dropout=0.2):
        super().__init__()
        self.question = nn.Embedding(num_questions+1, embedding_dim, padding_idx=0)
        self.correctness = nn.Embedding(2, 8)
        self.conv = nn.Sequential(nn.Conv1d(embedding_dim+8, channels, 3, padding=1), nn.ReLU(),
                                  nn.Conv1d(channels, channels, 3, padding=1), nn.ReLU())
        self.head = nn.Sequential(nn.Linear(channels*3+embedding_dim, 64), nn.ReLU(),
                                  nn.Dropout(dropout), nn.Linear(64, 1))

    def forward(self, history_q, history_y, next_q):
        x = torch.cat([self.question(history_q), self.correctness(history_y)], dim=-1)
        x = self.conv(x.transpose(1, 2))
        # Last, mean and max pooling retain recent and broader patterns.
        features = torch.cat([x[:, :, -1], x.mean(-1), x.amax(-1), self.question(next_q)], dim=-1)
        return self.head(features).squeeze(-1)


def metrics(y, p):
    p = np.clip(np.asarray(p, dtype=float), 1e-7, 1-1e-7)
    return {'roc_auc': float(roc_auc_score(y, p)) if len(np.unique(y)) == 2 else None,
            'pr_auc': float(average_precision_score(y, p)),
            'accuracy': float(accuracy_score(y, p >= 0.5)),
            'f1': float(f1_score(y, p >= 0.5, zero_division=0)),
            'log_loss': float(log_loss(y, p, labels=[0, 1])),
            'brier_score': float(brier_score_loss(y, p))}


def seed_all(seed):
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)
    torch.backends.cudnn.benchmark = False
    torch.backends.cudnn.deterministic = True
    torch.use_deterministic_algorithms(True, warn_only=True)


@torch.no_grad()
def predict_loader(model, loader, device):
    model.eval()
    predictions = []
    for q, a, target, _ in loader:
        predictions.append(torch.sigmoid(model(q.to(device), a.to(device), target.to(device))).cpu().numpy())
    return np.concatenate(predictions)


def fit_cnn(data, qmap, length, seed, config, folder, device):
    seed_all(seed)
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    architecture = {'num_questions': len(qmap), 'embedding_dim': config.embedding_dim,
                    'channels': config.channels, 'dropout': config.dropout}
    model = KnowledgeCNN(**architecture).to(device)
    generator = torch.Generator().manual_seed(seed)
    loaders = {s: DataLoader(Attempts(d, length), batch_size=config.batch_size,
                            shuffle=(s == 'train'), generator=generator if s == 'train' else None,
                            num_workers=0, pin_memory=(device.type == 'cuda')) for s, d in data.items()}
    optimizer = torch.optim.AdamW(model.parameters(), lr=config.learning_rate, weight_decay=config.weight_decay)
    loss_fn = nn.BCEWithLogitsLoss()
    best_auc, best_state, best_epoch, stale = -1, None, 0, 0
    logs = []
    started = time.time()
    for epoch in range(1, config.max_epochs+1):
        model.train()
        total_loss = 0.0
        for q, a, target, y in loaders['train']:
            q, a, target, y = [v.to(device, non_blocking=True) for v in (q, a, target, y)]
            optimizer.zero_grad(set_to_none=True)
            loss = loss_fn(model(q, a, target), y)
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            total_loss += loss.item()*len(y)
        vp = predict_loader(model, loaders['validation'], device)
        vm = metrics(data['validation']['y'], vp)
        row = {'epoch': epoch, 'train_loss': total_loss/len(loaders['train'].dataset),
               **{f'validation_{k}': v for k, v in vm.items()}}
        logs.append(row)
        print(f'history={length}, seed={seed}, epoch={epoch}: train_loss={row["train_loss"]:.4f}, '
              f'val_AUC={vm["roc_auc"]:.4f}, val_logloss={vm["log_loss"]:.4f}', flush=True)
        pd.DataFrame(logs).to_csv(folder/'learning_curve.csv', index=False)
        if vm['roc_auc'] > best_auc+0.0001:
            best_auc, best_epoch, stale = vm['roc_auc'], epoch, 0
            best_state = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
            torch.save({'state_dict': best_state, 'architecture': architecture,
                        'history_length': length, 'seed': seed, 'best_epoch': best_epoch,
                        'validation_auc': best_auc}, folder/'model.pt')
        else:
            stale += 1
            if stale >= config.patience:
                break
    model.load_state_dict(best_state)
    elapsed = time.time()-started
    result = {'model': 'cnn', 'history_length': length, 'seed': seed, 'best_epoch': best_epoch,
              'training_seconds': elapsed, 'parameters': sum(p.numel() for p in model.parameters())}
    predictions = {}
    for s in ('validation', 'test'):
        predictions[s] = predict_loader(model, loaders[s], device)
        result[s] = metrics(data[s]['y'], predictions[s])
        np.save(folder/f'{s}_probabilities.npy', predictions[s])
    write_json(folder/'metrics.json', result)
    del model, loaders, optimizer
    if device.type == 'cuda':
        torch.cuda.empty_cache()
    return result, predictions


def baseline_features(data, rates, length):
    history = data['history_y'][:, -length:]
    qp = np.clip(rates[data['target_q']], 1e-5, 1-1e-5)
    return np.column_stack([np.log(qp/(1-qp)), history.mean(1), history,
                            rates[data['history_q'][:, -length:]].mean(1)])


def fit_baselines(data, rates, global_rate):
    results, predictions = [], {}
    for name in ('global_rate', 'question_rate'):
        row = {'model': name, 'history_length': 0, 'seed': None}
        for s in ('validation', 'test'):
            p = (np.full(len(data[s]['y']), global_rate) if name == 'global_rate'
                 else rates[data[s]['target_q']])
            row[s] = metrics(data[s]['y'], p)
            predictions[(name, s)] = p
        results.append(row)
    for length in (5, 10):
        model = LogisticRegression(C=1.0, max_iter=300, random_state=42)
        model.fit(baseline_features(data['train'], rates, length), data['train']['y'])
        row = {'model': 'logistic_history', 'history_length': length, 'seed': None}
        for s in ('validation', 'test'):
            p = model.predict_proba(baseline_features(data[s], rates, length))[:, 1]
            row[s] = metrics(data[s]['y'], p)
            predictions[(f'logistic_{length}', s)] = p
        results.append(row)
    return results, predictions


def paired_bootstrap(y, users, p5, p10, repetitions=500, seed=42):
    """Paired STUDENT bootstrap, not falsely independent overlapping windows."""
    unique, inverse = np.unique(users, return_inverse=True)
    counts = np.bincount(inverse)
    p5, p10 = np.clip(p5, 1e-7, 1-1e-7), np.clip(p10, 1e-7, 1-1e-7)
    loss5 = -(y*np.log(p5)+(1-y)*np.log1p(-p5))
    loss10 = -(y*np.log(p10)+(1-y)*np.log1p(-p10))
    diff = np.bincount(inverse, weights=loss10-loss5)
    rng = np.random.default_rng(seed)
    differences = []
    for _ in range(repetitions):
        sample = rng.integers(0, len(unique), size=len(unique))
        differences.append(float(diff[sample].sum()/counts[sample].sum()))
    lo, hi = np.quantile(differences, [0.025, 0.975])
    return {'metric': 'test log_loss(10) - log_loss(5); negative favours 10',
            'difference': float((loss10-loss5).mean()), 'ci95': [float(lo), float(hi)],
            'bootstrap_unit': 'held-out student', 'repetitions': repetitions,
            'note': 'Uses best-validation seed per length; interval excludes training-seed uncertainty.'}


def plot_results(folder, results):
    import matplotlib.pyplot as plt
    folder = Path(folder)
    fig, axes = plt.subplots(1, 2, figsize=(11, 4))
    for length in (5, 10):
        for path in sorted(folder.glob(f'cnn_h{length}_seed*/learning_curve.csv')):
            df = pd.read_csv(path)
            axes[0].plot(df['epoch'], df['validation_roc_auc'], label=path.parent.name)
    axes[0].set(xlabel='Epoch', ylabel='Validation ROC AUC', title='Validation learning curves')
    axes[0].legend(fontsize=7)
    rows = []
    for row in results:
        rows.append({'name': f'{row["model"]} h={row["history_length"]}', 'auc': row['test']['roc_auc']})
    df = pd.DataFrame(rows)
    grouped = df.groupby('name', sort=False)['auc'].agg(['mean', 'std']).fillna(0)
    axes[1].barh(grouped.index, grouped['mean'], xerr=grouped['std'], capsize=3)
    axes[1].set(xlabel='Test ROC AUC (CNN: mean ± seed SD)', xlim=(0, 1), title='Same held-out targets')
    fig.tight_layout()
    fig.savefig(folder/'comparison.png', dpi=160)
    plt.close(fig)


def run_experiment(data_root, output_root, config=None):
    config = config or Config()
    if tuple(config.lengths) != (5, 10):
        raise ValueError('This controlled comparison expects lengths=(5, 10)')
    if not config.seeds or config.max_epochs < 1:
        raise ValueError('Supply at least one seed and one epoch')
    output_root = Path(output_root)
    output_root.mkdir(parents=True, exist_ok=True)
    write_json(output_root/'config.json', asdict(config))
    device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
    torch.set_num_threads(min(4, torch.get_num_threads()))
    print('Training device:', device, flush=True)
    versions = {'python': platform.python_version(), 'torch': torch.__version__,
                'numpy': np.__version__, 'pandas': pd.__version__, 'sklearn': sklearn.__version__,
                'device': str(device), 'gpu': torch.cuda.get_device_name(0) if device.type == 'cuda' else None}
    write_json(output_root/'environment.json', versions)
    data, qmap, rates, global_rate = prepare_data(data_root, output_root, config)
    baseline_rows, baseline_preds = fit_baselines(data, rates, global_rate)
    results = list(baseline_rows)
    write_json(output_root/'baseline_metrics.json', baseline_rows)
    cnn_runs = {}
    for length in config.lengths:
        cnn_runs[length] = []
        for seed in config.seeds:
            row, predictions = fit_cnn(data, qmap, length, seed, config,
                                       output_root/f'cnn_h{length}_seed{seed}', device)
            results.append(row)
            cnn_runs[length].append((row, predictions))
            write_json(output_root/'all_metrics.json', results)
    # Freeze model selection on validation AUC, with shorter history as tie-break.
    best_by_length = {length: max(runs, key=lambda pair: pair[0]['validation']['roc_auc'])
                      for length, runs in cnn_runs.items()}
    chosen_length = max(config.lengths, key=lambda length:
                        (best_by_length[length][0]['validation']['roc_auc'], -length))
    selected = best_by_length[chosen_length][0]
    bootstrap = paired_bootstrap(data['test']['y'], data['test']['user'],
                                 best_by_length[5][1]['test'], best_by_length[10][1]['test'])
    deployment = output_root/'deployment'
    deployment.mkdir(exist_ok=True)
    source = output_root/f'cnn_h{chosen_length}_seed{selected["seed"]}'/'model.pt'
    shutil.copy2(source, deployment/'model.pt')
    for filename in ('question_map.json', 'question_bank.json'):
        shutil.copy2(output_root/filename, deployment/filename)
    module_path = Path(__file__)
    shutil.copy2(module_path, deployment/'math_kt.py')
    image_folder = Path(data_root)/'images'
    if image_folder.exists():
        shutil.copytree(image_folder, deployment/'images', dirs_exist_ok=True)
    write_json(deployment/'inference_contract.json', {
        'history_length': chosen_length,
        'history': [{'question_id': 'integer Eedi QuestionId', 'correct': '0 or 1'}],
        'next_question_id': 'integer known to question_map.json',
        'output': 'probability_correct in [0, 1], before seeing next answer',
        'order': 'oldest to newest; only latest history_length attempts used',
        'minimum_answers': chosen_length, 'weights_updated_during_quiz': False,
        'unseen_questions': 'rejected; question embeddings cannot read new question text/images',
        'answer_key': 'keep server-side when building the frontend'})
    summary = {'selected_history_length': chosen_length, 'selected_seed': selected['seed'],
               'selection_rule': 'Highest validation ROC AUC over both lengths and seeds; test never selects model',
               'selected_validation': selected['validation'], 'selected_test': selected['test'],
               'cnn_seed_results': {str(length): {'test_auc_mean': float(np.mean([
                   p[0]['test']['roc_auc'] for p in runs])), 'test_auc_sd': float(np.std([
                   p[0]['test']['roc_auc'] for p in runs], ddof=1)) if len(runs)>1 else None}
                   for length, runs in cnn_runs.items()},
               'paired_comparison': bootstrap,
               'scope': 'Held-out learners answering known question-bank items; not unseen questions, '
                        'general mathematics ability, or demonstrated improvement in learning',
               'smoke_run_only': config.max_students is not None}
    write_json(output_root/'summary.json', summary)
    rows = []
    for row in results:
        for split in ('validation', 'test'):
            rows.append({k: row.get(k) for k in ('model', 'history_length', 'seed', 'best_epoch', 'training_seconds')}
                        | {'split': split} | row[split])
    pd.DataFrame(rows).to_csv(output_root/'comparison.csv', index=False)
    plot_results(output_root, results)
    print(json.dumps(summary, indent=2), flush=True)
    return summary


class Predictor:
    """Frontend backend entry point; load once and call before the next answer."""
    def __init__(self, deployment_dir, device='cpu'):
        folder = Path(deployment_dir)
        checkpoint = torch.load(folder/'model.pt', map_location=device, weights_only=True)
        self.device = torch.device(device)
        self.length = checkpoint['history_length']
        self.qmap = json.loads((folder/'question_map.json').read_text(encoding='utf-8'))
        self.model = KnowledgeCNN(**checkpoint['architecture']).to(self.device)
        self.model.load_state_dict(checkpoint['state_dict'])
        self.model.eval()

    @torch.no_grad()
    def predict(self, history, next_question_id):
        if len(history) < self.length:
            raise ValueError(f'Need {self.length} answered questions before prediction')
        history = history[-self.length:]
        ids = [str(item['question_id']) for item in history] + [str(next_question_id)]
        if any(q not in self.qmap for q in ids):
            raise ValueError('Only questions in the trained question bank are supported')
        if any(item['correct'] not in (0, 1) for item in history):
            raise ValueError('correct must be 0 or 1')
        q = torch.tensor([[self.qmap[x] for x in ids[:-1]]], device=self.device)
        a = torch.tensor([[int(item['correct']) for item in history]], device=self.device)
        target = torch.tensor([self.qmap[ids[-1]]], device=self.device)
        return {'probability_correct': float(torch.sigmoid(self.model(q, a, target)).item()),
                'history_length': self.length}
