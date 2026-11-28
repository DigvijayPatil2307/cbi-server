import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { resolve } from 'node:path';
import { PrismaModule } from './modules/prisma/prisma.module';
import { ProductsModule } from './modules/products/products.module';
import { PurchasesModule } from './modules/purchases/purchases.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { SalesModule } from './modules/sales/sales.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { ExpensesModule } from './modules/expenses/expenses.module';
import { ReportsModule } from './modules/reports/reports.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { AuthModule } from './modules/auth/auth.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        resolve(__dirname, '../../.env.local'),
        resolve(__dirname, '../../.env'),
        resolve(__dirname, '../.env'),
      ],
    }),
    PrismaModule,
    AuthModule,
    ProductsModule,
    PurchasesModule,
    InventoryModule,
    SalesModule,
    PaymentsModule,
    ExpensesModule,
    ReportsModule,
    DashboardModule,
  ],
})
export class AppModule {}
