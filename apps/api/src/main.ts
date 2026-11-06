import { SwaggerModule } from '@nestjs/swagger';
import { createApp, createOpenApiDocument } from './create-app';
import { readEnvironment } from './platform/config/environment';

async function main() {
  const config = readEnvironment();
  const app = await createApp();
  SwaggerModule.setup('api/docs', app, createOpenApiDocument(app), {
    jsonDocumentUrl: 'api/openapi.json',
  });
  await app.listen(config.port, config.host);
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
