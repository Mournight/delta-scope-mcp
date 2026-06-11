/**
 * UI 组件模块
 * 覆盖: overlay_appeared, overlap_detected, visibility_changed,
 *       style_changed, node_mounted, node_unmounted, text_changed
 */

function initComponents() {
  initAccordions();
  initTabs();
  initModal();
  initDrawer();
  initDropdowns();
  initNav();
  initSidebar();
  initToggleSwitches();
  initFormValidation();
  initTooltips();
  initChips();
}

/* ─── Accordion ─── */
function initAccordions() {
  document.querySelectorAll('.accordion-trigger').forEach(trigger => {
    trigger.addEventListener('click', () => {
      const item = trigger.closest('.accordion-item');
      const wasOpen = item.classList.contains('open');
      // 手风琴模式：关闭同组其他
      const group = item.closest('.accordion');
      if (group) {
        group.querySelectorAll('.accordion-item').forEach(i => {
          i.classList.remove('open');
          i.querySelector('.accordion-trigger')?.setAttribute('aria-expanded', 'false');
        });
      }
      if (!wasOpen) {
        item.classList.add('open');
        trigger.setAttribute('aria-expanded', 'true');
      }
    });
  });
}

/* ─── Tabs ─── */
function initTabs() {
  document.querySelectorAll('.tab-list').forEach(tabList => {
    const buttons = tabList.querySelectorAll('.tab-btn');
    const panelContainer = tabList.nextElementSibling?.classList.contains('tab-panels')
      ? tabList.nextElementSibling
      : tabList.parentElement;

    buttons.forEach((btn, idx) => {
      btn.addEventListener('click', () => {
        buttons.forEach(b => { b.classList.remove('active'); b.setAttribute('aria-selected', 'false'); });
        btn.classList.add('active');
        btn.setAttribute('aria-selected', 'true');
        // 切换面板
        const panels = panelContainer.querySelectorAll('.tab-panel');
        panels.forEach(p => p.classList.remove('active'));
        if (panels[idx]) panels[idx].classList.add('active');
      });
    });
  });
}

/* ─── Modal ─── */
function initModal() {
  const backdrop = document.querySelector('[data-testid="modal-backdrop"]');
  if (!backdrop) return;

  document.querySelector('[data-testid="open-modal-btn"]')?.addEventListener('click', () => {
    backdrop.classList.add('active');
  });
  document.querySelector('[data-testid="modal-close"]')?.addEventListener('click', () => {
    backdrop.classList.remove('active');
  });
  document.querySelector('[data-testid="modal-cancel"]')?.addEventListener('click', () => {
    backdrop.classList.remove('active');
    showToast('操作已取消', 'info');
  });
  document.querySelector('[data-testid="modal-confirm"]')?.addEventListener('click', () => {
    backdrop.classList.remove('active');
    showToast('操作已确认', 'success');
  });
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) backdrop.classList.remove('active');
  });
}

/* ─── Drawer ─── */
function initDrawer() {
  const backdrop = document.querySelector('[data-testid="drawer-backdrop"]');
  const drawer = document.querySelector('[data-testid="drawer"]');
  if (!backdrop || !drawer) return;

  document.querySelector('[data-testid="open-drawer-btn"]')?.addEventListener('click', () => {
    drawer.classList.add('active');
    backdrop.classList.add('active');
  });
  document.querySelector('[data-testid="drawer-close"]')?.addEventListener('click', () => {
    drawer.classList.remove('active');
    backdrop.classList.remove('active');
  });
  backdrop.addEventListener('click', () => {
    drawer.classList.remove('active');
    backdrop.classList.remove('active');
  });
}

/* ─── Dropdowns ─── */
function initDropdowns() {
  document.querySelectorAll('.dropdown').forEach(dd => {
    const trigger = dd.querySelector('[data-testid^="dropdown-trigger"]');
    if (!trigger) return;
    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const wasOpen = dd.classList.contains('open');
      // 关闭所有其他下拉
      document.querySelectorAll('.dropdown.open').forEach(d => d.classList.remove('open'));
      if (!wasOpen) dd.classList.add('open');
    });
  });
  document.addEventListener('click', () => {
    document.querySelectorAll('.dropdown.open').forEach(d => d.classList.remove('open'));
  });
}

/* ─── Nav ─── */
function initNav() {
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.nav-btn').forEach(b => { b.classList.remove('active'); b.setAttribute('aria-selected', 'false'); });
      btn.classList.add('active');
      btn.setAttribute('aria-selected', 'true');
    });
  });
}

/* ─── Sidebar ─── */
function initSidebar() {
  document.querySelectorAll('.sidebar-item').forEach(item => {
    item.addEventListener('click', () => {
      const section = item.closest('.sidebar');
      section.querySelectorAll('.sidebar-item').forEach(i => i.classList.remove('active'));
      item.classList.add('active');
    });
  });
}

/* ─── Toggle Switches ─── */
function initToggleSwitches() {
  document.querySelectorAll('.toggle input').forEach(input => {
    input.addEventListener('change', () => {
      const label = input.closest('.toggle')?.dataset.label;
      showToast(`${label || '设置'}: ${input.checked ? '开启' : '关闭'}`, input.checked ? 'success' : 'info');
    });
  });
}

/* ─── Form Validation ─── */
function initFormValidation() {
  document.querySelectorAll('.form-input[data-validate]').forEach(input => {
    input.addEventListener('blur', () => {
      const rule = input.dataset.validate;
      let valid = true;
      if (rule === 'required') valid = input.value.trim().length > 0;
      if (rule === 'email') valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value);
      if (rule === 'number') valid = !isNaN(Number(input.value));
      input.classList.toggle('error', !valid);
    });
    input.addEventListener('input', () => {
      input.classList.remove('error');
    });
  });
}

/* ─── Tooltips ─── */
function initTooltips() {
  // Tooltips are CSS-only, no JS needed
}

/* ─── Chips ─── */
function initChips() {
  document.querySelectorAll('.chip-close').forEach(close => {
    close.addEventListener('click', () => {
      const chip = close.closest('.chip');
      if (chip) {
        chip.style.transform = 'scale(0.8)';
        chip.style.opacity = '0';
        setTimeout(() => chip.remove(), 200);
      }
    });
  });
}

/* ─── Toast system ─── */
function showToast(message, type = 'info') {
  const container = document.querySelector('[data-testid="toast-container"]');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.setAttribute('data-testid', `toast-${Date.now()}`);
  toast.setAttribute('role', 'alert');
  const icons = { success: '✓', error: '✕', info: 'ℹ', warning: '⚠' };
  toast.innerHTML = `<span>${icons[type] || ''}</span><span>${message}</span>`;
  container.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add('show'));
  setTimeout(() => {
    toast.classList.add('removing');
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

window.ComponentModule = { initComponents, showToast };
