import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BrowserContext, ConsoleMessage, Page } from 'playwright';
import type { SessionContext } from '../session/context.js';
import { ArtifactStore } from '../artifacts/store.js';
import { exportBundle } from '../artifacts/bundle.js';
import { captureKeyframe, type Keyframe } from '../artifacts/keyframes.js';
import { focusGet } from '../map/focus-engine.js';
import { runAllAnomalyDetectors } from './anomalies/index.js';
import { compileWindow } from './compiler.js';
import type { RawEvent, TimelineWindow } from './model.js';
import { generateEventId, generateWindowId } from '../utils/ids.js';
import { unixTimeMs } from '../utils/time.js';

export interface SamplingConfig {
  fps?: number;
}

/**
 * 规范化采样配置：fps 转为 ms
 * fps=60 → 17ms (rAF 逐帧)
 * fps=30 → 33ms (rAF 逐帧)
 * fps=10 → 100ms (setInterval)
 * fps=1  → 1000ms (setInterval)
 * 不传 → 使用默认值 (focus=100ms, animation=200ms, scroll=100ms)
 */
function normalizeSampling(config?: SamplingConfig): { focus: number; animation: number; scroll: number } | undefined {
  if (!config?.fps) return undefined;
  const ms = Math.round(1000 / config.fps);
  return { focus: ms, animation: ms, scroll: ms };
}
import { createModuleLogger } from '../utils/logger.js';

const log = createModuleLogger('timeline-manager');

type BridgePayload = {
  channel: string;
  data: unknown;
  ts?: number;
};

interface SessionTimelineState {
  window: TimelineWindow | null;
  keyframes: Keyframe[];
  bindingReady: boolean;
  initScriptReady: boolean;
  diagnosticsReady: boolean;
  runtimeUrl: string | null;
  samplingConfig?: SamplingConfig;
  pullIntervalId?: ReturnType<typeof setInterval> | null;
}

const states = new Map<string, SessionTimelineState>();
const exposedPages = new WeakSet<Page>();
const initScriptContexts = new WeakSet<BrowserContext>();
let injectBundleSourceCache: string | null | undefined;

function getState(sessionId: string): SessionTimelineState {
  let state = states.get(sessionId);
  if (!state) {
    state = {
      window: null,
      keyframes: [],
      bindingReady: false,
      initScriptReady: false,
      diagnosticsReady: false,
      runtimeUrl: null,
    };
    states.set(sessionId, state);
  }
  return state;
}

function getInjectBundleSource(): string {
  if (injectBundleSourceCache !== undefined) {
    if (!injectBundleSourceCache) {
      throw new Error('未找到 inject-bundle.js，请先运行 npm run build:inject');
    }
    return injectBundleSourceCache;
  }

  const currentDir = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(currentDir, '..', 'inject-bundle.js'),
    resolve(currentDir, '..', '..', 'dist', 'inject-bundle.js'),
    resolve(process.cwd(), 'dist', 'inject-bundle.js'),
  ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      injectBundleSourceCache = readFileSync(candidate, 'utf-8');
      return injectBundleSourceCache;
    }
  }

  injectBundleSourceCache = null;
  throw new Error('未找到 inject-bundle.js，请先运行 npm run build:inject');
}

function getActiveWindow(sessionId: string): TimelineWindow | null {
  return getState(sessionId).window;
}

function appendRawEvent(
  sessionId: string,
  event: Omit<RawEvent, 'id' | 'timestamp'> & { timestamp?: number },
): void {
  const state = getState(sessionId);
  if (!state.window || state.window.status !== 'recording') return;

  state.window.rawEvents.push({
    id: generateEventId(),
    timestamp: event.timestamp ?? unixTimeMs(),
    source: event.source,
    type: event.type,
    data: event.data,
  });
}

