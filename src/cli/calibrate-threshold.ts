#!/usr/bin/env tsx
/**
 * scripts/calibrate-threshold.ts
 *
 * Empirically calibrates the refusal threshold from D-003.
 *
 * What it does:
 *   1. Loads every query from evals/v1.jsonl + evals/v0-candidates.jsonl
 *      with `should_refuse` populated.
 *   2. For each query, runs the retrieve() lib and captures the top
 *      chunk's cosine distance.
 *   3. Splits results into two distributions: should-answer queries
 *      (should_refuse=false) and should-refuse queries (should_refuse=true).
 *   4. Sweeps candidate thresholds from 0.30 to 0.90 in 0.01 steps.
 *      For each, computes confusion matrix + F1.
 *   5. Picks the threshold that maximizes F1 on the refusal task.
 *   6. Writes a markdown report with the distribution histogram and
 *      a JSON file with the raw distances for reproducibility.
 *
 * Why F1 not raw accuracy: the in-corpus and out-of-corpus sets are
 * imbalanced (60 vs 20 in the W2 target). Accuracy would let the
 * model "always answer" and still look 75%-correct. F1 penalizes
 * both false refusals and missed refusals.
 *
 * Run:
 *   npm run calibrate-threshold
 *   # or:
 *   tsx src/cli/calibrate-threshold.ts
 *
 * Outputs:
 *   evals/calibration-results.json   (raw, per-query)
 *   evals/calibration-report.md      (human-readable, histogram + recommendation)
 */

import { config as loadEnv } from "dotenv";
loadEnv({ path: ".env.local" });
loadEnv({ path: ".env" });
import fs from "node:fs/promises";
import path from "node:path";
import { retrieve } from "../lib/retrieve.js";
import { closePool } from "../lib/db.js";

type Probe = {
  id: string;
  subset: string;
  query: string;
  should_refuse: boolean;
};

type ProbeResult = Probe & {
  top_distance: number | null;
  retrieved_count: number;
  error?: string;
};

type ThresholdScore = {
  threshold: number;
  correct_refusals: number;   // negatives correctly refused
  false_refusals: number;     // positives incorrectly refused
  correct_answers: number;    // positives correctly answered
  missed_refusals: number;    // negatives that slipped through and got answered
  precision: number;          // of all refusals, how many were correct
  recall: number;             // of all should-refuses, how many were caught
  f1: number;
};

const EVALS_DIR = path.resolve(__dirname, "../../evals");

async function loadProbes(): Promise<Probe[]> {
  const files = ["v1.jsonl", "v0-candidates.jsonl"];
  const probes: Probe[] = [];
  const seen = new Set<string>();

  for (const file of files) {
    const filePath = path.join(EVALS_DIR, file);
    let raw: string;
    try {
      raw = await fs.readFile(filePath, "utf8");
    } catch (err) {
      console.warn(`skipping ${file}: ${(err as Error).message}`);
      continue;
    }

    const lines = raw.split("\n").filter((l) => l.trim().length > 0);
    for (const line of lines) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(line);
      } catch (err) {
        console.warn(`bad JSON in ${file}: ${line.slice(0, 80)}`);
        continue;
      }

      const probe = parsed as Probe;
      if (!probe.id || !probe.query || typeof probe.should_refuse !== "boolean") {
        console.warn(`incomplete probe in ${file}: ${JSON.stringify(parsed).slice(0, 80)}`);
        continue;
      }

      if (seen.has(probe.id)) continue;  // dedupe across v1 + v0
      seen.add(probe.id);
      probes.push({
        id: probe.id,
        subset: probe.subset,
        query: probe.query,
        should_refuse: probe.should_refuse,
      });
    }
  }

  return probes;
}

async function probeOne(probe: Probe): Promise<ProbeResult> {
  try {
    const retrieved = await retrieve(probe.query, { topK: 6 });
    return {
      ...probe,
      top_distance: retrieved.topDistance,
      retrieved_count: retrieved.chunks.length,
    };
  } catch (err) {
    return {
      ...probe,
      top_distance: null,
      retrieved_count: 0,
      error: (err as Error).message,
    };
  }
}

