import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppException } from '../common/errors';
import { ListResponseDto } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateExpenseCategoryDto,
  ExpenseCategoryDto,
  UpdateExpenseCategoryDto,
} from './dto/expense-category.dto';
import { ExpenseCategoryQueryDto } from './dto/expense-category-query.dto';

const CATEGORY_SELECT = {
  id: true,
  name: true,
  active: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ExpenseCategorySelect;

@Injectable()
export class ExpenseCategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    query: ExpenseCategoryQueryDto,
    page: number,
    limit: number,
  ): Promise<ListResponseDto<ExpenseCategoryDto>> {
    const where: Prisma.ExpenseCategoryWhereInput = {};
    if (query.q) {
      where.name = { contains: query.q, mode: 'insensitive' };
    }
    if (query.active !== undefined) {
      where.active = query.active;
    }

    const [total, items] = await Promise.all([
      this.prisma.expenseCategory.count({ where }),
      this.prisma.expenseCategory.findMany({
        where,
        select: CATEGORY_SELECT,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return { items, page, limit, total };
  }

  async get(id: string): Promise<ExpenseCategoryDto> {
    const category = await this.prisma.expenseCategory.findUnique({ where: { id }, select: CATEGORY_SELECT });
    if (!category) {
      throw AppException.notFound('EXPENSE_CATEGORY_NOT_FOUND', 'Categoria de gasto no encontrada');
    }
    return category;
  }

  async create(dto: CreateExpenseCategoryDto): Promise<ExpenseCategoryDto> {
    const name = dto.name.trim();
    const existing = await this.prisma.expenseCategory.findUnique({ where: { name } });
    if (existing) {
      throw AppException.conflict('EXPENSE_CATEGORY_NAME_TAKEN', 'Ya existe una categoria con ese nombre');
    }
    return this.prisma.expenseCategory.create({ data: { name }, select: CATEGORY_SELECT });
  }

  async update(id: string, dto: UpdateExpenseCategoryDto): Promise<ExpenseCategoryDto> {
    const existing = await this.prisma.expenseCategory.findUnique({ where: { id }, select: { id: true } });
    if (!existing) {
      throw AppException.notFound('EXPENSE_CATEGORY_NOT_FOUND', 'Categoria de gasto no encontrada');
    }
    const name = dto.name.trim();
    const clash = await this.prisma.expenseCategory.findFirst({ where: { name, NOT: { id } }, select: { id: true } });
    if (clash) {
      throw AppException.conflict('EXPENSE_CATEGORY_NAME_TAKEN', 'Ya existe una categoria con ese nombre');
    }
    return this.prisma.expenseCategory.update({ where: { id }, data: { name }, select: CATEGORY_SELECT });
  }

  /** Archivar = desactivar; conserva los gastos historicos (ADR-04). */
  async archive(id: string): Promise<ExpenseCategoryDto> {
    return this.prisma.$transaction(async (tx) => {
      const category = await tx.expenseCategory.findUnique({ where: { id }, select: { id: true, active: true } });
      if (!category) {
        throw AppException.notFound('EXPENSE_CATEGORY_NOT_FOUND', 'Categoria de gasto no encontrada');
      }
      if (!category.active) {
        throw AppException.conflict('EXPENSE_CATEGORY_ALREADY_ARCHIVED', 'La categoria ya esta archivada');
      }
      return tx.expenseCategory.update({ where: { id }, data: { active: false }, select: CATEGORY_SELECT });
    });
  }
}
