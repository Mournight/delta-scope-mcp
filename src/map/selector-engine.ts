/**
 * 多模式选择器引擎
 * 支持 semantic / css / text / relation 四种搜索模式
 */
import type { Page, Locator } from 'playwright';
import { createModuleLogger } from '../utils/logger.js';
import { buildCssSelector } from './css-selector.js';

const log = createModuleLogger('selector-engine');

export interface SearchResult {
  selector: string;
  role: string | null;
  name: string | null;
  rect: { x: number; y: number; width: number; height: number } | null;
  visible: boolean;
}

/**
 * 语义模式搜索：通过 ARIA role + accessible name 查找元素
 */
async function searchSemantic(page: Page, role: string, name?: string): Promise<SearchResult[]> {
  const results: SearchResult[] = [];
  try {
    let locator: Locator;
    if (name) {
      locator = page.getByRole(role as any, { name: new RegExp(name, 'i') });
    } else {
      locator = page.getByRole(role as any);
    }

    const count = await locator.count();
    const limit = Math.min(count, 20);

    for (let i = 0; i < limit; i++) {
      const el = locator.nth(i);
      const visible = await el.isVisible().catch(() => false);
      const box = await el.boundingBox().catch(() => null);
      const accessibleName = await el.getAttribute('aria-label').catch(() => null) ??
        await el.innerText().catch(() => '');
      const selector = await el.evaluate(buildCssSelector).catch(() => `:scope`);

      results.push({
        selector,
        role,
        name: accessibleName || null,
        rect: box ? { x: box.x, y: box.y, width: box.width, height: box.height } : null,
        visible,
      });
    }
  } catch (error) {
    log.warn('语义搜索失败: %s', error instanceof Error ? error.message : String(error));
  }
  return results;
}

/**
 * CSS 选择器模式搜索
 */
async function searchSelector(page: Page, selector: string): Promise<SearchResult[]> {
  const results: SearchResult[] = [];
  try {
    const locator = page.locator(selector);
    const count = await locator.count();
    const limit = Math.min(count, 20);

    for (let i = 0; i < limit; i++) {
      const el = locator.nth(i);
      const visible = await el.isVisible().catch(() => false);
      const box = await el.boundingBox().catch(() => null);
      const role = await el.getAttribute('role').catch(() => null);
      const accessibleName = await el.getAttribute('aria-label').catch(() => null);
      const tagName = await el.evaluate(el => el.tagName.toLowerCase()).catch(() => '');

      const stableSelector = await el.evaluate(buildCssSelector).catch(() => selector);
      results.push({
        selector: stableSelector,
        role: role ?? tagName,
        name: accessibleName || null,
        rect: box ? { x: box.x, y: box.y, width: box.width, height: box.height } : null,
        visible,
      });
    }
  } catch (error) {
    log.warn('选择器搜索失败: %s', error instanceof Error ? error.message : String(error));
  }
  return results;
}

/**
 * 文本模式搜索：通过可见文本匹配元素
 */
async function searchText(page: Page, pattern: string): Promise<SearchResult[]> {
  const results: SearchResult[] = [];
  try {
    const locator = page.getByText(new RegExp(pattern, 'i'));
    const count = await locator.count();
    const limit = Math.min(count, 20);

    for (let i = 0; i < limit; i++) {
      const el = locator.nth(i);
      const visible = await el.isVisible().catch(() => false);
      const box = await el.boundingBox().catch(() => null);
      const role = await el.getAttribute('role').catch(() => null);
      const text = await el.innerText().catch(() => '');
      const selector = await el.evaluate(buildCssSelector).catch(() => `:scope`);

      results.push({
        selector,
        role,
        name: text.slice(0, 100) || null,
        rect: box ? { x: box.x, y: box.y, width: box.width, height: box.height } : null,
        visible,
      });
    }
  } catch (error) {
    log.warn('文本搜索失败: %s', error instanceof Error ? error.message : String(error));
  }
  return results;
}

/**
 * 关系模式搜索：以某节点为中心找 parent/child/sibling/overlay
 */
