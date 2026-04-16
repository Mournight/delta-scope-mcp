/**
 * deterministic summary 模板引擎
 * 基于 action + 关键事件 + anomaly list + stable state + timing stats 生成中文一句话摘要
 */
import type { SemanticEvent, Anomaly } from './model.js';
import { createModuleLogger } from '../utils/logger.js';

const log = createModuleLogger('summary');

/**
 * 生成 deterministic summary
 */
export function generateDeterministicSummary(params: {
  action: string;
  semanticEvents: SemanticEvent[];
  anomalies: Anomaly[];
  startTime: number;
  endTime: number;
}): string {
  const { action, semanticEvents, anomalies, startTime, endTime } = params;
  const duration = Math.round(endTime - startTime);

  // 统计关键事件
  const eventCounts = new Map<string, number>();
  for (const e of semanticEvents) {
    eventCounts.set(e.type, (eventCounts.get(e.type) ?? 0) + 1);
  }

  const parts: string[] = [];

  // 动作描述
  parts.push(actionDescription(action));

  // 时间描述
  if (duration > 0) {
    parts.push(`在 ${duration}ms 内`);
  }

  // 关键变化描述
  const mountCount = eventCounts.get('node_mounted') ?? 0;
  const unmountCount = eventCounts.get('node_unmounted') ?? 0;
  const visibilityChanges = eventCounts.get('visibility_changed') ?? 0;
  const layoutShifts = eventCounts.get('layout_shift_detected') ?? 0;
  const longtasks = eventCounts.get('longtask_detected') ?? 0;
  const animStarted = eventCounts.get('animation_started') ?? 0;
  const animFinished = eventCounts.get('animation_finished') ?? 0;

  if (mountCount > 0) parts.push(`新增 ${mountCount} 个元素`);
  if (unmountCount > 0) parts.push(`移除 ${unmountCount} 个元素`);
  if (visibilityChanges > 0) parts.push(`${visibilityChanges} 次可见性变化`);
  if (animStarted > 0 && animFinished > 0) parts.push(`${animStarted} 个动画完成`);
  else if (animStarted > 0) parts.push(`${animStarted} 个动画启动`);

  // 异常描述
  if (anomalies.length > 0) {
    const criticalCount = anomalies.filter(a => a.severity === 'critical' || a.severity === 'high').length;
    if (criticalCount > 0) {
      parts.push(`发现 ${criticalCount} 个严重异常`);
    } else {
      parts.push(`发现 ${anomalies.length} 个轻微异常`);
    }
  }

  // Layout shift 特殊描述
  if (layoutShifts > 0) {
    const shiftEvents = semanticEvents.filter(e => e.type === 'layout_shift_detected');
    const totalShift = shiftEvents.reduce((sum, e) => sum + ((e.data.value as number) ?? 0), 0);
    parts.push(`累积布局位移 CLS=${totalShift.toFixed(3)}`);
  }

  // Longtask 描述
  if (longtasks > 0) {
    parts.push(`${longtasks} 次主线程卡顿`);
  }

  // 稳定状态
  const hasStable = semanticEvents.some(e => e.type === 'stable');
  if (hasStable) {
    parts.push('最终达到稳定状态');
  }

  return parts.join('，') + '。';
}

function actionDescription(action: string): string {
  const map: Record<string, string> = {
    click: '点击后',
    hover: '悬停后',
    type: '输入后',
    scroll: '滚动后',
    keydown: '按键后',
  };
  return map[action] ?? `执行 ${action} 后`;
}

/**
 * 生成异常的修复建议摘要
 */
export function generateAnomalyFixSummary(anomalies: Anomaly[]): string {
  if (anomalies.length === 0) return '无异常。';

  return anomalies
    .filter(a => a.severity === 'high' || a.severity === 'critical')
    .slice(0, 5)
    .map(a => `${a.title}：${a.fixHints[0] ?? a.likelyReason}`)
    .join('；');
}
