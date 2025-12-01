const draggableDirective = {
  mounted(el) {
    const handle = el.querySelector('.modal-header');

    if (!handle) {
      return;
    }

    handle.style.cursor = 'move';
    handle.style.userSelect = 'none';

    let isDragging = false;
    let startX, startY;
    let initialTx, initialTy;

    // 辅助函数：从 transform 样式中解析出当前的 translate(x, y) 值
    const getTranslateValues = (element) => {
      const style = window.getComputedStyle(element);
      const matrix = style.transform;

      if (matrix === 'none' || typeof matrix === 'undefined') {
        return { x: 0, y: 0 };
      }

      // 匹配 matrix(a, b, c, d, tx, ty) 或 matrix3d(...)
      const matrixValues = matrix.match(/matrix.*\((.+)\)/)[1].split(', ');

      if (matrixValues.length === 6) { // 2D matrix
        return { x: parseFloat(matrixValues[4]), y: parseFloat(matrixValues[5]) };
      }
      
      if (matrixValues.length === 16) { // 3D matrix
         return { x: parseFloat(matrixValues[12]), y: parseFloat(matrixValues[13]) };
      }

      return { x: 0, y: 0 };
    };

    const onDragStart = (e) => {
      if (e.target.closest('button, a, input, select, textarea')) {
        return;
      }

      isDragging = true;
      const event = e.type === 'touchstart' ? e.touches[0] : e;
      
      startX = event.clientX;
      startY = event.clientY;
      
      // 获取拖拽开始时，元素已有的 transform 值
      const initialTransform = getTranslateValues(el);
      initialTx = initialTransform.x;
      initialTy = initialTransform.y;
      
      // 在拖拽时禁用 transition，防止延迟感
      el.style.transition = 'none';

      document.addEventListener('mousemove', onDragMove);
      document.addEventListener('mouseup', onDragEnd);
      document.addEventListener('touchmove', onDragMove, { passive: false });
      document.addEventListener('touchend', onDragEnd);

      // 对于触摸事件，阻止页面滚动
      if (e.type === 'touchstart') {
        e.preventDefault();
      }
    };

    const onDragMove = (e) => {
      if (!isDragging) return;

      const event = e.type === 'touchmove' ? e.touches[0] : e;
      
      // 计算鼠标/手指的移动距离
      const dx = event.clientX - startX;
      const dy = event.clientY - startY;

      // 在原有的 transform 基础上，加上新的移动距离
      const newTx = initialTx + dx;
      const newTy = initialTy + dy;

      // 应用新的 transform
      el.style.transform = `translate(${newTx}px, ${newTy}px)`;
    };

    const onDragEnd = () => {
      if (!isDragging) return;
      isDragging = false;

      // 拖拽结束后，可以恢复 transition（可选，但通常不恢复体验更好）
      // el.style.transition = '';

      document.removeEventListener('mousemove', onDragMove);
      document.removeEventListener('mouseup', onDragEnd);
      document.removeEventListener('touchmove', onDragMove);
      document.removeEventListener('touchend', onDragEnd);
    };

    el._dragHandlers = { onDragStart, onDragMove, onDragEnd };

    handle.addEventListener('mousedown', onDragStart);
    handle.addEventListener('touchstart', onDragStart, { passive: false });
  },

  beforeUnmount(el) {
    const handle = el.querySelector('.modal-header');
    if (handle && el._dragHandlers) {
      handle.removeEventListener('mousedown', el._dragHandlers.onDragStart);
      handle.removeEventListener('touchstart', el._dragHandlers.onDragStart);
      document.removeEventListener('mousemove', el._dragHandlers.onDragMove);
      document.removeEventListener('mouseup', el._dragHandlers.onDragEnd);
      document.removeEventListener('touchmove', el._dragHandlers.onDragMove);
      document.removeEventListener('touchend', el._dragHandlers.onDragEnd);
    }
  }
};