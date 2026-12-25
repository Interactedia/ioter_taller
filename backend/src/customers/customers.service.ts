import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AppException } from '../common/errors';
import { ListResponseDto } from '../common/pagination';
import { CreateCustomerDto, CustomerDto, CustomerProjectCountsDto, UpdateCustomerDto } from './dto/customer.dto';
import { CustomerQueryDto } from './dto/customer-query.dto';

const CUSTOMER_SELECT = {
  id: true,
  name: true,
  email: true,
  phone: true,
  address: true,
  notes: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.CustomerSelect;

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: CustomerQueryDto, page: number, limit: number): Promise<ListResponseDto<CustomerDto>> {
    const where: Prisma.CustomerWhereInput = {};
    if (query.q) {
      where.OR = [
        { name: { contains: query.q, mode: 'insensitive' } },
        { email: { contains: query.q, mode: 'insensitive' } },
        { phone: { contains: query.q, mode: 'insensitive' } },
      ];
    }
    if (query.active !== undefined) {
      where.archivedAt = query.active ? null : { not: null };
    }

    const [total, items] = await Promise.all([
      this.prisma.customer.count({ where }),
      this.prisma.customer.findMany({
        where,
        select: CUSTOMER_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return { items, page, limit, total };
  }

  /** Conteos de proyectos por cliente, en una sola agregacion (sin N+1). */
  async projectCounts(): Promise<CustomerProjectCountsDto[]> {
    const rows = await this.prisma.$queryRaw<
      { customer_id: string; total: bigint; active: bigint; delivered: bigint }[]
    >`
      SELECT customer_id::text,
             COUNT(*)::bigint AS total,
             COUNT(*) FILTER (WHERE status IN ('ACTIVE', 'ON_HOLD'))::bigint AS active,
             COUNT(*) FILTER (WHERE status IN ('DELIVERED', 'CLOSED'))::bigint AS delivered
      FROM projects
      GROUP BY customer_id
    `;
    return rows.map((row) => ({
      customerId: row.customer_id,
      totalProjects: Number(row.total),
      activeProjects: Number(row.active),
      deliveredProjects: Number(row.delivered),
    }));
  }

  async get(id: string): Promise<CustomerDto> {
    const customer = await this.prisma.customer.findUnique({ where: { id }, select: CUSTOMER_SELECT });
    if (!customer) {
      throw AppException.notFound('CUSTOMER_NOT_FOUND', 'Cliente no encontrado');
    }
    return customer;
  }

  async create(dto: CreateCustomerDto): Promise<CustomerDto> {
    return this.prisma.customer.create({ data: { ...dto }, select: CUSTOMER_SELECT });
  }

  async update(id: string, dto: UpdateCustomerDto): Promise<CustomerDto> {
    const existing = await this.prisma.customer.findUnique({ where: { id }, select: { id: true } });
    if (!existing) {
      throw AppException.notFound('CUSTOMER_NOT_FOUND', 'Cliente no encontrado');
    }
    return this.prisma.customer.update({ where: { id }, data: { ...dto }, select: CUSTOMER_SELECT });
  }

  /** Archivar en lugar de eliminar: los clientes con historial nunca se borran (ADR-03/04). */
  async archive(id: string): Promise<CustomerDto> {
    return this.prisma.$transaction(async (tx) => {
      const customer = await tx.customer.findUnique({
        where: { id },
        select: { id: true, archivedAt: true },
      });
      if (!customer) {
        throw AppException.notFound('CUSTOMER_NOT_FOUND', 'Cliente no encontrado');
      }
      if (customer.archivedAt) {
        throw AppException.conflict('CUSTOMER_ALREADY_ARCHIVED', 'El cliente ya esta archivado');
      }
      return tx.customer.update({
        where: { id },
        data: { archivedAt: new Date() },
        select: CUSTOMER_SELECT,
      });
    });
  }
}
