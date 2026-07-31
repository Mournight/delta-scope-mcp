/**
 * 开发态工具热更新。
 *
 * stdio 客户端不会因为源码文件变化自动重启服务进程，因此这里保留工具名，
 * 通过 SDK 的 RegisteredTool.update() 替换描述、schema 和 callback。
 */
import { watch, type FSWatcher } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { RegisteredTool } from '@modelcontextprotocol/sdk/server/mcp.js';
import { createModuleLogger } from '../utils/logger.js';

const log = createModuleLogger('tool-hot-reload');

type ToolConfig = {
  title?: string;
  description?: string;
  inputSchema?: unknown;
  outputSchema?: unknown;
  annotations?: unknown;
  _meta?: Record<string, unknown>;
};

type ToolCallback = (...args: any[]) => any;
type RegisterTool = (name: string, config: ToolConfig, callback: ToolCallback) => RegisteredTool;
type ReloadableServer = McpServer & { registerTool: RegisterTool };
type RegisterToolsModule = { registerTools(server: McpServer): void | Promise<void> };

export interface ToolHotReload {
  close(): void;
}

function isDevelopmentMode(): boolean {
  return process.env.DELTA_SCOPE_DEV === '1';
}

function getRawShape(schema: unknown): Record<string, unknown> | undefined {
  if (!schema || typeof schema !== 'object') return undefined;
  const candidate = (schema as { shape?: unknown }).shape;
  if (candidate && typeof candidate === 'object') {
    return candidate as Record<string, unknown>;
  }
  return undefined;
}

function getSourceFiles(): string[] {
  return [
    fileURLToPath(new URL('./register-tools.ts', import.meta.url)),
    fileURLToPath(new URL('./schemas.ts', import.meta.url)),
  ];
}

class ReloadableToolRegistry implements ToolHotReload {
  private readonly originalRegisterTool: RegisterTool;
  private readonly tools = new Map<string, RegisteredTool>();
  private readonly watchers: FSWatcher[];
  private reloadTimer: ReturnType<typeof setTimeout> | undefined;
  private reloadInFlight: Promise<void> | null = null;
  private closed = false;
  private currentNames: Set<string> | null = null;

  constructor(private readonly server: McpServer) {
    const reloadableServer = server as ReloadableServer;
    this.originalRegisterTool = reloadableServer.registerTool.bind(server);
    reloadableServer.registerTool = ((name, config, callback) => {
      const existing = this.tools.get(name);
      if (!existing) {
        const registered = this.originalRegisterTool(name, config, callback);
        this.tools.set(name, registered);
        this.currentNames?.add(name);
        return registered;
      }

      this.currentNames?.add(name);
      const updates: Record<string, unknown> = {
        callback,
        description: config.description,
      };
      if (config.title !== undefined) updates.title = config.title;
      if (config.annotations !== undefined) updates.annotations = config.annotations;
      if (config._meta !== undefined) updates._meta = config._meta;

      const inputShape = getRawShape(config.inputSchema);
      if (inputShape) updates.paramsSchema = inputShape;
      const outputShape = getRawShape(config.outputSchema);
      if (outputShape) updates.outputSchema = outputShape;

      try {
        existing.update(updates as Parameters<RegisteredTool['update']>[0]);
      } catch (error) {
        log.error('工具 %s 热更新失败，保留旧处理器: %s', name, error instanceof Error ? error.message : String(error));
      }
      return existing;
    }) as RegisterTool;

    this.watchers = getSourceFiles().map(sourceFile => watch(sourceFile, { persistent: true }, (_eventType, filename) => {
      if (this.closed) return;
      log.debug('检测到工具源文件变化: %s', filename ?? sourceFile);
      this.scheduleReload();
    }));
  }

  async load(): Promise<void> {
    await this.reload(true);
  }

  close(): void {
    this.closed = true;
    if (this.reloadTimer) clearTimeout(this.reloadTimer);
    this.reloadTimer = undefined;
    for (const watcher of this.watchers) watcher.close();
  }

  private scheduleReload(): void {
    if (this.reloadTimer) clearTimeout(this.reloadTimer);
    this.reloadTimer = setTimeout(() => {
      this.reloadTimer = undefined;
      void this.reload(false);
    }, 120);
  }

  private async reload(initial: boolean): Promise<void> {
    if (this.closed) return;
    if (this.reloadInFlight) {
      await this.reloadInFlight;
      return;
    }

    const work = this.reloadModule(initial);
    this.reloadInFlight = work;
    try {
      await work;
    } finally {
      if (this.reloadInFlight === work) this.reloadInFlight = null;
    }
  }

  private async reloadModule(initial: boolean): Promise<void> {
    const moduleUrl = new URL('./register-tools.js', import.meta.url);
    if (isDevelopmentMode()) {
      moduleUrl.searchParams.set('deltaScopeReload', String(Date.now()));
    }

    let module: RegisterToolsModule;
    try {
      module = await import(moduleUrl.href) as RegisterToolsModule;
    } catch (error) {
      log.error('工具模块加载失败，保留旧工具: %s', error instanceof Error ? error.message : String(error));
      if (initial) throw error;
      return;
    }

    const names = new Set<string>();
    this.currentNames = names;
    try {
      await module.registerTools(this.server);
    } catch (error) {
      log.error('工具模块注册失败，保留旧工具: %s', error instanceof Error ? error.message : String(error));
      if (initial) throw error;
      return;
    } finally {
      this.currentNames = null;
    }

    if (!initial) {
      for (const [name, registered] of this.tools) {
        if (names.has(name)) continue;
        registered.remove();
        this.tools.delete(name);
      }
      log.info('工具热更新完成，共 %d 个工具', this.tools.size);
    }
  }
}

/** 注册工具；开发态额外监听工具描述/schema/处理器变化。 */
export async function registerToolsWithHotReload(server: McpServer): Promise<ToolHotReload> {
  if (!isDevelopmentMode()) {
    const module = await import('./register-tools.js') as RegisterToolsModule;
    await module.registerTools(server);
    return { close: () => {} };
  }

  const registry = new ReloadableToolRegistry(server);
  await registry.load();
  log.info('开发态工具热更新已启用');
  return registry;
}
