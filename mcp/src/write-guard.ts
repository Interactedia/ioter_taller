/**
 * Write Guard (M02-R02): verificacion OBLIGATORIA de aislamiento de
 * dependencias antes de habilitar herramientas de escritura MCP.
 *
 * No basta IOTER_QA_WRITE_ENABLED=true (variable booleana omitible): el
 * servidor ejecuta la verificacion real contra el entorno efectivo del
 * proceso (instancia PostgreSQL QA independiente + MinIO QA) y solo entonces
 * habilita las herramientas de mutacion. La verificacion usa las MISMAS
 * credenciales/parametros de entorno del proceso; la IA no puede pasar
 * argumentos arbitrarios (no se aceptan parametros de herramientas para esto
 * y el checker se invoca con valores derivados unicamente del entorno).
 *
 * Comprobaciones contra la instancia QA (host/puerto de IOTER_QA_DB_HOST/PORT):
 *  1. Identidad efectiva = identidad runtime configurada.
 *  2. Base efectiva = base QA autorizada.
 *  3. Rol runtime sin superusuario/createrole/createdb y sin membresias.
 *  4. Denegacion real de DDL (CREATE TABLE) en la base QA.
 *  5. La instancia QA no contiene bases productivas conocidas.
 *  6. MinIO: la identidad solo lista el bucket QA y no puede crear buckets.
 */
import { execFileSync } from 'node:child_process';

export interface WriteGuardResult {
  ok: boolean;
  checks: Record<string, boolean>;
  detail?: string;
}

interface GuardEnv {
  dbHost: string;
  dbPort: string;
  dbQaName: string;
  dbRunUser: string;
  dbRunPassword: string;
  prodDbNames: string[];
  minioAlias?: string;
  minioBucket?: string;
}

export function loadWriteGuardEnv(): GuardEnv | null {
  const dbRunUser = process.env['IOTER_QA_DB_RUN_USER'];
  const dbRunPassword = process.env['IOTER_QA_DB_RUN_PASSWORD'];
  if (!dbRunUser || !dbRunPassword) {
    // Sin credenciales runtime el guard no puede verificar: escritura queda bloqueada.
    return null;
  }
  const prodDbNames = (process.env['IOTER_QA_DB_PROD_NAMES'] ?? 'ioter_taller,ioter_crm')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  return {
    dbHost: process.env['IOTER_QA_DB_HOST'] ?? '127.0.0.1',
    dbPort: process.env['IOTER_QA_DB_PORT'] ?? '5434',
    dbQaName: process.env['IOTER_QA_DB_NAME'] ?? 'ioter_taller_qa',
    dbRunUser,
    dbRunPassword,
    prodDbNames,
    minioAlias: process.env['IOTER_QA_MC_ALIAS'],
    minioBucket: process.env['IOTER_QA_MINIO_BUCKET'] ?? 'ioter-taller-qa',
  };
}

function psql(env: GuardEnv, database: string, sql: string): string {
  return execFileSync('psql', [
    '-h', env.dbHost, '-p', env.dbPort, '-U', env.dbRunUser, '-d', database,
    '-t', '-A', '-c', sql,
  ], {
    env: { ...process.env, PGPASSWORD: env.dbRunPassword },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function mc(args: string[]): { ok: boolean; out: string } {
  try {
    const out = execFileSync('mc', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { ok: true, out };
  } catch (error) {
    return { ok: false, out: error instanceof Error ? error.message : String(error) };
  }
}

export function verifyWriteIsolation(env: GuardEnv): WriteGuardResult {
  const checks: Record<string, boolean> = {};
  try {
    // 1-2. Identidad y base efectivas via psql real
    const identity = psql(env, env.dbQaName, "select current_user || '@' || current_database()");
    checks.identityMatch = identity === `${env.dbRunUser}@${env.dbQaName}`;

    // 3. Flags de rol y membresias
    const flags = psql(env, env.dbQaName, `select concat(rolsuper::int, rolcreaterole::int, rolcreatedb::int) from pg_roles where rolname='${env.dbRunUser}'`);
    checks.roleRestricted = flags === '000';
    const members = psql(env, env.dbQaName, `select count(*) from pg_auth_members r join pg_roles m on m.oid=r.member where m.rolname='${env.dbRunUser}'`);
    checks.noRoleMemberships = members === '0';

    // 4. Denegacion real de DDL en la base QA
    let ddlDenied = false;
    try {
      psql(env, env.dbQaName, 'create table __write_guard_probe (x int)');
    } catch {
      ddlDenied = true;
    }
    checks.ddlDenied = ddlDenied;

    // 5. La instancia QA no contiene bases productivas conocidas
    const databases = psql(env, 'postgres', 'select string_agg(datname, \',\') from pg_database');
    checks.noProdDatabases = env.prodDbNames.every((n) => !databases.split(',').includes(n));

    // 6. MinIO restringido al bucket QA
    if (env.minioAlias && env.minioBucket) {
      const ls = mc(['ls', env.minioAlias]);
      const buckets = ls.out.split('\n').map((l) => l.trim()).filter((l) => l.length > 0 && !l.startsWith('ERROR'));
      checks.minioOnlyQaBucket = ls.ok && buckets.length === 1 && ls.out.includes(env.minioBucket);
      const mb = mc(['mb', `${env.minioAlias}/write-guard-probe-bucket`]);
      checks.minioCreateBucketDenied = !mb.ok;
    } else {
      // Sin alias MinIO no se puede verificar: bloquear escritura.
      checks.minioOnlyQaBucket = false;
      checks.minioCreateBucketDenied = false;
    }

    const ok = Object.values(checks).every(Boolean);
    return {
      ok,
      checks,
      detail: ok ? undefined : `Verificacion de aislamiento fallida: ${JSON.stringify(checks)}`,
    };
  } catch (error) {
    return {
      ok: false,
      checks,
      detail: `Verificacion de aislamiento no ejecutable: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}
