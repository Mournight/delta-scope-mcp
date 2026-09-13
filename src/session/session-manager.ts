/**
 * 会话生命周期管理器
 * 管理 SessionContext 的创建、附着、列表、关闭
 */
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createModuleLogger } from '../utils/logger.js';
import { generateSessionId } from '../utils/ids.js';
import { unixTimeMs } from '../utils/time.js';
import type { SessionContext, SessionMode, SessionStatus } from './context.js';
import { launchIsolated } from './launch.js';
import { attachToExisting } from './attach.js';

const log = createModuleLogger('session-manager');

const ARTIFACTS_ROOT = join(process.cwd(), '.deltascope', 'sessions');

export class SessionManager {
  private sessions = new Map<string, SessionContext>();

  /** 创建 isolated 模式会话 */
  async create(headless: boolean = true): Promise<SessionContext> {
    const id = generateSessionId();
    const { browser, context, page } = await launchIsolated(headless);
    const artifactDir = join(ARTIFACTS_ROOT, id);
    mkdirSync(artifactDir, { recursive: true });

    const session: SessionContext = {
      id,
      mode: 'isolated',
      status: 'active',
      browser,
      context,
      page,
      cdpSession: null,
      createdAt: unixTimeMs(),
      artifactDir,
    };

    this.sessions.set(id, session);
    log.info('会话创建成功: %s (isolated)', id);
    return session;
  }

  /** 附着到已有 Chromium 实例 */
  async attach(endpointURL: string): Promise<SessionContext> {
    const id = generateSessionId();
    const { browser, context, page } = await attachToExisting(endpointURL);
    const artifactDir = join(ARTIFACTS_ROOT, id);
    mkdirSync(artifactDir, { recursive: true });

    const session: SessionContext = {
      id,
      mode: 'attached',
      status: 'active',
      browser,
      context,
      page,
      cdpSession: null,
      createdAt: unixTimeMs(),
      artifactDir,
    };

    this.sessions.set(id, session);
    log.info('会话附着成功: %s (attached)', id);
    return session;
  }

  /** 获取会话 */
  get(sessionId: string): SessionContext | undefined {
    return this.sessions.get(sessionId);
  }

  /** 列出所有活跃会话 */
  list(): Array<{ id: string; mode: SessionMode; status: SessionStatus; createdAt: number }> {
    return Array.from(this.sessions.values()).map(s => ({
      id: s.id,
      mode: s.mode,
      status: s.status,
      createdAt: s.createdAt,
    }));
  }

  /** 关闭会话并释放资源 */
  async close(sessionId: string): Promise<boolean> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      log.warn('会话不存在: %s', sessionId);
      return false;
    }

    session.status = 'closing';
    log.info('关闭会话: %s', sessionId);

    try {
      // 关闭 CDP session
      if (session.cdpSession) {
        await session.cdpSession.detach().catch(() => {});
      }

      // 关闭浏览器
      await session.browser.close().catch(() => {});

      session.status = 'closed';
      this.sessions.delete(sessionId);
      log.info('会话关闭完成: %s', sessionId);
      return true;
    } catch (error) {
      log.error('会话关闭异常: %s - %s', sessionId, error instanceof Error ? error.message : String(error));
      session.status = 'closed';
      this.sessions.delete(sessionId);
      return false;
    }
  }

  /** 关闭所有会话（graceful shutdown） */
  async closeAll(): Promise<void> {
    log.info('开始关闭所有会话，共 %d 个', this.sessions.size);
    const promises = Array.from(this.sessions.keys()).map(id => this.close(id));
    await Promise.allSettled(promises);
    log.info('所有会话关闭完成');
  }

  /** 活跃会话数量 */
  get activeCount(): number {
    return Array.from(this.sessions.values()).filter(s => s.status === 'active').length;
  }
}

/** 全局单例 */
export const sessionManager = new SessionManager();
