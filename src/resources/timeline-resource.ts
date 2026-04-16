/**
 * session://<id>/timeline/latest 资源
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createModuleLogger } from '../utils/logger.js';

const log = createModuleLogger('timeline-resource');

export function readLatestTimeline(artifactDir: string, sessionId: string): string | null {
  const compiledDir = join(artifactDir, sessionId, 'compiled');
  const filePath = join(compiledDir, 'timeline.json');
  if (!existsSync(filePath)) return null;
  try {
    return readFileSync(filePath, 'utf-8');
  } catch {
    return null;
  }
}
