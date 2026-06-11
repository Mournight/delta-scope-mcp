/**
 * 主入口 — 初始化所有模块
 */

document.addEventListener('DOMContentLoaded', () => {
  // 组件初始化
  if (window.ComponentModule) window.ComponentModule.initComponents();
  if (window.AnimationModule) window.AnimationModule.initWebAnimations();
  if (window.VirtualListModule) window.VirtualListModule.initVirtualList();
  if (window.DragModule) window.DragModule.initDragDrop();
  if (window.ChartModule) window.ChartModule.initCharts();
  if (window.AnomalyModule) window.AnomalyModule.initAnomalyScenarios();

  // 流式输出
  initStreamingDemo();

  // Sticky header
  initStickyHeader();

  // 动态 chips
  initDynamicChips();

  // 搜索功能
  initSearch();

  // 骨架屏切换
  initSkeletonToggle();

  // 表单交互
  initFormInteractions();

  // 动态面板内容注入
  initDynamicPanelContent();

  console.log('[AgentPlatform] 所有模块初始化完成');
});

/* ─── 流式输出演示 ─── */
function initStreamingDemo() {
  const btn = document.querySelector('[data-testid="start-stream-btn"]');
  const stopBtn = document.querySelector('[data-testid="stop-stream-btn"]');
  const container = document.querySelector('[data-testid="stream-output"]');
  const progressFill = document.querySelector('[data-testid="stream-progress"]');
  const progressText = document.querySelector('[data-testid="stream-progress-text"]');
  if (!btn || !container) return;

  let streamer = null;

  btn.addEventListener('click', () => {
    if (streamer && streamer.isRunning) return;
    const md = window.MarkdownModule;
    streamer = new md.FakeStreamer(container.parentElement, {
      charsPerSecond: 120,
      minDelay: 3,
      maxDelay: 15,
      onChunk: (current, total) => {
        const pct = Math.round(current / total * 100);
        if (progressFill) progressFill.style.width = pct + '%';
        if (progressText) progressText.textContent = pct + '%';
      },
      onComplete: () => {
        if (progressFill) progressFill.style.width = '100%';
        if (progressText) progressText.textContent = '100%';
        showToast('流式输出完成', 'success');
      },
    });
    streamer.stream(md.MARKDOWN_CONTENT);
  });

  if (stopBtn) {
    stopBtn.addEventListener('click', () => {
      if (streamer) streamer.abort();
      showToast('已停止流式输出', 'info');
    });
  }
}

/* ─── Sticky header ─── */
function initStickyHeader() {
  const header = document.querySelector('.header');
  const content = document.querySelector('[data-testid="main-content"]');
  if (!header || !content) return;
  content.addEventListener('scroll', () => {
    header.classList.toggle('scrolled', content.scrollTop > 10);
  });
}

/* ─── 动态 Chips ─── */
function initDynamicChips() {
  const input = document.querySelector('[data-testid="chip-input"]');
  const container = document.querySelector('[data-testid="chip-container"]');
  if (!input || !container) return;

  const defaultChips = ['TypeScript', 'Playwright', 'MCP', '动画检测'];
  defaultChips.forEach(text => addChip(container, text));

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && input.value.trim()) {
      addChip(container, input.value.trim());
      input.value = '';
    }
  });
}

function addChip(container, text) {
  const chip = document.createElement('span');
  chip.className = 'chip';
  chip.setAttribute('data-testid', `chip-${Date.now()}`);
  chip.innerHTML = `<span>${text}</span><span class="chip-close">×</span>`;
  container.appendChild(chip);
  chip.querySelector('.chip-close').addEventListener('click', () => {
    chip.style.transform = 'scale(0.8)';
    chip.style.opacity = '0';
    setTimeout(() => chip.remove(), 200);
  });
}

/* ─── 搜索 ─── */
function initSearch() {
  const input = document.querySelector('[data-testid="search-input"]');
  if (!input) return;
  input.addEventListener('input', () => {
    const q = input.value.toLowerCase();
    document.querySelectorAll('.card').forEach(card => {
      const text = card.textContent.toLowerCase();
      card.style.display = text.includes(q) || !q ? '' : 'none';
    });
  });
}

/* ─── 骨架屏切换 ─── */
function initSkeletonToggle() {
  const btn = document.querySelector('[data-testid="toggle-skeleton"]');
  const skeleton = document.querySelector('[data-testid="skeleton-area"]');
  const content = document.querySelector('[data-testid="skeleton-content"]');
  if (!btn || !skeleton || !content) return;

  btn.addEventListener('click', () => {
    const isLoading = skeleton.style.display !== 'none';
    skeleton.style.display = isLoading ? 'none' : 'block';
    content.style.display = isLoading ? 'block' : 'none';
    btn.textContent = isLoading ? '显示骨架屏' : '显示内容';
  });
}

/* ─── 表单交互 ─── */
function initFormInteractions() {
  const form = document.querySelector('[data-testid="demo-form"]');
  if (!form) return;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = new FormData(form);
    const entries = Object.fromEntries(data.entries());
    showToast(`表单已提交: ${JSON.stringify(entries)}`, 'success');
  });

  const range = document.querySelector('[data-testid="range-input"]');
  const rangeVal = document.querySelector('[data-testid="range-value"]');
  if (range && rangeVal) {
    range.addEventListener('input', () => {
      rangeVal.textContent = range.value;
    });
  }
}

/* ─── 动态面板内容注入 (测试 tab 切换时的 DOM 变化) ─── */
function initDynamicPanelContent() {
  const btn = document.querySelector('[data-testid="inject-panel-btn"]');
  const panel = document.querySelector('[data-testid="dynamic-panel-content"]');
  if (!btn || !panel) return;

  let injected = false;
  btn.addEventListener('click', () => {
    if (injected) {
      panel.innerHTML = '';
      injected = false;
      btn.textContent = '注入内容';
      return;
    }
    injected = true;
    btn.textContent = '清除内容';
    panel.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:10px;">
        <div class="card" data-testid="dynamic-card-1" style="animation:fadeSlideIn 0.3s ease">
          <div class="card-title">动态注入的卡片</div>
          <div class="card-desc">此内容通过 JS 动态创建，测试 node_mounted 事件</div>
        </div>
        <div class="progress-track" data-testid="dynamic-progress">
          <div class="progress-fill animated" style="width:0%"></div>
        </div>
        <div class="typing-dots" data-testid="dynamic-typing">
          <div class="typing-dot"></div>
          <div class="typing-dot"></div>
          <div class="typing-dot"></div>
        </div>
      </div>
    `;
    // 动画进度条
    setTimeout(() => {
      const fill = panel.querySelector('.progress-fill');
      if (fill) fill.style.width = '85%';
    }, 100);
  });
}

/* ─── 复杂动画 keyframe (在 CSS 中无法表达的，用 JS) ─── */
// fadeSlideIn
const style = document.createElement('style');
style.textContent = `
@keyframes fadeSlideIn {
  from { opacity: 0; transform: translateY(12px); }
  to { opacity: 1; transform: translateY(0); }
}
`;
document.head.appendChild(style);
