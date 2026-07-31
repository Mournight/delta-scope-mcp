/**
 * 生成浏览器端可复用的 CSS 选择器。
 * 运行时事件会把该选择器交给 Node 侧的 Playwright，因此不能返回内部定位语法。
 */
export function buildCssSelector(element: Element): string {
  const escapeString = (value: string): string => value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, '\\A ');

  const isUnique = (selector: string): boolean => {
    try {
      return document.querySelectorAll(selector).length === 1;
    } catch {
      return false;
    }
  };

  const testId = element.getAttribute('data-testid');
  if (testId) {
    const selector = `[data-testid="${escapeString(testId)}"]`;
    if (isUnique(selector)) return selector;
  }

  const id = (element as HTMLElement).id;
  if (id) {
    const selector = `#${CSS.escape(id)}`;
    if (isUnique(selector)) return selector;
  }

  const parts: string[] = [];
  let current: Element | null = element;
  while (current && current.parentElement) {
    const tag = current.localName || current.tagName.toLowerCase();
    const siblings = Array.from(current.parentElement.children)
      .filter(sibling => sibling.localName === current!.localName);
    parts.unshift(`${tag}:nth-of-type(${Math.max(1, siblings.indexOf(current) + 1)})`);
    const candidate = parts.join(' > ');
    if (isUnique(candidate)) return candidate;
    current = current.parentElement;
  }

  return parts.join(' > ') || element.localName || element.tagName.toLowerCase();
}
