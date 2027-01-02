import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { PaintingItem, PaintingMood } from '../types/domain.ts';
import { getAtmosphereStyle } from '../visual/paintingEngine.ts';

interface LivingPaintingStageProps {
  painting: PaintingItem | null;
  mood: PaintingMood;
  tension: number;
  valence: number;
  activeNoteCount: number;
  isPlaying: boolean;
  transitionSeconds: number; // 10..30s
  showExcerptScrim: boolean;
  ambientMotes: boolean;
  reducedMotion: boolean;
  fallbackToneHex?: string;
}

interface StageLayer {
  key: number;
  painting: PaintingItem;
  motionClass: 'nm-motion-a' | 'nm-motion-b' | 'nm-motion-c';
  failed: boolean;
}

const MOTION_CLASSES: Array<'nm-motion-a' | 'nm-motion-b' | 'nm-motion-c'> = [
  'nm-motion-a',
  'nm-motion-b',
  'nm-motion-c',
];

export const LivingPaintingStage: React.FC<LivingPaintingStageProps> = ({
  painting,
  mood,
  tension,
  valence,
  activeNoteCount,
  isPlaying,
  transitionSeconds,
  showExcerptScrim,
  ambientMotes,
  reducedMotion,
  fallbackToneHex = '#2B2621',
}) => {
  const [slotA, setSlotA] = useState<StageLayer | null>(null);
  const [slotB, setSlotB] = useState<StageLayer | null>(null);
  const [activeSlot, setActiveSlot] = useState<'A' | 'B'>('A');
  const layerKeyRef = useRef(0);
  const activePaintingIdRef = useRef<string | null>(null);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Manage dual-buffer crossfade whenever painting changes
  useEffect(() => {
    if (!painting) return;
    if (activePaintingIdRef.current === painting.id) return;

    activePaintingIdRef.current = painting.id;
    const nextKey = ++layerKeyRef.current;
    const nextMotion = MOTION_CLASSES[nextKey % MOTION_CLASSES.length];
    const nextLayer: StageLayer = {
      key: nextKey,
      painting,
      motionClass: nextMotion,
      failed: false,
    };

    if (!slotA && !slotB) {
      setSlotA(nextLayer);
      setActiveSlot('A');
      return;
    }

    if (activeSlot === 'A') {
      setSlotB(nextLayer);
      // Wait one frame so opacity transition always triggers smoothly
      requestAnimationFrame(() => setActiveSlot('B'));
    } else {
      setSlotA(nextLayer);
      requestAnimationFrame(() => setActiveSlot('A'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [painting?.id]);

  // Subtle pointer parallax (completely decoupled from Web Audio scheduler)
  useEffect(() => {
    if (reducedMotion) {
      setParallax({ x: 0, y: 0 });
      return;
    }
    let rafId = 0;
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        setParallax({ x: nx * -10, y: ny * -8 });
      });
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, [reducedMotion]);

  // Ultra-subtle gallery dust / sunlit motes canvas (low CPU, disabled on reduced motion)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !ambientMotes || reducedMotion) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const count = width < 640 ? 14 : 26;
    const motes = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.6 + Math.random() * 1.6,
      vx: (Math.random() - 0.5) * 0.08,
      vy: -0.04 - Math.random() * 0.09,
      phase: i * 1.7,
      alpha: 0.06 + Math.random() * 0.12,
    }));

    let rafId = 0;
    let lastTime = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(64, now - lastTime);
      lastTime = now;
      ctx.clearRect(0, 0, width, height);

      const speedScale = isPlaying ? 1 : 0.45;
      for (const m of motes) {
        m.x += m.vx * dt * 0.06 * speedScale;
        m.y += m.vy * dt * 0.06 * speedScale;
        if (m.y < -12) {
          m.y = height + 12;
          m.x = Math.random() * width;
        }
        if (m.x < -12) m.x = width + 12;
        if (m.x > width + 12) m.x = -12;

        const twinkle = 0.65 + 0.35 * Math.sin(now * 0.00055 + m.phase);
        ctx.beginPath();
        ctx.fillStyle = `rgba(246, 236, 212, ${(m.alpha * twinkle).toFixed(3)})`;
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }

      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [ambientMotes, reducedMotion, isPlaying]);

  const atmosphere = useMemo(
    () => getAtmosphereStyle(mood, tension, valence, isPlaying ? activeNoteCount : 0),
    [mood, tension, valence, activeNoteCount, isPlaying],
  );

  const safeFadeSec = reducedMotion ? 1.2 : Math.max(8, Math.min(30, transitionSeconds));

  const renderLayer = (layer: StageLayer | null, isActive: boolean, slotId: 'A' | 'B') => {
    if (!layer) return null;
    const { painting: p, failed, motionClass } = layer;
    const durationSec = Math.round(118 * atmosphere.motionScaleDurationFactor);
    const isPortraitArtwork = p.orientation === 'portrait';

    return (
      <div
        key={layer.key}
        aria-hidden={!isActive}
        className="absolute inset-0 overflow-hidden"
        style={{
          opacity: isActive ? 1 : 0,
          transition: `opacity ${safeFadeSec}s cubic-bezier(0.37, 0, 0.63, 1)`,
          willChange: 'opacity',
        }}
      >
        {/* Painterly tonal backdrop visible immediately & behind portrait works */}
        <div
          className="absolute inset-0"
          style={{
            background: `radial-gradient(ellipse at 50% 42%, ${p.toneHex || fallbackToneHex} 0%, #181614 82%)`,
          }}
        />

        {!failed && (
          <div
            className="absolute inset-[-3%]"
            style={{
              transform: reducedMotion
                ? undefined
                : `translate3d(${parallax.x.toFixed(1)}px, ${parallax.y.toFixed(1)}px, 0)`,
              transition: 'transform 1.8s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <img
              src={p.imageUrl}
              alt={`${p.title} by ${p.artist} (${p.date})`}
              referrerPolicy="no-referrer"
              decoding="async"
              onError={() => {
                if (slotId === 'A') {
                  setSlotA((prev) => (prev && prev.key === layer.key ? { ...prev, failed: true } : prev));
                } else {
                  setSlotB((prev) => (prev && prev.key === layer.key ? { ...prev, failed: true } : prev));
                }
              }}
              className={`h-full w-full select-none ${
                isPortraitArtwork ? 'object-cover object-[50%_22%]' : 'object-cover object-center'
              } ${reducedMotion ? '' : motionClass}`}
              style={{
                filter: atmosphere.filter,
                transition: 'filter 6s ease',
                animationDuration: reducedMotion ? undefined : `${durationSec}s`,
                animationPlayState: isPlaying || !reducedMotion ? 'running' : 'paused',
                willChange: reducedMotion ? undefined : 'transform',
              }}
              draggable={false}
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#181614]">
      {/* Neutral base warmth when catalog is still fetching */}
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(ellipse at 50% 40%, ${fallbackToneHex} 0%, #181614 78%)`,
        }}
      />

      {renderLayer(slotA, activeSlot === 'A', 'A')}
      {renderLayer(slotB, activeSlot === 'B', 'B')}

      {/* Subtle narrative color-temperature lighting glaze */}
      <div
        className={`absolute inset-0 ${reducedMotion ? '' : 'nm-light-pulse'}`}
        style={{
          background: atmosphere.glazeBackground,
          transition: 'background 9s ease',
        }}
      />

      {/* Restrained museum vignette + bottom text scrim for effortless AA legibility */}
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(ellipse at 50% 46%, rgba(24,22,20,0) 32%, rgba(24,22,20,${atmosphere.vignetteStrength.toFixed(
            2,
          )}) 100%)`,
          transition: 'background 6s ease',
        }}
      />

      {/* Soft top fade so auto-hiding header controls always read effortlessly */}
      <div
        className="absolute inset-x-0 top-0 h-32"
        style={{
          background:
            'linear-gradient(to bottom, rgba(18,16,14,0.68) 0%, rgba(18,16,14,0.22) 55%, rgba(18,16,14,0) 100%)',
        }}
      />

      {/* Stronger lower scrim in Literary Cinema mode so serif excerpts shine cleanly */}
      <div
        className="absolute inset-x-0 bottom-0"
        style={{
          height: showExcerptScrim ? '52vh' : '30vh',
          background: showExcerptScrim
            ? 'linear-gradient(to top, rgba(16,14,12,0.88) 0%, rgba(16,14,12,0.62) 48%, rgba(16,14,12,0.18) 80%, rgba(16,14,12,0) 100%)'
            : 'linear-gradient(to top, rgba(16,14,12,0.66) 0%, rgba(16,14,12,0.16) 62%, rgba(16,14,12,0) 100%)',
          transition: 'height 1.2s ease, background 1.2s ease',
        }}
      />

      {/* Ultra-subtle floating gallery light motes */}
      {ambientMotes && !reducedMotion && (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="absolute inset-0 h-full w-full opacity-90"
        />
      )}
    </div>
  );
};
