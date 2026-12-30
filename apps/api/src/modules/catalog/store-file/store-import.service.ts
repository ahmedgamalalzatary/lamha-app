import { HttpException, HttpStatus, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import type { ApiErrorCode, StoreFileProblem, StoreImportStatus } from '@tawsela/shared';
import { ApiException } from '../../../common/api-exception.js';
import { StoreFileService } from './store-file.service.js';

const NONE: StoreImportStatus = { state: 'none', photosDone: 0, photosTotal: 0, diff: null, skipped: [], code: null, problems: [] };
const running = (s: StoreImportStatus | undefined) => s?.state === 'photos' || s?.state === 'saving';

/**
 * A store file's save, run after the answer: a market's thousands of photo links take longer than
 * nginx waits for one request (600 s). One at a time per store; the dashboard asks for its status.
 * Kept in memory: a restart ends it with nothing saved, and its photos stay for the next try
 * (StagedImages).
 */
@Injectable()
export class StoreImportService implements OnModuleDestroy {
  private readonly log = new Logger(StoreImportService.name);
  private readonly imports = new Map<number, StoreImportStatus>();
  private stopping = false;

  constructor(private readonly files: StoreFileService) {}

  onModuleDestroy(): void {
    this.stopping = true;
  }

  status(storeId: number): StoreImportStatus {
    return this.imports.get(storeId) ?? NONE;
  }

  /** Checks the file (409 and 422 are answered here), then saves it in the background. */
  async start(adminId: number, storeId: number, body: unknown, hash: string): Promise<StoreImportStatus> {
    if (running(this.imports.get(storeId))) {
      throw new ApiException(HttpStatus.CONFLICT, 'STORE_IMPORT_RUNNING', 'A file is already being saved to this store');
    }
    // Taken before the first wait, so two requests together cannot both start.
    this.set(storeId, { ...NONE, state: 'photos' });
    try {
      const file = await this.files.prepare(storeId, body, hash);
      const started = this.set(storeId, { ...NONE, state: 'photos', photosTotal: file.links.size });
      void this.run(adminId, storeId, file);
      return started;
    } catch (err) {
      this.imports.delete(storeId);
      throw err;
    }
  }

  private async run(adminId: number, storeId: number, file: Awaited<ReturnType<StoreFileService['prepare']>>): Promise<void> {
    const update = (patch: Partial<StoreImportStatus>) => {
      if (this.stopping) throw new Error('The API is stopping');
      this.set(storeId, { ...this.status(storeId), ...patch });
    };
    try {
      const skipped = await this.files.apply(adminId, storeId, file, {
        photo: (photosDone) => update({ photosDone }),
        saving: () => update({ state: 'saving' }),
      });
      this.set(storeId, { ...this.status(storeId), state: 'saved', diff: file.diff, skipped });
    } catch (err) {
      const answer = err instanceof HttpException ? (err.getResponse() as { code?: ApiErrorCode; problems?: StoreFileProblem[] }) : {};
      if (!answer.code) this.log.error(`The file of store ${storeId} was not saved`, err instanceof Error ? err.stack : String(err));
      this.set(storeId, { ...this.status(storeId), state: 'failed', code: answer.code ?? null, problems: answer.problems ?? [] });
    }
  }

  private set(storeId: number, status: StoreImportStatus): StoreImportStatus {
    this.imports.set(storeId, status);
    return status;
  }
}
