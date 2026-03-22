'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { id as instantId } from '@instantdb/react';
import { db } from '@/lib/db';
import {
  DEFAULT_BOX_H,
  DEFAULT_BOX_W,
  DRAG_THRESHOLD_PX,
  WORKSPACE_CANVAS_HEIGHT,
  WORKSPACE_CANVAS_WIDTH,
  type ImagePlacement,
  type TextBox,
  clampBox,
  clampImagePlacement,
  compositeMemeToBlob,
  defaultImagePlacement,
  fontSizeForBox,
} from '@/lib/memeCanvas';

const ASSET_BASE = '/assest';

const PRESET_TEMPLATES = [
  { file: '2c029bad9f1723d2f32b62b1d66eac88.jpg', label: 'Template 1' },
  { file: 'Emmanuella.jpg', label: 'Emmanuella' },
  { file: 'FwHZTB4WIAMGHeP.jpeg', label: 'FwHZ' },
  { file: 'IMG_2959.jpg', label: 'IMG 2959' },
  { file: 'Screenshot 2025-12-31 at 2.34.52\u202fPM.png', label: 'Screenshot' },
  { file: 'download.jpeg', label: 'Download' },
  { file: 'meme.jpg', label: 'Meme' },
];

function presetUrl(file: string) {
  return `${ASSET_BASE}/${encodeURIComponent(file)}`;
}

type Interaction =
  | {
      type: 'move';
      id: number;
      startClientX: number;
      startClientY: number;
      orig: TextBox;
    }
  | {
      type: 'resize';
      id: number;
      corner: string;
      startClientX: number;
      startClientY: number;
      orig: TextBox;
    }
  | {
      type: 'image-move';
      startClientX: number;
      startClientY: number;
      orig: ImagePlacement;
    }
  | {
      type: 'image-resize';
      corner: string;
      startClientX: number;
      startClientY: number;
      orig: ImagePlacement;
    };

