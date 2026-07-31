/**
 * 聚焦引擎：focus_set/add/clear 逻辑 + 关联扩展
 * 核心特色：只追焦点元素及关联区域，节省 token
 */
import type { Page } from 'playwright';
import { createModuleLogger } from '../utils/logger.js';
import { generateSessionId } from '../utils/ids.js';
import { buildCssSelector } from './css-selector.js';

const log = createModuleLogger('focus-engine');

export type FocusTarget =
  | { mode: 'semantic'; role: string; name?: string }
  | { mode: 'selector'; selector: string }
  | { mode: 'text'; pattern: string }
  | { mode: 'relation'; anchor: string; relation: FocusRelation };

export type FocusRelation = 'parent' | 'children' | 'siblings' | 'overlay';

export type WatchField =
  | 'visibility' | 'rect' | 'style.display' | 'style.visibility' | 'style.opacity'
  | 'style.transform' | 'style.zIndex' | 'style.overflow' | 'scroll' | 'animation';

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
    if (!selector) {
      throw new Error(`无法解析聚焦目标：${describeTarget(target)}`);
    }
    const expanded = await expandRelations(
      page,
      selector,
      target.mode === 'relation' ? target.relation : undefined,
    );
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
    if (!selector) {
      throw new Error(`无法解析聚焦目标：${describeTarget(target)}`);
    }
    const expanded = await expandRelations(
      page,
      selector,
      target.mode === 'relation' ? target.relation : undefined,
    );
    newNodes.push({
      id: generateSessionId(),
      target,
      resolvedSelector: selector,
      expandedSelectors: expanded,
    });
  }

  existing.targets.push(...newNodes);
  const existingExpanded = new Set(
    existing.expandedNodes
      .map(node => node.resolvedSelector)
      .filter((selector): selector is string => !!selector),
  );
  for (const node of newNodes) {
    for (const selector of node.expandedSelectors) {
      if (existingExpanded.has(selector)) continue;
      existing.expandedNodes.push({
        id: generateSessionId(),
        target: { mode: 'selector', selector },
        resolvedSelector: selector,
        expandedSelectors: [],
      });
      existingExpanded.add(selector);
    }
  }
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
        if (await page.locator(target.selector).count() === 0) return null;
        return target.selector;
      case 'semantic': {
        // 通过 role + name 查找
        const locator = target.name
          ? page.getByRole(target.role as any, { name: new RegExp(target.name, 'i') })
          : page.getByRole(target.role as any);
        if (await locator.count() === 0) return null;
        return locator.first().evaluate(buildCssSelector).catch(() => null);
      }
      case 'text': {
        const locator = page.getByText(new RegExp(target.pattern, 'i'));
        if (await locator.count() === 0) return null;
        return locator.first().evaluate(buildCssSelector).catch(() => null);
      }
      case 'relation':
        return await page.locator(target.anchor).count() > 0 ? target.anchor : null;
    }
  } catch {
    return null;
  }
}

function describeTarget(target: FocusTarget): string {
  switch (target.mode) {
    case 'selector': return target.selector;
    case 'semantic': return `${target.role}${target.name ? `:${target.name}` : ''}`;
    case 'text': return `text:${target.pattern}`;
    case 'relation': return `${target.anchor}:${target.relation}`;
  }
}

/**
 * 关联扩展规则：
 * - 后代元素（深度限制 4 层，最多 40 个）
 * - 父容器（直到 landmark 或 body）
 * - 相邻布局元素（flex/grid siblings）
 * - 覆盖层（z-index 高于目标的 absolute/fixed 元素）
 * - SVG 根节点只展开第一层可见图层，避免把 defs/渐变 stop 变成焦点节点
 */
