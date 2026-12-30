import { Module } from '@nestjs/common';
import { AddressesModule } from '../addresses/addresses.module.js';
import { UploadsModule } from '../uploads/uploads.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { UsersModule } from '../users/users.module.js';
import { AdminCatalogController } from './admin-catalog.controller.js';
import { AdminCatalogService } from './admin-catalog.service.js';
import { InvitesModule } from '../invites/invites.module.js';
import { OffersModule } from '../offers/offers.module.js';
import { PopupsModule } from '../popups/popups.module.js';
import { CatalogController } from './catalog.controller.js';
import { CatalogRepository } from './catalog.repository.js';
import { CatalogService } from './catalog.service.js';
import { SearchLogBuffer } from './search-log.js';
import { HomeLayoutService } from './home-layout.service.js';
import { AdminCommissionController, CommissionService } from './commission.controller.js';
import { AdminStoreFileController } from './store-file/store-file.controller.js';
import { StagedImages } from './store-file/staged-images.js';
import { StoreFileService } from './store-file/store-file.service.js';
import { StoreImportService } from './store-file/store-import.service.js';
import { StoreDeliverySwitch } from './store-delivery.js';
import { ImageFetcher } from './store-file/image-fetcher.js';
import { StoreCopyService } from './store-file/store-copy.service.js';

@Module({
  imports: [UsersModule, AddressesModule, SettingsModule, InvitesModule, OffersModule, PopupsModule, UploadsModule],
  controllers: [CatalogController, AdminCatalogController, AdminCommissionController, AdminStoreFileController],
  providers: [CatalogRepository, CatalogService, AdminCatalogService, HomeLayoutService, CommissionService, SearchLogBuffer, StoreFileService, StoreImportService, StagedImages, ImageFetcher, StoreCopyService, StoreDeliverySwitch],
  exports: [CatalogRepository, CatalogService, AdminCatalogService, StoreDeliverySwitch],
})
export class CatalogModule {}
