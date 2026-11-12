import { createHash } from 'node:crypto';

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
