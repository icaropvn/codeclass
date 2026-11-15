import { createHash, createHmac } from 'node:crypto';

function digest(fields: unknown[]): string {
  return createHash('sha256')
    .update(JSON.stringify(fields), 'utf8')
    .digest('hex');
}

export function legacyActivityContentVersion(
  id: string,
  content: string,
): string {
  return digest([id, content]);
}

export function activityContentVersion(
  secret: string,
  id: string,
  title: string,
  content: string,
  gradingRevision: number | null,
  starterCode: string | null,
  cases: Array<{ position: number; stdin: string; expectedOutput: string }>,
  choice?: { choiceOptions: string[]; correctOption: number | null },
): string {
  return createHmac('sha256', secret)
    .update(
      JSON.stringify([
        id,
        title,
        content,
        gradingRevision,
        starterCode,
        ...(choice?.choiceOptions.length
          ? [choice.choiceOptions, choice.correctOption]
          : []),
        cases.map(({ position, stdin, expectedOutput }) => [
          position,
          stdin,
          expectedOutput,
        ]),
      ]),
      'utf8',
    )
    .digest('hex');
}

export function previousStarterActivityContentVersion(
  id: string,
  content: string,
  gradingRevision: number | null,
  starterCode: string | null,
): string {
  return digest([id, content, gradingRevision, starterCode]);
}

export function previousActivityContentVersion(
  id: string,
  content: string,
  gradingRevision: number | null,
): string {
  return digest([id, content, gradingRevision]);
}
