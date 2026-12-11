import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, rm } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';

const runno =
  'https://raw.githubusercontent.com/taybenlor/runno/af05728f02d907210d28587b4c32a306e79e312e/';
const wasmClang =
  'https://raw.githubusercontent.com/binji/wasm-clang/648c4a89997a351eef75cdaec3ef5b89d4937dec/';
const destination = new URL('../public/c-toolchain/', import.meta.url);
const assets = [
  [
    'clang.wasm',
    '2a466f0e990329d3230b869d04fc20803eae96a7feb3a3f6c93e25a77b8aed1d',
  ],
  [
    'wasm-ld.wasm',
    '36419ed202011765222098d7701218378b67f634d50f0a4625059ae2c9860f48',
  ],
  [
    'clang-fs.tar.gz',
    '7ed12063619882e4dfa710ab371fc91848b256f85a4075747e8bd5c167902b50',
  ],
];
const licenses = [
  [
    'runno-LICENSE.txt',
    'c5aba0773357ffdc0304bc3aa048ee3d30d39b044d05e73c6f44f95e719a5ac7',
    runno + 'LICENSE',
  ],
  [
    'wasm-clang-LICENSE.txt',
    'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30',
    wasmClang + 'LICENSE',
  ],
  [
    'llvm-LICENSE.txt',
    'ebcd9bbf783a73d05c53ba4d586b8d5813dcdf3bbec50265860ccc885e606f47',
    wasmClang + 'LICENSE.llvm',
  ],
];

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function cacheMatches(target, checksum, compress) {
  try {
    const bytes = await readFile(target);
    return sha256(compress ? gunzipSync(bytes) : bytes) === checksum;
  } catch {
    return false;
  }
}

await mkdir(destination, { recursive: true });
await Promise.all(
  [
    ...assets.map(([name, checksum]) => [
      name + '.bin',
      checksum,
      runno + 'langs/' + name,
      name.endsWith('.wasm'),
    ]),
    ...licenses,
  ].map(async ([name, checksum, url, compress]) => {
    // O sufixo .bin evita descompactação HTTP automática dos arquivos gzip.
    const target = new URL(name, destination);
    if (await cacheMatches(target, checksum, compress)) return;

    const response = await fetch(url, {
      signal: AbortSignal.timeout(90_000),
    });
    if (!response.ok)
      throw new Error(`Falha ao baixar ${name}: HTTP ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (sha256(bytes) !== checksum)
      throw new Error(`Integridade inválida para ${name}`);
    const temporary = new URL(target.href + '.' + process.pid + '.tmp');
    try {
      await writeFile(temporary, compress ? gzipSync(bytes) : bytes);
      await rename(temporary, target);
    } finally {
      await rm(temporary, { force: true });
    }
  }),
);
