import { writeFile } from 'node:fs/promises';
import { createApp, createOpenApiDocument } from './create-app';

async function main() {
  const app = await createApp();
  try {
    await writeFile(
      'openapi.json',
      JSON.stringify(createOpenApiDocument(app), null, 2) + '\n',
    );
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