function handleBridgePayload(sessionId: string, payload: string): void {
  let message: BridgePayload;
  try {
    message = JSON.parse(payload) as BridgePayload;
  } catch {
    log.warn('bridge payload 解析失败: %s', payload.slice(0, 120));
    return;
  }

  const timestamp = typeof message.ts === 'number' ? message.ts : unixTimeMs();
  switch (message.channel) {
    case 'rrweb/event':
      appendRawEvent(sessionId, {
        timestamp,
        source: 'rrweb',
        type: String((message.data as any)?.type ?? 'event'),
        data: message.data,
      });
      break;
    case 'focus/change':
      appendRawEvent(sessionId, {
        timestamp,
        source: 'focus-observer',
        type: 'change',
        data: message.data,
      });
      break;
    case 'animation/sample':
      appendRawEvent(sessionId, {
        timestamp,
        source: 'animation',
        type: 'sample',
        data: message.data,
      });
      break;
    case 'animation/batch':
      // 批量模式：一次发送多帧数据
      appendRawEvent(sessionId, {
        timestamp,
        source: 'animation',
        type: 'batch',
        data: message.data,
      });
      break;
    case 'bootstrap/ready':
    case 'rrweb/started':
    case 'rrweb/stopped':
    case 'focus/started':
    case 'focus/stopped':
    case 'animation/started':
    case 'animation/stopped':
    case 'recording/started':
      appendRawEvent(sessionId, {
        timestamp,
        source: 'log',
        type: message.channel,
        data: message.data,
      });
      break;
    case 'perf/longtask':
      appendRawEvent(sessionId, {
        timestamp,
        source: 'perf',
        type: 'longtask',
        data: message.data,
      });
      break;
    case 'perf/layout-shift':
      appendRawEvent(sessionId, {
        timestamp,
        source: 'perf',
        type: 'layout-shift',
        data: message.data,
      });
      break;
    case 'rrweb/error':
    case 'perf/error':
      appendRawEvent(sessionId, {
        timestamp,
        source: 'log',
        type: 'error',
        data: { channel: message.channel, ...(message.data as Record<string, unknown>) },
      });
      break;
    default:
      break;
  }
}

async function ensureBinding(session: SessionContext, state: SessionTimelineState): Promise<void> {
  if (!exposedPages.has(session.page)) {
    await session.page.exposeBinding('__deltaScopeBridge', async (_source, payload: string) => {
      handleBridgePayload(session.id, payload);
    });
    exposedPages.add(session.page);
  }
  state.bindingReady = true;
}

async function ensureInitScript(session: SessionContext, state: SessionTimelineState): Promise<void> {
  if (!initScriptContexts.has(session.context)) {
    await session.context.addInitScript({ content: getInjectBundleSource() });
    initScriptContexts.add(session.context);
  }
  state.initScriptReady = true;
}

async function ensureRuntimeOnPage(session: SessionContext, state: SessionTimelineState): Promise<void> {
  await ensureBinding(session, state);
  await ensureInitScript(session, state);

  const hasApi = await session.page.evaluate(() => {
    return typeof (globalThis as any).__deltaScope?.startRecording === 'function';
  }).catch(() => false);

  if (!hasApi) {
    const bundleSource = getInjectBundleSource();
    try {
      await session.page.addScriptTag({ content: bundleSource });
    } catch {
      await session.page.evaluate((code) => {
        (0, eval)(code);
      }, bundleSource);
    }
  }

  state.runtimeUrl = session.page.url();
}

function attachDiagnostics(session: SessionContext, state: SessionTimelineState): void {
  if (state.diagnosticsReady) return;

  session.page.on('console', (message: ConsoleMessage) => {
    const type = message.type();
    if (type !== 'error' && type !== 'warning') return;
    appendRawEvent(session.id, {
      source: 'log',
      type,
      data: {
        text: message.text(),
        location: message.location(),
      },
    });
  });

  session.page.on('pageerror', (error: Error) => {
    appendRawEvent(session.id, {
      source: 'log',
      type: 'pageerror',
      data: { message: error.message },
    });
  });

  state.diagnosticsReady = true;
}

async function applyFocusTargets(session: SessionContext): Promise<void> {
  const focus = focusGet(session.id);
  const selectors = Array.from(new Set([
    ...(focus?.targets.map(target => target.resolvedSelector).filter((value): value is string => !!value) ?? []),
    ...(focus?.expandedNodes.map(target => target.resolvedSelector).filter((value): value is string => !!value) ?? []),
  ]));
  const watchFields = focus?.watchFields ?? [];

  await session.page.evaluate(({ selectors, watchFields }) => {
    const api = (globalThis as any).__deltaScope;
    if (!api) return;
    api.clearFocusTargets?.();
    for (const selector of selectors) {
      api.addFocusTargets?.(selector, watchFields);
    }
  }, { selectors, watchFields }).catch(() => {});
}

