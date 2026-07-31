import { existsSync, readFileSync, statSync } from 'node:fs';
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

export interface NormalizedSampling {
  focus: number;
  animation: number;
  scroll: number;
}

/**
 * 规范化采样配置：fps 转为 ms
 * fps=60 → 16.666ms (rAF 逐帧)
 * fps=30 → 33.333ms (setInterval)
 * fps=10 → 100ms (setInterval)
 * fps=1  → 1000ms (setInterval)
 * 不传 → 使用默认值 (focus=100ms, animation=200ms, scroll=100ms)
 */
export function normalizeSampling(config?: SamplingConfig): NormalizedSampling | undefined {
  if (!config?.fps) return undefined;
  const ms = 1000 / config.fps;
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
  pullTimerId?: ReturnType<typeof setTimeout> | null;
  pullRunId: number;
  pullInFlight?: Promise<void>;
  runtimeRevision: string | null;
  initScriptRevision: string | null;
}

const states = new Map<string, SessionTimelineState>();
const exposedPages = new WeakSet<Page>();
const initScriptContexts = new WeakSet<BrowserContext>();
type InjectBundle = { source: string; revision: string };
let injectBundleCache: InjectBundle | null | undefined;

function isDevelopmentMode(): boolean {
  return process.env.DELTA_SCOPE_DEV === '1';
}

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
      runtimeRevision: null,
      initScriptRevision: null,
      pullRunId: 0,
    };
    states.set(sessionId, state);
  }
  return state;
}

async function getInjectBundle(): Promise<InjectBundle> {
  const currentDir = dirname(fileURLToPath(import.meta.url));
  if (isDevelopmentMode()) {
    const sourceRoot = resolve(currentDir, '..', 'runtime', 'inject');
    const entryPoint = resolve(sourceRoot, 'bootstrap.ts');
    const sourceFiles = [
      'bootstrap.ts', 'animations.ts', 'bridge.ts', 'css-selector.ts',
      'focus-observer.ts', 'perf.ts', 'rrweb-recorder.ts',
    ].map(file => resolve(sourceRoot, file));
    const revision = sourceFiles.map(file => {
      const stat = statSync(file);
      return `${file}:${stat.mtimeMs}:${stat.size}`;
    }).join('|');

    if (injectBundleCache && injectBundleCache.revision === revision) {
      return injectBundleCache;
    }

    const { build } = await import('esbuild');
    const result = await build({
      entryPoints: [entryPoint],
      bundle: true,
      format: 'iife',
      write: false,
      platform: 'browser',
      target: 'es2020',
      external: [],
      minify: false,
      sourcemap: false,
    });
    const output = result.outputFiles?.[0]?.text;
    if (!output) throw new Error('开发模式无法生成 inject bundle');
    injectBundleCache = { source: output, revision };
    return injectBundleCache;
  }

  if (injectBundleCache !== undefined) {
    if (!injectBundleCache) {
      throw new Error('未找到 inject-bundle.js，请先运行 npm run build:inject');
    }
    return injectBundleCache;
  }

  const candidates = [
    resolve(currentDir, '..', 'inject-bundle.js'),
    resolve(currentDir, '..', '..', 'dist', 'inject-bundle.js'),
    resolve(process.cwd(), 'dist', 'inject-bundle.js'),
  ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      injectBundleCache = { source: readFileSync(candidate, 'utf-8'), revision: candidate };
      return injectBundleCache;
    }
  }

  injectBundleCache = null;
  throw new Error('未找到 inject-bundle.js，请先运行 npm run build:inject');
}

function getActiveWindow(sessionId: string): TimelineWindow | null {
  return getState(sessionId).window;
}

