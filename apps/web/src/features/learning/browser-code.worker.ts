import { WASI, WASISnapshotPreview1, type WASIFS } from '@runno/wasi';
import { Tarball } from '@obsidize/tar-browserify';
import type { BrowserReport, WorkerRequest } from './browser-code';

const limit = 4096;
const encoder = new TextEncoder();
const virtualFileLimit = 1024 * 1024;

// This WASI libc has no tmpfile(). The filesystem exists only for this run.
const temporaryFileSource = `#include <stdio.h>
__attribute__((weak)) FILE *tmpfile(void) {
    static unsigned next_file;
    char path[48];
    snprintf(path, sizeof path, "/codeclass-tmp-%u", ++next_file);
    return fopen(path, "w+b");
}
`;

async function start(module: WebAssembly.Module, wasi: WASI) {
  const instance = await WebAssembly.instantiate(
    module,
    wasi.getImportObject(),
  );
  return wasi.start({ instance, module });
}

function limitVirtualFiles(wasi: WASI, limitReached: Error) {
  const drive = wasi.drive;
  let written = 0;
  let opened = 0;
  const result = WASISnapshotPreview1.Result;
  function reserve(offset: bigint, size: number) {
    written += size;
    if (
      offset < 0n ||
      offset + BigInt(size) > BigInt(virtualFileLimit) ||
      written > virtualFileLimit
    )
      throw limitReached;
  }
  const open = drive.open.bind(drive);
  drive.open = (...args) => {
    if (++opened > 64) throw limitReached;
    return open(...args);
  };
  const write = drive.write.bind(drive);
  drive.write = (fd, bytes) => {
    const position = drive.tell(fd);
    if (position[0] === result.SUCCESS) reserve(position[1], bytes.length);
    return write(fd, bytes);
  };
  const pwrite = drive.pwrite.bind(drive);
  drive.pwrite = (fd, bytes, offset) => {
    reserve(BigInt(offset), bytes.length);
    return pwrite(fd, bytes, offset);
  };
  const setSize = drive.setSize.bind(drive);
  drive.setSize = (fd, size) => {
    reserve(size, 0);
    return setSize(fd, size);
  };
  const allocate = wasi.fd_allocate.bind(wasi);
  wasi.fd_allocate = (fd, offset, length) => {
    if (
      offset < 0n ||
      length < 0n ||
      offset + length > BigInt(virtualFileLimit)
    )
      throw limitReached;
    return allocate(fd, offset, length);
  };
}

async function toolchainAsset(name: string) {
  const response = await fetch(`/c-toolchain/${name}`, { credentials: 'omit' });
  if (!response.ok || !response.body)
    throw new Error('Compilador indisponível.');
  return new Response(
    response.body.pipeThrough(new DecompressionStream('gzip')),
    {
      headers: { 'Content-Type': 'application/wasm' },
    },
  );
}

async function run({ code, stdin }: WorkerRequest): Promise<BrowserReport> {
  const [clang, linker, archive] = await Promise.all([
    toolchainAsset('clang.wasm.bin').then(WebAssembly.compileStreaming),
    toolchainAsset('wasm-ld.wasm.bin'),
    toolchainAsset('clang-fs.tar.gz.bin').then((file) => file.arrayBuffer()),
  ]);
  const files: WASIFS = {};
  const now = new Date();
  const timestamps = { change: now, access: now, modification: now };
  for (const entry of Tarball.extract(new Uint8Array(archive))) {
    if (!entry.isFile() || !entry.content) continue;
    const path = '/' + entry.fileName.replace(/^\//, '');
    files[path] = { path, timestamps, mode: 'binary', content: entry.content };
  }
  files['/main.c'] = {
    path: '/main.c',
    timestamps,
    mode: 'string',
    content: code,
  };
  files['/temporary-file.c'] = {
    path: '/temporary-file.c',
    timestamps,
    mode: 'string',
    content: temporaryFileSource,
  };

  let stdout = '';
  let stderr = '';
  const outputLimit = new Error('Limite de saída atingido.');
  const fileLimit = new Error('Limite de arquivos temporários atingido.');
  function append(current: string, text: string) {
    return (current + text.slice(0, limit - current.length))
      .replace(/[\uD800-\uDBFF]$/u, '�')
      .replaceAll('\0', '␀');
  }
  const diagnostics = {
    stdout: (text: string) => {
      const length = stdout.length + text.length;
      stdout = append(stdout, text);
      if (length > limit) throw outputLimit;
    },
    stderr: (text: string) => {
      const length = stderr.length + text.length;
      stderr = append(stderr, text);
      if (length > limit) throw outputLimit;
    },
  };

  try {
    const compileSource = (fs: WASIFS, input: string, output: string) =>
      start(
        clang,
        new WASI({
          fs,
          ...diagnostics,
          args: [
            'clang',
            '-cc1',
            '-triple',
            'wasm32-unknown-wasi',
            '-isysroot',
            '/sys',
            '-internal-isystem',
            '/sys/include',
            '-internal-isystem',
            '/sys/lib/clang/8.0.1/include',
            '-ferror-limit',
            '4',
            '-Wno-deprecated-declarations',
            '-emit-obj',
            '-o',
            output,
            input,
          ],
        }),
      );
    const compile = await compileSource(files, '/main.c', '/program.o');
    if (compile.exitCode !== 0)
      return { outcome: 'COMPILATION_ERROR', stdout, stderr };
    const temporaryFiles = await compileSource(
      compile.fs,
      '/temporary-file.c',
      '/temporary-file.o',
    );
    if (temporaryFiles.exitCode !== 0)
      throw new Error('Biblioteca de arquivos temporários indisponível.');
    const link = await WASI.start(linker, {
      fs: temporaryFiles.fs,
      ...diagnostics,
      args: [
        'wasm-ld',
        '--no-threads',
        '-z',
        'stack-size=1048576',
        '--max-memory=33554432',
        '-L/sys/lib/wasm32-wasi',
        '/sys/lib/wasm32-wasi/crt1.o',
        '/program.o',
        '/temporary-file.o',
        '-lc',
        '-lm',
        '/sys/lib/clang/8.0.1/lib/wasi/libclang_rt.builtins-wasm32.a',
        '-o',
        '/program.wasm',
      ],
    });
    const program = link.fs['/program.wasm'];
    if (link.exitCode !== 0 || program?.mode !== 'binary')
      return { outcome: 'COMPILATION_ERROR', stdout, stderr };

    stdout = '';
    stderr = '';
    let input = stdin;
    self.postMessage({ type: 'executing' });
    const runtime = new WASI({
      args: ['program'],
      ...diagnostics,
      stdin: (size) => {
        if (!input) return null;
        const { read } = encoder.encodeInto(input, new Uint8Array(size));
        const chunk = input.slice(0, read);
        input = input.slice(read);
        return chunk || null;
      },
    });
    limitVirtualFiles(runtime, fileLimit);
    const result = await start(
      await WebAssembly.compile(program.content.slice()),
      runtime,
    );
    return {
      outcome: result.exitCode === 0 ? 'EXITED' : 'RUNTIME_ERROR',
      stdout,
      stderr,
    };
  } catch (error) {
    if (error === outputLimit)
      return { outcome: 'OUTPUT_LIMIT', stdout, stderr };
    if (error === fileLimit)
      return { outcome: 'RUNTIME_ERROR', stdout, stderr: fileLimit.message };
    throw error;
  }
}

self.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  void run(event.data).then(
    (report) => self.postMessage({ type: 'result', report }),
    () => self.postMessage({ type: 'unavailable' }),
  );
});
