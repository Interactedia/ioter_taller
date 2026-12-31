import { EquilibriumModule } from './equilibrium/equilibrium.module';
import { ResultsModule } from './results/results.module';
import { ForecastModule } from './forecast/forecast.module';
import { VatModule } from './vat/vat.module';
import { PayablesModule } from './payables/payables.module';
import { TreasuryAccountsModule } from './treasury-accounts/treasury-accounts.module';
import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthModule } from './auth/auth.module';
import { AuthGuard } from './common/auth.guard';
import { PermissionsGuard } from './common/permissions.guard';
import { RequestContextMiddleware } from './common/request-context.middleware';
import { CustomersModule } from './customers/customers.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { DocumentsModule } from './documents/documents.module';
import { ExpenseCategoriesModule } from './expense-categories/expense-categories.module';
import { ExpensesModule } from './expenses/expenses.module';
import { HealthModule } from './health/health.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProductionModule } from './production/production.module';
import { PaymentsModule } from './payments/payments.module';
import { ProjectsModule } from './projects/projects.module';
import { SuppliersModule } from './suppliers/suppliers.module';
import { UsersModule } from './users/users.module';
import { WorkersModule } from './workers/workers.module';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    UsersModule,
    CustomersModule,
    ProjectsModule,
    ProductionModule,
    PaymentsModule,
    SuppliersModule,
    WorkersModule,
    ExpenseCategoriesModule,
    ExpensesModule,
    DocumentsModule,
    DashboardModule,
    TreasuryAccountsModule,
    PayablesModule,
    VatModule,
    ForecastModule,
    ResultsModule,
    EquilibriumModule,
    HealthModule,
  ],
  providers: [
    // Orden: autenticacion antes que autorizacion; denegado por defecto.
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestContextMiddleware).forRoutes('*');
  }
}
