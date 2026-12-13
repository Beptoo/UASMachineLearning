---
title: Eedi Maths Predictor
emoji: 🧮
colorFrom: indigo
colorTo: green
sdk: docker
app_port: 7860
pinned: false
---

# Eedi Maths Predictor API

API prediksi untuk website kuis matematika. Isinya ensemble 3 GRU dengan informasi topik
(seed 42, 43, 44), memakai `model/accuracy_upgrade.py` dan checkpoint asli dari Colab tanpa perubahan.
`model/CHECKSUMS.sha256` dicek saat startup, dan hasilnya terlihat di `/health` (`checksums_ok`).

- `GET /health`: status model. Tidak butuh token, dan bisa dipakai untuk membangunkan Space.
- `POST /predict`: header `Authorization: Bearer <PREDICT_TOKEN>`, body:

```json
{"history": [{"question_id": 12, "correct": 1}, ...minimal 10...], "next_question_id": 345}
```

Jawaban: `{"probability": 0.66, "threshold": 0.49, "predicted_correct": true, "history_used": 10}`.

Set secret `PREDICT_TOKEN` di Settings → Variables and secrets. Tanpa secret itu, `/predict` menolak semua request.
