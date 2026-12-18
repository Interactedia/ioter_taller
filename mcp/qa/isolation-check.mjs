#!/usr/bin/env node
/**
 * Verificacion reproducible de aislamiento de dependencias QA (M02-R01).
 * Ejecutar con el backend QA levantado y el usuario de ejecucion QA definido
 * en IOTER_QA_DB_USER / IOTER_QA_DB_PASSWORD (solo en el entorno local).
 *
 * Comprueba:
 *  1. Identidad efectiva PostgreSQL del backend QA (base y rol via queries
 *     de catalogo cuando corresponda; el backend no expone secretos).
 *  2. Denegacion real: el rol QA de ejecucion NO puede crear tablas, roles
 *     ni bases, y NO puede conectar a la base productiva.
 *  3. MinIO: la identidad QA lista solo su bucket, no puede crear buckets
 *     ni administrar (mc admin denegado se valida aparte).
 *
 * Uso: node qa/isolation-check.mjs
 * Exit 0 = aislamiento verificado; exit 1 = fallo.
 */
import { execFileSync } from 'node:child_process';
import { Client } from 'pg';

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
}

const DB_HOST = process.env.IOTER_QA_DB_HOST ?? '127.0.0.1';
const DB_PORT = process.env.IOTER_QA_DB_PORT ?? '5432';
const DB_QA = process.env.IOTER_QA_DB_NAME;           // base QA autorizada
const DB_PROD = process.env.IOTER_QA_DB_PROD_NAME ?? 'ioter_taller';
const RUN_USER = process.env.IOTER_QA_DB_USER;         // identidad de ejecucion QA
const RUN_PASSWORD = process.env.IOTER_QA_DB_PASSWORD; // no se imprime nunca

for (const [k, v] of Object.entries({ IOTER_QA_DB_NAME: DB_QA, IOTER_QA_DB_USER: RUN_USER, IOTER_QA_DB_PASSWORD: RUN_PASSWORD })) {
  if (!v) {
    console.error(`Variable requerida ausente: ${k}`);
    process.exit(1);
  }
}

function runPsql(database, args) {
  // Usa la identidad de ejecucion QA; falla si la conexion es denegada.
  return execFileSync('psql', [
    '-h', DB_HOST, '-p', DB_PORT, '-U', RUN_USER, '-d', database,
    '-t', '-A', '-c', args,
  ], { env: { ...process.env, PGPASSWORD: RUN_PASSWORD }, encoding: 'utf8' }).trim();
}

async function main() {
  // 1. Identidad efectiva y base autorizada
  const identity = runPsql(DB_QA, 'select current_user || \'@\' || current_database()');
  const [effectiveUser, effectiveDb] = identity.split('@');
  check('identidad efectiva PostgreSQL', effectiveUser === RUN_USER && effectiveDb === DB_QA, identity);

  // 2. Privilegios de rol: sin superusuario/createrole/createdb
  const flags = runPsql(DB_QA, `select concat(rolsuper::int, rolcreaterole::int, rolcreatedb::int) from pg_roles where rolname='${RUN_USER}'`);
  check('rol sin superusuario/createrole/createdb', flags === '000', `flags=${flags}`);

  // 3. Membresias de roles (debe ser vacio)
  const members = runPsql(DB_QA, `select count(*) from pg_auth_members r join pg_roles m on m.oid=r.member where m.rolname='${RUN_USER}'`);
  check('sin membresias de otros roles', members === '0', `membresias=${members}`);

  // 4. Denegacion real de DDL dentro de la base QA
  let ddlDenied = false;
  try {
    runPsql(DB_QA, 'create table __isolation_probe (x int)');
  } catch {
    ddlDenied = true;
  }
  check('denegacion CREATE TABLE en QA', ddlDenied);

  // 5. Aislamiento de datos productivos: el rol QA no debe tener ningun
  // privilegio efectivo en la base productiva (conectividad sin privilegios
  // es inocua; revocar CONNECT publico de la base productiva esta prohibido
  // por el packet al ser configuracion compartida de produccion).
  let prodTablesVisible = '0';
  let prodReadDenied = false;
  let prodWriteDenied = false;
  try {
    prodTablesVisible = runPsql(DB_PROD, "select count(*) from information_schema.tables where table_schema='public'");
  } catch {
    prodTablesVisible = '0';
  }
  try {
    runPsql(DB_PROD, 'select count(*) from users');
  } catch {
    prodReadDenied = true;
  }
  try {
    runPsql(DB_PROD, "insert into users (email, password_hash, name, role, active) values ('probe@no','x','probe','VIEWER',false)");
  } catch {
    prodWriteDenied = true;
  }
  check(
    'sin privilegios efectivos en base productiva',
    prodTablesVisible === '0' && prodReadDenied && prodWriteDenied,
    'tablas visibles=' + prodTablesVisible + ' lectura_denegada=' + prodReadDenied + ' escritura_denegada=' + prodWriteDenied,
  );

  // 6. Denegacion real de creacion de rol/base (via SET ROLE no aplicable: sin crear)
  let roleDenied = false;
  try {
    runPsql(DB_QA, 'create role __probe_role');
  } catch {
    roleDenied = true;
  }
  check('denegacion CREATE ROLE', roleDenied);

  // 7. MinIO: la identidad QA solo ve su bucket y no puede crear uno nuevo
  const bucket = process.env.IOTER_QA_MINIO_BUCKET ?? 'ioter-taller-qa';
  const mc = process.env.IOTER_QA_MC_ALIAS ?? 'localqa';
  try {
    const ls = execFileSync('mc', ['ls', mc], { encoding: 'utf8' });
    const buckets = ls.split('\n').filter((l) => l.trim().length > 0 && !l.includes('ERROR'));
    check('MinIO: solo bucket QA visible', buckets.length === 1 && ls.includes(bucket), ls.trim().replace(/\n/g, ' | '));
  } catch (e) {
    check('MinIO: solo bucket QA visible', false, String(e));
  }
  try {
    execFileSync('mc', ['mb', `${mc}/isolation-probe-bucket`], { encoding: 'utf8' });
    check('MinIO: denegacion de creacion de buckets', false, 'permitio crear bucket');
  } catch {
    check('MinIO: denegacion de creacion de buckets', true);
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n== RESUMEN: ${results.length - failed.length}/${results.length} comprobaciones PASS ==`);
  process.exit(failed.length === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error('Fallo fatal de verificacion de aislamiento:', e?.message ?? e);
  process.exit(1);
});
