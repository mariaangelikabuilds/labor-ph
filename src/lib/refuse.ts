import type { RefusalDecision, RetrievalResult } from './types.js';

export const REFUSAL_THRESHOLD = 0.4;

const COPY_NO_RESULTS =
  'This question appears to be outside the labor-law corpus this system covers ' +
  '(PD 442 and selected related laws). No section in the corpus matched. ' +
  'For legal advice on Philippine labor matters, consult a licensed labor lawyer.';

function copyBelowThreshold(nearestCitation: string, nearestSource: string): string {
  return (
    'This question appears to be outside the labor-law corpus this system covers ' +
    '(PD 442 and selected related laws). The closest retrieved section was ' +
    `${nearestCitation} from ${nearestSource}, which does not directly address the question. ` +
    'For legal advice on Philippine labor matters, consult a licensed labor lawyer.'
  );
}

export function refuse(
  result: RetrievalResult,
  threshold: number = REFUSAL_THRESHOLD,
): RefusalDecision {
  if (result.chunks.length === 0) {
    return {
      refuse: true,
      reason: 'no_results',
      topDistance: null,
      refusalCopy: COPY_NO_RESULTS,
    };
  }

  const topDistance = result.topDistance;
  if (topDistance !== null && topDistance > threshold) {
    const top = result.chunks[0];
    const nearestCitation = top.citationLabel ?? 'an unlabeled section';
    const nearestSource = top.sourceTitle;
    return {
      refuse: true,
      reason: 'below_threshold',
      topDistance,
      refusalCopy: copyBelowThreshold(nearestCitation, nearestSource),
    };
  }

  return {
    refuse: false,
    reason: null,
    topDistance,
  };
}
