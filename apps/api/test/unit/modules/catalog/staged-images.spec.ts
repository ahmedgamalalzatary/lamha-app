import { rm } from 'node:fs/promises';
import path from 'node:path';
import { UPLOADS_DIR } from '@tawsela/shared';
import { StagedImages } from '../../../../src/modules/catalog/store-file/staged-images.js';
import type { UploadsService } from '../../../../src/modules/uploads/uploads.service.js';

const STORE = 987_655;

/** A big store file must not take every thread the live API shares (sign-ins hash passwords on them). */
describe('StagedImages', () => {
  afterEach(() => rm(path.resolve(UPLOADS_DIR, 'imports', String(STORE)), { recursive: true, force: true }));

  it('turns at most two photos into JPEG at once; one that is not a photo does not hold up the rest', async () => {
    let now = 0;
    let most = 0;
    const uploads = {
      toJpeg: async (image: Buffer) => {
        most = Math.max(most, ++now);
        await new Promise((r) => setTimeout(r, 5));
        now--;
        if (image.toString() === 'bad') throw new Error('not a photo');
        return image;
      },
    } as unknown as UploadsService;
    const staged = new StagedImages(uploads);
    const links = Array.from({ length: 8 }, (_, i) => `https://img.test/${i}.png`);
    const results = await Promise.allSettled(links.map((l, i) => staged.put(STORE, l, Buffer.from(i < 3 ? 'bad' : 'ok'))));
    expect(results.map((r) => r.status)).toEqual([...Array(3).fill('rejected'), ...Array(5).fill('fulfilled')]);
    expect(most).toBe(2);
    expect(await Promise.all(links.map((l) => staged.has(STORE, l)))).toEqual([false, false, false, true, true, true, true, true]);
  });
});
