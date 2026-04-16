/**
 * animation_mismatch：动画属性与实际变化不一致
 */
import type { SemanticEvent, Anomaly } from '../model.js';
import { generateAnomalyId } from '../../utils/ids.js';

export function detectAnimationMismatch(events: SemanticEvent[]): Anomaly[] {
  const anomalies: Anomaly[] = [];

  // 检测：动画启动但对应元素无实际样式变化
  const animStarted = events.filter(e => e.type === 'animation_started');
  const styleChanges = events.filter(e => e.type === 'style_changed');

  for (const anim of animStarted) {
    if (!anim.selector) continue;
    const hasStyleChange = styleChanges.some(
      e => e.selector === anim.selector && Math.abs(e.timestamp - anim.timestamp) < 500
    );
    if (!hasStyleChange) {
      anomalies.push({
        type: 'animation_mismatch',
        severity: 'medium',
        confidence: 0.6,
        title: `元素 ${anim.selector} 的动画启动但无对应样式变化`,
        evidenceEventIds: [anim.id],
        details: { selector: anim.selector, animationName: anim.data.name },
        likelyReason: '动画可能作用在不可见属性上，或 transition-delay 导致延迟',
        fixHints: [
          '检查 `transition-delay` 是否导致动画启动滞后',
          '确认动画属性是否确实需要变化',
          '检查 `animation-fill-mode` 是否正确',
        ],
      });
    }
  }

  // 检测：动画未完成就消失
  const animProgressed = events.filter(e => e.type === 'animation_progressed');
  for (const prog of animProgressed) {
    if (!prog.selector) continue;
    const hasFinished = events.some(
      e => e.type === 'animation_finished' && e.selector === prog.selector && e.timestamp > prog.timestamp
    );
    const wasUnmounted = events.some(
      e => e.type === 'node_unmounted' && e.selector === prog.selector && e.timestamp > prog.timestamp
    );
    if (!hasFinished && wasUnmounted) {
      anomalies.push({
        type: 'animation_mismatch',
        severity: 'high',
        confidence: 0.7,
        title: `元素 ${prog.selector} 动画未完成就被卸载`,
        evidenceEventIds: [prog.id],
        details: { selector: prog.selector },
        likelyReason: '元素在动画进行中被移除，导致动画中断',
        fixHints: [
          '确保动画完成后再移除元素',
          '使用 `animationend` 事件监听动画完成',
        ],
      });
    }
  }

  return anomalies;
}
