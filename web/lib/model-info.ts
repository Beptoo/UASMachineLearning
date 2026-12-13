/** Copied from the original app/model/summary.json (fresh held-out test split). */
export const MODEL_INFO = {
  name: 'Ensemble 3 GRU dengan informasi topik (seed 42, 43, 44)',
  minimum_history: 10,
  maximum_history: 50,
  threshold: 0.49,
  test: { accuracy: 0.7224204046487, roc_auc: 0.790260297612147, log_loss: 0.5445604009825201 },
  baseline: { accuracy: 0.702931376586425, roc_auc: 0.7681833200974502, log_loss: 0.5702081896327458 },
  test_students: 689,
  questions: 944,
};
