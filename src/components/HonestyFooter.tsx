'use client';

import { motion } from 'motion/react';

type Props = {
  latencyMs: number;
  sources: number;
  costUsd: number;
};

export function HonestyFooter({ latencyMs, sources, costUsd }: Props) {
  const sec = (latencyMs / 1000).toFixed(1);
  const cost = `$${costUsd.toFixed(4)}`;
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.5, delay: 0.4 }}
      style={{
        fontFamily: 'var(--font-plex-sans), sans-serif',
        fontSize: 14,
        color: '#5a554e',
        marginTop: 8,
        fontWeight: 400,
      }}
    >
      {sec}s · {sources} {sources === 1 ? 'source' : 'sources'} · {cost}
    </motion.div>
  );
}
