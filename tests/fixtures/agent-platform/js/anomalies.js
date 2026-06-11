/**
 * 异常注入模块 — 专门为 delta-scope 8 种异常检测设计
 * 每个场景对应一种异常类型，确保检测器能捕获
 */

function initAnomalyScenarios() {
  initVisibilityAnomaly();
  initGeometryAnomaly();
  initAnimationMismatch();
  initLayoutInstability();
  initMainThreadJank();
  initScrollLinkedIssue();
  initStateRenderMismatch();
  initStackingAnomaly();
}

/* ─── 1. visibility_anomaly: 元素挂载但长时间不可见 (>500ms) ─── */
function initVisibilityAnomaly() {
  const btn = document.querySelector('[data-testid="trigger-visibility-anomaly"]');
  if (!btn) return;
  btn.addEventListener('click', () => {
    const container = document.querySelector('[data-testid="anomaly-output"]');
    if (!container) return;
    // 创建一个元素但保持 display:none
    const el = document.createElement('div');
    el.setAttribute('data-testid', 'anomaly-hidden-element');
    el.className = 'anomaly-hidden-mount';
    el.textContent = '此元素已挂载但不可见 (visibility_anomaly)';
    container.appendChild(el);
    showToast('已创建隐藏挂载元素 (visibility_anomaly)', 'warning');
    // 2 秒后恢复可见
    setTimeout(() => { el.style.display = 'block'; }, 2500);
  });
}

/* ─── 2. geometry_anomaly: 尺寸为 0 或位置偏移 ─── */
function initGeometryAnomaly() {
  const btn = document.querySelector('[data-testid="trigger-geometry-anomaly"]');
  if (!btn) return;
  btn.addEventListener('click', () => {
    const container = document.querySelector('[data-testid="anomaly-output"]');
    if (!container) return;
    // 尺寸为 0
    const zero = document.createElement('div');
    zero.setAttribute('data-testid', 'anomaly-zero-size-element');
    zero.className = 'anomaly-zero-size';
    zero.textContent = '零尺寸';
    container.appendChild(zero);
    // 位置偏移
    const offscreen = document.createElement('div');
    offscreen.setAttribute('data-testid', 'anomaly-offscreen-element');
    offscreen.className = 'anomaly-offscreen';
    offscreen.textContent = '屏幕外';
    offscreen.style.position = 'absolute';
    offscreen.style.left = '-500px';
    offscreen.style.top = '-500px';
    offscreen.style.width = '100px';
    offscreen.style.height = '100px';
    offscreen.style.background = 'red';
    container.appendChild(offscreen);
    showToast('已创建几何异常元素', 'warning');
  });
}

/* ─── 3. animation_mismatch: 动画启动但无样式变化 ─── */
function initAnimationMismatch() {
  const btn = document.querySelector('[data-testid="trigger-animation-mismatch"]');
  if (!btn) return;
  btn.addEventListener('click', () => {
    const container = document.querySelector('[data-testid="anomaly-output"]');
    if (!container) return;
    // 动画启动但无实际变化
    const noop = document.createElement('div');
    noop.setAttribute('data-testid', 'anomaly-anim-noop-element');
    noop.className = 'anomaly-anim-noop';
    noop.textContent = '无操作动画 (animation_mismatch)';
    noop.style.padding = '10px';
    noop.style.marginTop = '8px';
    noop.style.background = 'var(--bg-elevated)';
    noop.style.borderRadius = '8px';
    container.appendChild(noop);
    showToast('已创建无操作动画元素 (animation_mismatch)', 'warning');
  });
}

/* ─── 4. layout_instability: CLS > 0.1 ─── */
function initLayoutInstability() {
  const btn = document.querySelector('[data-testid="trigger-layout-shift"]');
  if (!btn) return;
  btn.addEventListener('click', () => {
    const container = document.querySelector('[data-testid="anomaly-output"]');
    if (!container) return;
    showToast('开始注入布局偏移...', 'warning');
    // 连续插入大块元素导致 CLS
    let count = 0;
    const interval = setInterval(() => {
      const block = document.createElement('div');
      block.setAttribute('data-testid', `cls-block-${count}`);
      block.style.height = (40 + Math.random() * 60) + 'px';
      block.style.margin = '4px 0';
      block.style.background = `hsl(${count * 30}, 60%, 30%)`;
      block.style.borderRadius = '6px';
      block.style.transition = 'height 0.3s';
      block.textContent = `布局偏移块 #${count + 1}`;
      block.style.padding = '8px 12px';
      block.style.fontSize = '12px';
      container.insertBefore(block, container.firstChild);
      count++;
      if (count >= 5) clearInterval(interval);
    }, 300);
  });
}

/* ─── 5. main_thread_jank: longtask > 200ms ─── */
function initMainThreadJank() {
  const btn = document.querySelector('[data-testid="trigger-jank"]');
  if (!btn) return;
  btn.addEventListener('click', () => {
    showToast('正在执行阻塞主线程计算 (500ms)...', 'warning');
    // 阻塞主线程 500ms
    const start = performance.now();
    while (performance.now() - start < 500) {
      // Busy wait — intentionally block main thread
      Math.sqrt(Math.random() * 10000);
    }
    showToast('主线程阻塞完成', 'error');
  });
}

/* ─── 6. scroll_linked_issue: 滚动后元素脱离 viewport ─── */
function initScrollLinkedIssue() {
  const btn = document.querySelector('[data-testid="trigger-scroll-issue"]');
  if (!btn) return;
  btn.addEventListener('click', () => {
    const target = document.querySelector('[data-testid="scroll-victim"]');
    if (!target) return;
    // 把元素移到很远的位置
    target.style.marginTop = '2000px';
    showToast('元素已移出视口 (scroll_linked_issue)', 'warning');
    setTimeout(() => { target.style.marginTop = '0'; }, 3000);
  });
}

/* ─── 7. state_render_mismatch: 点击后无视觉变化或元素消失 ─── */
function initStateRenderMismatch() {
  // 点击后消失
  const vanishBtn = document.querySelector('[data-testid="trigger-vanish"]');
  if (vanishBtn) {
    vanishBtn.addEventListener('click', () => {
      vanishBtn.classList.add('vanished');
      showToast('按钮消失了 (state_render_mismatch)', 'warning');
      setTimeout(() => vanishBtn.classList.remove('vanished'), 2000);
    });
  }

  // 点击后无变化
  const noChangeBtn = document.querySelector('[data-testid="trigger-no-change"]');
  if (noChangeBtn) {
    noChangeBtn.addEventListener('click', () => {
      // 故意什么都不做
      showToast('点击了但无任何视觉变化 (state_render_mismatch)', 'warning');
    });
  }
}

/* ─── 8. stacking_anomaly: 高 z-index 遮挡焦点元素 ─── */
function initStackingAnomaly() {
  const btn = document.querySelector('[data-testid="trigger-stacking"]');
  if (!btn) return;
  btn.addEventListener('click', () => {
    const overlay = document.querySelector('[data-testid="anomaly-overlay"]');
    if (overlay) {
      overlay.style.display = 'block';
      overlay.animate([
        { opacity: 0 },
        { opacity: 1 },
      ], { duration: 300, fill: 'forwards' });
      showToast('高 z-index 覆盖层已显示 (stacking_anomaly)', 'warning');
      setTimeout(() => { overlay.style.display = 'none'; }, 3000);
    }
  });
}

window.AnomalyModule = { initAnomalyScenarios };