function sweepThresholds(results: ProbeResult[]): ThresholdScore[] {
  const valid = results.filter(
    (r) => r.top_distance !== null && r.error === undefined,
  );

  const positives = valid.filter((r) => !r.should_refuse);
  const negatives = valid.filter((r) => r.should_refuse);

  const scores: ThresholdScore[] = [];
  for (let t = 0.30; t <= 0.90 + 1e-9; t += 0.01) {
    const threshold = Math.round(t * 100) / 100;

    const correctRefusals = negatives.filter((r) => (r.top_distance ?? 0) > threshold).length;
    const falseRefusals = positives.filter((r) => (r.top_distance ?? 0) > threshold).length;
    const correctAnswers = positives.filter((r) => (r.top_distance ?? 0) <= threshold).length;
    const missedRefusals = negatives.filter((r) => (r.top_distance ?? 0) <= threshold).length;

    const refusalCalls = correctRefusals + falseRefusals;
    const totalShouldRefuse = correctRefusals + missedRefusals;
    const precision = refusalCalls > 0 ? correctRefusals / refusalCalls : 0;
    const recall = totalShouldRefuse > 0 ? correctRefusals / totalShouldRefuse : 0;
    const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

    scores.push({
      threshold,
      correct_refusals: correctRefusals,
      false_refusals: falseRefusals,
      correct_answers: correctAnswers,
      missed_refusals: missedRefusals,
      precision,
      recall,
      f1,
    });
  }

  return scores;
}

function pickBest(scores: ThresholdScore[]): ThresholdScore {
  // F1 tiebreaker: prefer higher threshold (fewer false refusals on edge cases).
  return scores.reduce((best, s) => {
    if (s.f1 > best.f1) return s;
    if (s.f1 === best.f1 && s.threshold > best.threshold) return s;
    return best;
  }, scores[0]);
}

function histogram(distances: number[], buckets = 20): string {
  if (distances.length === 0) return "(no data)";
  const min = 0;
  const max = 1.0;
  const bucketSize = (max - min) / buckets;
  const counts = new Array(buckets).fill(0);
  for (const d of distances) {
    const idx = Math.min(buckets - 1, Math.floor((d - min) / bucketSize));
    counts[idx]++;
  }
  const maxCount = Math.max(...counts);
  const lines: string[] = [];
  for (let i = 0; i < buckets; i++) {
    const low = (min + i * bucketSize).toFixed(2);
    const bar = "█".repeat(Math.round((counts[i] / maxCount) * 30));
    lines.push(`${low}  ${bar} ${counts[i]}`);
  }
  return lines.join("\n");
}

function renderReport(
  results: ProbeResult[],
  scores: ThresholdScore[],
  best: ThresholdScore,
  currentThreshold: number,
): string {
  const valid = results.filter((r) => r.top_distance !== null && r.error === undefined);
  const positives = valid.filter((r) => !r.should_refuse);
  const negatives = valid.filter((r) => r.should_refuse);

  const posDistances = positives.map((r) => r.top_distance!);
  const negDistances = negatives.map((r) => r.top_distance!);

  const summary = (arr: number[]) => {
    if (arr.length === 0) return { min: NaN, max: NaN, mean: NaN, median: NaN };
    const sorted = [...arr].sort((a, b) => a - b);
    return {
      min: sorted[0],
      max: sorted[sorted.length - 1],
      mean: sorted.reduce((a, b) => a + b, 0) / sorted.length,
      median: sorted[Math.floor(sorted.length / 2)],
    };
  };

  const posSummary = summary(posDistances);
  const negSummary = summary(negDistances);

  // Score at current threshold for the recommendation delta.
  const currentScore =
    scores.find((s) => Math.abs(s.threshold - currentThreshold) < 1e-6) ?? best;

  const errorRows = results.filter((r) => r.error);

  return `# Refusal threshold calibration · ${new Date().toISOString().slice(0, 10)}

## Recommendation

**Set REFUSAL_THRESHOLD = ${best.threshold.toFixed(2)}** (currently ${currentThreshold.toFixed(2)}).

| Metric | Current (${currentThreshold.toFixed(2)}) | Recommended (${best.threshold.toFixed(2)}) |
|--------|-------:|-------:|
| F1 on refusal task | ${currentScore.f1.toFixed(3)} | **${best.f1.toFixed(3)}** |
| Correct refusals | ${currentScore.correct_refusals}/${negatives.length} | **${best.correct_refusals}/${negatives.length}** |
| False refusals (in-corpus mis-refused) | ${currentScore.false_refusals}/${positives.length} | **${best.false_refusals}/${positives.length}** |
| Missed refusals (out-of-corpus answered) | ${currentScore.missed_refusals}/${negatives.length} | **${best.missed_refusals}/${negatives.length}** |
| Precision | ${currentScore.precision.toFixed(3)} | ${best.precision.toFixed(3)} |
| Recall | ${currentScore.recall.toFixed(3)} | ${best.recall.toFixed(3)} |

Action: update \`REFUSAL_THRESHOLD\` in \`src/lib/refuse.ts\` and amend D-003 in DECISIONS.md with these empirical numbers.

## Distance distribution

**Should-answer queries** (n=${positives.length}, should_refuse=false):
- min=${posSummary.min.toFixed(3)}, median=${posSummary.median.toFixed(3)}, mean=${posSummary.mean.toFixed(3)}, max=${posSummary.max.toFixed(3)}

\`\`\`
${histogram(posDistances)}
\`\`\`

**Should-refuse queries** (n=${negatives.length}, should_refuse=true):
- min=${negSummary.min.toFixed(3)}, median=${negSummary.median.toFixed(3)}, mean=${negSummary.mean.toFixed(3)}, max=${negSummary.max.toFixed(3)}

\`\`\`
${histogram(negDistances)}
\`\`\`

## Threshold sweep (0.30 → 0.90)

Top 10 thresholds by F1:

| Threshold | F1 | Correct refusals | False refusals | Missed refusals |
|----------:|---:|-----------------:|---------------:|----------------:|
${scores
  .slice()
  .sort((a, b) => b.f1 - a.f1)
  .slice(0, 10)
  .map(
    (s) =>
      `| ${s.threshold.toFixed(2)} | ${s.f1.toFixed(3)} | ${s.correct_refusals} | ${s.false_refusals} | ${s.missed_refusals} |`,
  )
  .join("\n")}

## Per-query distances

### Should-answer (in_corpus + tagalog_code_switched + adversarial)

| ID | Subset | Top distance | Query |
|----|--------|-------------:|-------|
${positives
  .sort((a, b) => (a.top_distance ?? 0) - (b.top_distance ?? 0))
  .map(
    (r) =>
      `| ${r.id} | ${r.subset} | ${r.top_distance!.toFixed(3)} | ${r.query.slice(0, 60)}${r.query.length > 60 ? "…" : ""} |`,
  )
  .join("\n")}

### Should-refuse (out_of_corpus)

| ID | Subset | Top distance | Query |
|----|--------|-------------:|-------|
${negatives
  .sort((a, b) => (a.top_distance ?? 0) - (b.top_distance ?? 0))
  .map(
    (r) =>
      `| ${r.id} | ${r.subset} | ${r.top_distance!.toFixed(3)} | ${r.query.slice(0, 60)}${r.query.length > 60 ? "…" : ""} |`,
  )
  .join("\n")}

${
  errorRows.length > 0
    ? `## Errors during retrieval (${errorRows.length})

${errorRows.map((r) => `- \`${r.id}\`: ${r.error}`).join("\n")}
`
    : ""
}

## Reproducibility

- Run: \`tsx src/cli/calibrate-threshold.ts\`
- Eval set sources: \`evals/v1.jsonl\` + \`evals/v0-candidates.jsonl\` (filtered to entries with \`should_refuse\` field)
- Raw distances: \`evals/calibration-results.json\`
- This report: \`evals/calibration-report.md\`

The calibration is only as good as the eval set distribution. As v1 grows past 50 entries, rerun this script — the optimal threshold will move as the corpus diversifies.
`;
}

