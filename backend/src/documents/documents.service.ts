import { Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { DocumentClassification, DocumentStatus, Prisma, ProjectStatus, Role } from '@prisma/client';
import { AppException } from '../common/errors';
import { Permission, roleHasPermission } from '../common/roles';
import { PrismaService } from '../prisma/prisma.service';
import { DocumentQueryDto } from './dto/document-query.dto';
import { DeleteDocumentDto, DocumentDto, UploadDocumentDto } from './dto/document.dto';
import { StorageService, ValidatedFile } from './storage.service';

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;

/** Proyectos cerrados/cancelados: solo consulta y descarga; sin altas ni bajas (ADR-07). */
const READONLY_STATUSES: ProjectStatus[] = ['CLOSED', 'CANCELLED'];

type Tx = Prisma.TransactionClient;

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  toDto(doc: Prisma.DocumentGetPayload<{}>): DocumentDto {
    return {
      id: doc.id,
      projectId: doc.projectId,
      itemId: doc.itemId,
      stageId: doc.stageId,
      paymentId: doc.paymentId,
      expenseId: doc.expenseId,
      classification: doc.classification,
      originalName: doc.originalName,
      status: doc.status,
      createdBy: doc.createdBy,
      createdAt: doc.createdAt,
      deletedAt: doc.deletedAt,
      deletedBy: doc.deletedBy,
      deleteReason: doc.deleteReason,
    };
  }

  /** Autorizacion por documento: financieros solo A/F; SUPERVISOR solo el comprobante de su propio gasto (ADR-03). */
  private canSee(doc: { classification: DocumentClassification; createdBy: string }, user: {
    role: Role;
    userId: string;
  }): boolean {
    if (doc.classification === 'OPERATIONAL') {
      return roleHasPermission(user.role, Permission.ProjectsRead);
    }
    if (user.role === 'ADMIN' || user.role === 'FINANCE') {
      return true;
    }
    if (user.role === 'SUPERVISOR') {
      return doc.createdBy === user.userId;
    }
    return false;
  }

  private assertCanSee(
    doc: { classification: DocumentClassification; createdBy: string },
    user: { role: Role; userId: string },
  ): void {
    if (!this.canSee(doc, user)) {
      // 404 para descargas directas por UUID: no revela existencia (packet DOCUMENT_LISTING/AUTORIZATION).
      throw AppException.notFound();
    }
  }

  private assertProjectMutable(status: ProjectStatus): void {
    if (READONLY_STATUSES.includes(status)) {
      throw AppException.conflict('PROJECT_READ_ONLY', 'El proyecto no admite cambios documentales');
    }
  }

  private async loadProject(tx: Tx, projectId: string) {
    const project = await tx.project.findUnique({ where: { id: projectId }, select: { id: true, status: true } });
    if (!project) {
      throw AppException.notFound();
    }
    return project;
  }

  /** Valida asociaciones: maximo un destino, pertenencia al proyecto, exclusividad (ADR-04/05). */
  private async assertAssociations(
    tx: Tx,
    projectId: string,
    dto: Pick<UploadDocumentDto, 'itemId' | 'stageId' | 'paymentId' | 'expenseId'>,
  ): Promise<void> {
    const targets = [dto.itemId, dto.stageId, dto.paymentId, dto.expenseId].filter(Boolean) as string[];
    if (targets.length > 1) {
      throw AppException.badRequest(
        'DOCUMENT_ASSOCIATION_INVALID',
        'Solo se permite un destino especifico por documento',
      );
    }
    if (dto.itemId) {
      const item = await tx.projectItem.findFirst({ where: { id: dto.itemId, projectId } });
      if (!item) throw AppException.badRequest('DOCUMENT_ASSOCIATION_MISMATCH', 'La partida no pertenece al proyecto');
    }
    if (dto.stageId) {
      const stage = await tx.projectStage.findFirst({ where: { id: dto.stageId, item: { projectId } } });
      if (!stage) throw AppException.badRequest('DOCUMENT_ASSOCIATION_MISMATCH', 'La etapa no pertenece al proyecto');
    }
    if (dto.paymentId) {
      const payment = await tx.payment.findFirst({ where: { id: dto.paymentId, projectId } });
      if (!payment) throw AppException.badRequest('DOCUMENT_ASSOCIATION_MISMATCH', 'El cobro no pertenece al proyecto');
    }
    if (dto.expenseId) {
      const expense = await tx.expense.findFirst({ where: { id: dto.expenseId, projectId } });
      if (!expense) throw AppException.badRequest('DOCUMENT_ASSOCIATION_MISMATCH', 'El gasto no pertenece al proyecto');
    }
  }

  async upload(
    projectId: string,
    dto: UploadDocumentDto,
    file: { originalname: string; mimetype: string; buffer: Buffer; size: number },
    user: { userId: string; role: Role },
  ): Promise<DocumentDto> {
    this.storage.assertReachable();
    const project = await this.loadProject(this.prisma, projectId);
    this.assertProjectMutable(project.status);

    // Reglas de clasificacion y rol (ADR-03/06): S operativo o comprobante propio; F no carga operativos ajenos a finanzas; V nada.
    if (!roleHasPermission(user.role, Permission.ExpensesWrite) && !(user.role === 'ADMIN')) {
      throw AppException.forbidden();
    }
    if (dto.classification === 'OPERATIONAL' && user.role === 'FINANCE') {
      // FINANCE solo carga documentacion financiera conforme a ADR-03; operativos quedan para ADMIN/SUPERVISOR.
      throw AppException.forbidden();
    }
    if (dto.classification === 'FINANCIAL') {
      if (user.role === 'SUPERVISOR') {
        // Comprobante de gasto propio: exigimos que el gasto exista y sea suyo.
        if (!dto.expenseId) {
          throw AppException.forbidden();
        }
        const expense = await this.prisma.expense.findFirst({
          where: { id: dto.expenseId, projectId, createdBy: user.userId, voidedAt: null },
        });
        if (!expense) throw AppException.notFound();
      } else if (user.role === 'VIEWER') {
        throw AppException.forbidden();
      }
    }

    await this.assertAssociations(this.prisma, projectId, dto);

    // Comprobantes financieros obligatoriamente FINANCIAL (ADR-04): pago o gasto => FINANCIAL.
    if ((dto.paymentId || dto.expenseId) && dto.classification !== 'FINANCIAL') {
      throw AppException.badRequest(
        'DOCUMENT_CLASSIFICATION_REQUIRED',
        'Los documentos asociados a movimientos financieros deben ser FINANCIAL',
      );
    }

    const validated: ValidatedFile = this.storage.validateFile(file, !!dto.expenseId);
    const documentId = randomUUID();
    const objectKey = this.storage.objectKeyFor(documentId, validated.ext);
    const sha256 = createHash('sha256').update(validated.buffer).digest('hex');

    // Caso A: MinIO rechaza la escritura => sin registro (packet STORAGE_CONSISTENCY).
    await this.storage.put(objectKey, validated.buffer, validated.contentType);

    try {
      const created = await this.prisma.document.create({
        data: {
          id: documentId,
          projectId,
          itemId: dto.itemId ?? null,
          stageId: dto.stageId ?? null,
          paymentId: dto.paymentId ?? null,
          expenseId: dto.expenseId ?? null,
          classification: dto.classification,
          originalName: validated.buffer ? file.originalname.split(/[\\/]/).pop() ?? 'archivo' : 'archivo',
          objectKey,
          contentType: validated.contentType,
          sizeBytes: validated.sizeBytes,
          sha256,
          status: DocumentStatus.READY,
          createdBy: user.userId,
        },
      });
      return this.toDto(created);
    } catch (error) {
      // Caso B: compensacion del objeto huerfano; si falla queda PENDING_DELETE reportado.
      const compensated = await this.storage.remove(objectKey);
      if (!compensated) {
        // ponytail: sin tabla de reconciliacion (ADR-01); el orfano se reporta y se depura manualmente en QA.
        throw AppException.conflict(
          'STORAGE_ORPHANED_OBJECT',
          'El documento no se registro y el objeto no pudo compensarse; requiere revision del almacenamiento',
        );
      }
      throw AppException.conflict('DOCUMENT_PERSIST_FAILED', 'No se pudieron registrar los metadatos del documento');
    }
  }

  async list(
    projectId: string,
    query: DocumentQueryDto,
    page: number,
    limit: number,
    user: { userId: string; role: Role },
  ): Promise<{ items: DocumentDto[]; page: number; limit: number; total: number }> {
    await this.loadProject(this.prisma, projectId);
    const effectiveLimit = Math.min(limit, MAX_LIMIT);
    const where: Prisma.DocumentWhereInput = { projectId, deletedAt: null, status: DocumentStatus.READY };
    const includeFinancial = user.role === 'ADMIN' || user.role === 'FINANCE';
    if (!includeFinancial) {
      // Restricciones antes de paginar y contar (packet DOCUMENT_LISTING): SUPERVISOR solo sus propios financieros.
      where.OR = [
        { classification: 'OPERATIONAL' },
        ...(user.role === 'SUPERVISOR' ? [{ classification: 'FINANCIAL' as const, createdBy: user.userId }] : []),
      ];
    }
    if (query.classification) {
      if (query.classification === 'FINANCIAL' && !includeFinancial && user.role !== 'SUPERVISOR') {
        throw AppException.forbidden();
      }
      where.classification = query.classification;
    }
    if (query.itemId) where.itemId = query.itemId;
    if (query.stageId) where.stageId = query.stageId;
    if (query.paymentId) where.paymentId = query.paymentId;
    if (query.expenseId) where.expenseId = query.expenseId;
    const [rows, total] = await this.prisma.document.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * effectiveLimit,
      take: effectiveLimit,
    }).then(async (rows) => [rows, await this.prisma.document.count({ where })] as const);
    return { items: rows.map((r) => this.toDto(r)), page, limit: effectiveLimit, total };
  }

  async download(
    documentId: string,
    user: { userId: string; role: Role },
  ): Promise<{ buffer: Buffer; contentType: string; originalName: string; size: number; sha256: string }> {
    this.storage.assertReachable();
    const doc = await this.prisma.document.findUnique({ where: { id: documentId } });
    if (!doc || doc.deletedAt !== null || doc.status !== DocumentStatus.READY) {
      throw AppException.notFound();
    }
    this.assertCanSee(doc, user);
    const object = await this.storage.get(doc.objectKey);
    const actualSha = createHash('sha256').update(object.buffer).digest('hex');
    if (actualSha !== doc.sha256) {
      throw AppException.conflict('STORAGE_INCONSISTENT', 'El contenido del objeto no coincide con el registro');
    }
    return {
      buffer: object.buffer,
      contentType: doc.contentType,
      originalName: doc.originalName.replace(/[\\/\r\n"]/g, '_'),
      size: object.size,
      sha256: doc.sha256,
    };
  }

  /** Baja trazable: metadatos conservados con deleted_at/by/reason; objeto removido de MinIO (ADR-04/06). */
  async remove(
    documentId: string,
    dto: DeleteDocumentDto,
    user: { userId: string; role: Role },
  ): Promise<DocumentDto> {
    this.storage.assertReachable();
    const doc = await this.prisma.document.findUnique({ where: { id: documentId } });
    if (!doc) {
      throw AppException.notFound();
    }
    const project = await this.loadProject(this.prisma, doc.projectId);
    this.assertProjectMutable(project.status);
    // SUPERVISOR no elimina comprobantes financieros (ADR-06); VIEWER no elimina nada.
    if (user.role === 'VIEWER') {
      throw AppException.forbidden();
    }
    if (doc.classification === 'FINANCIAL' && user.role === 'SUPERVISOR') {
      throw AppException.forbidden();
    }
    if (doc.classification === 'FINANCIAL' && user.role === 'FINANCE') {
      // FINANCE no elimina registros financieros; anular movimientos es la via trazable (ADR-03 ROL-08).
      throw AppException.forbidden('FINANCIAL_DOCUMENT_IMMUTABLE', 'Los comprobantes financieros no se eliminan');
    }
    // Marcar primero (no se pierde trazabilidad si MinIO falla) y luego compensar el objeto.
    // Reintento: si la baja ya estaba marcada (fallo previo de MinIO), solo se reintenta la compensacion.
    const updated = doc.deletedAt === null
      ? await this.prisma.document.update({
          where: { id: documentId },
          data: { status: DocumentStatus.PENDING_DELETE, deletedAt: new Date(), deletedBy: user.userId, deleteReason: dto.reason.slice(0, 500) },
        })
      : doc;
    const removed = await this.storage.remove(doc.objectKey);
    if (!removed) {
      // Caso D: estado coherente y recuperable; el objeto se reintenta manualmente en QA, la baja queda registrada.
      return this.toDto(updated);
    }
    await this.prisma.document.update({
      where: { id: documentId },
      data: { status: DocumentStatus.READY },
    });
    return this.toDto({ ...updated, status: DocumentStatus.READY });
  }
}
