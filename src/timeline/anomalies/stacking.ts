/**
 * stacking_anomaly：焦点元素被高 z-index 元素遮挡
 */
import type { SemanticEvent, Anomaly } from '../model.js';
import { generateAnomalyId } from '../../utils/ids.js';

export function detectStackingAnomaly(events: SemanticEvent[]): Anomaly[] {
  const anomalies: Anomaly[] = [];

  for (const event of events) {
    if (event.type !== 'overlay_appeared' && event.type !== 'overlap_detected') continue;

    const data = event.data as any;
    anomalies.push({
      type: 'stacking_anomaly',
      severity: data.zIndex > 1000 ? 'high' : 'medium',
      confidence: 0.75,
      title: `焦点元素被 z-index=${data.zIndex ?? '?'} 的覆盖层遮挡`,
      evidenceEventIds: [event.id],
      details: { selector: event.selector, overlay: data.overlay, zIndex: data.zIndex },
      likelyReason: '覆盖层的 z-index 高于焦点元素，可能阻挡交互',
      fixHints: [
        '检查 z-index 和 pointer-events 是否阻挡交互',
        '确认 modal/drawer 关闭时是否正确移除覆盖层',
        '考虑使用 `pointer-events: none` 允许穿透',
      ],
    });
  }

  return anomalies;
}
