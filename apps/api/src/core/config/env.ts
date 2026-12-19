import { plainToInstance, Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, Min, MinLength, validateSync } from 'class-validator';

const NODE_ENVS = ['development', 'test', 'production'] as const;

/**
 * Every env var the API reads, checked once at start-up (contract §5: one root .env).
 * Fixed product rules live in @tawsela/shared constants, not here.
 */
export class Env {
  @IsIn(NODE_ENVS)
  NODE_ENV: (typeof NODE_ENVS)[number] = 'development';

  @Transform(({ value }) => (value === undefined || value === '' ? 4000 : Number(value)))
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT = 4000;

  @IsString()
  @Matches(/^mysql:\/\//, { message: 'DATABASE_URL must be a mysql:// URL' })
  DATABASE_URL: string;

  /** Comma-separated browser origins. Empty means any origin outside production. */
  @Transform(({ value }) =>
    typeof value === 'string'
      ? value
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : (value ?? []),
  )
  @IsString({ each: true })
  CORS_ORIGINS: string[] = [];

  /**
   * Google sign-in (L8 #17): the OAuth client ids the app's ID tokens are issued to (Android, iOS,
   * web), comma-separated. Empty hides the button.
   */
  @Transform(({ value }) => (typeof value === 'string' ? value.split(',').map((s) => s.trim()).filter(Boolean) : (value ?? [])))
  @IsString({ each: true })
  GOOGLE_CLIENT_IDS: string[] = [];

  /** Sign in with Apple (L8 #17): the app's bundle id (and any service id), comma-separated. Empty hides it. */
  @Transform(({ value }) => (typeof value === 'string' ? value.split(',').map((s) => s.trim()).filter(Boolean) : (value ?? [])))
  @IsString({ each: true })
  APPLE_CLIENT_IDS: string[] = [];

  /** Signs access tokens and sign-up tickets. Long and random. */
  @IsString()
  @MinLength(32)
  JWT_ACCESS_SECRET: string;

  /**
   * Optional mail server for sign-in and password codes, e.g. Gmail (smtp.gmail.com, 465, the
   * address and a Google app password). Without SMTP_HOST the code is written to the log.
   */
  @IsOptional()
  @IsString()
  SMTP_HOST?: string;

  @Transform(({ value }) => (value === undefined || value === '' ? 465 : Number(value)))
  @IsInt()
  @Min(1)
  @Max(65535)
  SMTP_PORT = 465;

  @IsOptional()
  @IsString()
  SMTP_USER?: string;

  @IsOptional()
  @IsString()
  SMTP_PASS?: string;

  /** The sender shown, e.g. "Wassal <wassal@gmail.com>". Defaults to SMTP_USER. */
  @IsOptional()
  @IsString()
  MAIL_FROM?: string;

  /** Optional: Expo's access token, when push security is turned on in the Expo project. */
  @IsOptional()
  @IsString()
  EXPO_ACCESS_TOKEN?: string;

  /**
   * How many proxies (nginx) stand in front of the API. With 1, the client's address comes from
   * X-Forwarded-For, so rate limits count each customer, not the proxy. 0 (the default) trusts none.
   */
  @Transform(({ value }) => (value === undefined || value === '' ? 0 : Number(value)))
  @IsInt()
  @Min(0)
  @Max(10)
  TRUST_PROXY = 0;

  /**
   * MySQL connections the API keeps open. The e2e tests run with 1, so code that asks for a second
   * connection while a transaction holds the first hangs there instead of under load in production.
   */
  @Transform(({ value }) => (value === undefined || value === '' ? 10 : Number(value)))
  @IsInt()
  @Min(1)
  @Max(100)
  DB_POOL_SIZE = 10;

  /**
   * How long the catalog (home, store lists, store pages, search) is kept in memory, in seconds (load
   * test F2) [Owner, 2026-12-03: 30]. Admin and store edits show within this time. 0 in tests, which
   * read right after they write.
   */
  @Transform(({ value }) => (value === undefined || value === '' ? 30 : Number(value)))
  @IsInt()
  @Min(0)
  @Max(3600)
  CATALOG_CACHE_SECONDS = 30;

  /**
   * مساعد وصّل (item 1): any OpenAI-style chat completions provider. Off until AI_BASE_URL and
   * AI_MODEL are set. Wassal shares capella's Xiaomi MiMo account: https://api.xiaomimimo.com/v1,
   * mimo-v2.6-flash, AI_THINKING=disabled. The key is a secret: only in .env.production.
   */
  @IsOptional()
  @IsString()
  AI_BASE_URL?: string;

  @IsOptional()
  @IsString()
  AI_MODEL?: string;

  @IsOptional()
  @IsString()
  AI_API_KEY?: string;

  /** "enabled" or "disabled" for a thinking model; anything else sends nothing. */
  @IsOptional()
  @IsString()
  AI_THINKING?: string;

  /** One AI call's limit in ms (30 000 by default). */
  @IsOptional()
  @IsString()
  AI_TIMEOUT_MS?: string;

  /** Password for the seeded admin, partner and driver. Only the seed script reads it. */
  @IsOptional()
  @IsString()
  SEED_PASSWORD?: string;
}

/** Used by ConfigModule's `validate`. Throws one error that lists every bad variable. */
export function validateEnv(raw: Record<string, unknown>): Env {
  const env = plainToInstance(Env, raw, { exposeDefaultValues: true });
  // Tests read right after they write: no catalog cache unless one is asked for.
  if (env.NODE_ENV === 'test' && (raw.CATALOG_CACHE_SECONDS ?? '') === '') env.CATALOG_CACHE_SECONDS = 0;
  const errors = validateSync(env, { skipMissingProperties: false });
  const lines = errors.map((e) => `${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`);
  // Production sends real sign-up and reset codes: without a mail server they would never arrive.
  if (env.NODE_ENV === 'production') {
    for (const key of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'] as const) {
      if (!env[key]) lines.push(`${key}: required in production (codes are emailed)`);
    }
  }
  if (lines.length) {
    throw new Error(`Invalid environment:\n  ${lines.join('\n  ')}`);
  }
  return env;
}