async function captureAndRememberKeyframe(session: SessionContext, trigger: string): Promise<Keyframe | null> {
  const state = getState(session.id);
  const window = state.window;
  if (!window) return null;

  const keyframe = await captureKeyframe(session.page, session.artifactDir, window.id, trigger);
  if (keyframe) {
    state.keyframes.push(keyframe);
    window.keyframeRefs = state.keyframes.map(item => item.filePath);
    if (!window.baseSnapshotRef) {
      window.baseSnapshotRef = keyframe.filePath;
    }
  }
  return keyframe;
}

function getFocusSelectors(sessionId: string): Set<string> {
  const focus = focusGet(sessionId);
  return new Set([
    ...(focus?.targets.map(target => target.resolvedSelector).filter((value): value is string => !!value) ?? []),
    ...(focus?.expandedNodes.map(target => target.resolvedSelector).filter((value): value is string => !!value) ?? []),
  ]);
}

async function persistCompiledArtifacts(session: SessionContext, window: TimelineWindow): Promise<void> {
  const store = new ArtifactStore(session.artifactDir);
  store.writeJson('compiled', 'timeline.json', window);
  store.writeJson('compiled', 'anomalies.json', window.anomalies);
  store.writeJson('compiled', 'keyframes.json', getState(session.id).keyframes);
}

export class TimelineManager {
  async start(session: SessionContext, sampling?: SamplingConfig): Promise<TimelineWindow> {
    const state = getState(session.id);
    if (state.window && state.window.status === 'recording') {
      throw new Error(`会话 ${session.id} 已存在录制中的时间窗`);
    }

    const focus = focusGet(session.id);
    const window: TimelineWindow = {
      id: generateWindowId(),
      sessionId: session.id,
      focusId: focus?.id ?? null,
      startTime: unixTimeMs(),
      endTime: null,
      status: 'recording',
      baseSnapshotRef: '',
      rawEvents: [],
      semanticEvents: [],
      anomalies: [],
      keyframeRefs: [],
      summary: null,
    };

    state.window = window;
    state.keyframes = [];
    state.samplingConfig = sampling;

    const normalizedSampling = normalizeSampling(sampling);

    attachDiagnostics(session, state);
    await ensureRuntimeOnPage(session, state);
    await applyFocusTargets(session);
    await session.page.evaluate(async (cfg: { focus?: number; animation?: number; scroll?: number } | undefined) => {
      await (globalThis as any).__deltaScope?.startRecording?.(cfg);
    }, normalizedSampling).catch((error) => {
      throw new Error(`启动页面录制失败: ${error instanceof Error ? error.message : String(error)}`);
    });

    await captureAndRememberKeyframe(session, 'start');
    log.info('时间窗开始录制: %s (%s)', window.id, session.id);

    // 启动拉模式循环：定时从浏览器拉取动画缓冲区
    const pullIntervalMs = 100; // 每 100ms 拉取一次
    state.pullIntervalId = setInterval(async () => {
      try {
        if (!state.window || state.window.status !== 'recording') return;
        const buffer = await session.page.evaluate(() => {
          return (globalThis as any).__deltaScope?.pullAnimationBuffer?.() ?? [];
        }).catch(() => []);
        if (Array.isArray(buffer) && buffer.length > 0) {
          for (const sample of buffer) {
            appendRawEvent(session.id, {
              source: 'animation',
              type: 'sample',
              data: { animations: [sample] },
            });
          }
        }
      } catch { /* ignore */ }
    }, pullIntervalMs);

    return window;
  }

  async refreshRecording(session: SessionContext): Promise<void> {
    const state = getState(session.id);
    if (!state.window || state.window.status !== 'recording') return;

    const currentUrl = session.page.url();
    const hasApi = await session.page.evaluate(() => {
      return typeof (globalThis as any).__deltaScope?.startRecording === 'function';
    }).catch(() => false);

    if (state.runtimeUrl === currentUrl && hasApi) return;

    await ensureRuntimeOnPage(session, state);
    await applyFocusTargets(session);
    await session.page.evaluate(async (cfg: { focus?: number; animation?: number; scroll?: number } | undefined) => {
      await (globalThis as any).__deltaScope?.startRecording?.(cfg);
    }, normalizeSampling(state.samplingConfig)).catch(() => {});
  }

