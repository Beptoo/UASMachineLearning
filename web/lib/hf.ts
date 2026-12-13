/** Client for the Hugging Face Space that runs the original PyTorch ensemble. */

export const MINIMUM_HISTORY = 10;
export const MAXIMUM_HISTORY = 50;
export const THRESHOLD = 0.49;

export class ModelUnavailableError extends Error {}

function spaceUrl() {
  const url = process.env.HF_SPACE_URL;
  if (!url) throw new Error('HF_SPACE_URL belum di-set.');
  return url.replace(/\/+$/, '');
}

export async function predict(
  history: { question_id: number; correct: 0 | 1 }[],
  nextQuestionId: number,
  timeoutMs = 25_000,
): Promise<number> {
  const token = process.env.HF_PREDICT_TOKEN;
  if (!token) throw new Error('HF_PREDICT_TOKEN belum di-set.');
  let response: Response;
  try {
    response = await fetch(`${spaceUrl()}/predict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ history: history.slice(-MAXIMUM_HISTORY), next_question_id: nextQuestionId }),
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    });
  } catch {
    throw new ModelUnavailableError('Model belum merespons (kemungkinan sedang dibangunkan).');
  }
  if (response.status === 401) throw new Error('Token ke Hugging Face Space ditolak. Cek HF_PREDICT_TOKEN.');
  if (response.status === 422) throw new Error(`Model menolak data: ${await response.text()}`);
  if (!response.ok) throw new ModelUnavailableError(`Model belum siap (HTTP ${response.status}).`);
  let body: { probability?: unknown };
  try {
    body = await response.json();
  } catch {
    // A sleeping/starting Space can answer with an HTML page.
    throw new ModelUnavailableError('Model belum siap.');
  }
  const probability = Number(body.probability);
  if (!Number.isFinite(probability) || probability < 0 || probability > 1) {
    throw new Error('Jawaban model tidak valid.');
  }
  return probability;
}

export async function ping(timeoutMs = 5_000) {
  try {
    const response = await fetch(`${spaceUrl()}/health`, { signal: AbortSignal.timeout(timeoutMs), cache: 'no-store' });
    const body = await response.json().catch(() => null);
    return { reachable: response.ok, status: body?.status ?? `http_${response.status}` };
  } catch {
    return { reachable: false, status: 'waking' };
  }
}
