import type { Env } from './env';

export class DbError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

/**
 * Minimal PostgREST RPC client. Only the Worker holds the service-role key; it is never sent to clients.
 * One RPC per request keeps us well inside Supabase free-tier limits.
 */
export async function rpc<T>(env: Env, fn: string, args: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(args),
  });
  if (!res.ok) {
    let code: string | undefined;
    let message = `rpc ${fn} failed`;
    try {
      const body = (await res.json()) as { code?: string; message?: string };
      code = body.code;
      if (body.message) message = `${message}: ${body.message}`;
    } catch {
      /* non-JSON error */
    }
    throw new DbError(message, res.status, code);
  }
  return (await res.json()) as T;
}
