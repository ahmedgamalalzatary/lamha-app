import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module.js';
import { AdminCustomersController, WalletController } from './wallet.controller.js';
import { WalletService } from './wallet.service.js';

@Module({ imports: [UsersModule], controllers: [WalletController, AdminCustomersController], providers: [WalletService], exports: [WalletService] })
export class WalletModule {}
