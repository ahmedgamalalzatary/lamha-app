import { createHash, randomUUID } from 'node:crypto';
import { copyFile, mkdir, readdir, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Injectable } from '@nestjs/common';
import { ORPHAN_UPLOAD_HOURS, UPLOADS_DIR } from '@tawsela/shared';
import { UploadsService } from '../../uploads/uploads.service.js';

const ROOT = () => path.resolve(UPLOADS_DIR, 'imports');
/** JPEGs made at once: each takes one of Node's 4 worker threads, which sign-ins (password hashes) share. */
const JPEGS_AT_ONCE = 2;
const exists = (file: string) => stat(file).then(() => true, () => false);

/**
 * The photos a store file links to, kept per store under uploads/imports until the file is saved, each
 * named by its link: a try that fails (or an API that restarts) leaves them for the next one, which
 * downloads only what is missing. A saved file takes copies into the catalog and drops the rest.
 */
@Injectable()
export class StagedImages {
  private making = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(private readonly uploads: UploadsService) {}

  has(storeId: number, link: string): Promise<boolean> {
    return exists(this.file(storeId, link));
  }

  /** Turned into the JPEG the catalog keeps; written under another name first, so a cut write is never taken for a photo. */
  async put(storeId: number, link: string, image: Buffer): Promise<void> {
    const file = this.file(storeId, link);
    const jpeg = await this.toJpeg(image);
    await mkdir(path.dirname(file), { recursive: true });
    const part = `${file}.${randomUUID()}.part`;
    await writeFile(part, jpeg);
    await rename(part, file);
  }

  /** The photo copied into the catalog: its /uploads path. */
  async publish(storeId: number, link: string): Promise<string> {
    const name = `${randomUUID()}.jpg`;
    const dir = path.resolve(UPLOADS_DIR, 'catalog');
    await mkdir(dir, { recursive: true });
    await copyFile(this.file(storeId, link), path.join(dir, name));
    return `/uploads/catalog/${name}`;
  }

  async clear(storeId: number): Promise<void> {
    await rm(path.join(ROOT(), String(storeId)), { recursive: true, force: true });
  }

  private async toJpeg(image: Buffer): Promise<Buffer> {
    // A photo that ends hands its place straight to the next one waiting.
    if (this.making >= JPEGS_AT_ONCE) await new Promise<void>((resolve) => this.waiting.push(resolve));
    else this.making++;
    try {
      return await this.uploads.toJpeg(image);
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.making--;
    }
  }

  private file(storeId: number, link: string): string {
    return path.join(ROOT(), String(storeId), `${createHash('sha256').update(link).digest('hex')}.jpg`);
  }
}

/** Photos of a file that was never saved go a day after their download (the hourly sweep). */
export async function sweepStagedImages(now: number): Promise<void> {
  for (const store of await readdir(ROOT()).catch(() => [] as string[])) {
    const dir = path.join(ROOT(), store);
    for (const name of await readdir(dir).catch(() => [] as string[])) {
      const file = path.join(dir, name);
      const info = await stat(file).catch(() => null);
      if (info?.isFile() && info.mtimeMs < now - ORPHAN_UPLOAD_HOURS * 3600_000) await unlink(file).catch(() => undefined);
    }
  }
}
