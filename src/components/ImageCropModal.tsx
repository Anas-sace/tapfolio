import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  FlipVertical2,
  Maximize2,
  RectangleHorizontal,
  RectangleVertical,
  RotateCcw,
  RotateCw,
  Scan,
  Sparkles,
} from 'lucide-react';
import { Dialog } from './ui/Dialog';
import { Button } from './ui/Button';
import type { ProcessedImageResult } from '../lib/imageUtils';
import {
  cropRectToHdCard,
  detectCardCornersWithAI,
  extractCardFromQuad,
  FULL_IMAGE_QUAD,
  orientCardToMatch,
  rotateDataUrlExact,
  type CardEnhanceMode,
  type CardOrientation,
  type CardQuad,
  type RectCrop,
} from '../lib/cardExtractor';
import { cn } from '../lib/utils';

interface ImageCropModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  imageUrl: string;
  originalImageUrl?: string;
  initialOrientation?: CardOrientation;
  initialEnhanceMode?: CardEnhanceMode;
  onOrientationChange?: (orientation: CardOrientation) => void;
  onEnhanceModeChange?: (mode: CardEnhanceMode) => void;
  onApply: (
    result: ProcessedImageResult,
    meta?: { quad?: CardQuad; rect?: RectCrop; workingDataUrl?: string }
  ) => void;
}

type CropMode = 'rect' | 'perspective';
type AspectPreset = 'free' | 'horizontal' | 'vertical';
type RectDragHandle =
  | 'move'
  | 'nw'
  | 'ne'
  | 'sw'
  | 'se'
  | 'n'
  | 's'
  | 'w'
  | 'e';
type CornerKey = keyof CardQuad;

