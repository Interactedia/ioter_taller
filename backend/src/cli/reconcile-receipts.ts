import 'dotenv/config';
import { createHash } from 'node:crypto';
import { Client } from 'minio';
import { PrismaClient } from '@prisma/client';
import { loadEnv } from '../config/env';

// Only reconcile stale general-expense uploads. Never change READY records.
async function main() {
  const args = process.argv.slice(2);
  const id = args[0] === '--id' ? (args.splice(0, 2)[1] ?? '') : undefined;
  if (id !== undefined && !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))
    throw new Error('UUID inválido');
  if (args.length && (args.length !== 1 || args[0] !== '--apply'))
    throw new Error('Uso: npm run cli:reconcile-receipts -- [--id UUID] [--apply]');
  const apply = args.length === 1;
  const { bucket, ...config } = loadEnv().minio;
  const client = new Client({ ...config, useSSL: config.useSsl });
  const db = new PrismaClient();
  const cutoff = new Date(Date.now() - 24 * 3600 * 1000);
  const counts = { recovered: 0, missing: 0, cleaned: 0, inconsistent: 0, errors: 0 };
  let after: string | undefined;
  try {
    if (!(await client.bucketExists(bucket))) throw new Error('Bucket no disponible');
    for (;;) {
      const rows = await db.generalReceipt.findMany({
        where: {
          status: { in: ['PENDING', 'FAILED'] },
          createdAt: { lt: cutoff },
          id: { equals: id, gt: after },
        },
        orderBy: { id: 'asc' },
        take: 100,
      });
      if (!rows.length) break;
      for (const row of rows) {
        after = row.id;
        try {
          const prefix = 'general-expenses/' + row.generalExpenseId + '/' + row.id + '.';
          if (
            !row.objectKey.toLowerCase().startsWith(prefix) ||
            !/^(pdf|jpg|jpeg|png|webp)$/.test(row.objectKey.slice(prefix.length))
          ) {
            throw new Error('Ruta inesperada');
          }
          const stat = await client.statObject(bucket, row.objectKey).catch((e: unknown) => {
            if (
              e &&
              typeof e === 'object' &&
              'code' in e &&
              ['NoSuchKey', 'NotFound'].includes(String(e.code))
            )
              return null;
            throw e;
          });
          if (!stat) {
            if (row.status === 'PENDING') {
              if (apply)
                await db.generalReceipt.updateMany({
                  where: { id: row.id, status: 'PENDING' },
                  data: { status: 'FAILED' },
                });
              counts.missing++;
            }
            continue;
          }
          if (row.status === 'FAILED') {
            // FAILED is terminal. Only clean objects for a confirmed failed upload.
            if (apply) await client.removeObject(bucket, row.objectKey);
            counts.cleaned++;
            continue;
          }
          if (stat.size !== row.sizeBytes || stat.size > 25 * 1024 * 1024) {
            console.error('SIZE_MISMATCH', row.id);
            counts.inconsistent++;
            continue;
          }
          const hash = createHash('sha256');
          for await (const chunk of await client.getObject(bucket, row.objectKey)) hash.update(chunk);
          if (hash.digest('hex') !== row.sha256) {
            console.error('HASH_MISMATCH', row.id);
            counts.inconsistent++;
            continue;
          }
          if (apply)
            await db.generalReceipt.updateMany({
              where: { id: row.id, status: 'PENDING' },
              data: { status: 'READY' },
            });
          counts.recovered++;
        } catch {
          console.error('RECONCILE_ERROR', row.id);
          counts.errors++;
        }
      }
    }
    console.log(JSON.stringify({ apply, ...counts }));
    if (counts.errors || counts.inconsistent) process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}
main().catch(() => {
  console.error('No se pudo ejecutar la conciliación. Verifica el entorno y los servicios.');
  process.exitCode = 1;
});
