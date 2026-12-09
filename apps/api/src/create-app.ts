import { randomUUID } from 'node:crypto';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { ConsoleLogger, ValidationPipe } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { pagesProxy } from './platform/http/pages-proxy';

export async function createApp() {
  const proxy = pagesProxy();
  const app = await NestFactory.create(AppModule, {
    rawBody: true,
    ...(process.env.NODE_ENV === 'production'
      ? { logger: new ConsoleLogger({ json: true }) }
      : {}),
  });
  app.setGlobalPrefix('api');
  if (process.env.NODE_ENV === 'production')
    app.getHttpAdapter().getInstance().set('trust proxy', 1);
  app.use(helmet());
  app.use((req: Request, res: Response, next: NextFunction) => {
    const requestId = randomUUID();
    res.setHeader('X-Request-Id', requestId);
    const start = Date.now();
    res.once('finish', () => {
      if (process.env.NODE_ENV === 'production')
        console.log(
          JSON.stringify({
            event: 'http',
            requestId,
            method: req.method,
            route: req.route?.path ?? 'unmatched',
            status: res.statusCode,
            durationMs: Date.now() - start,
          }),
        );
    });
    if (req.path.startsWith('/api/'))
      res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use('/api/auth', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  if (proxy) app.use(proxy);
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );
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
