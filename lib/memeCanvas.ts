export const MAX_CANVAS_WIDTH = 1200;
/** Fixed meme workspace size (canvas is independent of source image dimensions). */
export const WORKSPACE_CANVAS_WIDTH = 1000;
export const WORKSPACE_CANVAS_HEIGHT = 750;
export const MIN_IMAGE_W = 48;
export const MIN_IMAGE_H = 48;
export const FONT_FAMILY = 'Impact, "Arial Black", sans-serif';
export const DEFAULT_BOX_W = 220;
export const DEFAULT_BOX_H = 100;
export const MIN_BOX_W = 56;
export const MIN_BOX_H = 36;
export const DRAG_THRESHOLD_PX = 8;

export type TextBox = {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  color: string;
};

export type ImagePlacement = {
  x: number;
  y: number;
  w: number;
  h: number;
};

export function defaultImagePlacement(
  canvasW: number,
  canvasH: number,
  img: HTMLImageElement,
): ImagePlacement {
  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  if (nw <= 0 || nh <= 0) {
    const w = canvasW * 0.5;
    const h = canvasH * 0.5;
    const p = { x: (canvasW - w) / 2, y: (canvasH - h) / 2, w, h };
    clampImagePlacement(p, canvasW, canvasH);
    return p;
  }
  const maxW = canvasW * 0.5;
  const maxH = canvasH * 0.5;
  const scale = Math.min(maxW / nw, maxH / nh);
  const w = nw * scale;
  const h = nh * scale;
  const p = { x: (canvasW - w) / 2, y: (canvasH - h) / 2, w, h };
  clampImagePlacement(p, canvasW, canvasH);
  return p;
}

export function clampImagePlacement(p: ImagePlacement, canvasW: number, canvasH: number) {
  p.x = Math.max(0, Math.min(p.x, canvasW - MIN_IMAGE_W));
  p.y = Math.max(0, Math.min(p.y, canvasH - MIN_IMAGE_H));
  p.w = Math.max(MIN_IMAGE_W, Math.min(p.w, canvasW - p.x));
  p.h = Math.max(MIN_IMAGE_H, Math.min(p.h, canvasH - p.y));
}

export function fontSizeForBox(box: TextBox) {
  const s = Math.min(box.w * 0.16, box.h * 0.38);
  return Math.round(Math.max(12, Math.min(s, 180)));
}

export function clampBox(box: TextBox, canvasW: number, canvasH: number) {
  box.x = Math.max(0, Math.min(box.x, canvasW - MIN_BOX_W));
  box.y = Math.max(0, Math.min(box.y, canvasH - MIN_BOX_H));
  box.w = Math.max(MIN_BOX_W, Math.min(box.w, canvasW - box.x));
  box.h = Math.max(MIN_BOX_H, Math.min(box.h, canvasH - box.y));
}

function wrapCanvasLines(context: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const t = text.replace(/\r/g, '').trim();
  if (!t) return [];
  const words = t.split(/\s+/);
  const lines: string[] = [];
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

export function drawTextBoxOnCanvas(context: CanvasRenderingContext2D, box: TextBox) {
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
  const lines: string[] = [];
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

export function fitCanvasToImage(img: HTMLImageElement) {
  let w = img.naturalWidth;
  let h = img.naturalHeight;
  if (w > MAX_CANVAS_WIDTH) {
    h = Math.round((h * MAX_CANVAS_WIDTH) / w);
    w = MAX_CANVAS_WIDTH;
  }
  return { width: w, height: h };
}

/** Text is drawn after the template; imagePlacement is independent of text box geometry. */
export function compositeMemeToBlob(
  image: HTMLImageElement,
  width: number,
  height: number,
  textBoxes: TextBox[],
  imagePlacement: ImagePlacement,
): Promise<Blob | null> {
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const octx = out.getContext('2d');
  if (!octx) return Promise.resolve(null);
  octx.fillStyle = '#ffffff';
  octx.fillRect(0, 0, width, height);
  octx.drawImage(image, imagePlacement.x, imagePlacement.y, imagePlacement.w, imagePlacement.h);
  for (const box of textBoxes) {
    drawTextBoxOnCanvas(octx, box);
  }
  return new Promise((resolve) => {
    out.toBlob((b) => resolve(b), 'image/png');
  });
}
