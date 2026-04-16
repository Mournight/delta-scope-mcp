/**
 * scroll_linked_issue：scroll 后焦点元素意外脱离 viewport
 */
import type { SemanticEvent, Anomaly } from '../model.js';
import { generateAnomalyId } from '../../utils/ids.js';

export function detectScrollLinkedIssue(events: SemanticEvent[]): Anomaly[] {
  const anomalies: Anomaly[] = [];

  // 检测：scroll 事件后焦点元素 rect 变为超出 viewport
  const scrollEvents = events.filter(e => e.type === 'scroll_changed');
  const rectEvents = events.filter(e => e.type === 'rect_changed');

  for (const scroll of scrollEvents) {
    if (!scroll.selector) continue;

    // 查找 scroll 后 200ms 内的 rect 变化
    const afterScroll = rectEvents.filter(
      e => e.selector === scroll.selector && e.timestamp > scroll.timestamp && e.timestamp - scroll.timestamp < 200
    );

    for (const rect of afterScroll) {
      const data = rect.data as any;
      const to = data.to ? JSON.parse(data.to) : data;
      if (to.y < -100 || to.y > 1000 || to.x < -100 || to.x > 2000) {
        anomalies.push({
          type: 'scroll_linked_issue',
          severity: 'medium',
          confidence: 0.7,
          title: `scroll 后元素 ${scroll.selector} 脱离 viewport`,
          evidenceEventIds: [scroll.id, rect.id],
          details: { selector: scroll.selector, scrollY: scroll.data, newRect: to },
          likelyReason: '滚动后元素位置计算异常，可能是 sticky 定位失效或 scroll container 边界问题',
          fixHints: [
            '检查 `position: sticky` 的父容器是否设置了 `overflow: hidden`',
            '确认 scroll container 的边界是否正确',
            '检查 `scroll-behavior: smooth` 是否导致延迟',
          ],
        });
      }
    }
  }

  return anomalies;
}
