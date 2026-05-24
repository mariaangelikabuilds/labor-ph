'use client';

import { useState } from 'react';
import { motion } from 'motion/react';
import { SearchBox } from '@/components/SearchBox';
import { Answer } from '@/components/Answer';
import { CitationCard } from '@/components/CitationCard';
import { RefusalCard } from '@/components/RefusalCard';
import { HonestyFooter } from '@/components/HonestyFooter';
import { TitleReveal } from '@/components/TitleReveal';

type ChunkLike = {
  id: number;
  document_id: number;
  ord: number;
  content: string;
  distance: number;
  rrf_score: number;
  rerank_score: number | null;
  metadata: {
    citation_label: string | null;
    section_path: string | null;
    source_type: string;
    source_url: string;
    document_title: string;
  };
};

type CitationWire = {
  label: string;
  chunk_id: number;
  source_url: string;
  excerpt: string;
  source_type: string;
};

type QueryResponse = {
  answer: string | null;
  refusal: {
    message: string;
    reason: string;
    closest_chunk: ChunkLike | null;
  } | null;
  citations: CitationWire[];
  chunks: ChunkLike[];
  latency_ms: number;
  cost_usd: number;
  cost_breakdown: { embedding_usd: number; rerank_usd: number; synthesis_usd: number };
  trace_id: string;
};

export default function Home() {
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<QueryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function ask() {
    if (!query.trim() || pending) return;
    setPending(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch('/api/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: query.trim() }),
      });
      const json = (await res.json()) as QueryResponse;
      setResult(json);
    } catch {
      setError("The system couldn't reach the labor-law corpus. Try again in a moment.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main
      style={{
        maxWidth: 760,
        margin: '0 auto',
        padding: '88px 28px 120px',
        display: 'flex',
        flexDirection: 'column',
        gap: 56,
        minHeight: '100vh',
      }}
    >
      <header style={{ display: 'flex', flexDirection: 'column', gap: 40 }}>
        <div
          style={{
            fontFamily: 'var(--font-plex-sans), sans-serif',
            fontSize: 16,
            fontWeight: 500,
            color: 'var(--color-fg-muted)',
            letterSpacing: '-0.01em',
          }}
        >
          labor.ph
        </div>

        <TitleReveal text="Ask the Philippine Labor Code." />

        <p
          style={{
            fontFamily: 'var(--font-plex-sans), sans-serif',
            fontSize: 18,
            color: 'var(--color-fg-muted)',
            lineHeight: 1.55,
            maxWidth: 600,
            margin: 0,
            fontWeight: 400,
          }}
        >
          Ask what Philippine labor law actually says. Every answer cites the section it came from.
        </p>
      </header>

      <SearchBox value={query} onChange={setQuery} onSubmit={ask} pending={pending} />

      {error && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          style={{
            fontFamily: 'var(--font-plex-sans), sans-serif',
            fontSize: 16,
            color: 'var(--color-fg)',
            border: '1px solid var(--color-border-subtle)',
            background: 'var(--color-bg-elevated)',
            padding: '18px 22px',
          }}
        >
          {error}
        </motion.div>
      )}

      {result && result.refusal && (
        <RefusalCard
          message={result.refusal.message}
          closestChunk={result.refusal.closest_chunk}
        />
      )}

      {result && !result.refusal && result.answer && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 40 }}>
          <Answer answer={result.answer} citations={result.citations} />

          {result.citations.length > 0 && (
            <div
              style={{
                fontFamily: 'var(--font-plex-sans), sans-serif',
                fontSize: 14,
                color: 'var(--color-fg-dim)',
                fontWeight: 500,
                marginBottom: -20,
              }}
            >
              Sources
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {result.citations.map((c, i) => {
              const chunk = result.chunks.find((ch) => ch.id === c.chunk_id);
              if (!chunk) return null;
              return <CitationCard key={c.chunk_id} index={i + 1} chunk={chunk} />;
            })}
          </div>

          <HonestyFooter
            latencyMs={result.latency_ms}
            sources={result.citations.length}
            costUsd={result.cost_usd}
          />
        </section>
      )}

      <footer
        style={{
          fontFamily: 'var(--font-plex-sans), sans-serif',
          fontSize: 14,
          color: 'var(--color-fg-dim)',
          marginTop: 'auto',
          paddingTop: 64,
          borderTop: '1px solid var(--color-border-subtle)',
          lineHeight: 1.55,
        }}
      >
        Retrieval over the official text. For legal advice, consult a lawyer.
      </footer>
    </main>
  );
}
