/**
 * 拖拽排序
 * 覆盖: rect_changed, style_changed, node_mounted/unmounted (拖拽中 DOM 变化)
 */

function initDragDrop() {
  const zones = document.querySelectorAll('[data-testid^="drag-zone"]');
  zones.forEach(zone => {
    zone.addEventListener('dragover', (e) => {
      e.preventDefault();
      zone.classList.add('drag-over');
    });
    zone.addEventListener('dragleave', () => {
      zone.classList.remove('drag-over');
    });
    zone.addEventListener('drop', (e) => {
      e.preventDefault();
      zone.classList.remove('drag-over');
      const id = e.dataTransfer.getData('text/plain');
      const el = document.querySelector(`[data-testid="${id}"]`);
      if (el) {
        zone.appendChild(el);
        el.classList.remove('dragging');
        showToast(`已移动到 ${zone.dataset.label || '目标区域'}`, 'success');
      }
    });
  });

  document.querySelectorAll('.drag-item').forEach(item => {
    item.setAttribute('draggable', 'true');
    item.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/plain', item.getAttribute('data-testid'));
      item.classList.add('dragging');
    });
    item.addEventListener('dragend', () => {
      item.classList.remove('dragging');
    });
  });
}

window.DragModule = { initDragDrop };
