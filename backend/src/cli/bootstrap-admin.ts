import 'reflect-metadata';
import { config as loadDotenv } from 'dotenv';
import { Role } from '@prisma/client';
import * as argon2 from 'argon2';
import { PrismaClient } from '@prisma/client';
import { normalizeEmail } from '../auth/auth.service';

loadDotenv();

const USAGE = `Uso: npm run cli:bootstrap-admin -- --email <correo> --name <nombre> [--role ADMIN|SUPERVISOR|FINANCE|VIEWER]

La contrasena se toma de IOTER_BOOTSTRAP_PASSWORD o se solicita de forma oculta.
No existe contrasena predeterminada.`;

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  const value = index >= 0 ? process.argv[index + 1] : undefined;
  return value && !value.startsWith('--') ? value : undefined;
}

function askHidden(prompt: string): Promise<string> {
  return new Promise((resolve) => {
    const input = process.stdin;
    const output = process.stdout;
    output.write(prompt);
    const wasRaw = input.isRaw ?? false;
    input.setRawMode(true);
    input.resume();
    let value = '';

    const cleanup = (): void => {
      input.off('data', onData);
      input.setRawMode(wasRaw);
      input.pause();
    };

    const onData = (chunk: Buffer): void => {
      for (const char of chunk.toString('utf8')) {
        if (char === '\u0003' || char === '\u0004') {
          cleanup();
          output.write('\n');
          resolve('');
          return;
        }
        if (char === '\r' || char === '\n') {
          cleanup();
          output.write('\n');
          resolve(value);
          return;
        }
        if (char === '\u007f' || char === '\b') {
          value = value.slice(0, -1);
          continue;
        }
        value += char;
      }
    };

    input.on('data', onData);
  });
}

async function main(): Promise<void> {
  const email = arg('email');
  const name = arg('name');
  const role = (arg('role') ?? 'ADMIN') as Role;

  if (!email || !name) {
    console.error(USAGE);
    process.exit(2);
  }
  if (!Object.values(Role).includes(role)) {
    console.error(`Rol invalido: ${role}`);
    process.exit(2);
  }

  const password = process.env.IOTER_BOOTSTRAP_PASSWORD ?? (await askHidden('Contrasena: '));
  if (password.length < 8) {
    console.error('La contrasena debe tener al menos 8 caracteres.');
    process.exit(2);
  }

  const prisma = new PrismaClient();
  try {
    const normalized = normalizeEmail(email);
    const existing = await prisma.user.findUnique({ where: { email: normalized } });
    if (existing) {
      console.error(`Ya existe un usuario con el correo ${normalized}.`);
      process.exit(1);
    }

    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await prisma.user.create({
      data: { email: normalized, name, role, passwordHash },
      select: { id: true, email: true, name: true, role: true, active: true },
    });
    console.log(`Usuario creado: ${user.email} (${user.role}) id=${user.id}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
