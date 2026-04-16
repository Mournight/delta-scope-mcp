/**
 * 导出 bundle：打包 timeline + anomalies + keyframes
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createModuleLogger } from '../utils/logger.js';
import { safeStringify } from '../utils/json.js';
import type { TimelineWindow, Anomaly } from '../timeline/model.js';
import type { Keyframe } from './keyframes.js';

const log = createModuleLogger('bundle');

export interface ExportBundle {
  sessionId: string;
  windowId: string;
  exportedAt: number;
  timeline: TimelineWindow;
  anomalies: Anomaly[];
  keyframes: Keyframe[];
}

/**
 * 导出完整 bundle
 */
export function exportBundle(
  artifactDir: string,
  bundle: ExportBundle,
): string {
  const dir = join(artifactDir, 'exports');
  mkdirSync(dir, { recursive: true });

  const filePath = join(dir, `bundle_${bundle.windowId}.json`);
  writeFileSync(filePath, safeStringify(bundle, 2), 'utf-8');

  log.info('Bundle 导出: %s', filePath);
  return filePath;
}
