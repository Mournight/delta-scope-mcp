/**
 * visibility_anomaly：元素 mounted 但长时间 opacity=0 或 display:none
 */
import type { SemanticEvent, Anomaly } from '../model.js';
import { generateAnomalyId } from '../../utils/ids.js';

export function detectVisibilityAnomaly(events: SemanticEvent[]): Anomaly[] {
  const anomalies: Anomaly[] = [];

  // 检测：元素 mounted 后 visibility_changed 一直为 hidden
  const mountedSelectors = new Map<string, number>(); // selector -> mountTime
  const visibleSelectors = new Set<string>();

  for (const event of events) {
    if (event.type === 'node_mounted' && event.selector) {
      mountedSelectors.set(event.selector, event.timestamp);
    }
    if (event.type === 'visibility_changed' && event.selector) {
      const data = event.data as { from: string; to: string };
      if (data.to === 'visible') visibleSelectors.add(event.selector);
    }
  }

  // 检查 mounted 但从未变为 visible 的元素
  for (const [selector, mountTime] of mountedSelectors) {
    if (!visibleSelectors.has(selector)) {
      const duration = events.length > 0 ? events[events.length - 1].timestamp - mountTime : 0;
      if (duration > 500) {
        anomalies.push({
          type: 'visibility_anomaly',
          severity: duration > 2000 ? 'high' : 'medium',
          confidence: 0.8,
          title: `元素 ${selector} 挂载后 ${Math.round(duration)}ms 仍不可见`,
          evidenceEventIds: events.filter(e => e.selector === selector).map(e => e.id),
          details: { selector, mountTime, duration },
          likelyReason: '元素可能缺少触发显示的条件，或 CSS transition/animation 延迟了可见性变化',
          fixHints: [
            '检查 `opacity` 和 `display` 的 transition-delay 是否过长',
            '确认 JavaScript 是否正确触发了显示逻辑',
            '检查 `visibility: hidden` 是否被意外设置',
          ],
        });
      }
    }
  }

  return anomalies;
}
