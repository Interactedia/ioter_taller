const { PrismaClient } = require('../../backend/node_modules/@prisma/client');
const { QA_OWNER_PASSWORD: owner, QA_RUNTIME_PASSWORD: runtime } = process.env;
if (![owner,runtime].every(v => /^[a-f0-9]{64}$/.test(v))) throw Error("Faltan claves de QA");
const prepare = process.argv[2] === "prepare";
const name = prepare ? "postgres" : "ioter_taller_qa";
const db = new PrismaClient({datasourceUrl:"postgresql://qa_owner:"+owner+"@127.0.0.1:55432/"+name});
async function main(){
  const [target]=await db.$queryRawUnsafe("SELECT current_database() AS db, current_user AS actor, current_setting('server_version_num') AS version");
  if(target.db!==name || target.actor!=="qa_owner" || !target.version.startsWith("16")) throw Error("Destino inválido");
  if(prepare){
    if(!(await db.$queryRawUnsafe("SELECT 1 FROM pg_roles WHERE rolname='qa_runtime'")).length)
      await db.$executeRawUnsafe("CREATE ROLE qa_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '"+runtime+"'");
    if(!(await db.$queryRawUnsafe("SELECT 1 FROM pg_database WHERE datname='ioter_taller_qa'")).length)
      await db.$executeRawUnsafe("CREATE DATABASE ioter_taller_qa");
    for(const database of ["postgres","template1"]) await db.$executeRawUnsafe("REVOKE CONNECT ON DATABASE "+database+" FROM PUBLIC");
  } else {
    await db.$executeRawUnsafe("REVOKE CREATE ON SCHEMA public FROM PUBLIC");
    await db.$executeRawUnsafe("GRANT USAGE ON SCHEMA public TO qa_runtime");
    await db.$executeRawUnsafe("GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO qa_runtime");
    await db.$executeRawUnsafe("REVOKE ALL ON TABLE _prisma_migrations FROM qa_runtime");
    await db.$executeRawUnsafe("GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO qa_runtime");
  }
}
main().catch(e=>{console.error("Falló configuración de PostgreSQL",e.code??"QA");process.exitCode=1}).finally(()=>db.$disconnect());
