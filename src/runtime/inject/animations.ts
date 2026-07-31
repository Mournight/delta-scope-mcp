/**
 * 动画采样。
 * 60fps 使用 requestAnimationFrame；更低帧率使用 setInterval。
 * 逐帧数据只写入拉取缓冲区，避免与主进程的拉取循环重复计数。
 */
import { sendToHost } from './bridge.js';
import { buildCssSelector } from './css-selector.js';

const FRAME_INTERVAL_MS = 1000 / 60;
const MAX_ANIMATIONS = 200;
const MAX_BUFFER_SAMPLES = 4000;

let stopFn: (() => void) | null = null;

export interface AnimationSample {
  name: string;
  targetSelector: string | null;
  playState: string;
  currentTime: number;
  duration: number;
  delay: number;
  /** 当前迭代内的有效进度；无限动画不能用 currentTime / duration 代替。 */
  progress: number | null;
  /** 当前迭代序号，便于模型识别循环动画是否跨过了边界。 */
  currentIteration: number | null;
  /** 浏览器页面时钟对应的墙上时钟，便于主进程恢复逐帧顺序。 */
  sampledAt: number;
}

/** 聚焦目标选择器列表（由主进程设置） */
let focusedSelectors: string[] = [];

/** 设置聚焦目标 */
export function setFocusedSelectors(selectors: string[]): void {
  const next = [...new Set(selectors.filter(Boolean))];
  const changed = next.length !== focusedSelectors.length ||
    next.some((selector, index) => selector !== focusedSelectors[index]);
  focusedSelectors = next;
  if (changed) lastSnapshot = new Map();
}

/** 设置全局缓冲区引用（拉模式用） */
export function setAnimationBuffer(buf: AnimationSample[]): void {
  (window as any).__deltaScopeAnimBuffer = buf;
}

function isTargetFocused(target: Element): boolean {
  if (focusedSelectors.length === 0) return true;

  for (const selector of focusedSelectors) {
    try {
      const focus = document.querySelector(selector);
      if (focus && (focus === target || focus.contains(target) || target.contains(focus))) {
        return true;
      }
    } catch {
      // 无效的动态 selector 不应中断其他目标的采样。
    }
  }
  return false;
}

function collectAnimations(): AnimationSample[] {
  try {
    if (!document.getAnimations) return [];

    const animations = document.getAnimations().filter(animation => {
      const target = (animation.effect as any)?.target as Element | undefined;
      return !!target && isTargetFocused(target);
    });
    const samples: AnimationSample[] = [];
    const sampledAt = Date.now();

    for (const anim of animations.slice(0, MAX_ANIMATIONS)) {
      const timing = anim.effect?.getTiming?.();
      const target = (anim.effect as any)?.target as Element | undefined;
      const duration = typeof timing?.duration === 'number' ? timing.duration : 0;
      const delay = typeof timing?.delay === 'number' ? timing.delay : 0;
      const currentTime = typeof anim.currentTime === 'number' ? anim.currentTime : 0;
      const computedTiming = (anim.effect as any)?.getComputedTiming?.();
      const progress = typeof computedTiming?.progress === 'number' ? computedTiming.progress : null;
      const currentIteration = typeof computedTiming?.currentIteration === 'number'
        ? computedTiming.currentIteration
        : null;
      const animationName = (anim as any).animationName;
      const name = typeof animationName === 'string' && animationName
        ? animationName
        : anim.constructor?.name === 'CSSTransition'
          ? 'transition'
          : anim.id || 'unknown';

      samples.push({
        name,
        targetSelector: target ? buildCssSelector(target) : null,
        playState: anim.playState,
        currentTime,
        duration,
        delay,
        progress,
        currentIteration,
        sampledAt,
      });
    }

    return samples;
  } catch {
    return [];
  }
}

/** 上一帧快照 */
let lastSnapshot = new Map<string, { playState: string; currentTime: number }>();

/** 只返回与上一帧不同的动画 */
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

  all.forEach((sample, index) => {
    const key = `${sample.targetSelector ?? `animation-target-${index}`}::${sample.name}::${index}`;
    currentSnapshot.set(key, { playState: sample.playState, currentTime: sample.currentTime });

    const prev = lastSnapshot.get(key);
    if (!prev || prev.playState !== sample.playState || Math.abs(prev.currentTime - sample.currentTime) > 0.5) {
      changed.push(sample);
    }
  });

  lastSnapshot = currentSnapshot;
  return changed.length > 0 ? changed : null;
}

function pushToPullBuffer(samples: AnimationSample[]): void {
  const buffer = ((window as any).__deltaScopeAnimBuffer ??= []) as AnimationSample[];
  buffer.push(...samples);
  if (buffer.length > MAX_BUFFER_SAMPLES) {
    buffer.splice(0, buffer.length - MAX_BUFFER_SAMPLES);
  }
}

/** 启动动画采样 */
export function startAnimationSampling(intervalMs: number = 200): void {
  if (stopFn !== null) return;

  lastSnapshot = new Map();
  const useAnimationFrame = intervalMs <= FRAME_INTERVAL_MS + 0.01;

  if (useAnimationFrame) {
    let rafId: number;
    let running = true;

    function tick() {
      if (!running) return;
      const changed = collectChangedAnimations();
      if (changed !== null && changed.length > 0) pushToPullBuffer(changed);
      rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);
    stopFn = () => {
      running = false;
      cancelAnimationFrame(rafId);
      stopFn = null;
      lastSnapshot = new Map();
      sendToHost('animation/stopped', {});
    };
    sendToHost('animation/started', { interval: 'rAF', mode: 'frame-pull', targetFps: 60 });
    return;
  }

  const id = window.setInterval(() => {
    const changed = collectChangedAnimations();
    if (changed !== null && changed.length > 0) pushToPullBuffer(changed);
  }, Math.max(1, intervalMs));

  stopFn = () => {
    clearInterval(id);
    stopFn = null;
    lastSnapshot = new Map();
    sendToHost('animation/stopped', {});
  };
  sendToHost('animation/started', { interval: Math.max(1, intervalMs), mode: 'polling' });
}

export function stopAnimationSampling(): void {
  if (stopFn !== null) stopFn();
}
