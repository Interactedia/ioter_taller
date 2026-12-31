const assert=require("node:assert/strict");
const {randomUUID}=require("node:crypto");
const { PrismaClient }=require("../../backend/node_modules/@prisma/client");
const { Client }=require("../../backend/node_modules/minio");
const db=new PrismaClient();
async function check(){
  const [row]=await db.$queryRawUnsafe("SELECT current_database() AS db,current_user AS actor,current_setting('server_version_num') AS version,has_schema_privilege('public','CREATE') AS ddl,has_database_privilege('postgres','CONNECT') AS other");
  assert.equal(row.db,"ioter_taller_qa");
  assert.equal(row.actor,"qa_runtime");
  assert.match(row.version,/^16/);
  assert.equal(row.ddl || row.other,false);
  await db.user.count();
  console.log("PostgreSQL 16 QA y rol de aplicación verificados.");
  const bucket="ioter-taller-qa";
  assert.equal(process.env.MINIO_BUCKET,bucket);
  assert.equal(process.env.MINIO_ENDPOINT,"127.0.0.1");
  const files=new Client({endPoint:"127.0.0.1",port:9010,useSSL:false,accessKey:process.env.MINIO_ACCESS_KEY,secretKey:process.env.MINIO_SECRET_KEY});
  assert.ok(await files.bucketExists(bucket));
  const key="qa-check/"+randomUUID(), data=Buffer.from(randomUUID());
  await files.putObject(bucket,key,data);
  try{
    const chunks=[];
    for await(const piece of await files.getObject(bucket,key))chunks.push(piece);
    assert.deepEqual(Buffer.concat(chunks),data);
  }finally{await files.removeObject(bucket,key)}
  console.log("Escritura, lectura y eliminación de prueba verificadas.");
}
check().catch(e=>{console.error("Error de verificación",e.code??"QA");process.exitCode=1}).finally(()=>db.$disconnect());