async function expandRelations(
  page: Page,
  selector: string | null,
  relation?: FocusRelation,
): Promise<string[]> {
  if (!selector) return [];

  try {
    return await page.evaluate(({ sel, relation }) => {
      const MAX_DESCENDANT_DEPTH = 4;
      const MAX_DESCENDANT_NODES = 40;
      const MAX_EXPANDED_NODES = 60;
      const NON_RENDERED_TAGS = new Set(['defs', 'script', 'style', 'template', 'title', 'metadata', 'desc']);

      const selectorTools = {
        escapeString(value: string): string {
          return value
            .replace(/\\/g, '\\\\')
            .replace(/"/g, '\\"')
            .replace(/\r?\n/g, '\\A ');
        },
        isUnique(candidate: string): boolean {
          try {
            return document.querySelectorAll(candidate).length === 1;
          } catch {
            return false;
          }
        },
        buildSelector(element: Element): string {
          const testId = element.getAttribute('data-testid');
          if (testId) {
            const candidate = `[data-testid="${selectorTools.escapeString(testId)}"]`;
            if (selectorTools.isUnique(candidate)) return candidate;
          }
          const id = (element as HTMLElement).id;
          if (id) {
            const candidate = `#${CSS.escape(id)}`;
            if (selectorTools.isUnique(candidate)) return candidate;
          }
          const parts: string[] = [];
          let current: Element | null = element;
          while (current && current.parentElement) {
            const tag = current.localName || current.tagName.toLowerCase();
            const siblings = Array.from(current.parentElement.children)
              .filter(sibling => sibling.localName === current!.localName);
            parts.unshift(`${tag}:nth-of-type(${Math.max(1, siblings.indexOf(current) + 1)})`);
            const candidate = parts.join(' > ');
            if (selectorTools.isUnique(candidate)) return candidate;
            current = current.parentElement;
          }
          return parts.join(' > ') || element.localName || element.tagName.toLowerCase();
        },
        isInspectable(element: Element): boolean {
          const tagName = (element.localName || element.tagName).toLowerCase();
          if (NON_RENDERED_TAGS.has(tagName)) return false;
          if (element.closest('defs,script,style,template')) return false;
          const style = getComputedStyle(element);
          return style.display !== 'none' && style.visibility !== 'hidden';
        },
        collectDescendants(parent: Element, depth: number, expanded: string[]): void {
          if (depth > MAX_DESCENDANT_DEPTH || expanded.length >= MAX_DESCENDANT_NODES) return;
          const parentTag = (parent.localName || parent.tagName).toLowerCase();
          const isSvgRoot = parent.namespaceURI === 'http://www.w3.org/2000/svg' && parentTag === 'svg';
          const isSvgElement = parent.namespaceURI === 'http://www.w3.org/2000/svg';
          // SVG 绘图组通常包含几十到几百个图元。默认聚焦组变换即可覆盖其整体运动，
          // 逐个观察 path/circle/line 会让 60fps 的属性采样成本随图元数量线性膨胀。
          if (isSvgElement && !isSvgRoot) return;
          for (const child of Array.from(parent.children)) {
            if (!selectorTools.isInspectable(child)) continue;
            expanded.push(selectorTools.buildSelector(child));
            if (expanded.length >= MAX_DESCENDANT_NODES) return;
            // SVG 根节点的直接子节点就是可观察的图层，继续深入只会引入绘图细节。
            if (isSvgRoot) continue;
            selectorTools.collectDescendants(child, depth + 1, expanded);
          }
        },
      };

      const el = document.querySelector(sel);
      if (!el) return [];

      if (relation) {
        let related: Element[] = [];
        switch (relation) {
          case 'parent':
            related = el.parentElement ? [el.parentElement] : [];
            break;
          case 'children':
            related = Array.from(el.children).filter(selectorTools.isInspectable);
            break;
          case 'siblings':
            related = el.parentElement
              ? Array.from(el.parentElement.children).filter(child => child !== el && selectorTools.isInspectable(child))
              : [];
            break;
          case 'overlay': {
            const rect = el.getBoundingClientRect();
            const zIndex = parseInt(getComputedStyle(el).zIndex || '0', 10);
            related = Array.from(document.querySelectorAll('*')).filter(candidate => {
              if (candidate === el || !selectorTools.isInspectable(candidate)) return false;
              const style = getComputedStyle(candidate);
              if (style.position !== 'absolute' && style.position !== 'fixed') return false;
              if (parseInt(style.zIndex || '0', 10) <= zIndex) return false;
              const candidateRect = candidate.getBoundingClientRect();
              return candidateRect.left < rect.right && candidateRect.right > rect.left &&
                candidateRect.top < rect.bottom && candidateRect.bottom > rect.top;
            });
            break;
          }
        }
          return [...new Set(related.map(selectorTools.buildSelector))].slice(0, 80);
      }

      const expanded: string[] = [];

      // 0. 后代元素（收集所有带 data-testid/id 的后代，最多 50 个）
      selectorTools.collectDescendants(el, 1, expanded);

      // 1. 父容器链
      let parent = el.parentElement;
      const landmarkRoles = new Set(['banner', 'navigation', 'main', 'contentinfo', 'complementary', 'search', 'form', 'region']);
      while (parent && parent !== document.body) {
        const role = parent.getAttribute('role');
        const tagName = parent.tagName.toLowerCase();
        const isLandmark = role && landmarkRoles.has(role) ||
          ['header', 'nav', 'main', 'footer', 'aside'].includes(tagName);

        expanded.push(selectorTools.buildSelector(parent));

        if (isLandmark) break;
        parent = parent.parentElement;
      }

      // 2. 同级元素（始终包含，不仅限于 flex/grid）
      const directParent = el.parentElement;
      if (directParent) {
        for (const sibling of Array.from(directParent.children)) {
          if (sibling === el) continue;
          expanded.push(selectorTools.buildSelector(sibling));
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
          expanded.push(selectorTools.buildSelector(overlay));
        }
      }

      return [...new Set(expanded)].slice(0, MAX_EXPANDED_NODES);
    }, { sel: selector, relation });
  } catch (error) {
    log.warn('关联扩展失败: %s', error instanceof Error ? error.message : String(error));
    return [];
  }
}
