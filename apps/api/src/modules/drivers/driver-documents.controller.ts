import { Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CATALOG, type DriverDocument } from '@tawsela/shared';
import { ApiException } from '../../common/api-exception.js';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Permission } from '../../common/decorators/permission.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { AuditService } from '../audit/audit.service.js';
import { documentKind, DriverDocumentsService } from './driver-documents.service.js';

/** المندوبين › المستندات (item 14): the ID card's and the licence's two sides, private, admins only. */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/drivers')
export class AdminDriverDocumentsController {
  constructor(
    private readonly documents: DriverDocumentsService,
    private readonly audit: AuditService,
  ) {}

  @Get(':id/documents')
  @Permission('drivers.documents.read')
  @ApiOperation({ summary: 'The documents uploaded so far, each as a signed link that opens for a short while' })
  list(@Param('id', ParseIntPipe) id: number): Promise<DriverDocument[]> {
    return this.documents.list(id);
  }

  @Put(':id/documents/:kind')
  @Permission('drivers.documents.manage')
  @ApiOperation({ summary: 'Uploads or replaces one document (id_front, id_back, licence_front, licence_back) from the image field' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { image: { type: 'string', format: 'binary' } } } })
  @UseInterceptors(
    FileInterceptor('image', {
      limits: { fileSize: CATALOG.uploadMaxBytes, files: 1 },
      fileFilter: (_req, file, done) => done(null, /^image\/(jpeg|png|webp)$/.test(file.mimetype)),
    }),
  )
  async put(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Param('kind') kind: string, @UploadedFile() file?: { buffer: Buffer }): Promise<DriverDocument> {
    const which = documentKind(kind);
    if (!file) throw new ApiException(HttpStatus.BAD_REQUEST, 'IMAGE_INVALID', 'Add a photo (JPEG, PNG or WebP) in the image field');
    const saved = await this.documents.put(me.id, id, which, file.buffer);
    await this.audit.recordAccount(me.id, 'driver.document.upload', id, { kind: which });
    return saved;
  }

  @Delete(':id/documents/:kind')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permission('drivers.documents.manage')
  async remove(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Param('kind') kind: string): Promise<void> {
    const which = documentKind(kind);
    await this.documents.remove(id, which);
    await this.audit.recordAccount(me.id, 'driver.document.delete', id, { kind: which });
  }
}
