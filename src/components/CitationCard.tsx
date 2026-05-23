'use client';

import { motion } from 'motion/react';
import { isCorruptedChunk } from '../lib/chunk-quality';
import { normalizeTitle } from '../lib/normalize-title';

type ChunkLike = {
  id: number | string;
  content: string;
  metadata: {
    citation_label: string | null;
    section_path: string | null;
    source_type: string;
    source_url: string;
    document_title: string;
  };
};

type Props = {
  index: number;
  chunk: ChunkLike;
};

const SOURCE_LABEL: Record<string, string> = {
  labor_code: 'Labor Code',
  ra: 'Republic Act',
  pd: 'Presidential Decree',
  do: 'DOLE Order',
  rmc: 'BIR RMC',
};

export function CitationCard({ index, chunk }: Props) {
  const sourceLabel = SOURCE_LABEL[chunk.metadata.source_type] ?? chunk.metadata.source_type;
  const cite = chunk.metadata.citation_label ?? '—';
  const excerpt = chunk.content.replace(/\s+/g, ' ').trim();
  const truncated = excerpt.length > 360 ? excerpt.slice(0, 359) + '…' : excerpt;
  const corrupted = isCorruptedChunk(chunk.content);

  return (
    <motion.aside
      id={`citation-${index}`}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.36, ease: [0.2, 0.65, 0.3, 0.95], delay: index * 0.06 }}
      style={{
        background: '#16161a',
        border: '1px solid #232123',
      }}
    >
      <div style={{ padding: '24px 26px 26px' }}>
        <header
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            marginBottom: 14,
            gap: 16,
          }}
        >
          <div style={{ display: 'flex', gap: 14, alignItems: 'baseline' }}>
            <span
              style={{
                fontFamily: 'var(--font-plex-sans), sans-serif',
                fontSize: 13,
                color: '#5a554e',
                fontWeight: 500,
              }}
            >
              [{index}]
            </span>
            <span
              style={{
                fontFamily: 'var(--font-fraunces), serif',
                fontSize: 20,
                color: '#ededea',
                fontWeight: 500,
                letterSpacing: '-0.01em',
              }}
            >
              {cite}
            </span>
          </div>
          <span
            style={{
              fontFamily: 'var(--font-plex-sans), sans-serif',
              fontSize: 13,
              color: '#9b9690',
              fontWeight: 500,
            }}
          >
            {sourceLabel}
          </span>
        </header>
        {corrupted ? (
          <p
            style={{
              fontFamily: 'var(--font-plex-sans), sans-serif',
              fontSize: 15,
              lineHeight: 1.6,
              color: '#9b9690',
              margin: '0 0 18px',
              fontWeight: 400,
              letterSpacing: '-0.005em',
              fontStyle: 'italic',
            }}
          >
            Text extraction failed for this passage. The source PDF wasn’t OCR-readable, but retrieval matched it as the closest result. The original document is linked below.
          </p>
        ) : (
          <p
            style={{
              fontFamily: 'var(--font-plex-sans), sans-serif',
              fontSize: 16,
              lineHeight: 1.6,
              color: '#ededea',
              margin: '0 0 18px',
              fontWeight: 400,
              letterSpacing: '-0.005em',
            }}
          >
            {truncated}
          </p>
        )}
        <footer
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            gap: 16,
          }}
        >
          <span
            style={{
              fontFamily: 'var(--font-plex-sans), sans-serif',
              fontSize: 14,
              color: '#9b9690',
              fontWeight: 400,
            }}
          >
            {normalizeTitle(chunk.metadata.document_title)}
          </span>
          <a
            href={chunk.metadata.source_url}
            target="_blank"
            rel="noopener noreferrer"
            data-cursor="link"
            style={{
              fontFamily: 'var(--font-plex-sans), sans-serif',
              fontSize: 14,
              color: '#9b9690',
              textDecoration: 'underline',
              textDecorationColor: '#232123',
              textUnderlineOffset: 4,
              transition: 'color 200ms ease, text-decoration-color 200ms ease',
              fontWeight: 500,
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = '#ededea';
              e.currentTarget.style.textDecorationColor = '#d4cfc4';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = '#9b9690';
              e.currentTarget.style.textDecorationColor = '#232123';
            }}
          >
            See source →
          </a>
        </footer>
      </div>
    </motion.aside>
  );
}
