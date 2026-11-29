import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { UsersModule } from '../users/users.module.js';
import { PartnerReviewsController } from './partner-reviews.controller.js';
import { AdminSupportController, StoreReviewsController, SupportController } from './support.controller.js';
import { SupportService } from './support.service.js';

// Users and catalog: the partner store guard on آراء العملاء (L10 #23) reads the partner and their store.
@Module({ imports: [UsersModule, CatalogModule], controllers: [SupportController, StoreReviewsController, AdminSupportController, PartnerReviewsController], providers: [SupportService] })
export class SupportModule {}
