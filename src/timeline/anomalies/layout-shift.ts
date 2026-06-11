/**
 * layout_instability：CLS > 阈值（0.1），或累积偏移过大
 */
import type { SemanticEvent, Anomaly } from '../model.js';
import { generateAnomalyId } from '../../utils/ids.js';

const CLS_THRESHOLD = 0.1;

export function detectLayoutInstability(events: SemanticEvent[]): Anomaly[] {
  const anomalies: Anomaly[] = [];

  const shiftEvents = events.filter(e => e.type === 'layout_shift_detected');
  if (shiftEvents.length === 0) return anomalies;

  // 计算累积 CLS（排除有最近用户输入的 shift）
  let cls = 0;
  let clsWithInput = 0;
  const sessionWindows: Array<{ start: number; cls: number; shifts: SemanticEvent[] }> = [];
  let currentWindow: { start: number; cls: number; shifts: SemanticEvent[] } | null = null;

  for (const event of shiftEvents) {
    const data = event.data as { value: number; hadRecentInput: boolean };
    const value = data.value ?? 0;

    if (data.hadRecentInput) {
      clsWithInput += value;
      // 有用户输入的 shift 不计入标准 CLS，但如果累积过大仍然报告
      continue;
    }

    if (!currentWindow || event.timestamp - currentWindow.start > 5000) {
      if (currentWindow && currentWindow.cls > 0) {
        sessionWindows.push(currentWindow);
      }
      currentWindow = { start: event.timestamp, cls: 0, shifts: [] };
    }

    currentWindow.cls += value;
    currentWindow.shifts.push(event);
  }

  if (currentWindow && currentWindow.cls > 0) {
    sessionWindows.push(currentWindow);
  }

  // 标准 CLS 检测（无用户输入的 shift）
  for (const window of sessionWindows) {
    if (window.cls > CLS_THRESHOLD) {
      anomalies.push({
        type: 'layout_instability',
        severity: window.cls > 0.25 ? 'critical' : window.cls > 0.15 ? 'high' : 'medium',
        confidence: 0.9,
        title: `布局不稳定，累积 CLS=${window.cls.toFixed(3)}（阈值 ${CLS_THRESHOLD}）`,
        evidenceEventIds: window.shifts.map(e => e.id),
        details: { cls: window.cls, shiftCount: window.shifts.length, duration: window.shifts[window.shifts.length - 1].timestamp - window.start },
        likelyReason: '元素在渲染后发生意外位移，常见于无尺寸占位的图片/广告/动态内容',
        fixHints: [
          '为图片/视频/iframe 设置明确的 width/height 属性',
          '使用 CSS `aspect-ratio` 预留空间',
          '检查绝对定位元素是否挤压了文档流',
          '避免在已有内容上方动态插入元素',
        ],
      });
    }
  }

  // 用户输入引起的 shift 累积过大也报告（用于调试）
  if (clsWithInput > CLS_THRESHOLD * 2) {
    anomalies.push({
      type: 'layout_instability',
      severity: clsWithInput > 0.5 ? 'high' : 'medium',
      confidence: 0.7,
      title: `用户交互引起的布局偏移累积 ${clsWithInput.toFixed(3)}（可能影响体验）`,
      evidenceEventIds: shiftEvents.filter(e => (e.data as any).hadRecentInput).map(e => e.id),
      details: { clsWithInput, source: 'user-input' },
      likelyReason: '用户操作（点击/输入）触发了大量布局偏移，可能影响交互体验',
      fixHints: [
        '检查点击事件处理是否触发了大范围重排',
        '使用 transform 代替 top/left 进行动画',
        '避免在事件处理中同步修改布局属性',
      ],
    });
  }

  return anomalies;
}
