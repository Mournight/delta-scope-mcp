/**
 * geometry_anomaly：rect 尺寸为 0 或超出 viewport
 */
import type { SemanticEvent, Anomaly } from '../model.js';
import { generateAnomalyId } from '../../utils/ids.js';

export function detectGeometryAnomaly(events: SemanticEvent[]): Anomaly[] {
  const anomalies: Anomaly[] = [];

  // 收集每个 selector 的 style_changed 事件，用于判断 position
  const styleMap = new Map<string, string>();
  for (const e of events) {
    if (e.type === 'style_changed' && e.selector) {
      const changes = (e.data as any).changes;
      if (changes?.['style.position']) {
        styleMap.set(e.selector, changes['style.position'].to);
      }
    }
  }

  for (const event of events) {
    if (event.type !== 'rect_changed' || !event.selector) continue;

    const data = event.data as any;
    let rect: { x: number; y: number; width: number; height: number };
    try {
      rect = data.to ? JSON.parse(data.to) : data;
    } catch { continue; }
    if (!rect || typeof rect.width !== 'number') continue;

    // 0x0 尺寸检测
    if (rect.width === 0 && rect.height === 0) {
      anomalies.push({
        type: 'geometry_anomaly',
        severity: 'high',
        confidence: 0.9,
        title: `元素 ${event.selector} 尺寸为 0x0`,
        evidenceEventIds: [event.id],
        details: { selector: event.selector, rect },
        likelyReason: '元素可能缺少内容或被 CSS 裁切为 0 尺寸',
        fixHints: [
          '检查 `width`/`height` 是否被设为 0',
          '检查 `overflow: hidden` 是否裁切了子元素',
          '确认元素是否有实际内容',
        ],
      });
      continue;
    }

    // 超出 viewport 检测 — 仅对绝对/固定定位的小型元素
    // 排除滚动容器（高度 > 300 或 selector 是纯标签名如 div/section）
    const isGenericTag = /^(div|section|main|article|aside|nav|header|footer|form)$/i.test(event.selector);
    const isLargeContainer = rect.height > 300;
    const position = styleMap.get(event.selector);
    const isPositioned = position === 'absolute' || position === 'fixed';

    // 仅对定位元素且非大型容器检测位置异常
    if (isPositioned && !isLargeContainer && !isGenericTag) {
      if (rect.y < -200 || rect.y > 3000) {
        anomalies.push({
          type: 'geometry_anomaly',
          severity: 'medium',
          confidence: 0.7,
          title: `元素 ${event.selector} 位置异常偏移 (${Math.round(rect.x)}, ${Math.round(rect.y)})`,
          evidenceEventIds: [event.id],
          details: { selector: event.selector, rect },
          likelyReason: '绝对定位元素可能缺少正确的偏移计算',
          fixHints: [
            '检查 `position: absolute/fixed` 的 `top`/`left` 值',
            '确认父容器的定位上下文是否正确',
          ],
        });
      }
    }
  }

  return anomalies;
}
