import { ApiProperty } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';

/** Estados financieros derivados; nunca persistidos (ADR-05/07). */
export type FinancialStatus = 'UNPAID' | 'PARTIAL' | 'PAID';

/**
 * Deriva el estado financiero del total contratado y lo cobrado vigente (ADR-07).
 * Saldo cero (incluido total cero) es PAID; saldo positivo sin cobros es UNPAID;
 * saldo positivo con cobros es PARTIAL. No existe OVERPAID.
 */
export function financialStatusOf(total: Prisma.Decimal, collected: Prisma.Decimal): FinancialStatus {
  if (collected.comparedTo(total) >= 0) {
    return 'PAID';
  }
  return collected.isZero() ? 'UNPAID' : 'PARTIAL';
}
