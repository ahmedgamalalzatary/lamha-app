import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module.js';
import { AdminAlertsController } from './alerts.controller.js';
import { OrderAlertsWatcher } from './order-alerts.watcher.js';

/**
 * The admin bell's page, settings and order watcher (A2). AdminAlertsService itself lives in
 * OrdersModule (it needs the live socket, and orders raise alerts), which exports it.
 */
@Module({ imports: [OrdersModule], controllers: [AdminAlertsController], providers: [OrderAlertsWatcher] })
export class AlertsModule {}
