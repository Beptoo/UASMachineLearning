# Dataset and artifact provenance

Source: **Eedi — NeurIPS 2020 Education Challenge, Tasks 3/4 response records**.

- Paper: [Results and Insights from Diagnostic Questions: The NeurIPS 2020 Education Challenge, Wang et al. (2021)](https://proceedings.mlr.press/v133/wang21a.html).
- Official public archive: https://dqanonymousdata.blob.core.windows.net/neurips-public/data.zip
- Response records: `data/train_data/train_task_3_4.csv`.
- Timestamps: `data/metadata/answer_metadata_task_3_4.csv`.
- Question topic IDs: `data/metadata/question_metadata_task_3_4.csv`.
- Topic names and hierarchy: `data/metadata/subject_metadata.csv`.
- Question images: `data/images/{QuestionId}.jpg`.

The 1,382,727 source responses cover 948 questions. Questions 43, 84, 206 and 860 have inconsistent answer keys; all 5,074 affected responses and those questions are excluded from the usable bank. The final bank has 944 questions and 53 leaf topics across three broad subjects.

The app's images are the original Eedi question assets and retain their embedded attribution. These third-party assets are not claimed as original team artwork; consult the original release for its terms. Source response records are downloaded for training and are not committed here. The model checkpoints are the genuine outputs of the documented Colab experiment.

This project repurposes the response records for its own chronological correctness-prediction experiment. Its results are not an official competition leaderboard submission. SHA-256/ZIP integrity provenance is recorded in `results/accuracy_upgrade/download_manifest.json`.
