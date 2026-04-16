/**
 * CDP Page.getLayoutMetrics 封装
 */
import type { CDPSession } from 'playwright';
import { createModuleLogger } from '../utils/logger.js';

const log = createModuleLogger('cdp-page');

export interface LayoutMetrics {
  viewportWidth: number;
  viewportHeight: number;
  contentWidth: number;
  contentHeight: number;
}

/**
 * 获取页面布局度量
 */
export async function getLayoutMetrics(cdpSession: CDPSession): Promise<LayoutMetrics> {
  const result = await cdpSession.send('Page.getLayoutMetrics') as any;
  return {
    viewportWidth: result.cssViewportWidth ?? result.viewportWidth ?? 0,
    viewportHeight: result.cssViewportHeight ?? result.viewportHeight ?? 0,
    contentWidth: result.cssContentSize?.width ?? result.contentSize?.width ?? 0,
    contentHeight: result.cssContentSize?.height ?? result.contentSize?.height ?? 0,
  };
}
