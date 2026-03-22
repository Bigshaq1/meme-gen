(function () {
  const MAX_CANVAS_WIDTH = 1200;
  const FONT_FAMILY = 'Impact, "Arial Black", sans-serif';
  const ASSEST_BASE = 'assest';
  const DEFAULT_BOX_W = 220;
  const DEFAULT_BOX_H = 100;
  const MIN_BOX_W = 56;
  const MIN_BOX_H = 36;
  /** Pixels of movement before a pointer gesture counts as drag (move), else it is a tap (edit). */
  const DRAG_THRESHOLD_PX = 8;

  /** All images in /assest — add or remove entries when you change the folder */
  const PRESET_TEMPLATES = [
    { file: '2c029bad9f1723d2f32b62b1d66eac88.jpg', label: 'Template 1' },
    { file: 'Emmanuella.jpg', label: 'Emmanuella' },
    { file: 'FwHZTB4WIAMGHeP.jpeg', label: 'FwHZ' },
    { file: 'IMG_2959.jpg', label: 'IMG 2959' },
    { file: 'Screenshot 2025-12-31 at 2.34.52\u202fPM.png', label: 'Screenshot' },
    { file: 'download.jpeg', label: 'Download' },
    { file: 'meme.jpg', label: 'Meme' },
  ];

  const imageInput = document.getElementById('imageInput');
  const templatePresets = document.getElementById('templatePresets');
  const textColorInput = document.getElementById('textColor');
  const downloadBtn = document.getElementById('downloadBtn');
  const canvas = document.getElementById('memeCanvas');
  const canvasStack = document.getElementById('canvasStack');
  const textLayer = document.getElementById('textLayer');
  const placeholder = document.getElementById('placeholder');
  const ctx = canvas.getContext('2d');

  /** @type {HTMLImageElement | null} */
  let currentImage = null;
  let objectUrl = null;

  /**
   * @typedef {{ id: number, x: number, y: number, w: number, h: number, text: string, color: string }} TextBox
   * @type {TextBox[]}
   */
  let textBoxes = [];
  let nextId = 1;
  /** @type {number | null} */
  let selectedId = null;

  /** @type {{ type: 'move' | 'resize'; id: number; corner?: string; startClientX: number; startClientY: number; orig: TextBox } | null} */
  let interaction = null;

  /** @type {{ id: number; pointerId: number; startClientX: number; startClientY: number; orig: TextBox } | null} */
  let pendingPointer = null;

  function revokeObjectUrl() {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }
  }

  function setHasImage(hasImage) {
    downloadBtn.disabled = !hasImage;
    canvasStack.classList.toggle('is-hidden', !hasImage);
    placeholder.classList.toggle('is-hidden', hasImage);
    textLayer.setAttribute('aria-hidden', hasImage ? 'false' : 'true');
  }

  function fitCanvasToImage(img) {
    let w = img.naturalWidth;
    let h = img.naturalHeight;
    if (w > MAX_CANVAS_WIDTH) {
      h = Math.round((h * MAX_CANVAS_WIDTH) / w);
      w = MAX_CANVAS_WIDTH;
    }
    canvas.width = w;
    canvas.height = h;
  }

  function fontSizeForBox(box) {
    const s = Math.min(box.w * 0.16, box.h * 0.38);
    return Math.round(Math.max(12, Math.min(s, 180)));
  }

  function getCanvasRect() {
    return canvas.getBoundingClientRect();
  }

  function clientToCanvas(clientX, clientY) {
    const rect = getCanvasRect();
    const sx = canvas.width / rect.width;
    const sy = canvas.height / rect.height;
    return {
      x: (clientX - rect.left) * sx,
      y: (clientY - rect.top) * sy,
    };
  }

  function clampBox(box) {
    box.x = Math.max(0, Math.min(box.x, canvas.width - MIN_BOX_W));
    box.y = Math.max(0, Math.min(box.y, canvas.height - MIN_BOX_H));
    box.w = Math.max(MIN_BOX_W, Math.min(box.w, canvas.width - box.x));
    box.h = Math.max(MIN_BOX_H, Math.min(box.h, canvas.height - box.y));
  }

  function drawImageOnly() {
    if (!currentImage || !currentImage.complete) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(currentImage, 0, 0, w, h);
  }

  function select(id) {
    selectedId = id;
    textColorInput.value = getBoxById(id).color;
    renderTextBoxes();
  }

  function deselect() {
    selectedId = null;
    renderTextBoxes();
  }

  function getBoxById(id) {
    const b = textBoxes.find((t) => t.id === id);
    if (!b) throw new Error('box');
    return b;
  }

  function deleteBox(id) {
    textBoxes = textBoxes.filter((t) => t.id !== id);
    if (selectedId === id) selectedId = null;
    renderTextBoxes();
  }

  function createTextBoxAt(cx, cy) {
    let x = cx - DEFAULT_BOX_W / 2;
    let y = cy - DEFAULT_BOX_H / 2;
    const box = {
      id: nextId++,
      x,
      y,
      w: DEFAULT_BOX_W,
      h: DEFAULT_BOX_H,
      text: 'TEXT',
      color: textColorInput.value,
    };
    clampBox(box);
    textBoxes.push(box);
    selectedId = box.id;
    renderTextBoxes();
    queueMicrotask(() => {
      const el = textLayer.querySelector(`.text-box[data-id="${box.id}"] .text-box__inner`);
      if (el) {
        el.focus();
        const range = document.createRange();
        range.selectNodeContents(el);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      }
    });
  }

  function wrapCanvasLines(context, text, maxWidth) {
    const t = text.replace(/\r/g, '').trim();
    if (!t) return [];
    const words = t.split(/\s+/);
    const lines = [];
    let line = '';
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (context.measureText(test).width <= maxWidth) {
        line = test;
      } else {
        if (line) lines.push(line);
        if (context.measureText(word).width <= maxWidth) {
          line = word;
        } else {
          let chunk = '';
          for (const ch of word) {
            const t2 = chunk + ch;
            if (context.measureText(t2).width <= maxWidth) chunk = t2;
            else {
              if (chunk) lines.push(chunk);
              chunk = ch;
            }
          }
          line = chunk;
        }
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  function drawTextBoxOnCanvas(context, box) {
    const pad = 6;
    const fs = fontSizeForBox(box);
    context.font = `bold ${fs}px ${FONT_FAMILY}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.lineJoin = 'round';
    context.miterLimit = 2;
    const lw = Math.max(2, Math.round(fs * 0.06));
    context.lineWidth = lw;
    context.strokeStyle = '#000';
    context.fillStyle = box.color;

    const maxW = Math.max(10, box.w - pad * 2);
    const raw = box.text.replace(/\r\n/g, '\n');
    const paragraphs = raw.split('\n');
    const lines = [];
    for (const p of paragraphs) {
      const wrapped = wrapCanvasLines(context, p, maxW);
      if (wrapped.length === 0) lines.push('');
      else lines.push(...wrapped);
    }
    if (lines.length === 0) lines.push('');

    const lh = fs * 1.15;
    const contentH = Math.max(lh, lines.length * lh);
    let startY = box.y + box.h / 2 - contentH / 2 + lh / 2;
    const cx = box.x + box.w / 2;

    for (const line of lines) {
      if (!line.trim()) {
        startY += lh * 0.35;
        continue;
      }
      context.strokeText(line, cx, startY);
      context.fillText(line, cx, startY);
      startY += lh;
    }
  }

  function exportPng() {
    if (!currentImage) return;
    const w = canvas.width;
    const h = canvas.height;
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const octx = out.getContext('2d');
    octx.drawImage(currentImage, 0, 0, w, h);
    for (const box of textBoxes) {
      drawTextBoxOnCanvas(octx, box);
    }
    const link = document.createElement('a');
    link.download = 'meme.png';
    link.href = out.toDataURL('image/png');
    link.click();
  }

  function syncBoxFromDom(id) {
    const inner = textLayer.querySelector(`.text-box[data-id="${id}"] .text-box__inner`);
    if (!inner) return;
    const box = getBoxById(id);
    box.text = inner.textContent || '';
  }

  function updateBoxDom(id) {
    const b = getBoxById(id);
    const cw = canvas.width;
    const ch = canvas.height;
    const el = textLayer.querySelector(`.text-box[data-id="${id}"]`);
    if (!el) return;
    el.style.left = `${(b.x / cw) * 100}%`;
    el.style.top = `${(b.y / ch) * 100}%`;
    el.style.width = `${(b.w / cw) * 100}%`;
    el.style.height = `${(b.h / ch) * 100}%`;
    const inner = el.querySelector('.text-box__inner');
    if (inner) {
      const fs = fontSizeForBox(b);
      inner.style.fontSize = `${fs}px`;
      inner.style.setProperty('--text-stroke', `${Math.max(1.5, fs * 0.06)}px`);
    }
  }

  function renderTextBoxes() {
    textLayer.innerHTML = '';
    const cw = canvas.width;
    const ch = canvas.height;
    if (!cw || !ch) return;

    textBoxes.forEach((box) => {
      const isSel = selectedId === box.id;
      const el = document.createElement('div');
      el.className = 'text-box' + (isSel ? ' is-selected' : '');
      el.dataset.id = String(box.id);
      el.style.left = `${(box.x / cw) * 100}%`;
      el.style.top = `${(box.y / ch) * 100}%`;
      el.style.width = `${(box.w / cw) * 100}%`;
      el.style.height = `${(box.h / ch) * 100}%`;

      const fs = fontSizeForBox(box);
      const strokeW = Math.max(1.5, fs * 0.06);

      const inner = document.createElement('div');
      inner.className = 'text-box__inner';
      inner.contentEditable = 'true';
      inner.spellcheck = false;
      inner.textContent = box.text;
      inner.style.fontSize = `${fs}px`;
      inner.style.setProperty('--text-stroke', `${strokeW}px`);
      inner.style.color = box.color;

      inner.addEventListener('input', () => {
        syncBoxFromDom(box.id);
      });
      inner.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        const range = document.createRange();
        range.selectNodeContents(inner);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      });

      el.appendChild(inner);

      if (isSel) {
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'text-box__delete';
        del.title = 'Remove text';
        del.setAttribute('aria-label', 'Remove text');
        del.innerHTML = '×';
        del.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          deleteBox(box.id);
        });
        el.appendChild(del);

        ['nw', 'ne', 'sw', 'se'].forEach((corner) => {
          const h = document.createElement('div');
          h.className = `text-box__handle text-box__handle--${corner}`;
          h.dataset.handle = corner;
          h.title = 'Resize';
          h.addEventListener('pointerdown', (e) => {
            e.stopPropagation();
            e.preventDefault();
            startResize(box.id, corner, e);
          });
          el.appendChild(h);
        });
      }

      el.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.text-box__delete') || e.target.closest('[data-handle]')) return;
        e.stopPropagation();

        if (document.activeElement === inner) {
          return;
        }

        selectedId = box.id;
        textColorInput.value = box.color;
        renderTextBoxes();

        const freshInner = textLayer.querySelector(`.text-box[data-id="${box.id}"] .text-box__inner`);
        const freshEl = textLayer.querySelector(`.text-box[data-id="${box.id}"]`);
        if (!freshInner || !freshEl) return;

        pendingPointer = {
          id: box.id,
          pointerId: e.pointerId,
          startClientX: e.clientX,
          startClientY: e.clientY,
          orig: { ...getBoxById(box.id) },
        };

        window.addEventListener('pointermove', onPendingPointerMove);
        window.addEventListener('pointerup', onPendingPointerUp);
        window.addEventListener('pointercancel', onPendingPointerUp);
      });

      textLayer.appendChild(el);
    });
  }

  function clearPendingPointerListeners() {
    window.removeEventListener('pointermove', onPendingPointerMove);
    window.removeEventListener('pointerup', onPendingPointerUp);
    window.removeEventListener('pointercancel', onPendingPointerUp);
  }

  function onPendingPointerMove(e) {
    if (!pendingPointer || e.pointerId !== pendingPointer.pointerId) return;
    const dx = e.clientX - pendingPointer.startClientX;
    const dy = e.clientY - pendingPointer.startClientY;
    if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;

    const p = pendingPointer;
    pendingPointer = null;
    clearPendingPointerListeners();
    e.preventDefault();

    const el = textLayer.querySelector(`.text-box[data-id="${p.id}"]`);
    if (!el) return;

    interaction = {
      type: 'move',
      id: p.id,
      startClientX: p.startClientX,
      startClientY: p.startClientY,
      orig: p.orig,
    };
    try {
      el.setPointerCapture(e.pointerId);
    } catch (_) {}
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp, { once: true });
    window.addEventListener('pointercancel', onPointerUp, { once: true });
  }

  function onPendingPointerUp(e) {
    if (!pendingPointer || e.pointerId !== pendingPointer.pointerId) return;
    const p = pendingPointer;
    pendingPointer = null;
    clearPendingPointerListeners();

    const dx = e.clientX - p.startClientX;
    const dy = e.clientY - p.startClientY;
    if (Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) return;

    const innerEl = textLayer.querySelector(`.text-box[data-id="${p.id}"] .text-box__inner`);
    if (innerEl) {
      innerEl.focus();
    }
  }

  function startResize(id, corner, e) {
    const box = { ...getBoxById(id) };
    interaction = {
      type: 'resize',
      id,
      corner,
      startClientX: e.clientX,
      startClientY: e.clientY,
      orig: box,
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp, { once: true });
    window.addEventListener('pointercancel', onPointerUp, { once: true });
  }

  function onPointerMove(e) {
    if (!interaction) return;
    const rect = getCanvasRect();
    const sx = canvas.width / rect.width;
    const sy = canvas.height / rect.height;
    const dx = (e.clientX - interaction.startClientX) * sx;
    const dy = (e.clientY - interaction.startClientY) * sy;
    const o = interaction.orig;
    const b = getBoxById(interaction.id);

    if (interaction.type === 'move') {
      b.x = o.x + dx;
      b.y = o.y + dy;
      clampBox(b);
    } else if (interaction.type === 'resize' && interaction.corner) {
      let { x, y, w, h } = o;
      const c = interaction.corner;
      if (c === 'se') {
        w = o.w + dx;
        h = o.h + dy;
      } else if (c === 'ne') {
        w = o.w + dx;
        h = o.h - dy;
        y = o.y + dy;
      } else if (c === 'sw') {
        w = o.w - dx;
        h = o.h + dy;
        x = o.x + dx;
      } else if (c === 'nw') {
        w = o.w - dx;
        h = o.h - dy;
        x = o.x + dx;
        y = o.y + dy;
      }
      b.x = x;
      b.y = y;
      b.w = w;
      b.h = h;
      clampBox(b);
    }
    updateBoxDom(interaction.id);
  }

  function onPointerUp() {
    interaction = null;
    window.removeEventListener('pointermove', onPointerMove);
    renderTextBoxes();
  }

  textLayer.addEventListener('pointerdown', (e) => {
    if (e.target !== textLayer) return;
    if (!currentImage) return;
    e.preventDefault();
    const { x, y } = clientToCanvas(e.clientX, e.clientY);
    createTextBoxAt(x, y);
  });

  document.addEventListener('pointerdown', (e) => {
    if (!currentImage) return;
    if (e.target.closest('.canvas-stack') || e.target.closest('.sidebar') || e.target.closest('.dock')) return;
    deselect();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const ae = document.activeElement;
      if (ae && ae.classList.contains('text-box__inner')) {
        ae.blur();
      }
      deselect();
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId != null) {
      if (e.target && /** @type {HTMLElement} */ (e.target).isContentEditable) {
        return;
      }
      e.preventDefault();
      deleteBox(selectedId);
    }
  });

  textColorInput.addEventListener('input', () => {
    if (selectedId != null) {
      getBoxById(selectedId).color = textColorInput.value;
      renderTextBoxes();
    }
  });

  function onImageLoaded(img) {
    currentImage = img;
    textBoxes = [];
    selectedId = null;
    nextId = 1;
    fitCanvasToImage(img);
    setHasImage(true);
    drawImageOnly();
    renderTextBoxes();
  }

  function setActivePreset(btn) {
    templatePresets.querySelectorAll('.template-btn').forEach((b) => {
      b.classList.remove('is-active');
      b.setAttribute('aria-pressed', 'false');
    });
    if (btn) {
      btn.classList.add('is-active');
      btn.setAttribute('aria-pressed', 'true');
    }
  }

  function loadImageFromSrc(src, opts) {
    revokeObjectUrl();
    currentImage = null;
    setHasImage(false);
    textBoxes = [];
    selectedId = null;
    textLayer.innerHTML = '';

    const img = new Image();
    img.onload = () => {
      if (opts && opts.isObjectUrl) {
        objectUrl = src;
      }
      onImageLoaded(img);
      if (opts && opts.presetBtn) {
        setActivePreset(opts.presetBtn);
      }
    };
    img.onerror = () => {
      if (opts && opts.isObjectUrl) {
        URL.revokeObjectURL(src);
      }
      revokeObjectUrl();
      currentImage = null;
      setHasImage(false);
      if (opts && opts.presetBtn) {
        setActivePreset(null);
      }
    };
    img.src = src;
  }

  function presetUrl(file) {
    return `${ASSEST_BASE}/${encodeURIComponent(file)}`;
  }

  PRESET_TEMPLATES.forEach((t) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'template-btn';
    btn.setAttribute('aria-pressed', 'false');
    btn.title = t.label;

    const thumb = document.createElement('img');
    thumb.src = presetUrl(t.file);
    thumb.alt = '';
    thumb.loading = 'lazy';
    btn.appendChild(thumb);

    const cap = document.createElement('span');
    cap.className = 'template-btn__label';
    cap.textContent = t.label;
    btn.appendChild(cap);

    btn.addEventListener('click', () => {
      imageInput.value = '';
      loadImageFromSrc(presetUrl(t.file), { presetBtn: btn });
    });

    templatePresets.appendChild(btn);
  });

  imageInput.addEventListener('change', () => {
    const file = imageInput.files && imageInput.files[0];
    setActivePreset(null);

    if (!file || !file.type.startsWith('image/')) {
      revokeObjectUrl();
      currentImage = null;
      setHasImage(false);
      textBoxes = [];
      textLayer.innerHTML = '';
      return;
    }

    const url = URL.createObjectURL(file);
    loadImageFromSrc(url, { isObjectUrl: true });
  });

  downloadBtn.addEventListener('click', exportPng);

  window.addEventListener('resize', () => {
    if (textBoxes.length) renderTextBoxes();
  });
})();