function appendRawEvent(
  sessionId: string,
  event: Omit<RawEvent, 'id' | 'timestamp'> & { timestamp?: number },
): void {
  const state = states.get(sessionId);
  if (!state || !state.window || state.window.status !== 'recording') return;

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

async function ensureInitScript(
  session: SessionContext,
  state: SessionTimelineState,
  bundle: InjectBundle,
): Promise<void> {
  const shouldAdd = !initScriptContexts.has(session.context) ||
    (isDevelopmentMode() && state.initScriptRevision !== bundle.revision);
  if (shouldAdd) {
    await session.context.addInitScript({ content: bundle.source });
    initScriptContexts.add(session.context);
    state.initScriptRevision = bundle.revision;
  }
  state.initScriptReady = true;
}

async function ensureRuntimeOnPage(session: SessionContext, state: SessionTimelineState): Promise<void> {
  const bundle = await getInjectBundle();
  await ensureBinding(session, state);
  await ensureInitScript(session, state, bundle);

  const hasApi = await session.page.evaluate(() => {
    return typeof (globalThis as any).__deltaScope?.startRecording === 'function';
  }).catch(() => false);

  const shouldReloadRuntime = !hasApi ||
    (isDevelopmentMode() && state.runtimeRevision !== bundle.revision);
  if (shouldReloadRuntime) {
    if (hasApi && isDevelopmentMode()) {
      await session.page.evaluate(() => {
        (globalThis as any).__deltaScope?.stopRecording?.();
      }).catch(() => {});
    }
    try {
      await session.page.addScriptTag({ content: bundle.source });
    } catch {
      await session.page.evaluate((code) => {
        (0, eval)(code);
      }, bundle.source);
    }
    state.runtimeRevision = bundle.revision;
  } else if (state.runtimeRevision === null) {
    // 页面可能由 init script 提前注入；首次确认 API 后记录当前 bundle 版本。
    state.runtimeRevision = bundle.revision;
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
    api.setFocusedSelectors?.(selectors);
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

function getAnimationSampleTimestamp(sample: unknown): number | undefined {
  const value = (sample as { sampledAt?: unknown } | null)?.sampledAt;
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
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

    // 启动拉模式循环：定时从浏览器拉取动画缓冲区。
    // 使用串行 setTimeout，避免 page.evaluate 较慢时出现重叠拉取。
    const pullIntervalMs = Math.min(100, Math.max(16, normalizedSampling?.animation ?? 100));
    let pullInFlight = false;
    state.pullRunId += 1;
    const pullRunId = state.pullRunId;
    const schedulePull = () => {
      state.pullTimerId = setTimeout(() => {
        const promise = pull();
        state.pullInFlight = promise;
        void promise.then(
          () => { if (state.pullInFlight === promise) state.pullInFlight = undefined; },
          () => { if (state.pullInFlight === promise) state.pullInFlight = undefined; },
        );
      }, pullIntervalMs);
    };
    const pull = async () => {
      if (state.pullRunId !== pullRunId || !state.window || state.window.status !== 'recording') return;
      if (!pullInFlight) {
        pullInFlight = true;
        try {
          const buffer = await session.page.evaluate(() => {
            return (globalThis as any).__deltaScope?.pullAnimationBuffer?.() ?? [];
          }).catch(() => []);
          if (state.pullRunId === pullRunId && state.window?.status === 'recording' && Array.isArray(buffer)) {
            for (const sample of buffer) {
              appendRawEvent(session.id, {
                timestamp: getAnimationSampleTimestamp(sample),
                source: 'animation',
                type: 'sample',
                data: { animations: [sample] },
              });
            }
          }
        } catch {
          // 页面关闭或导航期间，下一次时间窗会重新建立采集器。
        } finally {
          pullInFlight = false;
        }
      }
      if (state.pullRunId === pullRunId && state.window?.status === 'recording') {
        schedulePull();
      }
    };
    state.pullTimerId = setTimeout(() => {
      const promise = pull();
      state.pullInFlight = promise;
      void promise.then(
        () => { if (state.pullInFlight === promise) state.pullInFlight = undefined; },
        () => { if (state.pullInFlight === promise) state.pullInFlight = undefined; },
      );
    }, 0);

    return window;
  }

  async refreshRecording(session: SessionContext): Promise<void> {
    const state = getState(session.id);
    if (!state.window || state.window.status !== 'recording') return;

    const currentUrl = session.page.url();
    const currentBundle = isDevelopmentMode() ? await getInjectBundle() : null;
    const hasApi = await session.page.evaluate(() => {
      return typeof (globalThis as any).__deltaScope?.startRecording === 'function';
    }).catch(() => false);

    const bundleChanged = currentBundle !== null && state.runtimeRevision !== currentBundle.revision;
    if (state.runtimeUrl === currentUrl && hasApi && !bundleChanged) return;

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

    // 停止拉模式循环，并等待已经发出的最后一次浏览器读取。
    state.pullRunId += 1;
    if (state.pullTimerId) {
      clearTimeout(state.pullTimerId);
      state.pullTimerId = null;
    }
    await state.pullInFlight?.catch(() => {});
    state.pullInFlight = undefined;

    // 最后一次拉取剩余数据
    try {
      const remaining = await session.page.evaluate(() => {
        return (globalThis as any).__deltaScope?.pullAnimationBuffer?.() ?? [];
      }).catch(() => []);
      if (Array.isArray(remaining) && remaining.length > 0) {
        for (const sample of remaining) {
          appendRawEvent(session.id, {
            timestamp: getAnimationSampleTimestamp(sample),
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

    try {
      const focusSelectors = getFocusSelectors(session.id);
      const { semanticEvents, compactSummary } = compileWindow(window, focusSelectors);
      const anomalies = runAllAnomalyDetectors(semanticEvents);

      window.semanticEvents = semanticEvents;
      window.anomalies = anomalies;
      window.summary = compactSummary;
      window.keyframeRefs = state.keyframes.map(item => item.filePath);
      window.status = 'done';

      await persistCompiledArtifacts(session, window);
    } catch (error) {
      window.status = 'failed';
      window.error = error instanceof Error ? error.message : String(error);
      await persistCompiledArtifacts(session, window).catch(() => {});
      log.error('时间窗编译失败: %s - %s', window.id, window.error);
      throw error;
    }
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
    const state = states.get(sessionId);
    if (state) {
      state.pullRunId += 1;
      if (state.pullTimerId) clearTimeout(state.pullTimerId);
      state.pullTimerId = null;
    }
    states.delete(sessionId);
  }

  get activeCount(): number {
    return Array.from(states.values()).filter(state => state.window?.status === 'recording').length;
  }
}

export const timelineManager = new TimelineManager();
