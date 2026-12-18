import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppException } from '../common/errors';
import { ListResponseDto } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import { CreateSupplierDto, SupplierDto, UpdateSupplierDto } from './dto/supplier.dto';
import { SupplierQueryDto } from './dto/supplier-query.dto';

const SUPPLIER_SELECT = {
  id: true,
  name: true,
  contactName: true,
  email: true,
  phone: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.SupplierSelect;

@Injectable()
export class SuppliersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: SupplierQueryDto, page: number, limit: number): Promise<ListResponseDto<SupplierDto>> {
    const where: Prisma.SupplierWhereInput = {};
    if (query.q) {
      where.OR = [
        { name: { contains: query.q, mode: 'insensitive' } },
        { contactName: { contains: query.q, mode: 'insensitive' } },
        { email: { contains: query.q, mode: 'insensitive' } },
        { phone: { contains: query.q, mode: 'insensitive' } },
      ];
    }
    if (query.active !== undefined) {
      where.archivedAt = query.active ? null : { not: null };
    }

    const [total, items] = await Promise.all([
      this.prisma.supplier.count({ where }),
      this.prisma.supplier.findMany({
        where,
        select: SUPPLIER_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return { items, page, limit, total };
  }

  async get(id: string): Promise<SupplierDto> {
    const supplier = await this.prisma.supplier.findUnique({ where: { id }, select: SUPPLIER_SELECT });
    if (!supplier) {
      throw AppException.notFound('SUPPLIER_NOT_FOUND', 'Proveedor no encontrado');
    }
    return supplier;
  }

  async create(dto: CreateSupplierDto): Promise<SupplierDto> {
    return this.prisma.supplier.create({
      data: {
        name: dto.name.trim(),
        contactName: dto.contactName?.trim() || null,
        email: dto.email?.trim() || null,
        phone: dto.phone?.trim() || null,
      },
      select: SUPPLIER_SELECT,
    });
  }

  async update(id: string, dto: UpdateSupplierDto): Promise<SupplierDto> {
    const existing = await this.prisma.supplier.findUnique({ where: { id }, select: { id: true } });
    if (!existing) {
      throw AppException.notFound('SUPPLIER_NOT_FOUND', 'Proveedor no encontrado');
    }
    return this.prisma.supplier.update({
      where: { id },
      data: {
        ...(dto.name === undefined ? {} : { name: dto.name.trim() }),
        ...(dto.contactName === undefined ? {} : { contactName: dto.contactName.trim() || null }),
        ...(dto.email === undefined ? {} : { email: dto.email.trim() || null }),
        ...(dto.phone === undefined ? {} : { phone: dto.phone.trim() || null }),
      },
      select: SUPPLIER_SELECT,
    });
  }

  /**
   * Archivar en lugar de eliminar: el proveedor conserva sus gastos historicos
   * pero no admite nuevas asignaciones (ADR-03/04).
   */
  async archive(id: string): Promise<SupplierDto> {
    return this.prisma.$transaction(async (tx) => {
      const supplier = await tx.supplier.findUnique({
        where: { id },
        select: { id: true, archivedAt: true },
      });
      if (!supplier) {
        throw AppException.notFound('SUPPLIER_NOT_FOUND', 'Proveedor no encontrado');
      }
      if (supplier.archivedAt) {
        throw AppException.conflict('SUPPLIER_ALREADY_ARCHIVED', 'El proveedor ya esta archivado');
      }
      return tx.supplier.update({
        where: { id },
        data: { archivedAt: new Date() },
        select: SUPPLIER_SELECT,
      });
    });
  }
}