async function main() {
  const CURRENT_THRESHOLD = 0.4;  // D-003 default

  console.log("Loading probes from v1.jsonl + v0-candidates.jsonl...");
  const probes = await loadProbes();
  console.log(`Loaded ${probes.length} probes.`);

  if (probes.length === 0) {
    throw new Error("No probes found. Ensure evals/ contains v1.jsonl or v0-candidates.jsonl.");
  }

  console.log(`Running retrieval for ${probes.length} queries...`);
  const results: ProbeResult[] = [];
  for (const probe of probes) {
    const result = await probeOne(probe);
    results.push(result);
    const dist = result.top_distance !== null ? result.top_distance.toFixed(3) : "ERR";
    const errSuffix = result.error ? ` (${result.error})` : "";
    console.log(`  ${probe.id} [${probe.subset.padEnd(22)}] dist=${dist}  ${probe.query.slice(0, 50)}${errSuffix}`);
  }

  console.log("\nSweeping thresholds 0.30 → 0.90...");
  const scores = sweepThresholds(results);
  const best = pickBest(scores);

  console.log(`Best F1 = ${best.f1.toFixed(3)} at threshold = ${best.threshold.toFixed(2)}`);
  console.log(`Current threshold = ${CURRENT_THRESHOLD.toFixed(2)} (from D-003)`);

  const reportPath = path.join(EVALS_DIR, "calibration-report.md");
  const jsonPath = path.join(EVALS_DIR, "calibration-results.json");

  await fs.writeFile(reportPath, renderReport(results, scores, best, CURRENT_THRESHOLD), "utf8");
  await fs.writeFile(
    jsonPath,
    JSON.stringify(
      {
        run_at: new Date().toISOString(),
        current_threshold: CURRENT_THRESHOLD,
        recommended_threshold: best.threshold,
        best_score: best,
        probe_count: results.length,
        results,
        scores,
      },
      null,
      2,
    ),
    "utf8",
  );

  console.log(`\nReport written to:`);
  console.log(`  ${reportPath}`);
  console.log(`  ${jsonPath}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => {
    closePool().catch(() => undefined);
  });
