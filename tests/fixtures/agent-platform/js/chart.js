/**
 * Canvas 图表 — 简易折线图 + 柱状图
 * 覆盖: style_changed (canvas 重绘), rect_changed (resize)
 *       动态数据更新 → 持续 style_changed 事件
 */

function initCharts() {
  drawLineChart();
  drawBarChart();
  startLiveChart();
}

/* ─── 折线图 ─── */
function drawLineChart() {
  const canvas = document.querySelector('[data-testid="line-chart"]');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  ctx.scale(dpr, dpr);

  const w = rect.width;
  const h = rect.height;
  const padding = 40;

  // 数据
  const data = [12, 35, 28, 52, 41, 68, 55, 72, 60, 85, 78, 92];
  const labels = ['1月','2月','3月','4月','5月','6月','7月','8月','9月','10月','11月','12月'];
  const maxVal = Math.max(...data) * 1.1;

  // 背景
  ctx.fillStyle = '#0a0e1a';
  ctx.fillRect(0, 0, w, h);

  // 网格线
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = padding + (h - 2 * padding) * i / 4;
    ctx.beginPath();
    ctx.moveTo(padding, y);
    ctx.lineTo(w - padding, y);
    ctx.stroke();
  }

  // 折线
  const gradient = ctx.createLinearGradient(0, padding, 0, h - padding);
  gradient.addColorStop(0, 'rgba(59,130,246,0.3)');
  gradient.addColorStop(1, 'rgba(59,130,246,0)');

  ctx.beginPath();
  data.forEach((val, i) => {
    const x = padding + (w - 2 * padding) * i / (data.length - 1);
    const y = padding + (h - 2 * padding) * (1 - val / maxVal);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = '#3b82f6';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // 填充区域
  const lastX = padding + (w - 2 * padding);
  const baseY = h - padding;
  ctx.lineTo(lastX, baseY);
  ctx.lineTo(padding, baseY);
  ctx.closePath();
  ctx.fillStyle = gradient;
  ctx.fill();

  // 数据点
  data.forEach((val, i) => {
    const x = padding + (w - 2 * padding) * i / (data.length - 1);
    const y = padding + (h - 2 * padding) * (1 - val / maxVal);
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#3b82f6';
    ctx.fill();
    ctx.strokeStyle = '#0a0e1a';
    ctx.lineWidth = 2;
    ctx.stroke();
  });

  // 标签
  ctx.fillStyle = '#64748b';
  ctx.font = '10px sans-serif';
  ctx.textAlign = 'center';
  labels.forEach((label, i) => {
    const x = padding + (w - 2 * padding) * i / (labels.length - 1);
    ctx.fillText(label, x, h - 10);
  });
}

/* ─── 柱状图 ─── */
function drawBarChart() {
  const canvas = document.querySelector('[data-testid="bar-chart"]');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  ctx.scale(dpr, dpr);

  const w = rect.width;
  const h = rect.height;
  const padding = 40;

  const data = [45, 72, 58, 88, 65, 92, 78];
  const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const colors = ['#3b82f6', '#8b5cf6', '#ec4899', '#22c55e', '#eab308', '#06b6d4', '#f97316'];
  const maxVal = Math.max(...data) * 1.15;

  ctx.fillStyle = '#0a0e1a';
  ctx.fillRect(0, 0, w, h);

  const barWidth = (w - 2 * padding) / data.length * 0.6;
  const gap = (w - 2 * padding) / data.length * 0.4;

  data.forEach((val, i) => {
    const x = padding + (barWidth + gap) * i + gap / 2;
    const barH = (h - 2 * padding) * val / maxVal;
    const y = h - padding - barH;

    // 柱子
    const grad = ctx.createLinearGradient(x, y, x, h - padding);
    grad.addColorStop(0, colors[i]);
    grad.addColorStop(1, colors[i] + '40');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(x, y, barWidth, barH, [4, 4, 0, 0]);
    ctx.fill();

    // 标签
    ctx.fillStyle = '#64748b';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(labels[i], x + barWidth / 2, h - 10);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(val, x + barWidth / 2, y - 6);
  });
}

/* ─── 实时图表 ─── */
function startLiveChart() {
  const canvas = document.querySelector('[data-testid="live-chart"]');
  if (!canvas) return;

  const data = [];
  const maxPoints = 60;

  function addPoint() {
    const last = data.length > 0 ? data[data.length - 1] : 50;
    const next = Math.max(10, Math.min(90, last + (Math.random() - 0.5) * 20));
    data.push(next);
    if (data.length > maxPoints) data.shift();
    drawLiveChart(canvas, data);
  }

  // 初始数据
  for (let i = 0; i < 30; i++) addPoint();
  setInterval(addPoint, 500);
}

function drawLiveChart(canvas, data) {
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  ctx.scale(dpr, dpr);

  const w = rect.width;
  const h = rect.height;
  const padding = 10;

  ctx.fillStyle = '#0a0e1a';
  ctx.fillRect(0, 0, w, h);

  if (data.length < 2) return;

  const gradient = ctx.createLinearGradient(0, padding, 0, h - padding);
  gradient.addColorStop(0, 'rgba(139,92,246,0.2)');
  gradient.addColorStop(1, 'rgba(139,92,246,0)');

  // 线条
  ctx.beginPath();
  data.forEach((val, i) => {
    const x = padding + (w - 2 * padding) * i / (data.length - 1);
    const y = padding + (h - 2 * padding) * (1 - val / 100);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = '#8b5cf6';
  ctx.lineWidth = 2;
  ctx.stroke();

  // 填充
  ctx.lineTo(padding + (w - 2 * padding), h - padding);
  ctx.lineTo(padding, h - padding);
  ctx.closePath();
  ctx.fillStyle = gradient;
  ctx.fill();

  // 最新点
  const lastX = padding + (w - 2 * padding);
  const lastY = padding + (h - 2 * padding) * (1 - data[data.length - 1] / 100);
  ctx.beginPath();
  ctx.arc(lastX, lastY, 4, 0, Math.PI * 2);
  ctx.fillStyle = '#8b5cf6';
  ctx.fill();
}

window.ChartModule = { initCharts };
