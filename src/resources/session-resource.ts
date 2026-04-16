/**
 * session://<id>/page-map 等 session 级资源
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createModuleLogger } from '../utils/logger.js';

const log = createModuleLogger('session-resource');

export function readSessionResource(artifactDir: string, sessionId: string, resource: string): string | null {
  const pathMap: Record<string, string> = {
    'page-map': join('map', 'page-map.json'),
    'focus': join('focus', 'current-focus.json'),
    'timeline/latest': join('compiled', 'timeline.json'),
    'anomalies/latest': join('compiled', 'anomalies.json'),
    'artifacts/index': 'metadata.json',
  };

  const relativePath = pathMap[resource];
  if (!relativePath) return null;

  const filePath = join(artifactDir, sessionId, relativePath);
  if (!existsSync(filePath)) return null;

  try {
    return readFileSync(filePath, 'utf-8');
  } catch {
    return null;
  }
}
