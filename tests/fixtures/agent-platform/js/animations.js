/**
 * Web Animations API 演示 + 复杂动画
 * 覆盖: animation_started, animation_progressed, animation_finished
 *       (delta-scope 的 animations.ts 每 200ms 采样 playState/currentTime/duration)
 */

function initWebAnimations() {
  initElementAnimate();
  initScrollReveal();
  initParallax();
  initCounterAnimation();
  initParticleField();
  initInfiniteScroll();
  initProgressAnimation();
  initStaggerAnimation();
  initMorphShapeInteraction();
}

/* ─── element.animate() — Web Animations API ─── */
function initElementAnimate() {
  // 旋转环
  const ring = document.querySelector('[data-testid="anim-ring"]');
  if (ring) {
    ring.animate([
      { transform: 'rotate(0deg)', borderColor: '#3b82f6' },
      { transform: 'rotate(180deg)', borderColor: '#8b5cf6' },
      { transform: 'rotate(360deg)', borderColor: '#3b82f6' },
    ], { duration: 3000, iterations: Infinity, easing: 'linear' });
  }

  // 弹跳球
  const ball = document.querySelector('[data-testid="anim-ball"]');
  if (ball) {
    ball.animate([
      { transform: 'translateY(0)', offset: 0 },
      { transform: 'translateY(-60px)', offset: 0.4 },
      { transform: 'translateY(0)', offset: 0.6 },
      { transform: 'translateY(-30px)', offset: 0.8 },
      { transform: 'translateY(0)', offset: 1 },
    ], { duration: 1200, iterations: Infinity, easing: 'ease-in-out' });
  }

  // 渐变色流动
  const gradientEl = document.querySelector('[data-testid="anim-gradient"]');
  if (gradientEl) {
    gradientEl.animate([
      { backgroundPosition: '0% 50%' },
      { backgroundPosition: '100% 50%' },
      { backgroundPosition: '0% 50%' },
    ], { duration: 4000, iterations: Infinity, easing: 'ease-in-out' });
  }

  // 文字闪烁
  const blink = document.querySelector('[data-testid="anim-blink"]');
  if (blink) {
    blink.animate([
      { opacity: 1 },
      { opacity: 0.2 },
      { opacity: 1 },
    ], { duration: 1500, iterations: Infinity });
  }
}

/* ─── 滚动显示动画 ─── */
function initScrollReveal() {
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
      }
    });
  }, { threshold: 0.15 });

  document.querySelectorAll('.reveal, .reveal-left, .reveal-right, .reveal-scale').forEach(el => {
    observer.observe(el);
  });
}

/* ─── 视差滚动 ─── */
function initParallax() {
  const parallaxBgs = document.querySelectorAll('.parallax-bg');
  if (!parallaxBgs.length) return;

  const scrollContainer = document.querySelector('[data-testid="main-content"]');
  if (!scrollContainer) return;

  scrollContainer.addEventListener('scroll', () => {
    const scrollTop = scrollContainer.scrollTop;
    parallaxBgs.forEach(bg => {
      const section = bg.parentElement;
      const rect = section.getBoundingClientRect();
      const speed = parseFloat(bg.dataset.speed || 0.3);
      const yPos = -(scrollTop - section.offsetTop) * speed;
      bg.style.transform = `translateY(${yPos}px)`;
    });
  });
}

/* ─── 数字计数动画 ─── */
function initCounterAnimation() {
  const counters = document.querySelectorAll('[data-testid^="counter-"]');
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting && !entry.target.dataset.counted) {
        entry.target.dataset.counted = 'true';
        animateCounter(entry.target);
      }
    });
  }, { threshold: 0.5 });
  counters.forEach(c => observer.observe(c));
}

function animateCounter(el) {
  const target = parseInt(el.dataset.target || '100');
  const duration = parseInt(el.dataset.duration || '2000');
  const start = performance.now();

  function update(now) {
    const elapsed = now - start;
    const progress = Math.min(elapsed / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3); // ease-out cubic
    el.textContent = Math.floor(eased * target).toLocaleString();
    if (progress < 1) requestAnimationFrame(update);
  }
  requestAnimationFrame(update);
}

