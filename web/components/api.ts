export class ClientApiError extends Error {
  constructor(message: string, public status: number, public waking = false, public needsPrediction = false) {
    super(message);
  }
}

export async function api<T = any>(path: string, payload?: unknown, method?: string): Promise<T> {
  const options: RequestInit = payload === undefined && !method ? {} : {
    method: method ?? 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload ?? {}),
  };
  let response: Response;
  try {
    response = await fetch(path, { ...options, cache: 'no-store' });
  } catch {
    throw new ClientApiError('Tidak bisa terhubung ke server. Cek koneksi internet.', 0);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ClientApiError(data.error || 'Terjadi kesalahan. Coba lagi.', response.status, Boolean(data.waking), Boolean(data.needs_prediction));
  }
  return data as T;
}

/** Fire-and-forget: starts waking the Hugging Face Space while the user reads/answers. */
export function warmUpModel() {
  // Discard the body so the request is closed instead of left open in the browser.
  fetch('/api/warmup', { cache: 'no-store' }).then((response) => response.body?.cancel()).catch(() => undefined);
}

export const percent = (value: number) => `${Math.round(value * 100)}%`;
