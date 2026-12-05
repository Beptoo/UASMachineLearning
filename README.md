# Maths Answer Prediction

A machine-learning coursework project that predicts whether a student will answer the next multiple-choice maths question correctly, using their previous answers and the next question's ID. The app also graphs the student's actual quiz results by subject.

The original experiment compares **1D CNN + question embeddings** with five and ten previous answers. The upgrade compares a retrained CNN baseline, topic-aware CNN, topic-aware GRUs and a CatBoost benchmark. **The final app uses an equal-weight ensemble of three topic-aware GRUs**, selected using validation accuracy. The original CNN experiment remains in this repository for comparison.

## Run the app

On Windows with **Python 3.12** installed:

1. Clone or download this repository.
2. Open the `app` folder and double-click **`start_demo.cmd`**.
3. Wait for the model to load, then open **http://localhost:8767**.

The launcher creates a local virtual environment and installs CPU PyTorch and the other Python dependencies. A GPU is **not required** to run the app. Keep its console open; press Ctrl+C there to stop it. The first launch requires an internet connection for dependencies. The trained weights and question images are included.

Manual setup, from the repository root:

```powershell
py -3.12 -m venv app/.venv
app/.venv/Scripts/python.exe -m pip install torch==2.5.1 --index-url https://download.pytorch.org/whl/cpu
app/.venv/Scripts/python.exe -m pip install -r app/requirements.txt
app/.venv/Scripts/python.exe app/app.py
```

On another OS, use a Python 3.12 virtual environment, install a compatible PyTorch build plus `app/requirements.txt`, and run `python app/app.py`.

This is a local Python application. **GitHub Pages cannot run its PyTorch backend.** A localhost link works only on the computer running the app.

## What the app does

- Shows real Eedi question images with four answer choices.
- Collects ten warm-up answers, then displays the predicted probability **before** questions 11–15 are answered.
- Uses the latest available answers, up to 50, plus question topics and the next question ID. Model weights stay fixed during the quiz.
- Checks answers on the backend; it does not send the answer key before submission.
- Shows a subject graph for **Number, Algebra, and Geometry and Measure**, including correct/incorrect counts, percentages, and a quiz-specific practice suggestion. This graph summarises observed answers; it is not another ML prediction.
- Flags subjects with fewer than three attempts. A short quiz is not a general assessment of mathematics ability.

## Measured results

The accuracy upgrade used **750,131 training examples from 2,753 students**, **192,009 validation examples from 737 students**, and **186,977 new test examples from 689 students**.

| Model | New test accuracy | ROC AUC | Log loss |
|---|---:|---:|---:|
| Retrained ten-answer CNN baseline | 70.29% | 0.7682 | 0.5702 |
| Topic-aware CNN | 71.82% | 0.7852 | 0.5504 |
| Topic/history CatBoost | 71.33% | 0.7790 | 0.5597 |
| **Selected topic-aware GRU ensemble** | **72.24%** | **0.7903** | **0.5446** |

The selected ensemble averages seeds 42, 43 and 44 and uses a classification threshold of **0.49**, chosen on validation. The gain over the retrained baseline is **1.95 percentage points on the same new test split**. For examples with 10–19 prior answers, accuracy was **72.81%** on 6,981 examples. **The experiment did not reach 90% accuracy.** ROC AUC is not accuracy.

The original CNN experiment scored 70.41% accuracy and 0.7704 AUC on its original test set. The upgrade uses a **different test split**, so its gain must be compared with the retrained baseline above, not directly with that historical 70.41% score.

## Training in Google Colab

Upload either notebook from `notebooks/` to Colab, choose a **T4 GPU**, and run its cells. Both notebooks are self-contained and download the required data from the official public ZIP; no Kaggle key is needed. Mount your own Google Drive when prompted to retain checkpoints and exports.

- `Eedi_Maths_5_vs_10_Training.ipynb`: original CNN history-length comparison.
- `Eedi_Maths_Accuracy_Upgrade.ipynb`: topic/history model comparison and selected ensemble.

The exported results ZIP contains a `deployment/` folder with the model, feature assets and question images. The `training/` folder contains the reusable training source; embedded notebook code must be regenerated or updated separately if this source is changed.

### Evaluation protocol and limits

- Split by student, not by random response windows.
- Use only strictly earlier answers for each target; exclude same-timestamp target answers. Timestamps have minute precision, so ordering among tied older history events is uncertain.
- Fit vocabulary and correctness-rate statistics only on training students; exclude four questions with inconsistent answer keys.
- The upgrade excludes the original test students. It retrains all new models from scratch on 80% of the original training students, reserves the remaining 20% for the new test, and reuses original validation students for selection. Historical v1 had seen the new-test students, so **v1 weights are not reused** in this experiment.
- Select models, blending weights and thresholds on validation. Save the frozen selection before scoring the new test. No subsequent tuning on those exposed test scores was performed.
- Evaluate new learners answering **known question-bank items**. The ID-based model does not understand arbitrary new question images or text.
- Predicting correctness does not establish improved learning outcomes; that would require a separate classroom study.

## Repository layout

```text
app/          Python backend, minimal frontend, trained models, question assets
notebooks/    Self-contained Colab notebooks
training/     Reusable training modules
results/      Report tables, summaries, audit/configuration and learning curves
tests/        Local integration checks using the included trained model
```

Raw response datasets, local environments, user quiz sessions, and large per-response prediction dumps are excluded. Dataset provenance and attribution are in [DATA_SOURCE.md](DATA_SOURCE.md). Additional app details are in [app/README.md](app/README.md).

## Checks

After installing dependencies:

```powershell
app/.venv/Scripts/python.exe -m unittest discover -s tests -v
```

Verification includes genuine model inference, warm-up/prediction boundaries, full quiz completion, answer validation, subject totals, and restart behaviour. Local CPU inference was also compared with a saved Colab GPU output within 1e-5. Full browser checks were completed for the quiz and subject graph; a clean first-install launcher and mobile viewport were not separately tested.
