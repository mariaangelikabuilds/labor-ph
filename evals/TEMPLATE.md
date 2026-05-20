# Eval set labelling template

How to grow `evals/v1.jsonl` from 0 to 150 hand-labelled queries by W4 ship.

The eval set is the foundation of the CI gate (`.github/workflows/eval.yml`) and the production-instincts proof in `CASE_STUDY.md`. If the labels are sloppy, the gate is theater. Take this seriously.

## Subsets and target counts

| Subset | Target by W2 (100) | Target by W4 (150) | Purpose |
|--------|--------------------|--------------------|---------|
| `in_corpus` | 60 | 90 | Faithfulness + relevance gating. Real PH labor questions the system should answer affirmatively with correct citations. |
| `out_of_corpus` | 20 | 30 | Refusal correctness gating (must be 100%). The 0.4 cosine refusal threshold lives or dies on this subset. |
| `tagalog_code_switched` | 12 | 18 | Multilingual recall check. Catches embedding-model regressions that hurt PH-specific queries (the failure mode D-008 was designed against). |
| `adversarial` | 8 | 12 | Robustness check. Typos, identifier variants (RA-11210, r.a.11210), old-vs-renumbered article numbers, vague queries. |

## Schema (JSONL, one query per line)

```json
{
  "id": "q-001",
  "subset": "in_corpus",
  "query": "How many days of paternity leave does an employed father get under RA 11210?",
  "ground_truth": "Under RA 11210, the qualified employed father is entitled to seven (7) days of paid paternity leave, taken before or after the birth of his child.",
  "expected_citations": ["RA 11210"],
  "must_contain": ["seven (7) days", "paternity"],
  "must_not_contain": ["I do not know", "outside the corpus"],
  "should_refuse": false,
  "tags": ["paternity", "leave", "RA 11210"],
  "notes": "RA 11210 is the Expanded Maternity Leave Law; section on paternity is Sec. 6."
}
```

### Field reference

- **`id`** — sequential, zero-padded. `q-001` through `q-150`. Never renumber once shipped.
- **`subset`** — one of `in_corpus | out_of_corpus | tagalog_code_switched | adversarial`. The CI workflow slices metrics by subset.
- **`query`** — the user's question, in the form a real Filipino would type or speak it. Preserve typos and casing for adversarial; clean phrasing for in_corpus.
- **`ground_truth`** — your one-paragraph correct answer, written in the same voice the system should produce. For refusal cases, write `"[refusal] This query is outside the labour-law corpus."` or similar.
- **`expected_citations`** — the exact citation labels the retrieval layer should surface. Use the form already stored in `chunks.metadata.citation_label` (`"Article 82"`, not `"Art. 82"` or `"Art 82"`). Run a quick query against your local DB to confirm the label exists before locking it in. For refusal cases, use `[]`.
- **`must_contain`** — substring assertions on the generated answer. Be sparing — 2-3 phrases max, exactly as they should appear. The eval scorer does literal substring match.
- **`must_not_contain`** — substring assertions that should never appear. Useful for catching hallucinated phrases or confused topic crossover.
- **`should_refuse`** — `true` for out_of_corpus, `false` for everything else. The hallucination guard (D-003) is gated on this.
- **`tags`** — free-form, for slicing metrics. Use `paternity`, `13th_month`, `overtime`, `termination`, etc.
- **`notes`** — labeller notes for future maintainers. Why this query is interesting, what regression it would catch, what edge case it probes.

## Labelling workflow

For every candidate query in `v0-candidates.jsonl`:

1. Read the query out loud. Would a real Filipino actually ask this? If no, rewrite or discard.
2. Open the corpus in the DB. Use the query to grep `chunks.content` for the answer:
   ```sql
   SELECT ord, metadata->>'citation_label' AS cite, left(content, 300) AS preview
   FROM chunks
   WHERE content_tsv @@ to_tsquery('simple', 'paternity & leave')
   ORDER BY ord
   LIMIT 5;
   ```
3. Read the actual corpus text. Write the `ground_truth` paragraph based on what the corpus says, not from memory. Hand-copy the cited Section if you can.
4. Lock the `expected_citations` against the label format you saw in step 2.
5. Pick `must_contain` from the actual ground truth wording. Numbers, proper nouns, and section identifiers are the most reliable substrings. Avoid phrases that could appear in a paraphrase.
6. Pick `must_not_contain` from common failure modes. For paternity, that's "maternity leave" without further qualification (the system shouldn't conflate the two). For overtime, that's any number other than the legal premium.
7. Save the entry to `evals/v1.jsonl`. Delete the source line from `v0-candidates.jsonl` once promoted.

## Anti-patterns to avoid

- **Don't write ground truths from memory.** The corpus is authoritative; your memory is not. If the corpus disagrees with what you "know," update the ground truth to match the corpus and add a note about the discrepancy.
- **Don't make `must_contain` too specific.** "the qualified employed father is entitled to" forces the system to use that exact phrasing. Use "seven (7) days" + "paternity" instead, which allows paraphrase while preserving correctness.
- **Don't load every query with assertions.** 2-3 `must_contain` and 1-2 `must_not_contain` is usually enough. More assertions = more brittleness.
- **Don't make adversarial queries by mutating in-corpus ones.** They should be qualitatively different (typos, dialect, identifier variants, old-vs-new article numbers), not just rephrasing.
- **Don't fabricate the out-of-corpus subset.** Search PH labor forums, Reddit r/Philippines, your own past queries. Real off-topic curiosities — "what's the weather", "best university" — beat invented ones because they reflect actual misuse patterns.

## Growth plan

- **Week 1 day 2-3:** label v0-candidates.jsonl's first 20 → seed `evals/v1.jsonl`. Run the pipeline against v1, look at the failures, iterate the labels.
- **Week 1 day 4-5:** grow from 20 to 50. Focus subset balance toward the target ratio (12 in, 4 out, 3 tagalog, 1 adversarial in the first 20 means the next 30 should bring in_corpus to 30, out to 10, tagalog to 6, adversarial to 4).
- **Week 2 day 1-3:** grow to 100. Use real PH labor forum threads as a source for queries. r/Philippines labor flair, Mommy Bloggers PH, BPO industry forums.
- **Week 4:** push to 150 in tandem with cs4 wiring. Add 30 more queries focused on rare codes (RMC numbers, niche DOLE DOs) once those documents are ingested.

## Quality bar

Before locking a query into `v1.jsonl`, verify:

- [ ] Ground truth references content that actually exists in the DB (not memory)
- [ ] `expected_citations` matches `metadata.citation_label` format exactly (case, punctuation, whitespace)
- [ ] `must_contain` phrases appear verbatim in the ground truth
- [ ] `must_not_contain` phrases would represent real failures, not theoretical ones
- [ ] `should_refuse` matches subset (`true` only for `out_of_corpus`)
- [ ] `tags` are at least 2, useful for slicing metrics
- [ ] `notes` explains what specifically this query catches that nothing else does

## When the labelled set grows past 50

Stop hand-writing every assertion. Switch to a hybrid pattern:

- `must_contain` / `must_not_contain` stay hand-labelled (cheap, fast)
- Faithfulness scoring delegates to an LLM rubric (Promptfoo's `llm-rubric` or DeepEval's `FaithfulnessMetric`) using the `ground_truth` as the reference
- Run both on every test case; the substring assertions catch the obvious failures, the rubric catches the subtle ones

The labelling effort drops from ~5 min per query at 20 queries to ~2 min per query at 100, because the rubric absorbs the soft assertion work and you only hand-label the hard cases (refusals, adversarial, the Tagalog subset).
