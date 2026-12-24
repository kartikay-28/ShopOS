import { expireSession, sessionStore } from '@/features/session/sessionStore';
import type { ProblemDetail } from '@/types/api';
import { ApiError, NetworkError } from './errors';
import { ensureAwake, markContact } from './wake';

const BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');
const TIMEOUT_MS = 30_000;
const GATEWAY = new Set([502, 503, 504]);

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | null | undefined>;
  /** false for register, login, demo-login and public bills. */
  auth?: boolean;
  /** Safe to send again. Defaults to true for GET only. */
  idempotent?: boolean;
  signal?: AbortSignal;
}

function url(path: string, query: RequestOptions['query']): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
  }
  const qs = params.toString();
  return `${BASE}${path}${qs ? `?${qs}` : ''}`;
}

async function send(path: string, o: RequestOptions): Promise<Response> {
  const token = o.auth === false ? null : (sessionStore.getState().session?.token ?? null);
  const headers: Record<string, string> = {};
  if (o.body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(url(path, o.query), {
      method: o.method ?? 'GET',
      headers,
      body: o.body === undefined ? undefined : JSON.stringify(o.body),
      signal: o.signal ? AbortSignal.any([o.signal, timeout]) : timeout,
    });
  } catch (e) {
    if (o.signal?.aborted) throw e; // caller cancelled: not a network problem
    throw new NetworkError();
  }
  if (res.ok) {
    markContact();
    return res;
  }

  let problem: ProblemDetail | null = null;
  if (res.headers.get('Content-Type')?.includes('application/problem+json')) {
    problem = (await res.json().catch(() => null)) as ProblemDetail | null;
  }
  if (!problem?.code) {
    if (GATEWAY.has(res.status)) throw new NetworkError();
    problem = { status: res.status, code: 'INTERNAL_ERROR', detail: 'Unexpected server response' };
  }
  markContact();

  // Only UNAUTHENTICATED ends the session. INVALID_PIN and INVALID_CREDENTIALS are also 401.
  // The token comparison ignores late replies for a user we have already switched away from.
  if (problem.code === 'UNAUTHENTICATED' && token && sessionStore.getState().session?.token === token) {
    expireSession();
  }
  throw new ApiError(problem);
}

async function exchange(path: string, o: RequestOptions): Promise<Response> {
  const idempotent = o.idempotent ?? (o.method ?? 'GET') === 'GET';
  await ensureAwake(BASE);
  try {
    return await send(path, o);
  } catch (e) {
    if (!(e instanceof NetworkError)) throw e;
    await ensureAwake(BASE, true);
    if (!idempotent) throw e; // outcome unknown: the screen decides
    return send(path, o);
  }
}

export async function api<T>(path: string, o: RequestOptions = {}): Promise<T> {
  const res = await exchange(path, o);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Like api(), but keeps the status so 201 (created) and 200 (replay) can be told apart. */
export async function apiWithStatus<T>(path: string, o: RequestOptions): Promise<{ status: number; data: T }> {
  const res = await exchange(path, o);
  return { status: res.status, data: (await res.json()) as T };
}

export async function apiDownload(path: string, query: RequestOptions['query']): Promise<void> {
  const res = await exchange(path, { query });
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? 'export.csv';
  const href = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 1_000);
}
