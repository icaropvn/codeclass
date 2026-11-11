import { createHash } from 'node:crypto';

export function activityContentVersion(id: string, content: string): string {
  return createHash('sha256')
    .update(JSON.stringify([id, content]), 'utf8')
    .digest('hex');
}
