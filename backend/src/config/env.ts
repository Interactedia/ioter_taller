export type AppEnv = {
  nodeEnv: 'development' | 'production' | 'test';
  port: number;
  databaseUrl: string;
  // Identidad declarada del entorno; el backend QA la reporta en /health/ready (qaEnv)
  // para que consumidores externos (p. ej. MCP QA, ADR-12 9.1) verifiquen el destino.
  qaEnv: string;
  swaggerEnabled: boolean;
  corsOrigins: string[];
  timezone: string;
  minio: {
    endPoint: string;
    port: number;
    useSsl: boolean;
    accessKey: string;
    secretKey: string;
    bucket: string;
  };
};

function required(name: string): string {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`Variable de entorno requerida ausente o vacia: ${name}`);
  }
  return value.trim();
}

export function loadEnv(): AppEnv {
  const nodeEnv = (process.env.NODE_ENV ?? 'development') as AppEnv['nodeEnv'];
  const port = Number(process.env.PORT ?? '3000');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Variable de entorno invalida: PORT');
  }
  return {
    nodeEnv,
    port,
    databaseUrl: required('DATABASE_URL'),
    qaEnv: process.env.QA_ENV?.trim() ?? '',
    // ponytail: Swagger se deshabilita en produccion (ADR-08); en desarrollo se puede apagar sin tocar codigo.
    swaggerEnabled: nodeEnv !== 'production' && process.env.SWAGGER_ENABLED !== 'false',
    corsOrigins: (process.env.CORS_ORIGINS ?? '')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    timezone: process.env.TZ ?? 'America/Merida',
    // ponytail: endpoint/puerto con defaults locales; credenciales y bucket siempre obligatorios (ADR-08).
    minio: {
      endPoint: process.env.MINIO_ENDPOINT ?? '127.0.0.1',
      port: Number(process.env.MINIO_PORT ?? '9000'),
      useSsl: process.env.MINIO_USE_SSL === 'true',
      accessKey: required('MINIO_ACCESS_KEY'),
      secretKey: required('MINIO_SECRET_KEY'),
      bucket: required('MINIO_BUCKET'),
    },
  };
}
