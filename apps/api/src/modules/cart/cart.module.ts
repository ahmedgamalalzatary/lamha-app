import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { CartController, CartPreviewController } from './cart.controller.js';
import { CartService } from './cart.service.js';

@Module({ imports: [CatalogModule], controllers: [CartController, CartPreviewController], providers: [CartService], exports: [CartService] })
export class CartModule {}
