export const browserOutcomes = [
  'EXITED',
  'COMPILATION_ERROR',
  'RUNTIME_ERROR',
  'TIME_LIMIT',
  'OUTPUT_LIMIT',
] as const;

export type BrowserReport = {
  outcome: (typeof browserOutcomes)[number];
  stdout: string;
  stderr: string;
};