  recordAction(sessionId: string, action: string, data: Record<string, unknown>): void {
    appendRawEvent(sessionId, {
      source: 'action',
      type: action,
      data,
    });
  }

  async captureActionKeyframe(session: SessionContext, action: string): Promise<void> {
    const state = getState(session.id);
    if (!state.window || state.window.status !== 'recording') return;
    await captureAndRememberKeyframe(session, action);
  }

  sample(sessionId: string): { status: TimelineWindow['status']; events: RawEvent[] } | null {
    const window = getActiveWindow(sessionId);
    if (!window) return null;
    return {
      status: window.status,
      events: window.rawEvents.slice(-50),
    };
  }

  async stop(session: SessionContext): Promise<TimelineWindow> {
    const state = getState(session.id);
    const window = state.window;
    if (!window) {
      throw new Error(`会话 ${session.id} 当前无时间窗`);
    }
    if (window.status !== 'recording') {
      return window;
    }

    await ensureRuntimeOnPage(session, state);
    await session.page.evaluate(() => {
      (globalThis as any).__deltaScope?.stopRecording?.();
    }).catch(() => {});

    // 停止拉模式循环
    if (state.pullIntervalId) {
      clearInterval(state.pullIntervalId);
      state.pullIntervalId = null;
    }

    // 最后一次拉取剩余数据
    try {
      const remaining = await session.page.evaluate(() => {
        return (globalThis as any).__deltaScope?.pullAnimationBuffer?.() ?? [];
      }).catch(() => []);
      if (Array.isArray(remaining) && remaining.length > 0) {
        for (const sample of remaining) {
          appendRawEvent(session.id, {
            source: 'animation',
            type: 'sample',
            data: { animations: [sample] },
          });
        }
      }
    } catch { /* ignore */ }

    await captureAndRememberKeyframe(session, 'stop');
    window.endTime = unixTimeMs();
    window.status = 'compiling';

    const focusSelectors = getFocusSelectors(session.id);
    const { semanticEvents, compactSummary } = compileWindow(window, focusSelectors);
    const anomalies = runAllAnomalyDetectors(semanticEvents);

    window.semanticEvents = semanticEvents;
    window.anomalies = anomalies;
    window.summary = compactSummary;
    window.keyframeRefs = state.keyframes.map(item => item.filePath);
    window.status = 'done';

    await persistCompiledArtifacts(session, window);
    log.info('时间窗编译完成: %s (%d raw / %d semantic)', window.id, window.rawEvents.length, window.semanticEvents.length);
    return window;
  }

  getDelta(sessionId: string): { semanticEvents: TimelineWindow['semanticEvents']; compactSummary: string } | null {
    const window = getActiveWindow(sessionId);
    if (!window || window.status !== 'done') return null;
    return {
      semanticEvents: window.semanticEvents,
      compactSummary: window.summary ?? '',
    };
  }

  getAnomalies(sessionId: string): TimelineWindow['anomalies'] | null {
    const window = getActiveWindow(sessionId);
    if (!window || window.status !== 'done') return null;
    return window.anomalies;
  }

  getKeyframes(sessionId: string): Keyframe[] {
    return getState(sessionId).keyframes;
  }

  exportBundle(session: SessionContext): string {
    const state = getState(session.id);
    const window = state.window;
    if (!window || window.status !== 'done') return '';
    return exportBundle(session.artifactDir, {
      sessionId: session.id,
      windowId: window.id,
      exportedAt: unixTimeMs(),
      timeline: window,
      anomalies: window.anomalies,
      keyframes: state.keyframes,
    });
  }

  clearSession(sessionId: string): void {
    states.delete(sessionId);
  }

  get activeCount(): number {
    return Array.from(states.values()).filter(state => state.window?.status === 'recording').length;
  }
}

export const timelineManager = new TimelineManager();
