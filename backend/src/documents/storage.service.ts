import { XMLValidator } from 'fast-xml-parser';
import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Client } from 'minio';
import { AppException } from '../common/errors';
import type { AppEnv } from '../config/env';

const MAX_SIZE_BYTES = 25 * 1024 * 1024; // 25 MiB (ADR-08)

/** Firmas binarias reales: el contenido manda, no el Content-Type declarado (packet FILE_VALIDATION). */
const SIGNATURES: Array<{ contentType: string; ext: string; magic: (b: Buffer) => boolean }> = [
  {
    contentType: 'application/pdf',
    ext: 'pdf',
    magic: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-',
  },
  {
    contentType: 'image/jpeg',
    ext: 'jpg',
    magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  {
    contentType: 'image/png',
    ext: 'png',
    magic: (b) =>
      b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a,
  },
  {
    contentType: 'image/webp',
    ext: 'webp',
    magic: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
  },
];

export const ALLOWED_MIME = SIGNATURES.map((s) => s.contentType);

export type ValidatedFile = { buffer: Buffer; contentType: string; ext: string; sizeBytes: number };

/**
 * Cliente MinIO real (ADR-08). Sin acceso anonimo; toda lectura pasa por este servicio.
 */
@Injectable()
export class StorageService implements OnModuleInit, OnModuleDestroy {
  private readonly client: Client;
  private readonly bucket: string;
  private healthy = false;

  constructor(env: AppEnv) {
    this.bucket = env.minio.bucket;
    this.client = new Client({
      endPoint: env.minio.endPoint,
      port: env.minio.port,
      useSSL: env.minio.useSsl,
      accessKey: env.minio.accessKey,
      secretKey: env.minio.secretKey,
    });
  }

  async onModuleInit(): Promise<void> {
    // Fallo temporal de MinIO al arranque no debe tumbar la API (Caso C): queda unhealthy y los
    // endpoints responden STORAGE_UNAVAILABLE hasta recuperar. La creacion del bucket solo se
    // intenta si el chequeo confirma que el bucket no existe (falla de red no lo prueba).
    const exists = await this.client.bucketExists(this.bucket).catch(() => null);
    if (exists === false) {
      await this.client.makeBucket(this.bucket);
    }
    this.healthy = exists !== null;
  }

  async onModuleDestroy(): Promise<void> {
    this.healthy = false;
  }

  isHealthy(): boolean {
    return this.healthy;
  }

  assertReachable(): void {
    if (!this.healthy) {
      throw AppException.conflict('STORAGE_UNAVAILABLE', 'El almacenamiento de documentos no esta disponible');
    }
  }

  /** Valida tamano, vacio, firma binaria y coincide con el MIME declarado. Devuelve el buffer leido. */
  validateFile(file: { originalname: string; mimetype: string; buffer: Buffer; size: number }, expense = false): ValidatedFile {
    if (!file.buffer || file.buffer.length === 0) {
      throw AppException.badRequest('DOCUMENT_EMPTY', 'El archivo esta vacio');
    }
    if (file.size > MAX_SIZE_BYTES) {
      throw AppException.badRequest('DOCUMENT_TOO_LARGE', 'El archivo excede el maximo de 25 MiB');
    }
    const xml = expense && /\.xml$/i.test(file.originalname);
    const signature = xml
      ? (isInvoice(file.buffer) ? { contentType:'application/xml', ext:'xml' } : undefined)
      : SIGNATURES.find((s) => s.magic(file.buffer));
    if (!signature) {
      throw AppException.badRequest('DOCUMENT_TYPE_INVALID', 'Tipo de archivo no permitido o firma no reconocida');
    }
    // Tipos genericos se aceptan (el contenido manda); un MIME concreto que difiere de la firma se rechaza.
    const declared = xml && file.mimetype === 'text/xml' ? 'application/xml' : file.mimetype ?? '';
    const generic = ['application/octet-stream', 'binary/octet-stream', ''].includes(declared);
    if (declared && !generic && declared !== signature.contentType) {
      throw AppException.badRequest(
        'DOCUMENT_MIME_MISMATCH',
        'El Content-Type declarado no coincide con el contenido del archivo',
      );
    }
    const name = file.originalname.split(/[\\/]/).pop() ?? 'archivo';
    if (name !== file.originalname || name.includes('..') || name.length === 0) {
      throw AppException.badRequest('DOCUMENT_NAME_INVALID', 'Nombre de archivo invalido');
    }
    return { buffer: file.buffer, contentType: signature.contentType, ext: signature.ext, sizeBytes: file.size };
  }

  /** Clave interna segura: sin ruta del cliente, sin colisiones. */
  objectKeyFor(documentId: string, ext: string): string {
    return `projects/${documentId}.${ext}`;
  }

  async put(key: string, buffer: Buffer, contentType: string): Promise<void> {
    try {
      await this.client.putObject(this.bucket, key, buffer, buffer.length, { 'Content-Type': contentType });
    } catch (error) {
      throw AppException.conflict(
        'STORAGE_WRITE_FAILED',
        'No se pudo almacenar el archivo; no se registro el documento',
      );
    }
  }

  async get(key: string): Promise<{ buffer: Buffer; size: number }> {
    try {
      const stat = await this.client.statObject(this.bucket, key);
      const stream = await this.client.getObject(this.bucket, key);
      const chunks: Buffer[] = [];
      for await (const chunk of stream) {
        chunks.push(chunk as Buffer);
      }
      const buffer = Buffer.concat(chunks);
      if (buffer.length !== stat.size) {
        throw AppException.conflict('STORAGE_INCONSISTENT', 'El objeto almacenado no coincide con el registro');
      }
      return { buffer, size: stat.size };
    } catch (error) {
      if (error instanceof AppException) {
        throw error;
      }
      throw AppException.conflict('STORAGE_READ_FAILED', 'No se pudo recuperar el archivo almacenado');
    }
  }

  /** Elimina el objeto; devuelve false si MinIO fallo (el llamador decide la compensacion). */
  async remove(key: string): Promise<boolean> {
    try {
      await this.client.removeObject(this.bucket, key);
      return true;
    } catch {
      return false;
    }
  }
}

// Validate the envelope only. Never resolve entities, render XML or claim SAT validation.
function isInvoice(bytes: Buffer): boolean {
  try {
    const text = new TextDecoder('utf-8',{fatal:true}).decode(bytes)
      .trim().replace(/^<\?xml\s+[^?]*\?>\s*/, '');
    if (/<[!?]|[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text)) return false;
    const root = /^<((?:[\w.-]+:)?Comprobante)\s([^>]*)>/.exec(text);
    if (!root) return false;
    const prefix = root[1].slice(0,-'Comprobante'.length).replace(/:$/, '');
    const namespace = prefix ? 'xmlns:' + prefix : 'xmlns';
    const attrs = [...root[2].matchAll(/([^\s=]+)\s*=\s*(["'])(.*?)\2/g)];
    return attrs.some(([,key,,value]) => key === namespace && /^http:\/\/www\.sat\.gob\.mx\/cfd\/[34]$/.test(value))
      && XMLValidator.validate(text) === true;
  } catch { return false; }
}