/* ─── 粒子场 ─── */
function initParticleField() {
  const field = document.querySelector('[data-testid="particle-field"]');
  if (!field) return;

  const colors = ['#3b82f6', '#8b5cf6', '#ec4899', '#06b6d4', '#22c55e'];
  for (let i = 0; i < 30; i++) {
    const p = document.createElement('div');
    p.className = 'particle';
    p.style.left = Math.random() * 100 + '%';
    p.style.background = colors[Math.floor(Math.random() * colors.length)];
    p.style.setProperty('--drift', (Math.random() - 0.5) * 60 + 'px');
    p.style.animationDuration = (3 + Math.random() * 4) + 's';
    p.style.animationDelay = Math.random() * 4 + 's';
    p.style.width = p.style.height = (3 + Math.random() * 4) + 'px';
    field.appendChild(p);
  }
}

/* ─── 无限滚动列表 ─── */
function initInfiniteScroll() {
  const list = document.querySelector('[data-testid="infinite-scroll-list"]');
  const content = list?.querySelector('[data-testid="scroll-list-content"]');
  const loading = list?.querySelector('[data-testid="scroll-loading"]');
  if (!list || !content || !loading) return;

  let page = 0;
  const colors = ['#3b82f6', '#8b5cf6', '#ec4899', '#22c55e', '#eab308', '#06b6d4'];

  function loadItems() {
    loading.style.display = 'block';
    setTimeout(() => {
      for (let i = 0; i < 15; i++) {
        const idx = page * 15 + i;
        const item = document.createElement('div');
        item.className = 'list-item';
        item.setAttribute('data-testid', `scroll-item-${idx}`);
        const color = colors[idx % colors.length];
        item.innerHTML = `
          <div class="list-avatar" style="background:${color}">${String.fromCharCode(65 + (idx % 26))}</div>
          <div class="list-info">
            <div class="list-name">Agent ${idx + 1}</div>
            <div class="list-sub">状态: ${['在线', '忙碌', '离线'][idx % 3]} · 最后活跃 ${Math.floor(Math.random() * 120)} 分钟前</div>
          </div>
        `;
        content.appendChild(item);
      }
      page++;
      loading.style.display = 'none';
    }, 400);
  }

  loadItems();
  list.addEventListener('scroll', () => {
    if (list.scrollTop + list.clientHeight >= list.scrollHeight - 60) {
      if (loading.style.display !== 'block') loadItems();
    }
  });
}

/* ─── 进度条动画 ─── */
function initProgressAnimation() {
  const fills = document.querySelectorAll('[data-testid^="progress-fill-"]');
  fills.forEach(fill => {
    const target = fill.dataset.target || '75';
    let current = 0;
    const interval = setInterval(() => {
      current += Math.random() * 5 + 1;
      if (current >= parseFloat(target)) {
        current = parseFloat(target);
        clearInterval(interval);
      }
      fill.style.width = current + '%';
    }, 200);
  });
}

/* ─── Stagger 动画 ─── */
function initStaggerAnimation() {
  const staggerContainer = document.querySelector('[data-testid="stagger-grid"]');
  if (!staggerContainer) return;

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const items = entry.target.querySelectorAll('.stagger-item');
        items.forEach((item, i) => {
          setTimeout(() => item.classList.add('visible'), i * 80);
        });
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.2 });
  observer.observe(staggerContainer);
}

/* ─── Morph shape 点击交互 ─── */
function initMorphShapeInteraction() {
  const shape = document.querySelector('[data-testid="morph-shape"]');
  if (!shape) return;
  let clickCount = 0;
  const colors = ['#3b82f6', '#8b5cf6', '#ec4899', '#22c55e', '#eab308'];
  shape.addEventListener('click', () => {
    clickCount++;
    shape.style.background = `linear-gradient(${clickCount * 45}deg, ${colors[clickCount % colors.length]}, ${colors[(clickCount + 1) % colors.length]})`;
    // Web Animation API: 弹跳效果
    shape.animate([
      { transform: 'scale(1)' },
      { transform: 'scale(1.2)' },
      { transform: 'scale(1)' },
    ], { duration: 300, easing: 'ease-in-out' });
  });
}

window.AnimationModule = { initWebAnimations };
