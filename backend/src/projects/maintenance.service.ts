import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { MaintenanceContract, Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { AppException } from '../common/errors';
import { DEFAULT_LIMIT, DEFAULT_PAGE, PaginationQueryDto } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import { CreateMaintenanceDto, MaintenanceQuery, MaintenanceView } from './maintenance.dto';
import { ProjectsService } from './projects.service';

type Tx = Prisma.TransactionClient;
const day = (d: Date) => d.toISOString().slice(0, 10);
const today = () => new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(new Date()));

function following(r: MaintenanceContract) {
  const year = r.nextOn.getUTCFullYear();
  const month = r.nextOn.getUTCMonth() + r.intervalMonths;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(last, r.startsOn.getUTCDate())));
}

function present(r: MaintenanceContract): MaintenanceView {
  return {
    id: r.id, customerId: r.customerId, name: r.name, description: r.description,
    startsOn: day(r.startsOn), nextOn: r.stoppedAt ? null : day(r.nextOn),
    intervalMonths: r.intervalMonths, saleAmount: r.saleAmount.toFixed(2), saleTax: r.saleTax.toFixed(2),
    createdAt: r.createdAt, createdBy: r.createdBy,
    stoppedAt: r.stoppedAt, stoppedBy: r.stoppedBy, stopReason: r.stopReason,
  };
}

