/**
 * 聚焦引擎：focus_set/add/clear 逻辑 + 关联扩展
 * 核心特色：只追焦点元素及关联区域，节省 token
 */
import type { Page } from 'playwright';
import { createModuleLogger } from '../utils/logger.js';
import { generateSessionId } from '../utils/ids.js';

const log = createModuleLogger('focus-engine');

export type FocusTarget =
  | { mode: 'semantic'; role: string; name?: string }
  | { mode: 'selector'; selector: string }
  | { mode: 'text'; pattern: string }
  | { mode: 'relation'; anchor: string; relation: 'parent' | 'children' | 'siblings' | 'overlay' };

export type WatchField =
  | 'visibility' | 'rect' | 'style.display' | 'style.visibility' | 'style.opacity'
  | 'style.transform' | 'style.zIndex' | 'style.overflow' | 'scroll' | 'animation'
  | 'layout_shift' | 'longtask' | 'console_error';

export interface FocusNode {
  id: string;
  target: FocusTarget;
  resolvedSelector: string | null;
  expandedSelectors: string[];
}

export interface FocusConfig {
  id: string;
  targets: FocusNode[];
  watchFields: WatchField[];
  expandedNodes: FocusNode[];
}

/** 每个会话的聚焦状态 */
const focusStates = new Map<string, FocusConfig>();

/**
 * 设置聚焦目标（覆盖已有）
 */
export async function focusSet(
  sessionId: string,
  page: Page,
  targets: FocusTarget[],
  watchFields?: WatchField[],
): Promise<FocusConfig> {
  const nodes: FocusNode[] = [];

  for (const target of targets) {
    const selector = await resolveSelector(page, target);
    const expanded = await expandRelations(page, selector);
    nodes.push({
      id: generateSessionId(), // 复用 ID 生成器
      target,
      resolvedSelector: selector,
      expandedSelectors: expanded,
    });
  }

  // 合并所有 expanded 节点
  const allExpandedSelectors = new Set<string>();
  for (const node of nodes) {
    for (const sel of node.expandedSelectors) {
      allExpandedSelectors.add(sel);
    }
  }

  const expandedNodes: FocusNode[] = Array.from(allExpandedSelectors).map(sel => ({
    id: generateSessionId(),
    target: { mode: 'selector', selector: sel },
    resolvedSelector: sel,
    expandedSelectors: [],
  }));

  const config: FocusConfig = {
    id: generateSessionId(),
    targets: nodes,
    watchFields: watchFields ?? ['visibility', 'rect', 'style.opacity', 'style.transform'],
    expandedNodes,
  };

  focusStates.set(sessionId, config);
  log.info('聚焦设置完成: %d 个目标, %d 个关联节点', nodes.length, expandedNodes.length);
  return config;
}

/**
 * 追加聚焦目标
 */
export async function focusAdd(
  sessionId: string,
  page: Page,
  targets: FocusTarget[],
): Promise<FocusConfig | null> {
  const existing = focusStates.get(sessionId);
  if (!existing) return null;

  const newNodes: FocusNode[] = [];
  for (const target of targets) {
    const selector = await resolveSelector(page, target);
    const expanded = await expandRelations(page, selector);
    newNodes.push({
      id: generateSessionId(),
      target,
      resolvedSelector: selector,
      expandedSelectors: expanded,
    });
  }

  existing.targets.push(...newNodes);
  log.info('追加 %d 个聚焦目标', newNodes.length);
  return existing;
}

/**
 * 清除所有聚焦
 */
export function focusClear(sessionId: string): boolean {
  return focusStates.delete(sessionId);
}

/**
 * 获取当前聚焦配置
 */
export function focusGet(sessionId: string): FocusConfig | null {
  return focusStates.get(sessionId) ?? null;
}

/**
 * 预览聚焦范围
 */
export function focusPreview(sessionId: string): FocusConfig | null {
  return focusStates.get(sessionId) ?? null;
}

/**
 * 解析 FocusTarget 为 CSS 选择器
 */
