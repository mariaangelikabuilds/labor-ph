'use client';

import { motion } from 'motion/react';

type Props = {
  text: string;
  className?: string;
};

export function TitleReveal({ text, className }: Props) {
  const words = text.split(' ');
  return (
    <h1
      className={className}
      aria-label={text}
      style={{
        fontFamily: 'var(--font-fraunces), serif',
        fontSize: 'clamp(40px, 7vw, 64px)',
        lineHeight: 1.05,
        letterSpacing: '-0.022em',
        fontWeight: 400,
        color: '#ededea',
        margin: 0,
        fontVariationSettings: '"opsz" 144, "SOFT" 50',
      }}
    >
      {words.map((word, wi) => (
        <span
          key={wi}
          style={{ display: 'inline-block', whiteSpace: 'nowrap', marginRight: '0.25em' }}
        >
          {Array.from(word).map((ch, ci) => (
            <motion.span
              key={`${wi}-${ci}`}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                delay: (wi * word.length + ci) * 0.025 + 0.1,
                duration: 0.5,
                ease: [0.2, 0.65, 0.3, 0.95],
              }}
              style={{ display: 'inline-block' }}
              aria-hidden
            >
              {ch}
            </motion.span>
          ))}
        </span>
      ))}
    </h1>
  );
}
