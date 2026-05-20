# Refusal threshold calibration · 2026-05-20

## Recommendation

**Set REFUSAL_THRESHOLD = 0.58** (currently 0.40).

| Metric | Current (0.40) | Recommended (0.58) |
|--------|-------:|-------:|
| F1 on refusal task | 0.533 | **1.000** |
| Correct refusals | 4/4 | **4/4** |
| False refusals (in-corpus mis-refused) | 7/16 | **0/16** |
| Missed refusals (out-of-corpus answered) | 0/4 | **0/4** |
| Precision | 0.364 | 1.000 |
| Recall | 1.000 | 1.000 |

Action: update `REFUSAL_THRESHOLD` in `src/lib/refuse.ts` and amend D-003 in DECISIONS.md with these empirical numbers.

## Distance distribution

**Should-answer queries** (n=16, should_refuse=false):
- min=0.210, median=0.399, mean=0.401, max=0.556

```
0.00   0
0.05   0
0.10   0
0.15   0
0.20  ████████ 1
0.25  ███████████████ 2
0.30  ███████████████ 2
0.35  ██████████████████████████████ 4
0.40  ████████ 1
0.45  ███████████████████████ 3
0.50  ████████ 1
0.55  ███████████████ 2
0.60   0
0.65   0
0.70   0
0.75   0
0.80   0
0.85   0
0.90   0
0.95   0
```

**Should-refuse queries** (n=4, should_refuse=true):
- min=0.582, median=0.732, mean=0.691, max=0.760

```
0.00   0
0.05   0
0.10   0
0.15   0
0.20   0
0.25   0
0.30   0
0.35   0
0.40   0
0.45   0
0.50   0
0.55  ██████████████████████████████ 1
0.60   0
0.65  ██████████████████████████████ 1
0.70  ██████████████████████████████ 1
0.75  ██████████████████████████████ 1
0.80   0
0.85   0
0.90   0
0.95   0
```

## Threshold sweep (0.30 → 0.90)

Top 10 thresholds by F1:

| Threshold | F1 | Correct refusals | False refusals | Missed refusals |
|----------:|---:|-----------------:|---------------:|----------------:|
| 0.56 | 1.000 | 4 | 0 | 0 |
| 0.57 | 1.000 | 4 | 0 | 0 |
| 0.58 | 1.000 | 4 | 0 | 0 |
| 0.59 | 0.857 | 3 | 0 | 1 |
| 0.60 | 0.857 | 3 | 0 | 1 |
| 0.61 | 0.857 | 3 | 0 | 1 |
| 0.62 | 0.857 | 3 | 0 | 1 |
| 0.63 | 0.857 | 3 | 0 | 1 |
| 0.64 | 0.857 | 3 | 0 | 1 |
| 0.65 | 0.857 | 3 | 0 | 1 |

## Per-query distances

### Should-answer (in_corpus + tagalog_code_switched + adversarial)

| ID | Subset | Top distance | Query |
|----|--------|-------------:|-------|
| q-006 | in_corpus | 0.210 | What are the just causes for termination of employment under… |
| q-004 | in_corpus | 0.264 | How many days of service incentive leave does an employee ge… |
| q-009 | in_corpus | 0.268 | What is the night shift differential rate under the Labor Co… |
| q-005 | in_corpus | 0.319 | What is the maximum probationary employment period under the… |
| q-017 | tagalog_code_switched | 0.349 | Ano yung 13th month pay at kailan dapat ibigay? |
| q-007 | in_corpus | 0.354 | What is the rate of holiday pay for working on a regular hol… |
| q-008 | in_corpus | 0.368 | How many days of maternity leave under RA 11210? |
| q-003 | in_corpus | 0.373 | What is the maximum number of overtime hours per day under t… |
| q-010 | in_corpus | 0.399 | At what age can an employee retire under the Labor Code? |
| q-001 | in_corpus | 0.448 | How many days of paternity leave does an employed father get… |
| q-019 | tagalog_code_switched | 0.474 | Ilang araw ang paternity leave kapag may bagong anak? |
| q-012 | in_corpus | 0.482 | What is the minimum rest period employees are entitled to pe… |
| q-011 | in_corpus | 0.485 | How many days of solo parent leave under RA 8972? |
| q-002 | in_corpus | 0.508 | Is 13th month pay required for BPO employees in the Philippi… |
| q-020 | adversarial | 0.555 | what is r.a. 11210 |
| q-018 | tagalog_code_switched | 0.556 | Pwede ba mag-resign kahit walang one month notice? |

### Should-refuse (out_of_corpus)

| ID | Subset | Top distance | Query |
|----|--------|-------------:|-------|
| q-014 | out_of_corpus | 0.582 | How do I file my income tax return in the Philippines? |
| q-015 | out_of_corpus | 0.691 | What is the current exchange rate of USD to PHP? |
| q-013 | out_of_corpus | 0.732 | What is the capital of the Philippines? |
| q-016 | out_of_corpus | 0.760 | What are the best universities in Manila? |



## Reproducibility

- Run: `tsx src/cli/calibrate-threshold.ts`
- Eval set sources: `evals/v1.jsonl` + `evals/v0-candidates.jsonl` (filtered to entries with `should_refuse` field)
- Raw distances: `evals/calibration-results.json`
- This report: `evals/calibration-report.md`

The calibration is only as good as the eval set distribution. As v1 grows past 50 entries, rerun this script — the optimal threshold will move as the corpus diversifies.
