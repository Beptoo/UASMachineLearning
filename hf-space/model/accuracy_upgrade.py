"""New, student-held-out experiment. Never tunes on the original exposed test set."""
from __future__ import annotations
import json, random, shutil, time
from dataclasses import dataclass, asdict
from itertools import combinations
from pathlib import Path
import numpy as np
import pandas as pd
import torch
from torch import nn
from torch.utils.data import DataLoader, Dataset
from torch.nn.utils.rnn import pack_padded_sequence
from sklearn.metrics import accuracy_score, roc_auc_score, log_loss, f1_score, brier_score_loss


def save_json(path, value):
    path = Path(path); path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2, allow_nan=False), encoding='utf-8')


@dataclass
class Config:
    seed: int = 20261205
    epochs: int = 15
    patience: int = 3
    batch_size: int = 1024
    extra_seeds: tuple = (43, 44)
    tree_iterations: int = 1200
    max_students: int | None = None


def threshold(y, p):
    """Optimise a fixed threshold grid on validation only."""
    order = np.argsort(p)
    prob, truth = p[order], y[order]
    prefix = np.r_[0, np.cumsum(truth)]
    grid = np.linspace(.2, .8, 121)
    cut = np.searchsorted(prob, grid, side='left')
    accuracy = (cut-prefix[cut]+prefix[-1]-prefix[cut])/len(y)
    best = np.flatnonzero(accuracy == accuracy.max())
    i = best[np.argmin(np.abs(grid[best]-.5))]
    return float(grid[i]), float(accuracy[i])


def score(y, p, cutoff=.5):
    return {'accuracy': float(accuracy_score(y, p >= cutoff)),
            'roc_auc': float(roc_auc_score(y, p)),
            'log_loss': float(log_loss(y, p, labels=[0, 1])),
            'brier_score': float(brier_score_loss(y, p)),
            'f1': float(f1_score(y, p >= cutoff, zero_division=0)), 'threshold': cutoff}


def features(q, y, next_q, topic, parent, rates):
    """All features are functions of available prior answers, never target outcome."""
    mask = q > 0
    cols = [rates[next_q], (mask.sum(1)/50).astype(np.float32)]
    for length in (5, 10, 20, 50):
        hq, hy, hm = q[:, -length:], y[:, -length:], mask[:, -length:]
        count = hm.sum(1).clip(1)
        cols.extend([(hy*hm).sum(1)/count, (rates[hq]*hm).sum(1)/count,
                     ((hy-rates[hq])*hm).sum(1)/count])
    for mapping in (topic, parent):
        match = (mapping[q] == mapping[next_q, None]) & mask
        count = match.sum(1)
        cols.extend([count/50, ((y*match).sum(1)+1)/(count+2)])
        cols.extend([v for v in match[:, -10:].T])
    cols.extend([v for v in y[:, -10:].T])
    return np.column_stack(cols).astype(np.float32)


