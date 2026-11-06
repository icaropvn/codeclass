import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';

export async function createApp() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  app.use(helmet());
  app.enableShutdownHooks();
  return app;
}

export function createOpenApiDocument(
  app: Awaited<ReturnType<typeof createApp>>,
) {
  return SwaggerModule.createDocument(
    app,
    new DocumentBuilder().setTitle('CodeClass API').setVersion('0.1.0').build(),
  );
}