async function searchRelation(page: Page, anchor: string, relation: string): Promise<SearchResult[]> {
  const results: SearchResult[] = [];
  try {
    const jsResult = await page.evaluate(({ anchor, relation }) => {
      const selectorTools = {
        escapeString(value: string): string {
          return value
            .replace(/\\/g, '\\\\')
            .replace(/"/g, '\\"')
            .replace(/\r?\n/g, '\\A ');
        },
        isUnique(selector: string): boolean {
          try {
            return document.querySelectorAll(selector).length === 1;
          } catch {
            return false;
          }
        },
        buildSelector(element: Element): string {

        const testId = element.getAttribute('data-testid');
        if (testId) {
          const selector = `[data-testid="${selectorTools.escapeString(testId)}"]`;
          if (selectorTools.isUnique(selector)) return selector;
        }

        const id = (element as HTMLElement).id;
        if (id) {
          const selector = `#${CSS.escape(id)}`;
          if (selectorTools.isUnique(selector)) return selector;
        }

        const parts: string[] = [];
        let current: Element | null = element;
        while (current && current.parentElement) {
          const tag = current.localName || current.tagName.toLowerCase();
          const siblings = Array.from(current.parentElement.children)
            .filter(sibling => sibling.localName === current!.localName);
          const index = Math.max(1, siblings.indexOf(current) + 1);
          parts.unshift(`${tag}:nth-of-type(${index})`);
          const candidate = parts.join(' > ');
          if (selectorTools.isUnique(candidate)) return candidate;
          current = current.parentElement;
        }
        return parts.join(' > ') || element.localName || element.tagName.toLowerCase();
        },
      };

      const anchorEl = document.querySelector(anchor);
      if (!anchorEl) return [];

      let targets: Element[] = [];
      switch (relation) {
        case 'parent':
          if (anchorEl.parentElement) targets = [anchorEl.parentElement];
          break;
        case 'children':
          targets = Array.from(anchorEl.children);
          break;
        case 'siblings':
          if (anchorEl.parentElement) {
            targets = Array.from(anchorEl.parentElement.children).filter(el => el !== anchorEl);
          }
          break;
        case 'overlay': {
          const anchorRect = anchorEl.getBoundingClientRect();
          const anchorZ = parseInt(getComputedStyle(anchorEl).zIndex || '0');
          targets = Array.from(document.querySelectorAll('*')).filter(el => {
            if (el === anchorEl) return false;
            const style = getComputedStyle(el);
            if (style.position !== 'absolute' && style.position !== 'fixed') return false;
            const z = parseInt(style.zIndex || '0');
            if (z <= anchorZ) return false;
            const rect = el.getBoundingClientRect();
            return rect.left < anchorRect.right && rect.right > anchorRect.left &&
                   rect.top < anchorRect.bottom && rect.bottom > anchorRect.top;
          });
          break;
        }
      }

      return targets.slice(0, 20).map(el => {
        const rect = el.getBoundingClientRect();
        return {
          selector: selectorTools.buildSelector(el),
          role: el.getAttribute('role'),
          name: el.getAttribute('aria-label') || el.textContent?.slice(0, 100) || null,
          rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
          visible: rect.width > 0 && rect.height > 0,
        };
      });
    }, { anchor, relation });

    results.push(...jsResult);
  } catch (error) {
    log.warn('关系搜索失败: %s', error instanceof Error ? error.message : String(error));
  }
  return results;
}

/**
 * 统一搜索入口
 */
export async function searchElements(
  page: Page,
  mode: 'semantic' | 'selector' | 'text' | 'relation',
  query: string,
): Promise<SearchResult[]> {
  log.debug('搜索元素: mode=%s, query=%s', mode, query);

  switch (mode) {
    case 'semantic': {
      // query 格式: "role" 或 "role:name"
      const [role, name] = query.split(':', 2);
      return searchSemantic(page, role, name);
    }
    case 'selector':
      return searchSelector(page, query);
    case 'text':
      return searchText(page, query);
    case 'relation': {
      // query 格式: "anchor:relation"
      const match = query.match(/^(.*):(parent|children|siblings|overlay)$/s);
      return searchRelation(page, match?.[1] ?? query, match?.[2] ?? 'children');
    }
    default:
      return [];
  }
}
