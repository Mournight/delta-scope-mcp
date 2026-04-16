/**
 * session://<id>/anomalies/latest 资源
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export function readLatestAnomalies(artifactDir: string, sessionId: string): string | null {
  const filePath = join(artifactDir, sessionId, 'compiled', 'anomalies.json');
  if (!existsSync(filePath)) return null;
  try {
    return readFileSync(filePath, 'utf-8');
  } catch {
    return null;
  }
}