export function ImageCropModal({
  open,
  onClose,
  title,
  imageUrl,
  originalImageUrl,
  initialOrientation = 'horizontal',
  initialEnhanceMode = 'studio',
  onOrientationChange,
  onEnhanceModeChange,
  onApply,
}: ImageCropModalProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);

  const [workingSrc, setWorkingSrc] = useState(originalImageUrl || imageUrl);
  const [imgDims, setImgDims] = useState<{ w: number; h: number }>({ w: 1400, h: 800 });

  const [mode, setMode] = useState<CropMode>('rect');
  const [aspectPreset, setAspectPreset] = useState<AspectPreset>('free');
  const [outputOrientation, setOutputOrientation] = useState<CardOrientation>(initialOrientation);
  const [enhanceMode, setEnhanceMode] = useState<CardEnhanceMode>(initialEnhanceMode);

  const [rect, setRect] = useState<RectCrop>({ x: 0.04, y: 0.06, width: 0.92, height: 0.88 });
  const [quad, setQuad] = useState<CardQuad>(FULL_IMAGE_QUAD);

  const [rotating, setRotating] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [detectMessage, setDetectMessage] = useState<string | null>(null);

  const rectDragRef = useRef<{
    handle: RectDragHandle;
    startClientX: number;
    startClientY: number;
    startRect: RectCrop;
  } | null>(null);

  const cornerDragRef = useRef<CornerKey | null>(null);

  // Reset state cleanly whenever modal opens on an image
  useEffect(() => {
    if (!open) return;
    const base = originalImageUrl || imageUrl;
    setWorkingSrc(base);
    setMode('rect');
    setAspectPreset('free');
    setOutputOrientation(initialOrientation);
    setEnhanceMode(initialEnhanceMode);
    setDetectMessage(null);
    setRect({ x: 0.04, y: 0.06, width: 0.92, height: 0.88 });
    setQuad({
      topLeft: { x: 0.06, y: 0.08 },
      topRight: { x: 0.94, y: 0.08 },
      bottomRight: { x: 0.94, y: 0.92 },
      bottomLeft: { x: 0.06, y: 0.92 },
    });
  }, [open, imageUrl, originalImageUrl, initialOrientation, initialEnhanceMode]);

  const applyAspectPreset = (preset: AspectPreset) => {
    setAspectPreset(preset);
    if (preset === 'horizontal' || preset === 'vertical') {
      setOutputOrientation(preset);
      onOrientationChange?.(preset);
    }
    if (preset === 'free' || imgDims.h === 0) return;

    const targetRatio = preset === 'horizontal' ? 1.75 : 1 / 1.75;
    const imgRatio = imgDims.w / imgDims.h;
    const normRatio = targetRatio / imgRatio;

    let w = 0.86;
    let h = w / normRatio;
    if (h > 0.86) {
      h = 0.86;
      w = h * normRatio;
    }
    setRect({
      x: (1 - w) / 2,
      y: (1 - h) / 2,
      width: w,
      height: h,
    });
  };

  // Pointer listeners for Rectangle Crop Box and 4-Corner Handles
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const stage = stageRef.current;
      if (!stage) return;
      const bounds = stage.getBoundingClientRect();
      if (bounds.width <= 0 || bounds.height <= 0) return;

      if (rectDragRef.current) {
        const { handle, startClientX, startClientY, startRect } = rectDragRef.current;
        const dx = (e.clientX - startClientX) / bounds.width;
        const dy = (e.clientY - startClientY) / bounds.height;
        const minSize = 0.08;

        if (handle === 'move') {
          const nx = Math.max(0, Math.min(1 - startRect.width, startRect.x + dx));
          const ny = Math.max(0, Math.min(1 - startRect.height, startRect.y + dy));
          setRect({ ...startRect, x: nx, y: ny });
          return;
        }

        let left = startRect.x;
        let top = startRect.y;
        let right = startRect.x + startRect.width;
        let bottom = startRect.y + startRect.height;

        if (handle.includes('w')) {
          left = Math.max(0, Math.min(right - minSize, startRect.x + dx));
        }
        if (handle.includes('e')) {
          right = Math.min(1, Math.max(left + minSize, startRect.x + startRect.width + dx));
        }
        if (handle.includes('n')) {
          top = Math.max(0, Math.min(bottom - minSize, startRect.y + dy));
        }
        if (handle.includes('s')) {
          bottom = Math.min(1, Math.max(top + minSize, startRect.y + startRect.height + dy));
        }

        let w = right - left;
        let h = bottom - top;

        if (aspectPreset !== 'free' && imgDims.h > 0) {
          const targetRatio = aspectPreset === 'horizontal' ? 1.75 : 1 / 1.75;
          const normRatio = targetRatio / (imgDims.w / imgDims.h);
          if (handle === 'n' || handle === 's') {
            w = Math.min(1 - left, h * normRatio);
            h = w / normRatio;
          } else {
            h = Math.min(1 - top, w / normRatio);
            w = h * normRatio;
          }
          if (handle.includes('w')) left = right - w;
          if (handle.includes('n')) top = bottom - h;
          left = Math.max(0, left);
          top = Math.max(0, top);
        }

        setRect({ x: left, y: top, width: w, height: h });
      } else if (cornerDragRef.current) {
        const key = cornerDragRef.current;
        const nx = Math.max(0, Math.min(1, (e.clientX - bounds.left) / bounds.width));
        const ny = Math.max(0, Math.min(1, (e.clientY - bounds.top) / bounds.height));
        setQuad((prev) => ({
          ...prev,
          [key]: { x: nx, y: ny },
        }));
      }
    };

    const onUp = () => {
      rectDragRef.current = null;
      cornerDragRef.current = null;
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [aspectPreset, imgDims]);

  const handleRotate = async (deg: number) => {
    setRotating(true);
    try {
      const rotated = await rotateDataUrlExact(workingSrc, deg);
      setWorkingSrc(rotated.dataUrl);
      setImgDims({ w: rotated.width, h: rotated.height });
      setRect({ x: 0.04, y: 0.06, width: 0.92, height: 0.88 });
      setAspectPreset('free');
      const nextOrient: CardOrientation =
        rotated.height > rotated.width ? 'vertical' : 'horizontal';
      setOutputOrientation(nextOrient);
      onOrientationChange?.(nextOrient);
    } finally {
      setRotating(false);
    }
  };

  const handleAutoDetectQuad = async () => {
    setDetecting(true);
    setDetectMessage(null);
    try {
      const res = await detectCardCornersWithAI(workingSrc);
      setMode('perspective');
      setQuad(res.quad);
      setOutputOrientation(res.orientation);
      onOrientationChange?.(res.orientation);
      setDetectMessage(
        res.autoDetected
          ? 'Card edges snapped! Drag any corner dot if you want to fine-tune.'
          : 'No clear background border found — drag the 4 purple corners onto your card corners.'
      );
    } finally {
      setDetecting(false);
    }
  };

  const handleUseFullHd = async () => {
    setSaving(true);
    try {
      let result = await cropRectToHdCard(
        workingSrc,
        { x: 0, y: 0, width: 1, height: 1 },
        { enhanceMode }
      );
      result = await orientCardToMatch(result, outputOrientation);
      onOrientationChange?.(outputOrientation);
      onEnhanceModeChange?.(enhanceMode);
      onApply(result, {
        quad: FULL_IMAGE_QUAD,
        rect: { x: 0, y: 0, width: 1, height: 1 },
        workingDataUrl: workingSrc,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleApplyCrop = async () => {
    setSaving(true);
    try {
      let result =
        mode === 'rect'
          ? await cropRectToHdCard(workingSrc, rect, { enhanceMode })
          : await extractCardFromQuad(workingSrc, quad, { enhanceMode });

      result = await orientCardToMatch(result, outputOrientation);
      onOrientationChange?.(outputOrientation);
      onEnhanceModeChange?.(enhanceMode);
      onApply(result, {
        quad: mode === 'perspective' ? quad : undefined,
        rect: mode === 'rect' ? rect : undefined,
        workingDataUrl: workingSrc,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const startRectDrag = (handle: RectDragHandle, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    rectDragRef.current = {
      handle,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startRect: rect,
    };
  };

  const ptsString = `${quad.topLeft.x * 100},${quad.topLeft.y * 100} ${quad.topRight.x * 100},${quad.topRight.y * 100} ${quad.bottomRight.x * 100},${quad.bottomRight.y * 100} ${quad.bottomLeft.x * 100},${quad.bottomLeft.y * 100}`;

  const corners: { key: CornerKey; label: string; pt: { x: number; y: number } }[] = [
    { key: 'topLeft', label: 'Top-left corner', pt: quad.topLeft },
    { key: 'topRight', label: 'Top-right corner', pt: quad.topRight },
    { key: 'bottomRight', label: 'Bottom-right corner', pt: quad.bottomRight },
    { key: 'bottomLeft', label: 'Bottom-left corner', pt: quad.bottomLeft },
  ];

  // Live cropped output resolution preview
  const estCropW = Math.round(rect.width * imgDims.w);
  const estCropH = Math.round(rect.height * imgDims.h);
  const longEdge = Math.max(estCropW, estCropH, 1);
  const targetLong = longEdge > 2200 ? 2200 : longEdge < 1400 ? 1600 : longEdge;
  const estOutW = Math.round((estCropW / longEdge) * targetLong);
  const estOutH = Math.round((estCropH / longEdge) * targetLong);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description="Snap the 4 corners tightly around your card or use Auto-Crop Card, choose facing & orientation, and apply Studio HD."
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        {/* Top Toolbar: Mode, Auto-Crop & Aspect Presets */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="inline-flex items-center gap-1 p-1 bg-[#EEF0F7] rounded-xl">
            <button
              type="button"
              onClick={() => setMode('rect')}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all whitespace-nowrap',
                mode === 'rect' ? 'bg-white text-[#202234] shadow-sm' : 'text-[#5B607A]'
              )}
            >
              Rectangle Crop
            </button>
            <button
              type="button"
              onClick={() => setMode('perspective')}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all whitespace-nowrap',
                mode === 'perspective'
                  ? 'bg-white text-[#202234] shadow-sm'
                  : 'text-[#5B607A]'
              )}
            >
              4-Corner Straighten
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleAutoDetectQuad()}
              disabled={detecting || rotating}
            >
              <Scan className="w-3.5 h-3.5 text-[#6558D9]" />
              {detecting ? 'Detecting...' : 'Auto-Crop Card'}
            </Button>

            {mode === 'rect' &&
              (
                [
                  { id: 'free', label: 'Free' },
                  { id: 'horizontal', label: 'Horizontal' },
                  { id: 'vertical', label: 'Vertical' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyAspectPreset(p.id)}
                  className={cn(
                    'px-2.5 py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors whitespace-nowrap',
                    aspectPreset === p.id
                      ? 'border-[#6558D9] bg-[#6558D9]/10 text-[#6558D9]'
                      : 'border-[#E2E5F0] text-[#5B607A] hover:text-[#202234]'
                  )}
                >
                  {p.label}
                </button>
              ))}
          </div>
        </div>

        {detectMessage && (
          <p className="text-xs font-medium text-[#6558D9] bg-[#6558D9]/8 border border-[#6558D9]/20 rounded-xl px-3.5 py-2">
            {detectMessage}
          </p>
        )}

        {/* Interactive Crop Canvas Stage */}
        <div className="bg-[#181A28] rounded-2xl p-4 sm:p-6 flex items-center justify-center min-h-[280px] select-none overflow-hidden">
          <div
            ref={stageRef}
            className="relative inline-block max-w-full"
            style={{ touchAction: 'none' }}
          >
            <img
              src={workingSrc}
              alt="Crop target"
              draggable={false}
              onLoad={(e) => {
                const img = e.currentTarget;
                setImgDims({ w: img.naturalWidth, h: img.naturalHeight });
              }}
              className="max-h-[380px] w-auto object-contain block rounded-md"
            />

            {mode === 'rect' ? (
              <>
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="absolute inset-0 w-full h-full pointer-events-none"
                >
                  <defs>
                    <mask id="tapfolio-rect-mask">
                      <rect x="0" y="0" width="100" height="100" fill="white" />
                      <rect
                        x={rect.x * 100}
                        y={rect.y * 100}
                        width={rect.width * 100}
                        height={rect.height * 100}
                        fill="black"
                      />
                    </mask>
                  </defs>
                  <rect
                    x="0"
                    y="0"
                    width="100"
                    height="100"
                    fill="rgba(16, 18, 32, 0.62)"
                    mask="url(#tapfolio-rect-mask)"
                  />
                </svg>

                <div
                  onPointerDown={(e) => startRectDrag('move', e)}
                  className="absolute border-2 border-white shadow-[0_0_0_1px_rgba(101,88,217,0.9)] cursor-move"
                  style={{
                    left: `${rect.x * 100}%`,
                    top: `${rect.y * 100}%`,
                    width: `${rect.width * 100}%`,
                    height: `${rect.height * 100}%`,
                  }}
                >
                  <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                    <div className="border-r border-b border-white/25" />
                    <div className="border-r border-b border-white/25" />
                    <div className="border-b border-white/25" />
                    <div className="border-r border-b border-white/25" />
                    <div className="border-r border-b border-white/25" />
                    <div className="border-b border-white/25" />
                    <div className="border-r border-white/25" />
                    <div className="border-r border-white/25" />
                    <div />
                  </div>

                  <button
                    type="button"
                    aria-label="Resize top-left"
                    onPointerDown={(e) => startRectDrag('nw', e)}
                    className="absolute -left-2.5 -top-2.5 w-5 h-5 rounded-full bg-white border-2 border-[#6558D9] shadow cursor-nwse-resize"
                  />
                  <button
                    type="button"
                    aria-label="Resize top-right"
                    onPointerDown={(e) => startRectDrag('ne', e)}
                    className="absolute -right-2.5 -top-2.5 w-5 h-5 rounded-full bg-white border-2 border-[#6558D9] shadow cursor-nesw-resize"
                  />
                  <button
                    type="button"
                    aria-label="Resize bottom-left"
                    onPointerDown={(e) => startRectDrag('sw', e)}
                    className="absolute -left-2.5 -bottom-2.5 w-5 h-5 rounded-full bg-white border-2 border-[#6558D9] shadow cursor-nesw-resize"
                  />
                  <button
                    type="button"
                    aria-label="Resize bottom-right"
                    onPointerDown={(e) => startRectDrag('se', e)}
                    className="absolute -right-2.5 -bottom-2.5 w-5 h-5 rounded-full bg-white border-2 border-[#6558D9] shadow cursor-nwse-resize"
                  />

                  <button
                    type="button"
                    aria-label="Resize top edge"
                    onPointerDown={(e) => startRectDrag('n', e)}
                    className="absolute left-1/2 -translate-x-1/2 -top-1.5 w-8 h-3 rounded-full bg-white border border-[#6558D9] shadow cursor-ns-resize"
                  />
                  <button
                    type="button"
                    aria-label="Resize bottom edge"
                    onPointerDown={(e) => startRectDrag('s', e)}
                    className="absolute left-1/2 -translate-x-1/2 -bottom-1.5 w-8 h-3 rounded-full bg-white border border-[#6558D9] shadow cursor-ns-resize"
                  />
                  <button
                    type="button"
                    aria-label="Resize left edge"
                    onPointerDown={(e) => startRectDrag('w', e)}
                    className="absolute top-1/2 -translate-y-1/2 -left-1.5 w-3 h-8 rounded-full bg-white border border-[#6558D9] shadow cursor-ew-resize"
                  />
                  <button
                    type="button"
                    aria-label="Resize right edge"
                    onPointerDown={(e) => startRectDrag('e', e)}
                    className="absolute top-1/2 -translate-y-1/2 -right-1.5 w-3 h-8 rounded-full bg-white border border-[#6558D9] shadow cursor-ew-resize"
                  />
                </div>
              </>
            ) : (
              <>
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="absolute inset-0 w-full h-full pointer-events-none"
                >
                  <defs>
                    <mask id="tapfolio-quad-mask">
                      <rect x="0" y="0" width="100" height="100" fill="white" />
                      <polygon points={ptsString} fill="black" />
                    </mask>
                  </defs>
                  <rect
                    x="0"
                    y="0"
                    width="100"
                    height="100"
                    fill="rgba(16, 18, 32, 0.62)"
                    mask="url(#tapfolio-quad-mask)"
                  />
                  <polygon
                    points={ptsString}
                    fill="none"
                    stroke="#6558D9"
                    strokeWidth="0.9"
                  />
                  <polygon
                    points={ptsString}
                    fill="none"
                    stroke="rgba(255,255,255,0.85)"
                    strokeWidth="0.35"
                    strokeDasharray="2 1.5"
                  />
                </svg>

                {corners.map(({ key, label, pt }) => (
                  <button
                    key={key}
                    type="button"
                    aria-label={label}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      cornerDragRef.current = key;
                    }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-white border-[3px] border-[#6558D9] shadow-lg cursor-grab active:cursor-grabbing flex items-center justify-center z-20"
                    style={{
                      left: `${pt.x * 100}%`,
                      top: `${pt.y * 100}%`,
                    }}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-[#6558D9]" />
                  </button>
                ))}
              </>
            )}
          </div>
        </div>

        {/* Enhancement Mode + Output Orientation */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#F8F9FC] border border-[#E6E8F0] rounded-2xl px-4 py-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-[#6558D9] shrink-0" />
            <span className="text-xs font-bold text-[#202234]">Enhancement:</span>
            <div className="inline-flex items-center gap-1 p-1 bg-white border border-[#E2E5F0] rounded-xl">
              {(
                [
                  { id: 'studio', label: 'Studio HD' },
                  { id: 'vivid', label: 'Vivid Low-Light' },
                  { id: 'none', label: 'Original' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setEnhanceMode(m.id)}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap',
                    enhanceMode === m.id
                      ? 'bg-[#6558D9] text-white'
                      : 'text-[#5B607A] hover:text-[#202234]'
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-white border border-[#E2E5F0] rounded-xl">
              <button
                type="button"
                onClick={() => setOutputOrientation('horizontal')}
                className={cn(
                  'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap',
                  outputOrientation === 'horizontal'
                    ? 'bg-[#6558D9] text-white'
                    : 'text-[#5B607A] hover:text-[#202234]'
                )}
              >
                <RectangleHorizontal className="w-3.5 h-3.5" />
                Horizontal
              </button>
              <button
                type="button"
                onClick={() => setOutputOrientation('vertical')}
                className={cn(
                  'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap',
                  outputOrientation === 'vertical'
                    ? 'bg-[#6558D9] text-white'
                    : 'text-[#5B607A] hover:text-[#202234]'
                )}
              >
                <RectangleVertical className="w-3.5 h-3.5" />
                Vertical
              </button>
            </div>

            {mode === 'rect' && (
              <span className="text-[11px] font-mono text-[#5B607A] tabular-nums hidden sm:inline">
                {estOutW}×{estOutH}
              </span>
            )}
          </div>
        </div>

        {/* Footer Controls: Facing Rotations & Apply */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleRotate(-90)}
              disabled={rotating}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Left 90°
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleRotate(90)}
              disabled={rotating}
            >
              <RotateCw className="w-3.5 h-3.5" />
              Right 90°
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleRotate(180)}
              disabled={rotating}
            >
              <FlipVertical2 className="w-3.5 h-3.5" />
              Flip 180°
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void handleUseFullHd()}
              disabled={saving}
            >
              <Maximize2 className="w-3.5 h-3.5" />
              Use Full
            </Button>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="md"
              onClick={() => void handleApplyCrop()}
              disabled={saving || rotating || detecting}
            >
              <Check className="w-4 h-4" />
              {saving ? 'Processing HD...' : 'Apply HD Crop'}
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
