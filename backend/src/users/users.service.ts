import { Injectable } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service';
import { AppException } from '../common/errors';
import { ListResponseDto } from '../common/pagination';
import { normalizeEmail } from '../auth/auth.service';
import { CreateUserDto, ResetPasswordDto, UpdateUserDto, UserDto } from './dto/user.dto';
import { UserQueryDto } from './dto/user-query.dto';

const USER_SELECT = { id: true, email: true, name: true, role: true, active: true } as const;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    query: UserQueryDto,
    page: number,
    limit: number,
  ): Promise<ListResponseDto<UserDto>> {
    const where: Prisma.UserWhereInput = {};
    if (query.q) {
      where.OR = [
        { email: { contains: query.q, mode: 'insensitive' } },
        { name: { contains: query.q, mode: 'insensitive' } },
      ];
    }
    if (query.active !== undefined) {
      where.active = query.active;
    }

    const [total, items] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        select: USER_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return { items, page, limit, total };
  }

  async get(id: string): Promise<UserDto> {
    const user = await this.prisma.user.findUnique({ where: { id }, select: USER_SELECT });
    if (!user) {
      throw AppException.notFound('USER_NOT_FOUND', 'Usuario no encontrado');
    }
    return user;
  }

  async create(dto: CreateUserDto): Promise<UserDto> {
    const email = normalizeEmail(dto.email);
    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });
    return this.prisma.user.create({
      data: { email, name: dto.name, role: dto.role, passwordHash },
      select: USER_SELECT,
    });
  }

  async update(id: string, dto: UpdateUserDto): Promise<UserDto> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.user.findUnique({ where: { id } });
      if (!current) {
        throw AppException.notFound('USER_NOT_FOUND', 'Usuario no encontrado');
      }

      const nextActive = dto.active ?? current.active;
      const nextRole = dto.role ?? current.role;
      await this.assertNotLastAdmin(tx, id, nextRole, nextActive);

      const updated = await tx.user.update({
        where: { id },
        data: {
          ...(dto.name === undefined ? {} : { name: dto.name }),
          ...(dto.email === undefined ? {} : { email: normalizeEmail(dto.email) }),
          ...(dto.role === undefined ? {} : { role: dto.role }),
          ...(dto.active === undefined ? {} : { active: dto.active }),
        },
        select: USER_SELECT,
      });

      if (dto.active === false) {
        await tx.session.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      return updated;
    });
  }

  async deactivate(id: string): Promise<UserDto> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const current = await tx.user.findUnique({ where: { id } });
      if (!current) {
        throw AppException.notFound('USER_NOT_FOUND', 'Usuario no encontrado');
      }
      await this.assertNotLastAdmin(tx, id, current.role, false);

      const user = await tx.user.update({
        where: { id },
        data: { active: false },
        select: USER_SELECT,
      });
      await tx.session.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return user;
    });

    return updated;
  }

  async resetPassword(id: string, dto: ResetPasswordDto): Promise<{ revokedSessions: number }> {
    const passwordHash = await argon2.hash(dto.newPassword, { type: argon2.argon2id });
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.user.findUnique({ where: { id } });
      if (!current) {
        throw AppException.notFound('USER_NOT_FOUND', 'Usuario no encontrado');
      }
      await tx.user.update({ where: { id }, data: { passwordHash } });
      const result = await tx.session.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return { revokedSessions: result.count };
    });
  }

  /** Protege al ultimo administrador activo, incluso bajo concurrencia (ADR-03, ADR-08). */
  private async assertNotLastAdmin(
    tx: Prisma.TransactionClient,
    userId: string,
    nextRole: Role,
    nextActive: boolean,
  ): Promise<void> {
    const admins = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM users WHERE role = 'ADMIN' AND active = true FOR UPDATE
    `;
    const targetIsAdmin = admins.some((row) => row.id === userId);
    const demotes = targetIsAdmin && (!nextActive || nextRole !== Role.ADMIN);
    if (demotes && admins.length <= 1) {
      throw AppException.conflict(
        'LAST_ACTIVE_ADMIN',
        'No se puede desactivar ni degradar al ultimo administrador activo',
      );
    }
  }
}