@Injectable()
export class MaintenanceService implements OnApplicationBootstrap, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private busy = false;
  private readonly log = new Logger(MaintenanceService.name);
  constructor(private readonly db: PrismaService, private readonly projects: ProjectsService) {}

  onApplicationBootstrap() {
    void this.scan();
    this.timer = setInterval(() => void this.scan(), 60_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  private async lock(tx: Tx, id: string) {
    await tx.$queryRaw`SELECT id FROM maintenance_contracts WHERE id=${id}::uuid FOR UPDATE`;
    const row = await tx.maintenanceContract.findUnique({ where: { id } });
    if (!row) throw AppException.notFound('MAINTENANCE_NOT_FOUND', 'Contrato no encontrado.');
    return row;
  }

  private async assertCustomer(tx: Tx, id: string) {
    const customers = await tx.$queryRaw<{ archivedAt: Date | null }[]>`
      SELECT archived_at AS "archivedAt" FROM customers WHERE id=${id}::uuid FOR UPDATE
    `;
    if (!customers.length) throw AppException.notFound('CUSTOMER_NOT_FOUND', 'Cliente no encontrado.');
    if (customers[0].archivedAt) throw AppException.conflict('CUSTOMER_ARCHIVED', 'El cliente está archivado.');
  }

  private async generate(tx: Tx, row: MaintenanceContract) {
    // Project, status event, period and schedule advance are committed together.
    await this.assertCustomer(tx, row.customerId);
    const scheduledOn = day(row.nextOn);
    const project = await this.projects.create({
      customerId: row.customerId, name: row.name + ' · ' + scheduledOn,
      description: row.description ?? undefined, startDate: scheduledOn,
      saleAmount: row.saleAmount.toFixed(2), saleTax: row.saleTax.toFixed(2),
    }, row.createdBy, tx);
    await tx.maintenancePeriod.create({
      data: { contractId: row.id, scheduledOn: row.nextOn, projectId: project.id },
    });
    return tx.maintenanceContract.update({ where: { id: row.id }, data: { nextOn: following(row) } });
  }

  private async scan() {
    if (this.busy) return;
    this.busy = true;
    try {
      const cutoff = today();
      let after: string | undefined;
      for (;;) {
        const rows: { id: string }[] = await this.db.maintenanceContract.findMany({
          where: { stoppedAt: null, nextOn: { lte: cutoff }, id: after ? { gt: after } : undefined },
          orderBy: { id: 'asc' }, take: 100, select: { id: true },
        });
        if (!rows.length) break;
        for (const { id } of rows) {
          try {
            for (let n = 0; n < 24; n++) {
              const more = await this.db.$transaction(async tx => {
                const row = await this.lock(tx, id);
                if (row.stoppedAt || row.nextOn > cutoff) return false;
                return (await this.generate(tx, row)).nextOn <= cutoff;
              });
              if (!more) break;
            }
          } catch {
            this.log.error('No se pudo generar el periodo de mantenimiento ' + id);
          }
        }
        after = rows[rows.length - 1].id;
      }
    } catch {
      this.log.error('No se pudo revisar el calendario de mantenimiento.');
    } finally {
      this.busy = false;
    }
  }

  async create(input: CreateMaintenanceDto, createdBy: string) {
    const { customerId, clientRequestId, intervalMonths } = input;
    const name = input.name.trim();
    const description = input.description?.trim() || null;
    const startsOn = new Date(input.startsOn);
    const saleAmount = new Prisma.Decimal(input.saleAmount);
    const saleTax = new Prisma.Decimal(input.saleTax);
    if (saleAmount.plus(saleTax).gte('1000000000000'))
      throw AppException.badRequest('MAINTENANCE_AMOUNT', 'Importe total fuera de rango.');
    const requestHash = createHash('sha256').update(JSON.stringify([
      1, createdBy, customerId, name, description, day(startsOn), intervalMonths,
      saleAmount.toFixed(2), saleTax.toFixed(2),
    ])).digest('hex');
    const replay = async () => {
      const row = await this.db.maintenanceContract.findUnique({ where: { clientRequestId } });
      if (!row) return null;
      if (row.requestHash !== requestHash)
        throw AppException.conflict('IDEMPOTENCY_KEY_CONFLICT', 'Solicitud diferente.');
      return present(row);
    };
    const previous = await replay();
    if (previous) return previous;
    if (!name || startsOn < today())
      throw AppException.badRequest('MAINTENANCE_DATE', 'La primera fecha debe ser hoy o posterior.');
    try {
      return await this.db.$transaction(async tx => {
        await this.assertCustomer(tx, customerId);
        let row = await tx.maintenanceContract.create({ data: {
          customerId, clientRequestId, requestHash, name, description, startsOn,
          nextOn: startsOn, intervalMonths, saleAmount, saleTax, createdBy,
        } });
        if (row.nextOn <= today()) row = await this.generate(tx, row);
        return present(row);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const match = await replay();
        if (match) return match;
      }
      throw error;
    }
  }

  async stop(id: string, stopReason: string, stoppedBy: string) {
    return this.db.$transaction(async tx => {
      const row = await this.lock(tx, id);
      if (row.stoppedAt) throw AppException.conflict('MAINTENANCE_STOPPED', 'Contrato ya detenido.');
      return present(await tx.maintenanceContract.update({
        where: { id }, data: { stoppedAt: new Date(), stoppedBy, stopReason },
      }));
    });
  }

  async list({ page = DEFAULT_PAGE, limit = DEFAULT_LIMIT, customerId }: MaintenanceQuery) {
    const where = { customerId };
    const [rows, total] = await this.db.$transaction([
      this.db.maintenanceContract.findMany({ where, skip: (page - 1) * limit, take: limit,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }] }),
      this.db.maintenanceContract.count({ where }),
    ], { isolationLevel: 'RepeatableRead' });
    return { items: rows.map(present), page, limit, total };
  }

  async periods(id: string, { page = DEFAULT_PAGE, limit = DEFAULT_LIMIT }: PaginationQueryDto) {
    const where = { contractId: id };
    const [contract, rows, total] = await this.db.$transaction([
      this.db.maintenanceContract.findUnique({ where: { id }, select: { id: true } }),
      this.db.maintenancePeriod.findMany({ where, skip: (page - 1) * limit, take: limit,
        orderBy: [{ scheduledOn: 'desc' }, { id: 'asc' }],
        include: { project: { select: { folio: true, status: true } } } }),
      this.db.maintenancePeriod.count({ where }),
    ], { isolationLevel: 'RepeatableRead' });
    if (!contract) throw AppException.notFound('MAINTENANCE_NOT_FOUND', 'Contrato no encontrado.');
    return { items: rows.map(({ project, scheduledOn, ...fields }) => ({
      ...fields, scheduledOn: day(scheduledOn), folio: project.folio.toString(), status: project.status,
    })), page, limit, total };
  }
}
