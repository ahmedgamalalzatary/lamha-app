import { hostname } from 'node:os';
import { plainToInstance, Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, Min, validateSync } from 'class-validator';

const NODE_ENVS = ['development', 'test', 'production'] as const;
const number = (fallback: number) => ({ value }: { value: unknown }) => (value === undefined || value === '' ? fallback : Number(value));

/**
 * Every env var the worker reads, checked once at start-up. It reads the same root .env as the API
 * and ignores the keys it has no use for (SMTP, JWT, PORT); unknown keys are ignored.
 */
export class WorkerEnv {
  @IsIn(NODE_ENVS)
  NODE_ENV: (typeof NODE_ENVS)[number] = 'development';

  @IsString()
  @Matches(/^mysql:\/\//, { message: 'DATABASE_URL must be a mysql:// URL' })
  DATABASE_URL: string;

  /** MySQL connections the worker keeps open; its own pool, separate from the API's. */
  @Transform(number(4))
  @IsInt()
  @Min(1)
  @Max(100)
  DB_POOL_SIZE = 4;

  /** Expo's access token, when push security is turned on in the Expo project. */
  @IsOptional()
  @IsString()
  EXPO_ACCESS_TOKEN?: string;

  /** Names the rows this worker leases; defaults to the machine's name. */
  @IsString()
  WORKER_ID: string = hostname();

  /** Jobs processed at once; several workers can also run different jobs side by side. */
  @Transform(number(1))
  @IsInt()
  @Min(1)
  @Max(8)
  WORKER_CONCURRENCY = 1;

  @Transform(number(2000))
  @IsInt()
  @Min(1)
  @Max(60_000)
  WORKER_POLL_MS = 2000;

  /**
   * How long a claimed job stays this worker's without a chunk completing. 180 s covers a chunk's
   * worst case: 1,000 pushes with Expo's 10 s request timeout each (~102 s).
   */
  @Transform(number(180))
  @IsInt()
  @Min(5)
  @Max(600)
  WORKER_LEASE_SECONDS = 180;

  @Transform(number(500))
  @IsInt()
  @Min(0)
  @Max(60_000)
  WORKER_CHUNK_PAUSE_MS = 500;

  /** The file each loop turn touches; the container's health check reads its age. */
  @IsString()
  WORKER_HEARTBEAT_FILE = '/tmp/worker-heartbeat';
}

/** Used by ConfigModule's `validate`. Throws one error that lists every bad variable. */
export function validateWorkerEnv(raw: Record<string, unknown>): WorkerEnv {
  const env = plainToInstance(WorkerEnv, raw, { exposeDefaultValues: true });
  const errors = validateSync(env, { skipMissingProperties: false });
  const lines = errors.map((e) => `${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`);
  if (lines.length) throw new Error(`Invalid environment:\n  ${lines.join('\n  ')}`);
  return env;
}
