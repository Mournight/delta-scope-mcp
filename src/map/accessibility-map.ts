/**
 * Playwright accessibility / aria snapshot 采集
 * 使用 page.ariaSnapshot({ mode: 'ai' }) 获取 AI 优化的无障碍树
 */
import type { Page } from 'playwright';
import { createModuleLogger } from '../utils/logger.js';

const log = createModuleLogger('accessibility-map');

export interface AccessibilityMapResult {
  /** AI 优化的 ARIA 快照文本 */
  ariaSnapshot: string;
  /** 精简版摘要 */
  summary: string;
}

/**
 * 采集页面的 ARIA 无障碍树快照
 */
export async function captureAccessibilityMap(page: Page): Promise<AccessibilityMapResult> {
  log.debug('采集 ARIA 快照...');

  let ariaSnapshot = '';
  try {
    // 使用 Playwright 的 ariaSnapshot API（AI 优化模式）
    ariaSnapshot = await page.ariaSnapshot({ mode: 'ai' });
  } catch {
    // 降级：使用默认模式
    try {
      ariaSnapshot = await page.ariaSnapshot();
    } catch (error) {
      log.warn('ARIA 快照采集失败: %s', error instanceof Error ? error.message : String(error));
    }
  }

  // 生成精简摘要：提取顶层结构
  const summary = generateAriaSummary(ariaSnapshot);

  return { ariaSnapshot, summary };
}

/**
 * 从 ARIA 快照提取精简摘要
 * 只保留顶层 landmark 和关键交互元素
 */
function generateAriaSummary(snapshot: string): string {
  if (!snapshot) return '(空)';

  const lines = snapshot.split('\n');
  const topElements: string[] = [];

  for (const line of lines) {
    // 只取顶层（无缩进或一级缩进）
    const trimmed = line.trimStart();
    if (trimmed === line || line.startsWith('- ') && !line.startsWith('  ')) {
      topElements.push(trimmed);
    }
    if (topElements.length >= 30) break;
  }

  return topElements.join('\n');
}
