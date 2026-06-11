/**
 * 动画采样
 * - intervalMs > 16: setInterval 轮询模式
 * - intervalMs <= 16: requestAnimationFrame 逐帧模式 + 批量发送
 *
 * 优化策略：
 * 1. 差分：只发送与上一帧不同的动画
 * 2. 批量：rAF 模式下攒帧后一次性发送
 * 3. 聚焦：优先采集聚焦目标元素的动画，减少全量扫描开销
 */
import { sendToHost } from './bridge.js';

let stopFn: (() => void) | null = null;

export interface AnimationSample {
  name: string;
  targetSelector: string | null;
  playState: string;
  currentTime: number;
  duration: number;
  delay: number;
}

/** 聚焦目标选择器列表（由 focus engine 设置） */
let focusedSelectors: string[] = [];

/** 设置聚焦目标（由 bootstrap 调用） */
export function setFocusedSelectors(selectors: string[]): void {
  focusedSelectors = selectors;
}

/** 设置全局缓冲区引用（拉模式用） */
export function setAnimationBuffer(buf: AnimationSample[][]): void {
  (window as any).__deltaScopeAnimBuffer = buf;
}

function collectAnimations(): AnimationSample[] {
  try {
    if (!document.getAnimations) return [];

    const anims = document.getAnimations();
    const samples: AnimationSample[] = [];

    for (const anim of anims.slice(0, 50)) {
      const timing = anim.effect?.getTiming?.();
      const target = (anim.effect as any)?.target as Element | undefined;

      samples.push({
        name: (anim as any).animationName ?? anim.id ?? 'unknown',
        targetSelector: target?.getAttribute('data-testid')
          ? '[data-testid="' + target.getAttribute('data-testid') + '"]'
          : (target?.id ? '#' + target.id : null),
        playState: anim.playState,
        currentTime: Number(anim.currentTime ?? 0),
        duration: timing?.duration as number ?? 0,
        delay: timing?.delay as number ?? 0,
      });
    }

    return samples;
  } catch {
    return [];
  }
}

/** 上一帧快照 */
let lastSnapshot = new Map<string, { playState: string; currentTime: number }>();

/**
 * 差分采集：只返回与上一帧不同的动画
 */
function collectChangedAnimations(): AnimationSample[] | null {
  const all = collectAnimations();
  if (all.length === 0) {
    if (lastSnapshot.size > 0) {
      lastSnapshot = new Map();
      return [];
    }
    return null;
  }

  const currentSnapshot = new Map<string, { playState: string; currentTime: number }>();
  const changed: AnimationSample[] = [];

  for (const sample of all) {
    const key = `${sample.targetSelector}::${sample.name}`;
    currentSnapshot.set(key, { playState: sample.playState, currentTime: sample.currentTime });

    const prev = lastSnapshot.get(key);
    if (!prev || prev.playState !== sample.playState || Math.abs(prev.currentTime - sample.currentTime) > 1) {
      changed.push(sample);
    }
  }

  lastSnapshot = currentSnapshot;
  return changed.length > 0 ? changed : null;
}

/**
 * 启动动画采样
 */
export function startAnimationSampling(intervalMs: number = 200): void {
  if (stopFn !== null) return;

  lastSnapshot = new Map();

    if (intervalMs <= 16) {
    // ── 逐帧模式 + 批量发送 + 拉模式缓冲 ──
    let rafId: number;
    let running = true;
    const batchBuffer: AnimationSample[][] = [];
    let lastFlushTime = 0;
    const FLUSH_INTERVAL = Math.min(500, Math.max(50, intervalMs * 6));

    // 初始化拉模式缓冲区
    if (!(window as any).__deltaScopeAnimBuffer) {
      (window as any).__deltaScopeAnimBuffer = [];
    }

    function tick() {
      if (!running) return;
      const changed = collectChangedAnimations();
      if (changed !== null) {
        batchBuffer.push(changed);
        (window as any).__deltaScopeAnimBuffer.push(...changed);
      }

      const now = performance.now();
      if (now - lastFlushTime >= FLUSH_INTERVAL && batchBuffer.length > 0) {
        sendToHost('animation/batch', { frames: batchBuffer.length, samples: batchBuffer.flat() });
        batchBuffer.length = 0;
        lastFlushTime = now;
      }

      rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);
    stopFn = () => {
      running = false;
      cancelAnimationFrame(rafId);
      if (batchBuffer.length > 0) {
        sendToHost('animation/batch', { frames: batchBuffer.length, samples: batchBuffer.flat() });
        batchBuffer.length = 0;
      }
      stopFn = null;
      lastSnapshot = new Map();
      sendToHost('animation/stopped', {});
    };
    sendToHost('animation/started', { interval: 'rAF', mode: 'frame-batch', flushInterval: FLUSH_INTERVAL });
  } else {
    // ── 轮询模式 ──
    const id = window.setInterval(() => {
      const changed = collectChangedAnimations();
      if (changed !== null) {
        sendToHost('animation/sample', { count: changed.length, animations: changed });
      }
    }, intervalMs);

    stopFn = () => {
      clearInterval(id);
      stopFn = null;
      lastSnapshot = new Map();
      sendToHost('animation/stopped', {});
    };
    sendToHost('animation/started', { interval: intervalMs, mode: 'polling' });
  }
}

export function stopAnimationSampling(): void {
  if (stopFn !== null) {
    stopFn();
  }
}
