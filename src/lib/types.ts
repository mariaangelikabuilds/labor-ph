export type RetrievedChunk = {
  id: string;
  documentId: string;
  ord: number;
  content: string;
  tokens: number;
  citationLabel: string | null;
  sourceTitle: string;
  sourceType: string;
  sourceUrl: string;
  vectorDistance: number | null;
  bm25Rank: number | null;
  rrfScore: number;
};

export type RetrievalOptions = {
  topK?: number;
  candidatePoolSize?: number;
  sourceTypes?: string[];
  rerank?: boolean;
};

export type RetrievalResult = {
  query: string;
  rewrittenQuery: string;
  chunks: RetrievedChunk[];
  topDistance: number | null;
};

export type RefusalReason = 'below_threshold' | 'no_results' | null;

export type RefusalDecision = {
  refuse: boolean;
  reason: RefusalReason;
  topDistance: number | null;
  refusalCopy?: string;
};

export type Citation = {
  citationLabel: string;
  sourceTitle: string;
  sourceType: string;
  sourceUrl: string;
  chunkId: string;
  excerpt: string;
};

export type SynthesisOptions = {
  model?: string;
  maxTokens?: number;
};

export type SynthesisResult = {
  text: string;
  citations: Citation[];
  model: string;
  usage: {
    inputTokens: number;
    outputTokens: number;
    costUsd: number;
  };
};
