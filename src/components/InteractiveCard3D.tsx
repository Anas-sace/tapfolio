import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCw, Box } from 'lucide-react';
import type { FullCardBundle } from '../types/tapfolio';
import { CustomCardFace } from './CustomCardFace';
import { CARD_TEMPLATES, DEFAULT_CONTACT_DATA } from '../lib/templates';
import { cn } from '../lib/utils';

interface InteractiveCard3DProps {
  bundle: FullCardBundle;
  initialSide?: 'front' | 'back';
  controlledSide?: 'front' | 'back';
  onSideChange?: (side: 'front' | 'back') => void;
  className?: string;
  showControls?: boolean;
  frontCaptureRef?: React.RefObject<HTMLDivElement | null>;
  backCaptureRef?: React.RefObject<HTMLDivElement | null>;
}

export function InteractiveCard3D({
  bundle,
  initialSide = 'front',
  controlledSide,
  onSideChange,
  className,
  showControls = true,
  frontCaptureRef,
  backCaptureRef,
}: InteractiveCard3DProps) {
  const [internalSide, setInternalSide] = useState<'front' | 'back'>(initialSide);
  const currentSide = controlledSide ?? internalSide;

  const setSide = useCallback(
    (next: 'front' | 'back') => {
      if (controlledSide === undefined) {
        setInternalSide(next);
      }
      onSideChange?.(next);
    },
    [controlledSide, onSideChange]
  );

  // Studio 3D orientation state: resting slight perspective angle so 3D depth is immediately visible
  const [tilt, setTilt] = useState({ rx: 4, ry: -6, gx: 38, gy: 32 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragDelta, setDragDelta] = useState({ dx: 0, dy: 0 });
  const [spinBoost, setSpinBoost] = useState(0);

  const pointerStartRef = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    setInternalSide(initialSide);
  }, [initialSide]);

  const toggleFlip = useCallback(() => {
    setSide(currentSide === 'front' ? 'back' : 'front');
  }, [currentSide, setSide]);

  const trigger360Inspect = () => {
    if (prefersReducedMotion) {
      toggleFlip();
      return;
    }
    setSpinBoost((s) => s + 360);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerStartRef.current = { x: e.clientX, y: e.clientY, moved: false };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
    const py = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;

    if (pointerStartRef.current) {
      const rawDx = e.clientX - pointerStartRef.current.x;
      const rawDy = e.clientY - pointerStartRef.current.y;
      if (Math.hypot(rawDx, rawDy) > 7) {
        pointerStartRef.current.moved = true;
      }
      // Allow rich free-feeling 3D drag rotation around both axes
      setDragDelta({
        dx: Math.max(-135, Math.min(135, rawDx * 0.55)),
        dy: Math.max(-22, Math.min(22, -rawDy * 0.16)),
      });
      setTilt((prev) => ({ ...prev, gx: px, gy: py }));
    } else if (!prefersReducedMotion) {
      const ry = ((px - 50) / 50) * 14;
      const rx = -((py - 50) / 50) * 10;
      setTilt({ rx, ry, gx: px, gy: py });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerStartRef.current) {
      const rawDx = e.clientX - pointerStartRef.current.x;
      const moved = pointerStartRef.current.moved;
      pointerStartRef.current = null;
      setIsDragging(false);
      setDragDelta({ dx: 0, dy: 0 });

      if (Math.abs(rawDx) >= 48) {
        toggleFlip();
      } else if (!moved) {
        toggleFlip();
      }
    }
  };

  const handlePointerLeave = () => {
    pointerStartRef.current = null;
    setIsDragging(false);
    setDragDelta({ dx: 0, dy: 0 });
    setTilt({ rx: 4, ry: -6, gx: 38, gy: 32 });
  };

  const { card, frontSide, backSide, design, qrCode } = bundle;
  const fallbackTemplate = CARD_TEMPLATES[0];
  const contact = design?.designData ?? DEFAULT_CONTACT_DATA;
  const frontDesign = design?.frontDesignData ?? fallbackTemplate.front;
  const backDesign = design?.backDesignData ?? fallbackTemplate.back;

  // Dynamic card aspect ratio: matches active side's physical or custom orientation (horizontal or vertical)
  const activeUploadSide =
    currentSide === 'back' && backSide?.imageUrl && backSide?.width && backSide?.height
      ? backSide
      : frontSide;

  const customSideOrientation =
    currentSide === 'back'
      ? backDesign.orientation ?? frontDesign.orientation ?? 'horizontal'
      : frontDesign.orientation ?? 'horizontal';

  const cardAspect =
    card.creationType === 'existing_upload'
      ? activeUploadSide?.width && activeUploadSide?.height && activeUploadSide.height > 0
        ? Math.max(0.35, Math.min(2.8, activeUploadSide.width / activeUploadSide.height))
        : 1.75
      : customSideOrientation === 'vertical'
        ? 1 / 1.75
        : 1.75;

  const isPortrait = cardAspect < 1;

  const baseRotateY = currentSide === 'back' ? 180 : 0;
  const totalRotateY =
    baseRotateY + spinBoost + (prefersReducedMotion ? 0 : tilt.ry + dragDelta.dx);
  const totalRotateX = prefersReducedMotion ? 0 : tilt.rx + dragDelta.dy;

  // Dynamic floor shadow tracking card angle
  const shadowOffsetX = Math.round(-(tilt.ry + dragDelta.dx * 0.2) * 0.8);
  const shadowScaleX = Math.max(0.45, Math.abs(Math.cos(((totalRotateY % 360) * Math.PI) / 180)));

  return (
    <div
      className={cn(
        'w-full mx-auto select-none transition-[max-width] duration-500',
        isPortrait ? 'max-w-[290px]' : 'max-w-[460px]',
        className
      )}
    >
      {/* Studio 3D Stage */}
      <div className="relative py-3">
        <div
          role="button"
          tabIndex={0}
          aria-label={`Interactive 3D business card (${currentSide} side). Click, drag, or press Enter to flip.`}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              toggleFlip();
            }
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerLeave}
          className="tapfolio-perspective w-full cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6558D9]/50 rounded-2xl touch-pan-y"
          style={{ aspectRatio: `${cardAspect} / 1` }}
        >
          <div
            className={cn(
              'tapfolio-preserve-3d relative w-full h-full rounded-2xl',
              !isDragging &&
                'tapfolio-transition-3d transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]'
            )}
            style={{
              transform: `rotateX(${totalRotateX}deg) rotateY(${totalRotateY}deg)`,
            }}
          >
            {/* Extruded 3D Physical Card Core Layers (gives realistic 6px slab edge thickness when tilted/flipped) */}
            {!prefersReducedMotion && (
              <>
                <div
                  aria-hidden="true"
                  className="absolute inset-0 rounded-2xl bg-[#1D2033] border border-[#2F3452] pointer-events-none"
                  style={{ transform: 'translateZ(-1.5px)' }}
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 rounded-2xl bg-[#2B304A] border border-[#3E4569] pointer-events-none"
                  style={{ transform: 'translateZ(0px)' }}
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 rounded-2xl bg-[#1D2033] border border-[#2F3452] pointer-events-none"
                  style={{ transform: 'translateZ(1.5px)' }}
                />
              </>
            )}

            {/* FRONT FACE */}
            <div
              ref={frontCaptureRef}
              className="tapfolio-backface-hidden absolute inset-0 w-full h-full rounded-2xl overflow-hidden bg-white ring-1 ring-inset ring-white/30 shadow-[0_24px_48px_-12px_rgba(32,34,52,0.28)]"
              style={{
                transform: 'translateZ(4px)',
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
              }}
            >
              {card.creationType === 'existing_upload' ? (
                frontSide?.imageUrl ? (
                  <img
                    src={frontSide.imageUrl}
                    alt={`${card.cardName} front`}
                    draggable={false}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <div className="w-full h-full bg-[#F4F5FA] flex items-center justify-center text-sm text-[#5B607A]">
                    Front artwork unavailable
                  </div>
                )
              ) : (
                <CustomCardFace
                  side="front"
                  contact={contact}
                  front={frontDesign}
                  back={backDesign}
                  qrImageUrl={qrCode?.qrImageUrl}
                  className="h-full"
                />
              )}

              {/* Subtle 3D Specular Sheen */}
              {!prefersReducedMotion && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 mix-blend-soft-light transition-opacity duration-200"
                  style={{
                    opacity: card.creationType === 'existing_upload' ? 0.16 : 0.28,
                    background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.92) 0%, rgba(255,255,255,0.25) 35%, transparent 70%)`,
                  }}
                />
              )}
              {/* Crisp Top Edge Highlight */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-black/10"
              />
            </div>

            {/* BACK FACE */}
            <div
              ref={backCaptureRef}
              className="tapfolio-backface-hidden absolute inset-0 w-full h-full rounded-2xl overflow-hidden bg-white ring-1 ring-inset ring-white/20 shadow-[0_24px_48px_-12px_rgba(32,34,52,0.28)]"
              style={{
                transform: 'rotateY(180deg) translateZ(4px)',
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
              }}
            >
              {card.creationType === 'existing_upload' ? (
                backSide?.imageUrl ? (
                  <img
                    src={backSide.imageUrl}
                    alt={`${card.cardName} back`}
                    draggable={false}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-[#202234] to-[#2C304B] text-white flex flex-col items-center justify-center p-6 text-center">
                    <p className="font-display text-lg font-bold tracking-tight">
                      {card.cardName}
                    </p>
                    <p className="text-xs text-[#A6AAC2] mt-1">
                      Single-sided physical card · Tap to view front
                    </p>
                  </div>
                )
              ) : (
                <CustomCardFace
                  side="back"
                  contact={contact}
                  front={frontDesign}
                  back={backDesign}
                  qrImageUrl={qrCode?.qrImageUrl}
                  className="h-full"
                />
              )}

              {!prefersReducedMotion && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 mix-blend-soft-light"
                  style={{
                    opacity: card.creationType === 'existing_upload' ? 0.16 : 0.24,
                    background: `radial-gradient(circle at ${100 - tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.85) 0%, transparent 65%)`,
                  }}
                />
              )}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-black/10"
              />
            </div>
          </div>
        </div>

        {/* Dynamic Studio Pedestal Shadow */}
        <div
          aria-hidden="true"
          className="mx-auto mt-5 h-4 w-[82%] rounded-full bg-[#202234]/20 blur-md transition-transform duration-300 pointer-events-none"
          style={{
            transform: `translateX(${shadowOffsetX}px) scaleX(${shadowScaleX})`,
          }}
        />
      </div>

      {/* Front / Back & 3D Inspect Controls */}
      {showControls && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-[#EEF0F7] rounded-xl">
            <button
              type="button"
              onClick={() => setSide('front')}
              className={cn(
                'px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer',
                currentSide === 'front'
                  ? 'bg-white text-[#202234] shadow-sm'
                  : 'text-[#5B607A] hover:text-[#202234]'
              )}
            >
              Front
            </button>
            <button
              type="button"
              onClick={() => setSide('back')}
              className={cn(
                'px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer',
                currentSide === 'back'
                  ? 'bg-white text-[#202234] shadow-sm'
                  : 'text-[#5B607A] hover:text-[#202234]'
              )}
            >
              Back
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={trigger360Inspect}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5B607A] hover:text-[#6558D9] transition-colors py-1.5 px-2.5 rounded-lg hover:bg-[#6558D9]/5 cursor-pointer whitespace-nowrap"
            >
              <Box className="w-3.5 h-3.5" />
              <span>360° Spin</span>
            </button>
            <button
              type="button"
              onClick={toggleFlip}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5B607A] hover:text-[#6558D9] transition-colors py-1.5 px-2.5 rounded-lg hover:bg-[#6558D9]/5 cursor-pointer whitespace-nowrap"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>Flip</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
