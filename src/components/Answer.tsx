'use client';

import { motion } from 'motion/react';
import { formatAnswer } from '@/lib/format-answer';

type CitationWire = {
  label: string;
  chunk_id: number;
  source_url: string;
  excerpt: string;
  source_type: string;
};

type Props = {
  answer: string;
  citations: CitationWire[];
};

export function Answer({ answer, citations }: Props) {
  const spans = formatAnswer(answer, citations);

  return (
    <motion.article
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.36, ease: [0.2, 0.65, 0.3, 0.95] }}
      style={{
        fontFamily: 'var(--font-plex-sans), sans-serif',
        fontSize: 19,
        lineHeight: 1.65,
        color: '#ededea',
        letterSpacing: '-0.005em',
        fontWeight: 400,
      }}
    >
      {spans.map((span, i) => {
        if (span.type === 'text') {
          return (
            <span key={i} style={{ whiteSpace: 'pre-wrap' }}>
              {span.parts.map((p, j) => {
                if (p.kind === 'bold') {
                  return (
                    <strong key={j} style={{ fontWeight: 600, color: '#ffffff' }}>
                      {p.text}
                    </strong>
                  );
                }
                if (p.kind === 'italic') {
                  return (
                    <em key={j} style={{ fontStyle: 'italic' }}>
                      {p.text}
                    </em>
                  );
                }
                return <span key={j}>{p.text}</span>;
              })}
            </span>
          );
        }
        return (
          <a
            key={i}
            href={`#citation-${span.index}`}
            data-cursor="citation"
            data-cursor-label={String(span.index)}
            style={{
              display: 'inline-block',
              verticalAlign: 'super',
              fontSize: '0.62em',
              color: '#d4cfc4',
              textDecoration: 'none',
              padding: '0 3px',
              marginLeft: 1,
              lineHeight: 1,
              fontWeight: 500,
            }}
            aria-label={`citation ${span.index}, ${span.label}`}
            title={span.label}
          >
            [{span.index}]
          </a>
        );
      })}
    </motion.article>
  );
}
