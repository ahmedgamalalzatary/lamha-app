import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { Controller, Get, NotFoundException, Param, Query, Res, StreamableFile } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { UPLOADS_DIR } from '@tawsela/shared';
import type { Response } from 'express';
import { Public } from '../../common/decorators/public.decorator.js';
import { linkValid } from './private-files.js';

/**
 * A private photo for whoever holds a signed link (store review S8 a). Without a valid, unexpired
 * link: 404, as for a file that does not exist. Kept private in caches until the link expires.
 */
@ApiTags('files')
@Public()
@Controller('files')
export class FilesController {
  @Get('requests/:name')
  @ApiOperation({ summary: 'A prescription, complaint or chat photo through its signed link (exp, sig); 404 otherwise' })
  async request(@Param('name') name: string, @Query('exp') exp: string, @Query('sig') sig: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const expiry = Number(exp);
    if (typeof sig !== 'string' || !linkValid(name, expiry, sig)) throw new NotFoundException();
    const file = path.resolve(UPLOADS_DIR, 'requests', name);
    if (!(await stat(file).catch(() => null))?.isFile()) throw new NotFoundException();
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', `private, max-age=${Math.max(0, expiry - Math.floor(Date.now() / 1000))}`);
    // The dashboard on admin.<domain> shows these photos.
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    return new StreamableFile(createReadStream(file));
  }
}
