/**
 * 虚拟滚动列表
 * 覆盖: node_mounted, node_unmounted (大量 DOM 节点动态创建/销毁)
 *       rect_changed (容器尺寸变化)
 */

class VirtualList {
  constructor(container, options = {}) {
    this.container = container;
    this.itemHeight = options.itemHeight || 44;
    this.totalItems = options.totalItems || 10000;
    this.buffer = options.buffer || 10;
    this.renderItem = options.renderItem || ((i) => `<div>${i}</div>`);

    this.inner = document.createElement('div');
    this.inner.className = 'virtual-list-inner';
    this.inner.style.height = this.totalItems * this.itemHeight + 'px';
    this.container.appendChild(this.inner);

    this.container.addEventListener('scroll', () => this.render());
    this.render();
  }

  render() {
    const scrollTop = this.container.scrollTop;
    const viewHeight = this.container.clientHeight;
    const startIdx = Math.max(0, Math.floor(scrollTop / this.itemHeight) - this.buffer);
    const endIdx = Math.min(this.totalItems, Math.ceil((scrollTop + viewHeight) / this.itemHeight) + this.buffer);

    // 清除旧节点
    this.inner.innerHTML = '';

    for (let i = startIdx; i < endIdx; i++) {
      const el = document.createElement('div');
      el.className = 'vlist-item';
      el.style.top = i * this.itemHeight + 'px';
      el.style.height = this.itemHeight + 'px';
      el.setAttribute('data-testid', `vitem-${i}`);
      el.innerHTML = this.renderItem(i);
      this.inner.appendChild(el);
    }
  }
}

function initVirtualList() {
  const container = document.querySelector('[data-testid="virtual-list"]');
  if (!container) return;

  const colors = ['#3b82f6', '#8b5cf6', '#ec4899', '#22c55e', '#eab308', '#06b6d4', '#f97316'];
  const names = ['Alice', 'Bob', 'Charlie', 'Diana', 'Eve', 'Frank', 'Grace', 'Hank', 'Ivy', 'Jack'];

  new VirtualList(container, {
    totalItems: 10000,
    itemHeight: 44,
    renderItem: (i) => {
      const color = colors[i % colors.length];
      const name = names[i % names.length];
      return `
        <div class="vlist-avatar" style="background:${color}">${name[0]}</div>
        <div>
          <div style="font-weight:500;font-size:13px">${name} #${i + 1}</div>
          <div style="font-size:11px;color:#64748b">Agent · 模型: gpt-${(i % 4) + 3}.5-turbo</div>
        </div>
      `;
    },
  });
}

window.VirtualListModule = { initVirtualList };