export function MemeEditor() {
  const formId = useId();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const canvasBgRef = useRef<HTMLDivElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const imagePlacementRef = useRef<ImagePlacement | null>(null);
  const currentImageRef = useRef<HTMLImageElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  const interactionRef = useRef<Interaction | null>(null);
  const [textBoxes, setTextBoxes] = useState<TextBox[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const nextIdRef = useRef(1);
  const [textColor, setTextColor] = useState('#ffffff');
  const [hasImage, setHasImage] = useState(false);
  const [activePresetFile, setActivePresetFile] = useState<string | null>(null);
  const [imagePlacement, setImagePlacement] = useState<ImagePlacement | null>(null);
  const [caption, setCaption] = useState('');
  const [postStatus, setPostStatus] = useState<'idle' | 'posting' | 'done' | 'error'>('idle');
  const [postError, setPostError] = useState<string | null>(null);

  const { user } = db.useAuth();

  const revokeObjectUrl = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  /** Redraw template bitmap only. Text box state never mutates image placement or canvas pixels here. */
  const drawImageOnly = useCallback(() => {
    const canvas = canvasRef.current;
    const img = currentImageRef.current;
    const placement = imagePlacementRef.current;
    if (!canvas || !img || !img.complete || !placement) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, placement.x, placement.y, placement.w, placement.h);
  }, []);

  useEffect(() => {
    imagePlacementRef.current = imagePlacement;
  }, [imagePlacement]);

  useEffect(() => {
    if (!hasImage || !imagePlacement || !currentImageRef.current?.complete) return;
    drawImageOnly();
  }, [hasImage, imagePlacement, drawImageOnly]);

  const getCanvasRect = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return new DOMRect();
    return canvas.getBoundingClientRect();
  }, []);

  const clientToCanvas = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = getCanvasRect();
      const sx = canvas.width / rect.width;
      const sy = canvas.height / rect.height;
      return {
        x: (clientX - rect.left) * sx,
        y: (clientY - rect.top) * sy,
      };
    },
    [getCanvasRect],
  );

  const getBoxById = useCallback(
    (id: number) => {
      const b = textBoxes.find((t) => t.id === id);
      if (!b) throw new Error('box');
      return b;
    },
    [textBoxes],
  );

  const updateBoxDom = useCallback(
    (id: number, boxes: TextBox[]) => {
      const canvas = canvasRef.current;
      const textLayer = textLayerRef.current;
      if (!canvas || !textLayer) return;
      const b = boxes.find((x) => x.id === id);
      if (!b) return;
      const cw = canvas.width;
      const ch = canvas.height;
      const el = textLayer.querySelector<HTMLElement>(`.text-box[data-id="${id}"]`);
      if (!el) return;
      el.style.left = `${(b.x / cw) * 100}%`;
      el.style.top = `${(b.y / ch) * 100}%`;
      el.style.width = `${(b.w / cw) * 100}%`;
      el.style.height = `${(b.h / ch) * 100}%`;
      const inner = el.querySelector<HTMLElement>('.text-box__inner');
      if (inner) {
        const fs = fontSizeForBox(b);
        inner.style.fontSize = `${fs}px`;
        inner.style.setProperty('--text-stroke', `${Math.max(1.5, fs * 0.06)}px`);
      }
    },
    [],
  );

  const deleteBox = useCallback((id: number) => {
    setTextBoxes((prev) => prev.filter((t) => t.id !== id));
    setSelectedId((s) => (s === id ? null : s));
  }, []);

  const onPointerMove = useCallback(
    (e: PointerEvent) => {
      const interaction = interactionRef.current;
      const canvas = canvasRef.current;
      if (!interaction || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      const sx = canvas.width / rect.width;
      const sy = canvas.height / rect.height;
      const dx = (e.clientX - interaction.startClientX) * sx;
      const dy = (e.clientY - interaction.startClientY) * sy;

      if (interaction.type === 'image-move') {
        const o = interaction.orig;
        const next = { ...o, x: o.x + dx, y: o.y + dy };
        clampImagePlacement(next, canvas.width, canvas.height);
        setImagePlacement(next);
        return;
      }

      if (interaction.type === 'image-resize') {
        const o = interaction.orig;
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
        const next = { x, y, w, h };
        clampImagePlacement(next, canvas.width, canvas.height);
        setImagePlacement(next);
        return;
      }

      setTextBoxes((prev) => {
        const o = interaction.orig;
        const idx = prev.findIndex((t) => t.id === interaction.id);
        if (idx < 0) return prev;
        const b = { ...prev[idx] };

        if (interaction.type === 'move') {
          b.x = o.x + dx;
          b.y = o.y + dy;
          clampBox(b, canvas.width, canvas.height);
        } else if (interaction.type === 'resize') {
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
          clampBox(b, canvas.width, canvas.height);
        }

        const next = [...prev];
        next[idx] = b;
        queueMicrotask(() => updateBoxDom(interaction.id, next));
        return next;
      });
    },
    [updateBoxDom],
  );

  const onPointerUp = useCallback(() => {
    interactionRef.current = null;
    window.removeEventListener('pointermove', onPointerMove);
    setTextBoxes((prev) => [...prev]);
  }, [onPointerMove]);

  const startResize = useCallback(
    (boxId: number, corner: string, e: React.PointerEvent) => {
      e.stopPropagation();
      e.preventDefault();
      const o = { ...getBoxById(boxId) };
      interactionRef.current = {
        type: 'resize',
        id: boxId,
        corner,
        startClientX: e.clientX,
        startClientY: e.clientY,
        orig: o,
      };
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp, { once: true });
      window.addEventListener('pointercancel', onPointerUp, { once: true });
    },
    [getBoxById, onPointerMove, onPointerUp],
  );

  const startImageResize = useCallback(
    (corner: string, e: React.PointerEvent) => {
      e.stopPropagation();
      e.preventDefault();
      const o = imagePlacementRef.current;
      if (!o) return;
      interactionRef.current = {
        type: 'image-resize',
        corner,
        startClientX: e.clientX,
        startClientY: e.clientY,
        orig: { ...o },
      };
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp, { once: true });
      window.addEventListener('pointercancel', onPointerUp, { once: true });
    },
    [onPointerMove, onPointerUp],
  );

  const onImageFramePointerDown = useCallback(
    (e: React.PointerEvent) => {
      if ((e.target as HTMLElement).closest('[data-handle]')) return;
      e.stopPropagation();
      e.preventDefault();
      const o = imagePlacementRef.current;
      if (!o) return;

      const start = {
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        orig: { ...o },
      };

      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== start.pointerId) return;
        const dx = ev.clientX - start.startClientX;
        const dy = ev.clientY - start.startClientY;
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;

        cleanup();
        ev.preventDefault();

        interactionRef.current = {
          type: 'image-move',
          startClientX: start.startClientX,
          startClientY: start.startClientY,
          orig: start.orig,
        };
        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', onPointerUp, { once: true });
        window.addEventListener('pointercancel', onPointerUp, { once: true });
      };

      const onUp = (ev: PointerEvent) => {
        if (ev.pointerId !== start.pointerId) return;
        cleanup();
      };

      function cleanup() {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      }

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [onPointerMove, onPointerUp],
  );

  const createTextBoxAt = useCallback(
    (cx: number, cy: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      let x = cx - DEFAULT_BOX_W / 2;
      let y = cy - DEFAULT_BOX_H / 2;
      const bid = nextIdRef.current++;
      const box: TextBox = {
        id: bid,
        x,
        y,
        w: DEFAULT_BOX_W,
        h: DEFAULT_BOX_H,
        text: 'TEXT',
        color: textColor,
      };
      clampBox(box, canvas.width, canvas.height);
      setTextBoxes((prev) => [...prev, box]);
      setSelectedId(box.id);
      queueMicrotask(() => {
        const textLayer = textLayerRef.current;
        const el = textLayer?.querySelector<HTMLTextAreaElement>(
          `.text-box[data-id="${box.id}"] .text-box__inner`,
        );
        if (el) {
          el.focus();
          el.select();
        }
      });
    },
    [textColor],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const ae = document.activeElement;
        if (ae && ae instanceof HTMLElement && ae.classList.contains('text-box__inner')) {
          ae.blur();
        }
        setSelectedId(null);
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId != null) {
        const t = e.target as HTMLElement | null;
        if (t?.closest('textarea')) return;
        e.preventDefault();
        deleteBox(selectedId);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [selectedId, deleteBox]);

  useEffect(() => {
    const onDocPointer = (e: PointerEvent) => {
      if (!hasImage) return;
      const t = e.target as HTMLElement;
      if (
        t.closest('.canvas-stack') ||
        t.closest('.sidebar') ||
        t.closest('.dock')
      ) {
        return;
      }
      setSelectedId(null);
    };
    document.addEventListener('pointerdown', onDocPointer);
    return () => document.removeEventListener('pointerdown', onDocPointer);
  }, [hasImage]);

  useEffect(() => {
    const onResize = () => {
      if (textBoxes.length) setTextBoxes((p) => [...p]);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [textBoxes.length]);

  const loadImageFromSrc = useCallback(
    (src: string, opts?: { isObjectUrl?: boolean; presetFile?: string | null }) => {
      revokeObjectUrl();
      currentImageRef.current = null;
      setHasImage(false);
      setImagePlacement(null);
      setTextBoxes([]);
      setSelectedId(null);

      const img = new Image();
      img.onload = () => {
        if (opts?.isObjectUrl) {
          objectUrlRef.current = src;
        }
        currentImageRef.current = img;
        const canvas = canvasRef.current;
        if (!canvas) return;
        canvas.width = WORKSPACE_CANVAS_WIDTH;
        canvas.height = WORKSPACE_CANVAS_HEIGHT;
        const placement = defaultImagePlacement(canvas.width, canvas.height, img);
        imagePlacementRef.current = placement;
        setImagePlacement(placement);
        setHasImage(true);
        setActivePresetFile(opts?.presetFile ?? null);
        nextIdRef.current = 1;
      };
      img.onerror = () => {
        if (opts?.isObjectUrl) URL.revokeObjectURL(src);
        revokeObjectUrl();
        currentImageRef.current = null;
        setHasImage(false);
        setImagePlacement(null);
        setActivePresetFile(null);
      };
      img.src = src;
    },
    [revokeObjectUrl],
  );

  const onPresetClick = useCallback(
    (file: string) => {
      if (imageInputRef.current) imageInputRef.current.value = '';
      loadImageFromSrc(presetUrl(file), { presetFile: file });
    },
    [loadImageFromSrc],
  );

  const onImageInputChange = useCallback(() => {
    const file = imageInputRef.current?.files?.[0];
    setActivePresetFile(null);
    if (!file || !file.type.startsWith('image/')) {
      revokeObjectUrl();
      currentImageRef.current = null;
      setHasImage(false);
      setImagePlacement(null);
      setTextBoxes([]);
      return;
    }
    const url = URL.createObjectURL(file);
    loadImageFromSrc(url, { isObjectUrl: true });
  }, [loadImageFromSrc, revokeObjectUrl]);

  const exportPngDownload = useCallback(async () => {
    const img = currentImageRef.current;
    const canvas = canvasRef.current;
    if (!img || !canvas || !imagePlacement) return;
    const blob = await compositeMemeToBlob(
      img,
      canvas.width,
      canvas.height,
      textBoxes,
      imagePlacement,
    );
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = 'meme.png';
    link.href = url;
    link.click();
    URL.revokeObjectURL(url);
  }, [textBoxes, imagePlacement]);

  const postToGallery = useCallback(async () => {
    if (!user) {
      setPostError('Sign in to post.');
      return;
    }
    const img = currentImageRef.current;
    const canvas = canvasRef.current;
    if (!img || !canvas || !hasImage || !imagePlacement) return;

    setPostStatus('posting');
    setPostError(null);
    try {
      const blob = await compositeMemeToBlob(
        img,
        canvas.width,
        canvas.height,
        textBoxes,
        imagePlacement,
      );
      if (!blob) throw new Error('Could not export image.');

      const file = new File([blob], `meme-${instantId()}.png`, { type: 'image/png' });
      const path = `${user.id}/${instantId()}.png`;
      const { data } = await db.storage.uploadFile(path, file, {
        contentType: 'image/png',
      });

      const memeId = instantId();
      await db.transact([
        db.tx.memes[memeId].update({
          createdAt: Date.now(),
          ...(caption.trim() ? { caption: caption.trim() } : {}),
        }),
        db.tx.memes[memeId].link({
          author: user.id,
          image: data.id,
        }),
      ]);
      setPostStatus('done');
      setTimeout(() => setPostStatus('idle'), 2000);
    } catch (e) {
      setPostStatus('error');
      setPostError(e instanceof Error ? e.message : 'Post failed.');
    }
  }, [user, hasImage, textBoxes, caption, imagePlacement]);

  useEffect(() => {
    return () => revokeObjectUrl();
  }, [revokeObjectUrl]);

  const canvasBgPointerDown = (e: React.PointerEvent) => {
    if (e.target !== canvasBgRef.current) return;
    if (!currentImageRef.current) return;
    e.preventDefault();
    const { x, y } = clientToCanvas(e.clientX, e.clientY);
    createTextBoxAt(x, y);
  };

  return (
    <>
      <div className="app-shell">
        <aside className="sidebar" aria-label="Templates and upload">
          <div className="sidebar__head">
            <span className="sidebar__title">Meme</span>
          </div>

          <div className="sidebar__section">
            <span className="sidebar__label">Templates</span>
            <div className="templates templates--rail" role="list">
              {PRESET_TEMPLATES.map((t) => (
                <button
                  key={t.file}
                  type="button"
                  className={`template-btn${activePresetFile === t.file ? ' is-active' : ''}`}
                  aria-pressed={activePresetFile === t.file}
                  title={t.label}
                  onClick={() => onPresetClick(t.file)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- local preset thumbnails */}
                  <img src={presetUrl(t.file)} alt="" loading="lazy" />
                  <span className="template-btn__label">{t.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="sidebar__footer">
            <input
              ref={imageInputRef}
              type="file"
              id={`${formId}-image`}
              className="sr-only"
              accept="image/*"
              onChange={onImageInputChange}
            />
            <label htmlFor={`${formId}-image`} className="upload-tile" title="Upload your own image">
              <span className="upload-tile__icon" aria-hidden="true">
                +
              </span>
              <span className="upload-tile__text">Upload</span>
            </label>
          </div>
        </aside>

        <main className="canvas-stage" aria-label="Canvas">
          <div className="canvas-stage__inner">
            <div className="canvas-stack-wrap">
              <div className={`canvas-stack${hasImage ? '' : ' is-hidden'}`}>
                <canvas
                  ref={canvasRef}
                  id="memeCanvas"
                  className="meme-canvas"
                  aria-label="Meme image"
                />
                <div
                  ref={canvasBgRef}
                  className="canvas-bg"
                  aria-hidden={!hasImage}
                  onPointerDown={canvasBgPointerDown}
                />
                {hasImage && imagePlacement ? (
                  <div className="image-object-layer" aria-hidden>
                    <div
                      className="image-object-frame"
                      style={{
                        left: `${(imagePlacement.x / WORKSPACE_CANVAS_WIDTH) * 100}%`,
                        top: `${(imagePlacement.y / WORKSPACE_CANVAS_HEIGHT) * 100}%`,
                        width: `${(imagePlacement.w / WORKSPACE_CANVAS_WIDTH) * 100}%`,
                        height: `${(imagePlacement.h / WORKSPACE_CANVAS_HEIGHT) * 100}%`,
                      }}
                      onPointerDown={onImageFramePointerDown}
                    >
                      {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                        <div
                          key={corner}
                          className={`text-box__handle text-box__handle--${corner}`}
                          data-handle={corner}
                          title="Resize image"
                          onPointerDown={(e) => startImageResize(corner, e)}
                        />
                      ))}
                    </div>
                  </div>
                ) : null}
                <div
                  ref={textLayerRef}
                  className="text-layer text-layer--pass-through"
                  aria-hidden={!hasImage}
                >
                  {textBoxes.map((box) => {
                    const isSel = selectedId === box.id;
                    const fs = fontSizeForBox(box);
                    const strokeW = Math.max(1.5, fs * 0.06);
                    const cw = canvasRef.current?.width ?? WORKSPACE_CANVAS_WIDTH;
                    const ch = canvasRef.current?.height ?? WORKSPACE_CANVAS_HEIGHT;
                    return (
                      <div
                        key={box.id}
                        className={`text-box${isSel ? ' is-selected' : ''}`}
                        data-id={String(box.id)}
                        style={{
                          left: `${(box.x / cw) * 100}%`,
                          top: `${(box.y / ch) * 100}%`,
                          width: `${(box.w / cw) * 100}%`,
                          height: `${(box.h / ch) * 100}%`,
                        }}
                        onPointerDown={(e) => {
                          if (
                            (e.target as HTMLElement).closest('.text-box__delete') ||
                            (e.target as HTMLElement).closest('[data-handle]')
                          ) {
                            return;
                          }
                          e.stopPropagation();
                          const inner = (e.target as HTMLElement).closest('.text-box__inner');
                          if (document.activeElement === inner) return;

                          setSelectedId(box.id);
                          setTextColor(box.color);

                          const start = {
                            id: box.id,
                            pointerId: e.pointerId,
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            orig: { ...box },
                          };

                          const onMove = (ev: PointerEvent) => {
                            if (ev.pointerId !== start.pointerId) return;
                            const dx = ev.clientX - start.startClientX;
                            const dy = ev.clientY - start.startClientY;
                            if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;

                            cleanup();
                            ev.preventDefault();

                            const tl = textLayerRef.current;
                            const el = tl?.querySelector<HTMLElement>(
                              `.text-box[data-id="${start.id}"]`,
                            );
                            if (!el) return;

                            interactionRef.current = {
                              type: 'move',
                              id: start.id,
                              startClientX: start.startClientX,
                              startClientY: start.startClientY,
                              orig: start.orig,
                            };
                            try {
                              el.setPointerCapture(ev.pointerId);
                            } catch {
                              /* ignore */
                            }
                            window.addEventListener('pointermove', onPointerMove);
                            window.addEventListener('pointerup', onPointerUp, { once: true });
                            window.addEventListener('pointercancel', onPointerUp, { once: true });
                          };

                          const onUp = (ev: PointerEvent) => {
                            if (ev.pointerId !== start.pointerId) return;
                            cleanup();

                            const dx = ev.clientX - start.startClientX;
                            const dy = ev.clientY - start.startClientY;
                            if (Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) return;

                            const tl = textLayerRef.current;
                            const innerEl = tl?.querySelector<HTMLTextAreaElement>(
                              `.text-box[data-id="${start.id}"] .text-box__inner`,
                            );
                            innerEl?.focus();
                          };

                          function cleanup() {
                            window.removeEventListener('pointermove', onMove);
                            window.removeEventListener('pointerup', onUp);
                            window.removeEventListener('pointercancel', onUp);
                          }

                          window.addEventListener('pointermove', onMove);
                          window.addEventListener('pointerup', onUp);
                          window.addEventListener('pointercancel', onUp);
                        }}
                      >
                        <div className="text-box__inner-wrap">
                          <textarea
                            className="text-box__inner"
                            dir="ltr"
                            spellCheck={false}
                            value={box.text}
                            style={{
                              fontSize: `${fs}px`,
                              color: box.color,
                              ['--text-stroke' as string]: `${strokeW}px`,
                            }}
                            onChange={(e) => {
                              const v = e.target.value;
                              setTextBoxes((prev) =>
                                prev.map((b) => (b.id === box.id ? { ...b, text: v } : b)),
                              );
                            }}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              e.currentTarget.select();
                            }}
                          />
                        </div>
                        {isSel ? (
                          <>
                            <button
                              type="button"
                              className="text-box__delete"
                              title="Remove text"
                              aria-label="Remove text"
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                deleteBox(box.id);
                              }}
                            >
                              ×
                            </button>
                            {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                              <div
                                key={corner}
                                className={`text-box__handle text-box__handle--${corner}`}
                                data-handle={corner}
                                title="Resize"
                                onPointerDown={(e) => startResize(box.id, corner, e)}
                              />
                            ))}
                          </>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
              <p className={`placeholder${hasImage ? ' is-hidden' : ''}`}>
                Pick a template or upload, then click the canvas to add text
              </p>
            </div>
          </div>
        </main>
      </div>

      <div className="dock-wrap">
        <div className="dock" role="toolbar" aria-label="Editing tools">
          <p className="dock-hint">
            Click empty canvas to add text. Drag the template frame to move; its corners resize. Tap a text
            box to type; drag a box to move (after a short drag). Corners resize text, × deletes. Escape
            deselects.
          </p>

          <div className="dock__group dock__group--compact">
            <label className="dock-field dock-field--color">
              <span className="dock-field__label">Fill (selection)</span>
              <input
                type="color"
                className="dock-color"
                value={textColor}
                title="Text fill for selected box"
                onChange={(e) => {
                  const v = e.target.value;
                  setTextColor(v);
                  if (selectedId != null) {
                    setTextBoxes((prev) =>
                      prev.map((b) => (b.id === selectedId ? { ...b, color: v } : b)),
                    );
                  }
                }}
              />
            </label>
          </div>

          <div className="dock__divider" aria-hidden="true" />

          <div className="dock__group dock__group--text">
            <label className="dock-field dock-field--post-caption">
              <span className="dock-field__label">Caption (gallery)</span>
              <input
                className="dock-input"
                placeholder="Optional — shown on the feed"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                maxLength={200}
              />
            </label>
          </div>

          <div className="dock__divider" aria-hidden="true" />

          <button
            type="button"
            className="dock-download"
            disabled={!hasImage}
            onClick={exportPngDownload}
          >
            Export PNG
          </button>

          <button
            type="button"
            className="dock-post"
            disabled={!hasImage || !user || postStatus === 'posting'}
            onClick={postToGallery}
            title={!user ? 'Sign in to post' : 'Upload to gallery'}
          >
            {!user ? 'Sign in to post' : postStatus === 'posting' ? 'Posting…' : postStatus === 'done' ? 'Posted!' : 'Post to gallery'}
          </button>
        </div>
        {postError ? (
          <p className="auth-error" style={{ textAlign: 'center', marginTop: '0.5rem' }}>
            {postError}
          </p>
        ) : null}
      </div>
    </>
  );
}
