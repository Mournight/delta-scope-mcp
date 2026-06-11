/**
 * state_render_mismatch：动作后状态预期 vs 实际渲染不一致
 */
import type { SemanticEvent, Anomaly } from '../model.js';
import { generateAnomalyId } from '../../utils/ids.js';

export function detectStateRenderMismatch(events: SemanticEvent[]): Anomaly[] {
  const anomalies: Anomaly[] = [];

  // 检测：click 后预期元素可见但实际不可见
  const clickEvents = events.filter(e => e.type === 'style_changed' && (e.data as any).action === 'click');

  for (const click of clickEvents) {
    const selector = click.selector;
    if (!selector) continue;

    // 检查 click 后 1s 内是否有 visibility_changed
    const visibilityAfter = events.find(
      e => e.type === 'visibility_changed' && e.selector === selector &&
        e.timestamp > click.timestamp && e.timestamp - click.timestamp < 1000
    );

    if (visibilityAfter) {
      const data = visibilityAfter.data as { from: string; to: string };
      if (data.to === 'hidden') {
        anomalies.push({
          type: 'state_render_mismatch',
          severity: 'high',
          confidence: 0.75,
          title: `点击 ${selector} 后元素变为不可见，可能状态与渲染不一致`,
          evidenceEventIds: [click.id, visibilityAfter.id],
          details: { selector, expectedVisible: true, actualVisible: false },
          likelyReason: '点击触发了隐藏而非显示，可能是事件处理逻辑错误或 CSS 优先级冲突',
          fixHints: [
            '检查 click 事件处理器是否正确切换了显示状态',
            '确认 CSS 选择器优先级是否覆盖了显示规则',
            '检查 `!important` 是否导致样式冲突',
          ],
        });
      }
    }

    // 检测：click 后无任何变化（先检查同元素，再检查全局关联变化）
    const sameElementChange = events.find(
      e => e.selector === selector && e.timestamp > click.timestamp && e.timestamp - click.timestamp < 1000 && e.id !== click.id
    );

    if (!sameElementChange) {
      // 同元素无变化，再检查是否有全局关联变化（如弹窗打开、新节点挂载等）
      const globalChange = events.find(
        e => e.timestamp > click.timestamp && e.timestamp - click.timestamp < 1000 &&
          e.id !== click.id && (
            e.type === 'visibility_changed' ||
            e.type === 'node_mounted' ||
            e.type === 'style_changed' ||
            e.type === 'rect_changed'
          )
      );

      if (!globalChange) {
        anomalies.push({
          type: 'state_render_mismatch',
          severity: 'medium',
          confidence: 0.6,
          title: `点击 ${selector} 后 1s 内无任何渲染变化`,
          evidenceEventIds: [click.id],
          details: { selector },
          likelyReason: '点击事件可能未正确绑定，或状态更新未触发重新渲染',
          fixHints: [
            '确认 click 事件监听器是否正确绑定',
            '检查事件是否被 `preventDefault()` 阻止',
            '确认状态更新是否触发了 DOM 变化',
          ],
        });
      }
    }
  }

  return anomalies;
}
