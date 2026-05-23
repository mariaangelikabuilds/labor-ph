'use client';

import { motion } from 'motion/react';
import { CitationCard } from './CitationCard';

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
  message: string;
  closestChunk: ChunkLike | null;
};

export function RefusalCard({ message, closestChunk }: Props) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.36, ease: [0.2, 0.65, 0.3, 0.95] }}
      style={{ display: 'flex', flexDirection: 'column', gap: 24 }}
    >
      <div
        style={{
          background: '#16161a',
          border: '1px solid #232123',
          padding: '26px 28px',
        }}
      >
        <p
          style={{
            fontFamily: 'var(--font-plex-sans), sans-serif',
            fontSize: 18,
            lineHeight: 1.6,
            color: '#ededea',
            margin: 0,
            fontWeight: 400,
            letterSpacing: '-0.005em',
          }}
        >
          {message}
        </p>
      </div>
      {closestChunk && (
        <>
          <div
            style={{
              fontFamily: 'var(--font-plex-sans), sans-serif',
              fontSize: 14,
              color: '#5a554e',
              fontWeight: 500,
              marginBottom: -8,
            }}
          >
            Closest section retrieved
          </div>
          <CitationCard index={1} chunk={closestChunk} />
        </>
      )}
    </motion.section>
  );
}
