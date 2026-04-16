/**
 * geometry_anomaly：rect 尺寸为 0 或超出 viewport
 */
import type { SemanticEvent, Anomaly } from '../model.js';
import { generateAnomalyId } from '../../utils/ids.js';

export function detectGeometryAnomaly(events: SemanticEvent[]): Anomaly[] {
  const anomalies: Anomaly[] = [];

  for (const event of events) {
    if (event.type !== 'rect_changed' || !event.selector) continue;

    const data = event.data as any;
    const rect = data.to ? JSON.parse(data.to) : data;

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
    }

    // 超出 viewport 检测
    if (rect.x < -100 || rect.y < -100 || rect.x > 2000 || rect.y > 2000) {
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

  return anomalies;
}