def prepare(root, previous_splits, output, config):
    root, output = Path(root), Path(output)
    split = json.loads(Path(previous_splits).read_text(encoding='utf-8'))
    old_train = np.array(split['train'], dtype=np.int64)
    old_validation = np.array(split['validation'], dtype=np.int64)
    rng = np.random.default_rng(config.seed)
    old_train = rng.permutation(old_train)
    if config.max_students:
        old_train = old_train[:config.max_students]
        old_validation = old_validation[:max(5, config.max_students//5)]
    cut = int(len(old_train)*.8)
    groups = {'train': old_train[:cut], 'validation': old_validation, 'fresh_test': old_train[cut:]}
    assert not (set(groups['train']) & set(groups['fresh_test']))
    assert not (set(groups['validation']) & set(groups['fresh_test']))
    assert not (set(np.concatenate(list(groups.values()))) & set(split['test']))
    frame = pd.read_csv(root/'train_task_3_4.csv')
    raw_rows = len(frame)
    key_counts = frame.groupby('QuestionId').CorrectAnswer.nunique()
    bad = [int(q) for q in key_counts[key_counts != 1].index]
    frame = frame[~frame.QuestionId.isin(bad) & frame.UserId.isin(np.concatenate(list(groups.values())))].copy()
    dates = pd.read_csv(root/'answer_metadata_task_3_4.csv', usecols=['AnswerId','DateAnswered'])
    frame = frame.merge(dates, on='AnswerId', validate='one_to_one')
    frame['DateAnswered'] = pd.to_datetime(frame.DateAnswered, errors='raise')
    frame = frame.sort_values(['UserId','DateAnswered','AnswerId']).drop_duplicates(['UserId','QuestionId'])
    frame = frame.reset_index(drop=True)
    train_mask = frame.UserId.isin(groups['train'])
    train = frame[train_mask]
    raw_questions = sorted(int(q) for q in train.QuestionId.unique())
    qmap = {str(q): i+1 for i,q in enumerate(raw_questions)}
    q = frame.QuestionId.astype(str).map(qmap).fillna(0).to_numpy(dtype=np.int32)
    y = frame.IsCorrect.to_numpy(dtype=np.float32)
    metadata = pd.read_csv(root/'question_metadata_task_3_4.csv')
    subject_lists = dict(zip(metadata.QuestionId, metadata.SubjectId.map(json.loads)))
    leaves = sorted({subject_lists[q][-1] for q in raw_questions})
    parents = sorted({subject_lists[q][-2] for q in raw_questions})
    tmap, pmap = {v:i+1 for i,v in enumerate(leaves)}, {v:i+1 for i,v in enumerate(parents)}
    topic, parent = np.zeros(len(qmap)+1, dtype=np.int32), np.zeros(len(qmap)+1, dtype=np.int32)
    for question, index in qmap.items():
        topic[index] = tmap[subject_lists[int(question)][-1]]
        parent[index] = pmap[subject_lists[int(question)][-2]]
    global_rate = float(train.IsCorrect.mean())
    train_q = q[train_mask]
    counts = np.bincount(train_q, minlength=len(qmap)+1)
    sums = np.bincount(train_q, weights=y[train_mask], minlength=len(qmap)+1)
    rates = ((sums+10*global_rate)/(counts+10)).astype(np.float32)
    history_rows, target_rows = [], []
    timestamp = frame.DateAnswered.astype('int64').to_numpy()
    for _, g in frame.groupby('UserId', sort=False):
        ids = g.index.to_numpy()
        ends = np.searchsorted(timestamp[ids], timestamp[ids], side='left')
        targets = np.flatnonzero(ends >= 10)
        if not len(targets): continue
        local = ends[targets,None]+np.arange(-50,0)
        available = local >= 0
        h = ids[np.maximum(local,0)]
        h = np.where(available,h,-1).astype(np.int32)
        assert (timestamp[h][available] < np.broadcast_to(timestamp[ids[targets],None],h.shape)[available]).all()
        history_rows.append(h); target_rows.append(ids[targets])
    h, target = np.concatenate(history_rows), np.concatenate(target_rows)
    mask = h >= 0
    hq = np.where(mask,q[np.maximum(h,0)],0)
    hy = np.where(mask,y[np.maximum(h,0)],0)
    known = (q[target]>0) & ((hq>0) | ~mask).all(1)
    hq, hy, target = hq[known], hy[known], target[known]
    data = {}
    for name, users in groups.items():
        selected = frame.loc[target,'UserId'].isin(users).to_numpy()
        rows = target[selected]
        d = {'q': hq[selected].astype(np.int16), 'a': hy[selected].astype(np.int8),
             'target': q[rows].astype(np.int32), 'y': y[rows],
             'user': frame.loc[rows,'UserId'].to_numpy(), 'answer_id':frame.loc[rows,'AnswerId'].to_numpy()}
        d['f'] = features(d['q'],d['a'],d['target'],topic,parent,rates)
        # Leave-one-response-out rates for the training target feature. Histories are prior-only.
        if name == 'train':
            d['f'][:,0] = (sums[d['target']]-d['y']+10*global_rate)/(counts[d['target']]-1+10)
        data[name] = d
    mean = data['train']['f'].mean(0); std = data['train']['f'].std(0).clip(.05)
    for d in data.values(): d['f_norm'] = ((d['f']-mean)/std).astype(np.float32)
    assets = {'qmap':qmap,'topic':topic.tolist(),'parent':parent.tolist(),'rates':rates.tolist(),
              'mean':mean.tolist(),'std':std.tolist(),'num_topics':len(tmap)+1}
    save_json(output/'feature_assets.json',assets)
    save_json(output/'split_students.json',{k:[int(v) for v in a] for k,a in groups.items()})
    audit = {'source_rows':raw_rows,'excluded_bad_keys':bad,'seed':config.seed,
             'protocol':'New test drawn from original training students; original test excluded entirely. '
                        'All upgrade models retrained from scratch and exclude fresh-test students. '
                        'Original validation reused for selection. Fresh-test students were seen by the historical v1 model; '
                        'v1 checkpoint is not used or compared on this new holdout.',
             'history':'last up to 50 strictly earlier first attempts; minimum 10; same-timestamp target outcomes excluded',
             'splits':{k:{'students':len(np.unique(d['user'])),'examples':len(d['y']),
                           'positive_rate':float(d['y'].mean())} for k,d in data.items()}}
    save_json(output/'data_audit.json',audit)
    np.savez_compressed(output/'fresh_test_target_ids.npz',answer_id=data['fresh_test']['answer_id'])
    keys = train.groupby('QuestionId').CorrectAnswer.first()
    bank = [{'question_id':int(question),'correct_answer':int(keys.loc[int(question)]),
             'image':f'images/{question}.jpg','subject_ids':subject_lists[int(question)]} for question in qmap]
    save_json(output/'question_bank.json',bank)
    print(json.dumps(audit,indent=2),flush=True)
    return data,assets


class Attempts(Dataset):
    def __init__(self,data,context):
        self.q=torch.as_tensor(data['q'][:,-context:].astype(np.int64))
        self.a=torch.as_tensor(data['a'][:,-context:].astype(np.int64))
        self.target=torch.as_tensor(data['target'].astype(np.int64))
        self.f=torch.as_tensor(data['f_norm'])
        self.y=torch.as_tensor(data['y'])
    def __len__(self):return len(self.y)
    def __getitem__(self,i):return self.q[i],self.a[i],self.target[i],self.f[i],self.y[i]


class UpgradeNet(nn.Module):
    def __init__(self,num_questions,num_topics,num_features,kind='topic_cnn',context=50):
        super().__init__();self.kind=kind;self.context=context
        self.question=nn.Embedding(num_questions+1,32,padding_idx=0)
        self.answer=nn.Embedding(2,8)
        if kind=='baseline_cnn':
            self.encoder=nn.Sequential(nn.Conv1d(40,64,3,padding=1),nn.ReLU(),
                                       nn.Conv1d(64,64,3,padding=1),nn.ReLU())
            self.head=nn.Sequential(nn.Linear(224,64),nn.ReLU(),nn.Dropout(.2),nn.Linear(64,1))
        else:
            self.topic=nn.Embedding(num_topics,16,padding_idx=0)
            if kind=='topic_cnn':
                self.encoder=nn.Sequential(nn.Conv1d(56,64,3,padding=1),nn.ReLU(),
                    nn.Conv1d(64,64,3,padding=2,dilation=2),nn.ReLU())
            else:self.encoder=nn.GRU(56,64,batch_first=True)
            self.query=nn.Linear(48,64)
            self.head=nn.Sequential(nn.Linear(64*3+48+num_features,96),nn.ReLU(),nn.Dropout(.3),nn.Linear(96,1))

    def forward(self,q,a,target,f,topic_lookup):
        mask=q>0
        history=torch.cat([self.question(q),self.answer(a)],-1)
        if self.kind=='baseline_cnn':
            x=self.encoder(history.transpose(1,2))
            return self.head(torch.cat([x[:,:,-1],x.mean(-1),x.amax(-1),self.question(target)],-1)).squeeze(-1)
        history=torch.cat([history,self.topic(topic_lookup[q])],-1)*mask.unsqueeze(-1)
        target_emb=torch.cat([self.question(target),self.topic(topic_lookup[target])],-1)
        if self.kind=='topic_gru':
            # Rotate left-padded histories to right padding for packed GRU execution.
            lengths=mask.sum(1)
            idx=(torch.arange(q.shape[1],device=q.device)[None,:]+q.shape[1]-lengths[:,None])%q.shape[1]
            right=history.gather(1,idx.unsqueeze(-1).expand(-1,-1,history.shape[-1]))
            packed=pack_padded_sequence(right,lengths.cpu(),batch_first=True,enforce_sorted=False)
            _,hidden=self.encoder(packed)
            latest=hidden[-1]
            pooled=latest;attended=latest
        else:
            x=self.encoder(history.transpose(1,2)).transpose(1,2)
            latest=x[:,-1]
            pooled=(x*mask.unsqueeze(-1)).sum(1)/mask.sum(1,keepdim=True)
            attention=(x*self.query(target_emb)[:,None]).sum(-1)/8
            attention=attention.masked_fill(~mask,-1e4).softmax(-1)
            attended=(x*attention.unsqueeze(-1)).sum(1)
        return self.head(torch.cat([latest,pooled,attended,target_emb,f],-1)).squeeze(-1)


@torch.no_grad()
def predict_net(model,data,assets,device,batch_size=2048):
    loader=DataLoader(Attempts(data,model.context),batch_size=batch_size)
    lookup=torch.tensor(assets['topic'],dtype=torch.long,device=device)
    model.eval();out=[]
    for q,a,target,f,_ in loader:
        q,a,target,f=[x.to(device) for x in (q,a,target,f)]
        out.append(torch.sigmoid(model(q,a,target,f,lookup)).cpu().numpy())
    return np.concatenate(out)


def fit_net(data,assets,kind,seed,config,output,device):
    random.seed(seed);np.random.seed(seed);torch.manual_seed(seed)
    if device.type=='cuda':torch.cuda.manual_seed_all(seed)
    torch.backends.cudnn.benchmark=False;torch.backends.cudnn.deterministic=True
    torch.use_deterministic_algorithms(True,warn_only=True)
    context=10 if kind=='baseline_cnn' else 50
    architecture={'num_questions':len(assets['qmap']),'num_topics':assets['num_topics'],
                  'num_features':data['train']['f'].shape[1],'kind':kind,'context':context}
    model=UpgradeNet(**architecture).to(device)
    lookup=torch.tensor(assets['topic'],dtype=torch.long,device=device)
    generator=torch.Generator().manual_seed(seed)
    loader=DataLoader(Attempts(data['train'],context),batch_size=config.batch_size,
                       shuffle=True,generator=generator,num_workers=0)
    optimiser=torch.optim.AdamW(model.parameters(),lr=.001,weight_decay=.001)
    output=Path(output);output.mkdir(parents=True,exist_ok=True)
    best=-1;stale=0;logs=[]
    for epoch in range(1,config.epochs+1):
        model.train();loss_sum=0
        for q,a,target,f,y in loader:
            q,a,target,f,y=[x.to(device) for x in (q,a,target,f,y)]
            optimiser.zero_grad(set_to_none=True)
            loss=nn.functional.binary_cross_entropy_with_logits(model(q,a,target,f,lookup),y)
            loss.backward();nn.utils.clip_grad_norm_(model.parameters(),1);optimiser.step()
            loss_sum+=float(loss.item())*len(y)
        vp=predict_net(model,data['validation'],assets,device)
        cutoff,acc=threshold(data['validation']['y'],vp)
        row={'epoch':epoch,'train_loss':loss_sum/len(loader.dataset),
             'validation_auc':float(roc_auc_score(data['validation']['y'],vp)),
             'validation_accuracy':acc,'threshold':cutoff,
             'validation_logloss':float(log_loss(data['validation']['y'],vp))}
        logs.append(row);pd.DataFrame(logs).to_csv(output/'learning_curve.csv',index=False)
        print(f'{kind} seed={seed} epoch={epoch}: train_loss={row["train_loss"]:.4f}, '
              f'val_accuracy={acc:.4f}, val_auc={row["validation_auc"]:.4f}, threshold={cutoff:.3f}',flush=True)
        if acc>best+.0001:
            best,stale=acc,0
            checkpoint={'state_dict':{k:v.detach().cpu().clone() for k,v in model.state_dict().items()},
                        'architecture':architecture,'seed':seed,'epoch':epoch,'validation_accuracy':acc}
            torch.save(checkpoint,output/'model.pt')
        else:
            stale+=1
            if stale>=config.patience:break
    checkpoint=torch.load(output/'model.pt',map_location=device,weights_only=True)
    model.load_state_dict(checkpoint['state_dict'])
    vp=predict_net(model,data['validation'],assets,device)
    np.save(output/'validation_probabilities.npy',vp)
    cutoff,acc=threshold(data['validation']['y'],vp)
    save_json(output/'validation_metrics.json',score(data['validation']['y'],vp,cutoff))
    del model,optimiser,loader
    if device.type=='cuda':torch.cuda.empty_cache()
    return vp


def tree_features(data,assets):
    f=pd.DataFrame(data['f'],columns=[f'f{i}' for i in range(data['f'].shape[1])])
    f.insert(0,'topic',[str(assets['topic'][q]) for q in data['target']])
    f.insert(0,'question',[str(q) for q in data['target']])
    return f


def run(root,previous_splits,output,config=None):
    config=config or Config();output=Path(output);output.mkdir(parents=True,exist_ok=True)
    save_json(output/'config.json',asdict(config))
    device=torch.device('cuda' if torch.cuda.is_available() else 'cpu')
    torch.set_num_threads(min(4,torch.get_num_threads()))
    print('UPGRADE TRAINING DEVICE:',device,flush=True)
    data,assets=prepare(root,previous_splits,output,config)
    validation={};families={}
    for kind in ('baseline_cnn','topic_cnn','topic_gru'):
        name=f'{kind}_seed42'
        validation[name]=fit_net(data,assets,kind,42,config,output/name,device)
        families[name]=kind
    # Add stability runs to the better topic-aware neural family, chosen on validation.
    top=max(('topic_cnn','topic_gru'),key=lambda k:threshold(data['validation']['y'],validation[f'{k}_seed42'])[1])
    for seed in config.extra_seeds:
        name=f'{top}_seed{seed}'
        validation[name]=fit_net(data,assets,top,seed,config,output/name,device);families[name]=top
    tree=None
    if config.tree_iterations:
        from catboost import CatBoostClassifier
        print('Training topic/history CatBoost benchmark',flush=True)
        tree=CatBoostClassifier(iterations=config.tree_iterations,depth=6,learning_rate=.05,
            loss_function='Logloss',eval_metric='Accuracy',l2_leaf_reg=10,random_seed=42,
            task_type='GPU' if device.type=='cuda' else 'CPU',allow_writing_files=False,
            thread_count=4)
        tree.fit(tree_features(data['train'],assets),data['train']['y'],cat_features=['question','topic'],
                 eval_set=(tree_features(data['validation'],assets),data['validation']['y']),
                 early_stopping_rounds=100,verbose=100,use_best_model=True)
        tree.save_model(str(output/'catboost.cbm'))
        validation['catboost']=tree.predict_proba(tree_features(data['validation'],assets))[:,1]
        families['catboost']='catboost'
    # Candidate set and blending weights fixed before observing the new test outcomes.
    candidates={name:{'members':[name],'weights':[1.]} for name in validation}
    members=[f'{top}_seed42']+[f'{top}_seed{s}' for s in config.extra_seeds]
    if len(members)>1:
        validation['neural_seed_ensemble']=np.mean([validation[n] for n in members],axis=0)
        candidates['neural_seed_ensemble']={'members':members,'weights':[1/len(members)]*len(members)}
    if tree is not None:
        for neural in [f'{top}_seed42']+(['neural_seed_ensemble'] if len(members)>1 else []):
            base=candidates[neural]
            for weight in (.25,.5,.75):
                name=f'{neural}_tree{weight}'
                validation[name]=(1-weight)*validation[neural]+weight*validation['catboost']
                candidates[name]={'members':base['members']+['catboost'],
                                  'weights':[(1-weight)*w for w in base['weights']]+[weight]}
    validation_rows=[]
    for name,prob in validation.items():
        cutoff,acc=threshold(data['validation']['y'],prob)
        validation_rows.append({'name':name,**score(data['validation']['y'],prob,cutoff)})
    # Accuracy primary, probability loss tie-break; no test selection.
    chosen=max(validation_rows,key=lambda row:(row['accuracy'],-row['log_loss']))
    selection={'name':chosen['name'],**candidates[chosen['name']], 'threshold':chosen['threshold'],
               'minimum_history':10,'maximum_history':50,'validation':chosen,
               'selection_rule':'validation accuracy, then log loss; fixed candidate models, blends and threshold grid'}
    save_json(output/'FROZEN_SELECTION_BEFORE_TEST.json',selection)
    pd.DataFrame(validation_rows).to_csv(output/'validation_comparison.csv',index=False)
    print('FROZEN SELECTION:',json.dumps(selection),flush=True)
    # Only now compute any new-test model scores.
    test_probs={}
    def get_test(name):
        if name not in test_probs:
            if name=='catboost':
                test_probs[name]=tree.predict_proba(tree_features(data['fresh_test'],assets))[:,1]
            else:
                checkpoint=torch.load(output/name/'model.pt',map_location=device,weights_only=True)
                model=UpgradeNet(**checkpoint['architecture']).to(device)
                model.load_state_dict(checkpoint['state_dict']);model.eval()
                test_probs[name]=predict_net(model,data['fresh_test'],assets,device)
                del model
        return test_probs[name]
    result=[]
    for row in validation_rows:
        name=row['name'];description=candidates[name]
        prediction=sum(weight*get_test(member) for member,weight in zip(description['members'],description['weights']))
        result.append({'name':name,'split':'fresh_test',**score(data['fresh_test']['y'],prediction,row['threshold'])})
        if name==selection['name']:selected_prediction=prediction
    pd.DataFrame(result).to_csv(output/'fresh_test_comparison.csv',index=False)
    np.save(output/'selected_fresh_test_probabilities.npy',selected_prediction)
    n_history=(data['fresh_test']['q']>0).sum(1)
    slices={}
    for label,mask in [('10_to_19_previous',n_history<20),('20_to_49_previous',(n_history>=20)&(n_history<50)),
                       ('50_previous',n_history==50)]:
        if mask.sum() and len(np.unique(data['fresh_test']['y'][mask]))==2:
            slices[label]={'examples':int(mask.sum()),**score(data['fresh_test']['y'][mask],selected_prediction[mask],selection['threshold'])}
    baseline=next(row for row in result if row['name']=='baseline_cnn_seed42')
    selected=next(row for row in result if row['name']==selection['name'])
    summary={'selected':selection,'fresh_test':selected,'fresh_baseline':baseline,'history_slices':slices,
             'reached_90_percent_accuracy':bool(selected['accuracy']>=.9),
             'smoke_run_only':config.max_students is not None,
             'scope':'Known questions, disjoint students, chronological history. New split, not directly comparable '
                     'with old 70.4% test. Fresh-test students previously belonged to v1 training, '
                     'but no v1 weights or fresh-test responses fit/select the new models.'}
    save_json(output/'summary.json',summary)
    # Export only required model members and inference assets, no student records.
    deployment=output/'deployment';deployment.mkdir(exist_ok=True)
    for filename in ('feature_assets.json','question_bank.json','summary.json'):
        shutil.copy2(output/filename,deployment/filename)
    shutil.copy2(Path(__file__),deployment/'accuracy_upgrade.py')
    for name in selection['members']:
        if name=='catboost':shutil.copy2(output/'catboost.cbm',deployment/'catboost.cbm')
        else:
            folder=deployment/name;folder.mkdir(exist_ok=True)
            shutil.copy2(output/name/'model.pt',folder/'model.pt')
    print('UPGRADE COMPLETE:',json.dumps(summary,indent=2),flush=True)
    return summary


class Predictor:
    def __init__(self,folder):
        self.folder=Path(folder)
        self.assets=json.loads((self.folder/'feature_assets.json').read_text())
        self.summary=json.loads((self.folder/'summary.json').read_text())
        self.selection=self.summary['selected'];self.models={};self.length=10
        for name in self.selection['members']:
            if name=='catboost':
                from catboost import CatBoostClassifier
                self.models[name]=CatBoostClassifier();self.models[name].load_model(str(self.folder/'catboost.cbm'))
            else:
                checkpoint=torch.load(self.folder/name/'model.pt',map_location='cpu',weights_only=True)
                model=UpgradeNet(**checkpoint['architecture']);model.load_state_dict(checkpoint['state_dict']);model.eval()
                self.models[name]=model

    def predict(self,history,next_question_id):
        if len(history)<10:raise ValueError('Need ten answered questions')
        history=history[-50:];qmap=self.assets['qmap']
        ids=[str(row['question_id']) for row in history]+[str(next_question_id)]
        if any(q not in qmap for q in ids):raise ValueError('Unknown question')
        if any(row['correct'] not in (0,1) for row in history):raise ValueError('Invalid correctness outcome')
        q=np.zeros((1,50),dtype=np.int32);a=np.zeros((1,50),dtype=np.int8)
        q[0,-len(history):]=[qmap[x] for x in ids[:-1]]
        a[0,-len(history):]=[row['correct'] for row in history]
        target=np.array([qmap[ids[-1]]],dtype=np.int32)
        f=features(q,a,target,np.array(self.assets['topic']),np.array(self.assets['parent']),np.array(self.assets['rates']))
        d={'q':q,'a':a,'target':target,'y':np.zeros(1,dtype=np.float32),'f':f,
           'f_norm':((f-np.array(self.assets['mean']))/np.array(self.assets['std'])).astype(np.float32)}
        probability=0.
        for name,weight in zip(self.selection['members'],self.selection['weights']):
            model=self.models[name]
            p=(model.predict_proba(tree_features(d,self.assets))[0,1] if name=='catboost' else
               predict_net(model,d,self.assets,torch.device('cpu'))[0])
            probability+=weight*float(p)
        return probability
