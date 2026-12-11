import type { components } from '../../shared/api/schema';

export type BrowserReport = components['schemas']['BrowserReportDto'];
export type WorkerRequest = { code: string; stdin: string };
type WorkerReply =
  | { type: 'executing' | 'unavailable' }
  | { type: 'result'; report: BrowserReport };

export function runBrowserCode(request: WorkerRequest): Promise<BrowserReport> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL('./browser-code.worker.ts', import.meta.url),
      { type: 'module' },
    );
    let timer = window.setTimeout(unavailable, 60_000);
    function stop() {
      window.clearTimeout(timer);
      worker.terminate();
    }
    function unavailable() {
      stop();
      reject(
        new Error(
          'Não foi possível carregar ou executar o compilador no navegador.',
        ),
      );
    }
    worker.onmessage = (event: MessageEvent<WorkerReply>) => {
      const message = event.data;
      if (message.type === 'executing') {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          stop();
          resolve({ outcome: 'TIME_LIMIT', stdout: '', stderr: '' });
        }, 3000);
      } else if (message.type === 'result') {
        stop();
        resolve(message.report);
      } else {
        unavailable();
      }
    };
    worker.onerror = unavailable;
    worker.postMessage(request);
  });
}
