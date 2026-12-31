import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { config as loadDotenv } from 'dotenv';
import { AppModule } from './app.module';
import { loadEnv } from './config/env';
import { HttpExceptionFilter } from './common/http-exception.filter';

loadDotenv();

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  const app = await NestFactory.create(AppModule, { bufferLogs: false });

  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());

  if (env.corsOrigins.length > 0) {
    app.enableCors({ origin: env.corsOrigins, credentials: true });
  }

  if (env.swaggerEnabled) {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('IOTER Taller API')
        .setDescription('API interna de fabricacion por proyecto (fase 1, backend).')
        .setVersion('1.0.0')
        .addBearerAuth()
        .build(),
    );
    SwaggerModule.setup('api/docs', app, document);
  }

  app.enableShutdownHooks();
  if (process.env.IOTER_LOCAL_ONLY === 'true') await app.listen(env.port, '127.0.0.1');
  else await app.listen(env.port);
  Logger.log(`IOTER Taller API escuchando en puerto ${env.port} (${env.nodeEnv})`, 'Bootstrap');
}

void bootstrap();
