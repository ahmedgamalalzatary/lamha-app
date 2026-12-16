import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { StoreSnapshot } from '@tawsela/shared';
import { Permission } from '../../../common/decorators/permission.decorator.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { StoreFileService } from './store-file.service.js';

/** تحميل بيانات المتجر (item 16). */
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
}
