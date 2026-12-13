import { cookies } from 'next/headers';
import { randomUUID } from 'node:crypto';
import { collections } from './db';
import { ModelUnavailableError } from './hf';

export class ApiError extends Error {
  constructor(public status: number, message: string, public extra: Record<string, unknown> = {}) {
    super(message);
  }
}

const COOKIE = 'eq_uid';
const UID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Anonymous identity: a random ID in an HttpOnly cookie, no name or account. */
export async function currentUser(create: boolean): Promise<string | null> {
  const jar = await cookies();
  let uid = jar.get(COOKIE)?.value ?? null;
  if (uid && !UID_PATTERN.test(uid)) uid = null;
  if (!uid && !create) return null;
  const { users } = await collections();
  const now = new Date();
  if (!uid) {
    uid = randomUUID();
  }
  await users.updateOne({ _id: uid }, { $set: { last_seen_at: now }, $setOnInsert: { created_at: now } }, { upsert: true });
  jar.set(COOKIE, uid, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production',
    path: '/', maxAge: 60 * 60 * 24 * 365,
  });
  return uid;
}

export async function forgetUser() {
  (await cookies()).delete(COOKIE);
}

function checkOrigin(request: Request) {
  if (request.method === 'GET') return;
  const origin = request.headers.get('origin');
  if (!origin) return;
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  let originHost = '';
  try { originHost = new URL(origin).host; } catch { /* invalid origin */ }
  if (!host || originHost !== host) throw new ApiError(403, 'Asal request tidak diizinkan.');
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > 4096) throw new ApiError(413, 'Request terlalu besar.');
  if (!text) return {};
  try {
    const value = JSON.parse(text);
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch { /* handled below */ }
  throw new ApiError(400, 'Body harus berupa objek JSON.');
}

export function route(handler: (request: Request) => Promise<unknown>) {
  return async (request: Request) => {
    try {
      checkOrigin(request);
      return Response.json(await handler(request));
    } catch (error) {
      if (error instanceof ApiError) return Response.json({ error: error.message, ...error.extra }, { status: error.status });
      if (error instanceof ModelUnavailableError) {
        return Response.json({ error: error.message, waking: true }, { status: 503 });
      }
      console.error(error);
      return Response.json({ error: 'Terjadi kesalahan di server. Coba lagi.' }, { status: 500 });
    }
  };
}

export function asChoice(value: unknown) {
  if (typeof value !== 'number' || ![1, 2, 3, 4].includes(value)) throw new ApiError(400, 'Pilih A, B, C, atau D.');
  return value as 1 | 2 | 3 | 4;
}

export function asInt(value: unknown, message: string) {
  if (typeof value !== 'number' || !Number.isInteger(value)) throw new ApiError(400, message);
  return value;
}
