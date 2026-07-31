/**
 * 在浏览器上下文中生成可复用且尽量唯一的 CSS 选择器。
 * 该函数会通过 Playwright 的 evaluate 序列化执行，因此不能依赖模块外部变量。
 */
export function buildCssSelector(element: Element): string {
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
  };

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
  while (current && current.nodeType === 1) {
    const tag = current.localName || current.tagName.toLowerCase();
    const parent: HTMLElement | null = current.parentElement;
    if (!parent) {
      parts.unshift(tag);
      break;
    }

    const localName = current.localName;
    const siblings: Element[] = [];
    for (let index = 0; index < parent.children.length; index += 1) {
      const sibling = parent.children.item(index);
      if (sibling?.localName === localName) siblings.push(sibling);
    }
    const index = Math.max(1, siblings.indexOf(current) + 1);
    parts.unshift(`${tag}:nth-of-type(${index})`);

    const candidate = parts.join(' > ');
    if (selectorTools.isUnique(candidate)) return candidate;
    current = parent;
  }

  return parts.join(' > ') || element.localName || element.tagName.toLowerCase();
}
