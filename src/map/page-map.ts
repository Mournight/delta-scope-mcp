/**
 * page_map 主逻辑：合成界面图谱
 * 合并 accessibility + DOM 数据，输出结构化页面图谱
 */
import type { Page } from 'playwright';
import { createModuleLogger } from '../utils/logger.js';
import { captureAccessibilityMap } from './accessibility-map.js';
import { searchElements } from './selector-engine.js';

const log = createModuleLogger('page-map');

export interface PageMapResult {
  title: string;
  url: string;
  viewport: { width: number; height: number } | null;
  landmarks: LandmarkItem[];
  interactives: InteractiveItem[];
  panels: PanelItem[];
  scrollContainers: ScrollContainerItem[];
  overlays: OverlayItem[];
  ariaTreeSummary: string;
  selectorHints: SelectorHint[];
}

export interface LandmarkItem {
  role: string;
  name: string | null;
  selector: string;
}

export interface InteractiveItem {
  role: string;
  name: string | null;
  selector: string;
  rect: { x: number; y: number; width: number; height: number } | null;
  visible: boolean;
}

export interface PanelItem {
  selector: string;
  rect: { x: number; y: number; width: number; height: number };
  visible: boolean;
}

export interface ScrollContainerItem {
  selector: string;
  rect: { x: number; y: number; width: number; height: number } | null;
}

export interface OverlayItem {
  selector: string;
  rect: { x: number; y: number; width: number; height: number };
  zIndex: number;
  position: string;
}

export interface SelectorHint {
  selector: string;
  role: string | null;
  name: string | null;
  stable: boolean;
}

/**
 * 生成页面结构图谱
 */
export async function generatePageMap(page: Page): Promise<PageMapResult> {
  log.info('生成页面图谱: %s', page.url());

  const [title, url, viewport, ariaResult] = await Promise.all([
    page.title().catch(() => ''),
    page.url(),
    page.viewportSize(),
    captureAccessibilityMap(page),
  ]);

  // 通过 page.evaluate 提取页面结构信息
  const structure = await page.evaluate(() => {
    const landmarks: Array<{ role: string; name: string | null; selector: string }> = [];
    const interactives: Array<{ role: string; name: string | null; selector: string; rect: any; visible: boolean }> = [];
    const panels: Array<{ selector: string; rect: any; visible: boolean }> = [];
    const scrollContainers: Array<{ selector: string; rect: any }> = [];
    const overlays: Array<{ selector: string; rect: any; zIndex: number; position: string }> = [];
    const selectorHints: Array<{ selector: string; role: string | null; name: string | null; stable: boolean }> = [];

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

    // 提取 landmarks（去重：同一元素不重复计入）
    const landmarkRoles = ['banner', 'navigation', 'main', 'contentinfo', 'complementary', 'search', 'form', 'region'];
    const landmarkSeen = new Set<Element>();
    for (const role of landmarkRoles) {
      const els = document.querySelectorAll(`[role="${role}"]`);
      // 也检查语义标签
      const tagMap: Record<string, string> = {
        banner: 'header', navigation: 'nav', main: 'main',
        contentinfo: 'footer', complementary: 'aside', search: '[type="search"]',
      };
      const tagEls = tagMap[role] ? document.querySelectorAll(tagMap[role]) : [];
      const all = [...Array.from(els), ...Array.from(tagEls)];

      for (const el of all) {
        if (landmarkSeen.has(el)) continue;
        landmarkSeen.add(el);
        const ariaLabel = el.getAttribute('aria-label');
        const selector = selectorTools.buildSelector(el);
        landmarks.push({ role, name: ariaLabel, selector });
      }
    }

    // 提取交互元素
    const interactiveSelectors = [
      'button', 'a[href]', 'input', 'select', 'textarea',
      '[role="button"]', '[role="link"]', '[role="tab"]',
      '[role="menuitem"]', '[role="checkbox"]', '[role="radio"]',
      '[role="switch"]', '[role="slider"]', '[role="textbox"]',
      '[role="searchbox"]', '[role="combobox"]', '[role="dialog"]',
      'summary', '[contenteditable]', '[tabindex]',
    ];

    const seen = new Set<Element>();
    for (const sel of interactiveSelectors) {
      const els = document.querySelectorAll(sel);
      for (const el of els) {
        if (seen.has(el)) continue;
        seen.add(el);

        const rect = el.getBoundingClientRect();
        const visible = rect.width > 0 && rect.height > 0;
        const role = el.getAttribute('role') || el.tagName.toLowerCase();
        const name = el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent?.slice(0, 80) || null;
        const testId = el.getAttribute('data-testid');
        const selector = selectorTools.buildSelector(el);

        interactives.push({
          role, name, selector,
          rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
          visible,
        });

        // 生成 selector hints
        if (testId || el.id) {
          selectorHints.push({
            selector,
            role,
            name,
            stable: !!testId || !!el.id,
          });
        }
      }
    }

    // 提取面板（有明确边界的可见容器）
    const panelCandidates = document.querySelectorAll('section, article, aside, [role="tabpanel"], [role="dialog"], .panel, .card, .modal');
    for (const el of panelCandidates) {
      const rect = el.getBoundingClientRect();
      if (rect.width > 50 && rect.height > 50) {
        const selector = selectorTools.buildSelector(el);
        panels.push({
          selector,
          rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
          visible: rect.width > 0 && rect.height > 0,
        });
      }
    }

    // 提取滚动容器
    const allEls = document.querySelectorAll('*');
    for (const el of allEls) {
      const style = getComputedStyle(el);
      const overflow = style.overflow + style.overflowY;
      if ((overflow.includes('auto') || overflow.includes('scroll')) && el.scrollHeight > el.clientHeight + 10) {
        const rect = el.getBoundingClientRect();
        const selector = selectorTools.buildSelector(el);
        scrollContainers.push({
          selector,
          rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        });
      }
    }

    // 提取 overlay（高 z-index 的绝对/固定定位元素）
    for (const el of allEls) {
      const style = getComputedStyle(el);
      const position = style.position;
      if (position !== 'absolute' && position !== 'fixed') continue;
      const zIndex = style.zIndex;
      if (zIndex === 'auto') continue;
      const z = parseInt(zIndex);
      if (z < 10) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) continue;
      const selector = selectorTools.buildSelector(el);
      overlays.push({ selector, rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height }, zIndex: z, position });
    }

    return { landmarks, interactives, panels, scrollContainers, overlays, selectorHints };
  });

  return {
    title,
    url,
    viewport,
    landmarks: structure.landmarks,
    interactives: structure.interactives,
    panels: structure.panels,
    scrollContainers: structure.scrollContainers,
    overlays: structure.overlays,
    ariaTreeSummary: ariaResult.summary,
    selectorHints: structure.selectorHints,
  };
}
