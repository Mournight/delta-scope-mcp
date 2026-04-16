/**
 * main_thread_jank：主线程 longtask > 200ms 出现在交互期间
 */
import type { SemanticEvent, Anomaly } from '../model.js';
import { generateAnomalyId } from '../../utils/ids.js';

const JANK_THRESHOLD_MS = 200;

export function detectMainThreadJank(events: SemanticEvent[]): Anomaly[] {
  const anomalies: Anomaly[] = [];

  const longtaskEvents = events.filter(e => e.type === 'longtask_detected');

  for (const event of longtaskEvents) {
    const data = event.data as { duration: number; name: string };
    const duration = data.duration ?? 0;

    if (duration > JANK_THRESHOLD_MS) {
      anomalies.push({
        type: 'main_thread_jank',
        severity: duration > 500 ? 'critical' : duration > 300 ? 'high' : 'medium',
        confidence: 0.85,
        title: `主线程卡顿 ${Math.round(duration)}ms（阈值 ${JANK_THRESHOLD_MS}ms）`,
        evidenceEventIds: [event.id],
        details: { duration, name: data.name },
        likelyReason: '主线程被长任务阻塞，常见于大量 DOM 操作、复杂计算或同步请求',
        fixHints: [
          '将长任务拆分为多个小任务（使用 requestIdleCallback / setTimeout）',
          '使用 Web Worker 处理计算密集型任务',
          '减少同步 DOM 操作，使用 DocumentFragment 批量更新',
        ],
      });
    }
  }

  return anomalies;
}
