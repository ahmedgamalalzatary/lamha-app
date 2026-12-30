import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { CATALOG, type StoreCopied, type StoreFilePreview, type StoreImportStatus, type StoreSnapshot } from '@tawsela/shared';
import { Transform, Type } from 'class-transformer';
import { IsHexadecimal, IsNotEmpty, IsObject, IsString, Length, MaxLength, ValidateNested } from 'class-validator';
import { StorePartnerDto } from '../dto/catalog.dto.js';
import { StoreCopyService } from './store-copy.service.js';
import { type AuthUser, CurrentUser } from '../../../common/decorators/current-user.decorator.js';
import { Permission } from '../../../common/decorators/permission.decorator.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { StoreFileService } from './store-file.service.js';
import { StoreImportService } from './store-import.service.js';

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

/** POST …/copy (item 17): the new store's name and its first partner account (the password is generated). */
export class StoreCopyDto {
  @ApiProperty({ maxLength: CATALOG.nameMaxLength, example: 'شاورما الساقية - المعادي' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(CATALOG.nameMaxLength)
  name: string;

  @ApiProperty({ type: StorePartnerDto })
  @ValidateNested()
  @Type(() => StorePartnerDto)
  partner: StorePartnerDto;
}

/** تحميل ورفع بيانات المتجر (item 16), نسخ الشريك (item 17). */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/stores')
export class AdminStoreFileController {
  constructor(
    private readonly files: StoreFileService,
    private readonly imports: StoreImportService,
    private readonly copies: StoreCopyService,
  ) {}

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

  @Get(':id/import')
  @Permission('stores.import')
  @ApiOperation({ summary: "The store's last upload: its photos so far, saved (with the links left out) or why it failed" })
  importStatus(@Param('id', ParseIntPipe) id: number): StoreImportStatus {
    return this.imports.status(id);
  }

  @Post(':id/import')
  @HttpCode(202)
  @Permission('stores.import')
  @ApiOperation({ summary: 'Starts replacing the store with the previewed file, in one save; GET follows it (409 STORE_FILE_CHANGED or STORE_IMPORT_RUNNING, 422 STORE_FILE_INVALID)' })
  apply(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: StoreFileImportDto): Promise<StoreImportStatus> {
    return this.imports.start(me.id, id, body.snapshot, body.hash);
  }

  @Post(':id/copy')
  @Permission('stores.copy')
  @ApiOperation({ summary: 'A new hidden store with everything of this one (not its history) and a new partner account; codes copied switched off' })
  copy(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: StoreCopyDto): Promise<StoreCopied> {
    return this.copies.copy(me.id, id, body);
  }
}
