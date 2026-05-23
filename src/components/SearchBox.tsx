'use client';

import { useEffect, useRef, useState } from 'react';

type Props = {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  pending: boolean;
  disabled?: boolean;
};

const EXAMPLES_EN = [
  'What is the maximum probationary employment period under the Labor Code?',
  'How many days of service incentive leave does an employee get per year?',
];

const EXAMPLES_TL = [
  'Ano yung 13th month pay at kailan dapat ibigay?',
  'Pwede ba mag-resign kahit walang one month notice?',
];

export function SearchBox({ value, onChange, onSubmit, pending, disabled }: Props) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [focused, setFocused] = useState(false);

  function handleSubmit(e?: React.FormEvent) {
    e?.preventDefault();
    if (pending || !value.trim()) return;
    onSubmit();
  }

  function typeInto(text: string) {
    if (pending) return;
    onChange('');
    let i = 0;
    const step = () => {
      onChange(text.slice(0, i + 1));
      i += 1;
      if (i < text.length) {
        setTimeout(step, 22);
      } else {
        inputRef.current?.focus();
      }
    };
    step();
  }

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 220) + 'px';
  }, [value]);

  const canSubmit = value.trim().length > 0 && !pending;

  return (
    <div style={{ width: '100%' }}>
      <form onSubmit={handleSubmit} style={{ position: 'relative', width: '100%' }}>
        <div style={{ position: 'relative' }}>
          <textarea
            ref={inputRef}
            rows={1}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder="Ask the Code…"
            disabled={disabled || pending}
            data-cursor="input"
            style={{
              width: '100%',
              background: 'transparent',
              border: 'none',
              outline: 'none',
              resize: 'none',
              color: pending ? '#9b9690' : '#ededea',
              fontFamily: 'var(--font-plex-sans), sans-serif',
              fontSize: 22,
              lineHeight: 1.45,
              padding: '24px 0 18px',
              caretColor: '#d4cfc4',
              fontWeight: 400,
            }}
          />
          <span
            aria-hidden
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              height: 1,
              background: '#232123',
            }}
          />
          <span
            aria-hidden
            style={{
              position: 'absolute',
              left: 0,
              bottom: 0,
              height: 1,
              width: '100%',
              background: '#d4cfc4',
              transformOrigin: 'left',
              transform: focused && !pending ? 'scaleX(1)' : 'scaleX(0)',
              transition: 'transform 240ms ease-out',
            }}
          />
        </div>

        {pending ? (
          <div
            style={{
              marginTop: 20,
              fontFamily: 'var(--font-plex-sans), sans-serif',
              fontSize: 14,
              color: '#5a554e',
              fontWeight: 400,
              letterSpacing: 0,
            }}
          >
            Reading the Labor Code…
          </div>
        ) : (
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              marginTop: 20,
            }}
          >
            <button
              type="submit"
              disabled={!canSubmit}
              data-cursor="submit"
              style={{
                fontFamily: 'var(--font-plex-sans), sans-serif',
                fontSize: 16,
                fontWeight: 500,
                letterSpacing: '-0.005em',
                color: canSubmit ? '#0c0c0d' : '#5a554e',
                background: canSubmit ? '#d4cfc4' : 'transparent',
                border: canSubmit ? 'none' : '1px solid #232123',
                padding: '14px 28px',
                cursor: canSubmit ? 'pointer' : 'not-allowed',
                transition: 'background 220ms ease, color 220ms ease, border 220ms ease',
              }}
            >
              Ask the Code  →
            </button>
          </div>
        )}
      </form>

      {!pending && (
        <div style={{ marginTop: 48, display: 'flex', flexDirection: 'column', gap: 32 }}>
          <ExampleGroup
            heading="Try in English"
            examples={EXAMPLES_EN}
            onPick={typeInto}
          />
          <ExampleGroup
            heading="Subukan sa Tagalog"
            examples={EXAMPLES_TL}
            onPick={typeInto}
          />
        </div>
      )}
    </div>
  );
}

function ExampleGroup({
  heading,
  examples,
  onPick,
}: {
  heading: string;
  examples: string[];
  onPick: (text: string) => void;
}) {
  return (
    <div>
      <div
        style={{
          fontFamily: 'var(--font-plex-sans), sans-serif',
          fontSize: 13,
          color: '#5a554e',
          fontWeight: 500,
          letterSpacing: '0.02em',
          textTransform: 'uppercase',
          marginBottom: 14,
        }}
      >
        {heading}
      </div>
      <ul
        style={{
          listStyle: 'none',
          padding: 0,
          margin: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        {examples.map((ex) => (
          <li key={ex}>
            <button
              type="button"
              onClick={() => onPick(ex)}
              data-cursor="link"
              style={{
                fontFamily: 'var(--font-plex-sans), sans-serif',
                fontSize: 17,
                color: '#9b9690',
                background: 'transparent',
                border: 'none',
                padding: 0,
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'color 160ms ease',
                letterSpacing: '-0.005em',
                lineHeight: 1.45,
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#ededea')}
              onMouseLeave={(e) => (e.currentTarget.style.color = '#9b9690')}
            >
              {ex}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
