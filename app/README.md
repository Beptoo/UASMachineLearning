# Maths practice: upgraded model and subject graph

A minimal local quiz backed by the actual topic-aware GRU ensemble trained in Colab. The original CNN app and package remain separately available. There is no heuristic substitute and no retraining during the quiz.

## Run on Windows

Install Python 3.12 if it is not already available. Double-click **start_demo.cmd**. On first launch, it creates a project-local `.venv`, downloads CPU PyTorch from the official PyTorch package index, then installs NumPy, pandas and scikit-learn. It does not need a GPU. Keep the console open, then visit **http://localhost:8767**. Press Ctrl+C in the console to stop.

Alternatively, from this directory:

```powershell
py -3.12 -m venv .venv
.venv\Scripts\python.exe -m pip install torch==2.5.1 --index-url https://download.pytorch.org/whl/cpu
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe app.py
```

The first dependency download is roughly 200 MB plus helper packages. Dependencies stay in this app's folder. To use another port, run `app.py --port 8768` and open that port instead. Session cookies are separated by port.

## Quiz behaviour

- Fifteen different real Eedi multiple-choice question images per quiz.
- Ten warm-up answers, then predictions before questions 11–15.
- Each prediction uses the latest up-to-50 question IDs and correct/incorrect outcomes, question topics, and the next question ID. This short demo supplies 10–14 previous answers to its predictions.
- Correctness is checked on the Python backend; answer keys are not sent before submission.
- Sessions are held in memory for up to two hours and survive page refreshes while the server runs. Restarting the server clears sessions. No names or accounts are collected.
- The results table shows the five predicted probabilities and actual outcomes. These five responses do not constitute a reliable measure of general maths ability.
- **Your topic graph** tracks actual correct/incorrect answers for Number, Algebra, and Geometry and Measure, using the source dataset's Level 1 subject labels. It updates after each submission and opens automatically on completion. Each bar shows correct share plus the actual count; topics with fewer than three attempts are flagged. The lowest score among topics with at least three attempts is labelled as a quiz-specific practice suggestion, not a diagnosis of general ability. All warm-up and predicted-question answers count.

## Actual model and results

Selected by validation accuracy: an equal-weight ensemble of **topic-aware GRUs, seeds 42, 43, 44**, classification threshold **0.49**. New test set: **186,977 targets from 689 held-out students**. CPU inference was checked against saved Colab GPU output within 1e-5 (example: 0.664261858 vs 0.664261878).

| Model | New test ROC AUC | Accuracy | Log loss | F1 at validation-selected threshold |
|---|---:|---:|---:|---:|
| Retrained ten-answer CNN baseline | 0.7682 | 70.29% | 0.5702 | 0.7048 |
| Topic-aware CNN, up to 50 answers | 0.7852 | 71.82% | 0.5504 | 0.7202 |
| CatBoost topic/history benchmark | 0.7790 | 71.33% | 0.5597 | 0.7157 |
| Selected topic-aware GRU ensemble | 0.7903 | 72.24% | 0.5446 | 0.7248 |

The selected model gained **1.95 percentage points** over the retrained baseline on the same new split. It did **not** reach 90%. The 10–19-history slice, most relevant to the brief demo, scored 72.81% accuracy on 6,981 examples.

All candidates were trained from scratch on 80% of the original training students. The other 20% became this experiment's new test; original validation students were reused for selection, and original test students were excluded. The historical v1 model had previously seen the new-test students, so its weights were not reused. Do not directly compare this experiment's score with the old 70.4% as a same-test improvement. Candidate models, blends and thresholds were selected on validation; the frozen selection was saved before fresh-test evaluation. No further tuning on these exposed test outcomes was performed.

The gain is modest. Do not describe AUC as accuracy, claim general mathematics ability, or claim proven learning improvements. Training/evaluation used known question IDs and histories with at least ten strictly earlier answers. The bank excludes four questions with inconsistent answer keys. Timestamp ties within earlier history have uncertain order. Actual user-entered answers in a brief demo may differ from the original data distribution. Questions are sampled without replacement; this app is not an optimised adaptive curriculum.

## Files

- `app.py`: local HTTP backend and quiz state.
- `predictor.py`: adapter for the exported GRU ensemble.
- `static/`: HTML, CSS and JavaScript, with no frontend build step.
- `model/`: authentic Colab checkpoints, inference code and feature assets, private question bank, question images, subject-name metadata and measured results summary. Topic names come from `data/metadata/subject_metadata.csv` in the official release.

The app binds only to 127.0.0.1 and has not been published online. It is a coursework demo, not a production service. Question images retain the original Eedi attribution. Source dataset: [Eedi NeurIPS 2020 Education Challenge](https://proceedings.mlr.press/v133/wang21a.html).