async function resolveSelector(page: Page, target: FocusTarget): Promise<string | null> {
  try {
    switch (target.mode) {
      case 'selector':
        return target.selector;
      case 'semantic': {
        // 通过 role + name 查找
        const locator = target.name
          ? page.getByRole(target.role as any, { name: new RegExp(target.name, 'i') })
          : page.getByRole(target.role as any);
        const testId = await locator.first().getAttribute('data-testid').catch(() => null);
        const id = await locator.first().getAttribute('id').catch(() => null);
        return testId ? `[data-testid="${testId}"]` : (id ? `#${id}` : null);
      }
      case 'text': {
        const locator = page.getByText(new RegExp(target.pattern, 'i'));
        const testId = await locator.first().getAttribute('data-testid').catch(() => null);
        return testId ? `[data-testid="${testId}"]` : null;
      }
      case 'relation':
        return target.anchor;
    }
  } catch {
    return null;
  }
}

/**
 * 关联扩展规则：
 * - 后代元素（深度限制 3 层，最多 30 个）
 * - 父容器（直到 landmark 或 body）
 * - 相邻布局元素（flex/grid siblings）
 * - 覆盖层（z-index 高于目标的 absolute/fixed 元素）
 */
async function expandRelations(page: Page, selector: string | null): Promise<string[]> {
  if (!selector) return [];

  try {
    return await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el) return [];

      const expanded: string[] = [];

      // 0. 后代元素（收集所有带 data-testid/id 的后代，最多 50 个）
      function collectDescendants(parent: Element, depth: number) {
        if (depth > 6 || expanded.length >= 50) return;
        for (const child of Array.from(parent.children)) {
          const testId = child.getAttribute('data-testid');
          const id = (child as HTMLElement).id;
          const childSel = testId ? `[data-testid="${testId}"]` : (id ? `#${id}` : null);
          if (childSel) expanded.push(childSel);
          collectDescendants(child, depth + 1);
        }
      }
      collectDescendants(el, 1);

      // 1. 父容器链
      let parent = el.parentElement;
      const landmarkRoles = new Set(['banner', 'navigation', 'main', 'contentinfo', 'complementary', 'search', 'form', 'region']);
      while (parent && parent !== document.body) {
        const role = parent.getAttribute('role');
        const tagName = parent.tagName.toLowerCase();
        const isLandmark = role && landmarkRoles.has(role) ||
          ['header', 'nav', 'main', 'footer', 'aside'].includes(tagName);

        const testId = parent.getAttribute('data-testid');
        const id = parent.id;
        const parentSel = testId ? `[data-testid="${testId}"]` : (id ? `#${id}` : tagName);
        expanded.push(parentSel);

        if (isLandmark) break;
        parent = parent.parentElement;
      }

      // 2. 同级元素（始终包含，不仅限于 flex/grid）
      const directParent = el.parentElement;
      if (directParent) {
        for (const sibling of Array.from(directParent.children)) {
          if (sibling === el) continue;
          const testId = sibling.getAttribute('data-testid');
          const id = (sibling as HTMLElement).id;
          if (testId) expanded.push(`[data-testid="${testId}"]`);
          else if (id) expanded.push(`#${id}`);
        }
      }

      // 3. 覆盖层
      const elRect = el.getBoundingClientRect();
      const elZ = parseInt(getComputedStyle(el).zIndex || '0');
      for (const overlay of Array.from(document.querySelectorAll('*'))) {
        if (overlay === el) continue;
        const style = getComputedStyle(overlay);
        if (style.position !== 'absolute' && style.position !== 'fixed') continue;
        const z = parseInt(style.zIndex || '0');
        if (z <= elZ) continue;
        const rect = overlay.getBoundingClientRect();
        if (rect.left < elRect.right && rect.right > elRect.left &&
            rect.top < elRect.bottom && rect.bottom > elRect.top) {
          const testId = overlay.getAttribute('data-testid');
          const id = (overlay as HTMLElement).id;
          if (testId) expanded.push(`[data-testid="${testId}"]`);
          else if (id) expanded.push(`#${id}`);
        }
      }

      return [...new Set(expanded)].slice(0, 80);
    }, selector);
  } catch (error) {
    log.warn('关联扩展失败: %s', error instanceof Error ? error.message : String(error));
    return [];
  }
}
