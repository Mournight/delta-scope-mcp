/**
 * 异常引擎入口 + 统一调度
 * 遍历所有分析器，汇总结果
 */
import type { SemanticEvent, Anomaly } from '../model.js';
import { detectVisibilityAnomaly } from './visibility.js';
import { detectGeometryAnomaly } from './geometry.js';
import { detectStackingAnomaly } from './stacking.js';
import { detectAnimationMismatch } from './animation.js';
import { detectLayoutInstability } from './layout-shift.js';
import { detectMainThreadJank } from './longtask.js';
import { detectScrollLinkedIssue } from './scroll.js';
import { detectStateRenderMismatch } from './state-mismatch.js';
import { createModuleLogger } from '../../utils/logger.js';

const log = createModuleLogger('anomalies');

type AnomalyDetector = (events: SemanticEvent[]) => Anomaly[];

const detectors: Array<{ name: string; detect: AnomalyDetector }> = [
  { name: 'visibility', detect: detectVisibilityAnomaly },
  { name: 'geometry', detect: detectGeometryAnomaly },
  { name: 'stacking', detect: detectStackingAnomaly },
  { name: 'animation', detect: detectAnimationMismatch },
  { name: 'layout-shift', detect: detectLayoutInstability },
  { name: 'longtask', detect: detectMainThreadJank },
  { name: 'scroll', detect: detectScrollLinkedIssue },
  { name: 'state-mismatch', detect: detectStateRenderMismatch },
];

/**
 * 运行所有异常检测器
 */
export function runAllAnomalyDetectors(events: SemanticEvent[]): Anomaly[] {
  const allAnomalies: Anomaly[] = [];

  for (const { name, detect } of detectors) {
    try {
      const anomalies = detect(events);
      log.debug('%s 检测器: %d 条异常', name, anomalies.length);
      allAnomalies.push(...anomalies);
    } catch (error) {
      log.warn('%s 检测器异常: %s', name, error instanceof Error ? error.message : String(error));
    }
  }

  // 按严重程度排序
  const severityOrder = { critical: 0, high: 1, medium: 2, low: 3 };
  allAnomalies.sort((a, b) => (severityOrder[a.severity] ?? 3) - (severityOrder[b.severity] ?? 3));

  log.info('异常检测完成: %d 条', allAnomalies.length);
  return allAnomalies;
}
