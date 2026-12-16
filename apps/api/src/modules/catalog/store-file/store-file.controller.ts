import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import type { StoreFileDiff, StoreFilePreview, StoreSnapshot } from '@tawsela/shared';
import { IsHexadecimal, IsObject, Length } from 'class-validator';
import { type AuthUser, CurrentUser } from '../../../common/decorators/current-user.decorator.js';
import { Permission } from '../../../common/decorators/permission.decorator.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { StoreFileService } from './store-file.service.js';

/** The file read in the browser (item 16); its fields are checked by the service, with the sheet and row of each problem. */
export class StoreFilePreviewDto {
  @ApiProperty({ description: 'The StoreSnapshot the dashboard read from the .xlsx/.csv' })
  @IsObject()
  snapshot: Record<string, unknown>;
}

export class StoreFileImportDto extends StoreFilePreviewDto {
  @ApiProperty({ description: "The preview's hash: the save goes ahead only for the store and file that were previewed" })
  @IsHexadecimal()
  @Length(64, 64)
  hash: string;
}

/** تحميل ورفع بيانات المتجر (item 16). */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/stores')
export class AdminStoreFileController {
  constructor(private readonly files: StoreFileService) {}

  @Get(':id/snapshot')
  @Permission('stores.export')
  @ApiOperation({ summary: "The store's whole data for the .xlsx/.csv file: settings, cuisines, categories, products and their choices" })
  snapshot(@Param('id', ParseIntPipe) id: number): Promise<StoreSnapshot> {
    return this.files.snapshot(id);
  }

  @Post(':id/import/preview')
  @HttpCode(200)
  @Permission('stores.import')
  @ApiOperation({ summary: 'What an uploaded file would add, change and delete, and its problems by sheet and row' })
  preview(@Param('id', ParseIntPipe) id: number, @Body() body: StoreFilePreviewDto): Promise<StoreFilePreview> {
    return this.files.preview(id, body.snapshot);
  }

  @Post(':id/import')
  @HttpCode(200)
  @Permission('stores.import')
  @ApiOperation({ summary: 'Replaces the store with the previewed file in one save (409 STORE_FILE_CHANGED, 422 STORE_FILE_INVALID)' })
  apply(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: StoreFileImportDto): Promise<{ diff: StoreFileDiff }> {
    return this.files.apply(me.id, id, body.snapshot, body.hash);
  }
}
