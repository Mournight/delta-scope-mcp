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
  const sessionWindows: Array<{ start: number; cls: number; shifts: SemanticEvent[] }> = [];
  let currentWindow: { start: number; cls: number; shifts: SemanticEvent[] } | null = null;

  for (const event of shiftEvents) {
    const data = event.data as { value: number; hadRecentInput: boolean };
    if (data.hadRecentInput) {
      // 有用户输入的 shift 不计入 CLS
      if (currentWindow && currentWindow.cls > 0) {
        sessionWindows.push(currentWindow);
      }
      currentWindow = null;
      continue;
    }

    if (!currentWindow || event.timestamp - currentWindow.start > 5000) {
      if (currentWindow && currentWindow.cls > 0) {
        sessionWindows.push(currentWindow);
      }
      currentWindow = { start: event.timestamp, cls: 0, shifts: [] };
    }

    currentWindow.cls += data.value;
    currentWindow.shifts.push(event);
  }

  if (currentWindow && currentWindow.cls > 0) {
    sessionWindows.push(currentWindow);
  }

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

  return anomalies;
}
