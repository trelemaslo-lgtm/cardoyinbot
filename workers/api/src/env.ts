export interface RateLimit {
  limit(opts: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  ENVIRONMENT: 'production' | 'development';
  ALLOWED_ORIGINS: string;
  INIT_DATA_MAX_AGE_S: string;
  SESSION_TTL_S: string;
  // secrets
  TELEGRAM_BOT_TOKEN: string;
  SESSION_SECRET: string;
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  // bindings (optional so local tests / misconfigured envs fail open to the in-memory limiter)
  RATE_LIMITER?: RateLimit;
  AUTH_RATE_LIMITER?: RateLimit;
  // Durable Objects (optional in unit tests)
  ROOMS?: DurableObjectNamespace;
  MATCHMAKER?: DurableObjectNamespace;
  BOT_USERNAME?: string;
  MINIAPP_SHORT_NAME?: string;
}

const REQUIRED_SECRETS = ['TELEGRAM_BOT_TOKEN', 'SESSION_SECRET', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'] as const;

/** Returns the names of missing/malformed configuration values (never their contents). */
export function configProblems(env: Env): string[] {
  const problems: string[] = REQUIRED_SECRETS.filter((k) => !env[k]);
  if (env.SESSION_SECRET && env.SESSION_SECRET.length < 32) problems.push('SESSION_SECRET (too short, need 32+ chars)');
  if (env.TELEGRAM_BOT_TOKEN && !/^\d+:[\w-]{30,}$/.test(env.TELEGRAM_BOT_TOKEN)) problems.push('TELEGRAM_BOT_TOKEN (bad format)');
  if (env.SUPABASE_URL && !/^https?:\/\/[^\s/]+\/?$/.test(env.SUPABASE_URL)) problems.push('SUPABASE_URL (must look like https://<project>.supabase.co)');
  if (env.SUPABASE_SERVICE_ROLE_KEY && /\s/.test(env.SUPABASE_SERVICE_ROLE_KEY)) problems.push('SUPABASE_SERVICE_ROLE_KEY (contains spaces)');
  return problems;
}
