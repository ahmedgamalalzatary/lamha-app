import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { type Env, validateEnv } from './core/config/env.js';
import { DbModule } from './core/db/db.module.js';
import { httpLogOptions, RuntimeMonitor } from './core/logging.js';
import { MailModule } from './core/mail/mailer.js';
import { PushModule } from './core/push/push.module.js';
import { AddressesModule } from './modules/addresses/addresses.module.js';
import { AdminsModule } from './modules/admins/admins.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CartModule } from './modules/cart/cart.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { FavoritesModule } from './modules/favorites/favorites.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { MaintenanceModule } from './modules/maintenance/maintenance.module.js';
import { DriversModule } from './modules/drivers/drivers.module.js';
import { OrdersModule } from './modules/orders/orders.module.js';
import { PartnersModule } from './modules/partners/partners.module.js';
import { SettingsModule } from './modules/settings/settings.module.js';
import { SupportModule } from './modules/support/support.module.js';
import { ChatModule } from './modules/chat/chat.module.js';
import { OrderChatModule } from './modules/order-chat/order-chat.module.js';
import { CrashReportsModule } from './modules/crash-reports/crash-reports.module.js';
import { AppVersionModule } from './modules/app-version/app-version.module.js';
import { ReportsModule } from './modules/reports/reports.module.js';
import { RegulationsModule } from './modules/regulations/regulations.module.js';
import { ExpensesModule } from './modules/expenses/expenses.module.js';
import { ActivityModule } from './modules/activity/activity.module.js';
import { UploadsModule } from './modules/uploads/uploads.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { WalletModule } from './modules/wallet/wallet.module.js';
import { PointsModule } from './modules/points/points.module.js';
import { InvitesModule } from './modules/invites/invites.module.js';
import { OffersModule } from './modules/offers/offers.module.js';
import { OutreachModule } from './modules/outreach/outreach.module.js';
import { JobsModule } from './modules/jobs/jobs.module.js';
import { AlertsModule } from './modules/alerts/alerts.module.js';
import { BotModule } from './modules/bot/bot.module.js';
import { GameModule } from './modules/game/game.module.js';
import { TrafficModule } from './modules/traffic/traffic.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // The single .env lives at the repo root (contract §5). Tests get their
      // variables from the root .env.test through vitest instead.
      envFilePath: '../../.env',
      ignoreEnvFile: process.env.NODE_ENV === 'test',
      validate: validateEnv,
    }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        // No header is logged: the token, cookies and the driver's spot (DRIVER_LOCATION_HEADER) are never kept.
        return { pinoHttp: httpLogOptions(config.get('NODE_ENV', { infer: true })) };
      },
    }),
    DbModule,
    MailModule,
    PushModule,
    JobsModule,
    // The busiest first: Express tries its routes one by one, in this order.
    CatalogModule,
    OrdersModule,
    CartModule,
    UsersModule,
    SupportModule,
    PartnersModule,
    DriversModule,
    AppVersionModule,
    ChatModule,
    NotificationsModule,
    HealthModule,
    AuthModule,
    AdminsModule,
    OffersModule,
    OutreachModule,
    AlertsModule,
    BotModule,
    GameModule,
    SettingsModule,
    OrderChatModule,
    WalletModule,
    PointsModule,
    InvitesModule,
    FavoritesModule,
    AddressesModule,
    UploadsModule,
    MaintenanceModule,
    AuditModule,
    CrashReportsModule,
    ReportsModule,
    RegulationsModule,
    ExpensesModule,
    ActivityModule,
    TrafficModule,
  ],
  providers: [RuntimeMonitor],
})
export class AppModule {}
