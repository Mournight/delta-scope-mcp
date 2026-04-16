/**
 * SessionContext 数据结构定义
 * 每个浏览器会话的完整上下文引用
 */
import type { Browser, BrowserContext, Page, CDPSession } from 'playwright';

export type SessionMode = 'isolated' | 'attached';
export type SessionStatus = 'active' | 'closing' | 'closed';

export interface SessionContext {
  /** 唯一会话 ID */
  id: string;
  /** 会话模式 */
  mode: SessionMode;
  /** 当前状态 */
  status: SessionStatus;
  /** Playwright Browser 实例 */
  browser: Browser;
  /** Playwright BrowserContext */
  context: BrowserContext;
  /** 当前活跃 Page */
  page: Page;
  /** CDP Session（可选，延迟创建） */
  cdpSession: CDPSession | null;
  /** 创建时间戳 */
  createdAt: number;
  /** artifact 存储根路径 */
  artifactDir: string;
}
