import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(3000),
  DATABASE_URL: z.string().url(),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).default(14),
  /** A just-rotated refresh token is accepted again for this long (two tabs, lost responses). */
  REFRESH_REUSE_GRACE_SECONDS: z.coerce.number().int().min(0).max(300).default(30),
  WEB_ORIGINS: z
    .string()
    .default('http://localhost:5173')
    .transform((v) =>
      v
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
    ),
  WEB_URL: z.string().url().default('http://localhost:5173'),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().int().default(1025),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_FROM: z.string().default('StockWise <no-reply@stockwise.local>'),
  /** Throws on tenant-model queries without businessId (docs/01 §6, layer 3). Off in production. */
  TENANT_GUARD_RAIL: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  /**
   * Account lockout (docs/01 §8): after this many failed logins for one email within
   * LOGIN_LOCKOUT_MINUTES, further attempts are refused until the oldest failure ages out.
   * Applies to unknown emails too, so the lock never reveals which accounts exist. 0 = off.
   */
  LOGIN_LOCKOUT_ATTEMPTS: z.coerce.number().int().min(0).max(100).default(10),
  LOGIN_LOCKOUT_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  THROTTLE_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  /**
   * How many proxies in front of the API to trust for X-Forwarded-For (Express `trust proxy`).
   * Nginx on a VPS: 1. Netlify → Render: verify with SHOW_CLIENT_IP (docs/08-deploy-free-tier.md).
   * Too low and every user shares the proxy's IP for rate limits; too high and clients can spoof it.
   */
  TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(1),
  /** Adds the caller's IP as the API sees it to GET /health/live. Turn on only to check TRUST_PROXY. */
  SHOW_CLIENT_IP: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | undefined;

/** Validated environment. Fails fast at startup with a readable message. */
export function env(): Env {
  if (cached) return cached;
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  cached = parsed.data;
  return cached;
}

export function isProduction(): boolean {
  return env().NODE_ENV === 'production';
}

export function tenantGuardRailEnabled(): boolean {
  return env().TENANT_GUARD_RAIL ?? !isProduction();
}
