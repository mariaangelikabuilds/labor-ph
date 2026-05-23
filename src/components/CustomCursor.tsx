'use client';

import { useEffect, useRef, useState } from 'react';

type CursorVariant = 'default' | 'input' | 'submit' | 'citation' | 'link';

type Ripple = { id: number; x: number; y: number };

const LABELS: Record<CursorVariant, string> = {
  default: '',
  input: '',
  submit: 'Ask',
  citation: '',
  link: 'Open',
};

export function CustomCursor() {
  const [active, setActive] = useState(false);
  const [variant, setVariant] = useState<CursorVariant>('default');
  const [citationLabel, setCitationLabel] = useState<string>('');
  const [ripples, setRipples] = useState<Ripple[]>([]);
  const ringRef = useRef<HTMLDivElement>(null);
  const dotRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isFine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!isFine || reduced) {
      document.body.classList.add('no-custom-cursor');
      return;
    }
    setActive(true);

    let rafId = 0;
    let targetX = 0;
    let targetY = 0;
    let ringX = 0;
    let ringY = 0;
    let dotX = 0;
    let dotY = 0;

    function onMove(e: MouseEvent) {
      targetX = e.clientX;
      targetY = e.clientY;
      const el = e.target as HTMLElement;
      const interactive = el.closest<HTMLElement>('[data-cursor]');
      if (interactive) {
        const next = (interactive.dataset.cursor as CursorVariant) ?? 'link';
        setVariant(next);
        if (next === 'citation') {
          setCitationLabel(interactive.dataset.cursorLabel ?? '');
        }
      } else {
        setVariant('default');
      }
    }

    function onClick(e: MouseEvent) {
      const id = Date.now() + Math.random();
      setRipples((rs) => [...rs, { id, x: e.clientX, y: e.clientY }]);
      setTimeout(() => {
        setRipples((rs) => rs.filter((r) => r.id !== id));
      }, 700);
    }

    function loop() {
      // Spring follow. Ring is slower (more lag) than dot for visible trail.
      ringX += (targetX - ringX) * 0.14;
      ringY += (targetY - ringY) * 0.14;
      dotX += (targetX - dotX) * 0.35;
      dotY += (targetY - dotY) * 0.35;
      if (ringRef.current) {
        ringRef.current.style.left = `${ringX}px`;
        ringRef.current.style.top = `${ringY}px`;
      }
      if (dotRef.current) {
        dotRef.current.style.left = `${dotX}px`;
        dotRef.current.style.top = `${dotY}px`;
      }
      rafId = requestAnimationFrame(loop);
    }

    window.addEventListener('mousemove', onMove);
    window.addEventListener('click', onClick);
    rafId = requestAnimationFrame(loop);

    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('click', onClick);
      cancelAnimationFrame(rafId);
    };
  }, []);

  if (!active) return null;

  // Size + appearance per variant
  let ringSize = 36;
  let ringBorder = '1.5px solid #d4cfc4';
  let ringBg = 'transparent';
  let ringRadius: number | string = 9999;
  let ringTextColor = '#0c0c0d';
  let label = LABELS[variant];

  if (variant === 'input') {
    ringSize = 32;
    ringBorder = 'none';
    ringBg = '#d4cfc4';
    ringRadius = 0;
  } else if (variant === 'submit') {
    ringSize = 78;
    ringBorder = 'none';
    ringBg = '#d4cfc4';
  } else if (variant === 'citation') {
    ringSize = 46;
    ringBorder = 'none';
    ringBg = '#d4cfc4';
    ringRadius = 4;
    label = citationLabel ? `[${citationLabel}]` : '';
  } else if (variant === 'link') {
    ringSize = 64;
    ringBorder = 'none';
    ringBg = '#d4cfc4';
  }

  const ringWidth = variant === 'input' ? 2 : ringSize;
  const ringHeight = variant === 'input' ? 28 : ringSize;

  return (
    <>
      <div
        ref={ringRef}
        aria-hidden
        style={{
          position: 'fixed',
          width: ringWidth,
          height: ringHeight,
          border: ringBorder,
          background: ringBg,
          borderRadius: ringRadius,
          pointerEvents: 'none',
          zIndex: 9999,
          transform: 'translate(-50%, -50%)',
          transition:
            'width 280ms cubic-bezier(0.2, 0.65, 0.3, 0.95), height 280ms cubic-bezier(0.2, 0.65, 0.3, 0.95), border-radius 280ms ease, background 220ms ease, border 220ms ease',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {label && (
          <span
            style={{
              fontFamily: 'var(--font-plex-sans), sans-serif',
              fontSize: variant === 'citation' ? 12 : 15,
              fontWeight: 500,
              color: ringTextColor,
              letterSpacing: '-0.005em',
              userSelect: 'none',
            }}
          >
            {label}
          </span>
        )}
      </div>

      <div
        ref={dotRef}
        aria-hidden
        style={{
          position: 'fixed',
          width: 5,
          height: 5,
          borderRadius: 9999,
          background: '#d4cfc4',
          pointerEvents: 'none',
          zIndex: 10000,
          transform: 'translate(-50%, -50%)',
          transition: 'opacity 160ms ease, width 200ms ease, height 200ms ease',
          opacity: variant === 'default' ? 1 : 0,
        }}
      />

      {ripples.map((r) => (
        <span
          key={r.id}
          aria-hidden
          style={{
            position: 'fixed',
            left: r.x,
            top: r.y,
            width: 12,
            height: 12,
            border: '1px solid #d4cfc4',
            borderRadius: 9999,
            pointerEvents: 'none',
            zIndex: 9998,
            transform: 'translate(-50%, -50%)',
            animation: 'ripple 680ms cubic-bezier(0.2, 0.65, 0.3, 0.95) forwards',
          }}
        />
      ))}
    </>
  );
}
