import type { RefusalDecision, RetrievalResult } from './types';

export const REFUSAL_THRESHOLD = 0.58;

const COPY_NO_RESULTS =
  'Nothing in PD 442, PD 851, or the indexed Republic Acts matched this question. ' +
  'The topic may fall outside what this system covers. ' +
  'For legal advice, consult a licensed labor lawyer.';

function copyBelowThreshold(nearestCitation: string, nearestSource: string): string {
  return (
    `The closest section in the indexed laws is ${nearestCitation} from ${nearestSource}, ` +
    'but it does not directly answer this question. ' +
    'This topic may be outside what PD 442 and the indexed Republic Acts cover. ' +
    'For legal advice, consult a licensed labor lawyer.'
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
