# cs1 launch tweet variants

Five variants. Pick one when the W2 eval run lands real numbers. Do not post until the numbers are real and reproducible from the repo.

Placeholders to fill from the W2 nightly eval:
- `[X]` = faithfulness on 100-query labelled set, 2 decimal places
- `[Y]` = P95 first-token latency in ms, no decimals
- `[Z]` = semantic cache hit rate, no decimals (%)
- `[$C]` = cost per query, 4 decimal places ($0.0XXX)

---

## Variant 1 · By the numbers (canonical)

Use when the numbers are flex-worthy (faithfulness ≥ 0.88, P95 < 700ms).

```
Shipped the Philippine Labor Code as a sub-1s RAG.

100-query eval set · faithfulness [X] · P95 [Y]ms · semantic cache cuts cost [Z]%.

Open source, BYOK, runs on $40/mo.

github.com/[handle]/labor-ph
```

Image: one screenshot of the citation hover state on a real query. No text overlay. 16:9 or 1:1.

---

## Variant 2 · Question hook (broad reach)

Use when targeting general PH Twitter, casual readers, low-context audience. Lands harder than the numbers variant if your network skews non-technical.

```
How many days of paternity leave does an employed father get under RA 11210?

Built a RAG that answers in [Y]ms with the exact Section cited.

Faithfulness [X] on a 100-query eval set. Open source. BYOK.

github.com/[handle]/labor-ph
```

Image: screenshot of the actual answer card for that specific query, citation pill visible.

---

## Variant 3 · Civic-tech framing (Rappler / PH press pickup eligible)

Use when targeting PH press, civic tech orgs, or LinkedIn long-form crossposts. This one has the strongest PR hook.

```
Every Filipino who's tried to google "13th month pay BPO" or "RA 11210 paternity leave" has bounced off a PDF.

So I made the Labor Code searchable in under a second, with the exact Section cited on every claim.

Open source. BYOK. github.com/[handle]/labor-ph

Faithfulness [X] · P95 [Y]ms · 100-query eval set
```

Image: side-by-side screenshot of (a) the PDF source page on Official Gazette, (b) labor.ph's answer for the same query. Make the contrast obvious.

---

## Variant 4 · Engineering choice list (HN / dev Twitter)

Use when posting to Show HN, r/LocalLLaMA, or dev Twitter. The audience here rewards specific stack decisions.

```
Production RAG over PH labor law. Specific choices:

· halfvec(3072) + HNSW from day one (pgvector 0.7+)
· hybrid retrieval, vector + BM25 fused by RRF
· Cohere rerank-3 on top 30
· Promptfoo eval gate at 0.85 faithfulness, blocks merges in CI
· refuses out-of-corpus queries instead of hallucinating

[Y]ms P95 · faithfulness [X] · [$C]/query

Open source, BYOK: github.com/[handle]/labor-ph
```

Image: dashboard screenshot showing the eval metrics on the 100-query set. The numbers are the visual.

Show HN headline:
```
Show HN: labor.ph – sub-1s RAG over the Philippine Labor Code, faithfulness [X]
```

---

## Variant 5 · Positioning against shallow demos

Use when you want to draw a contrast with the "chat with PDF" demo glut. Sharper, more opinionated.

```
Most "chat with PDF" demos hide what they're doing.

Open-sourced one over the actual Philippine Labor Code with the eval suite visible:
- faithfulness [X] on 100 hand-labelled queries
- P95 [Y]ms
- refuses out-of-corpus questions instead of hallucinating
- shows the exact Section behind every claim

github.com/[handle]/labor-ph
```

Image: GIF or short clip showing a successful query AND a refusal on an out-of-corpus question. The refusal is the differentiator.

---

## Selection logic

| If… | Pick |
|-----|------|
| Faithfulness ≥ 0.90, P95 < 700ms, audience mixed | Variant 1 |
| Audience is non-technical / your network skews general | Variant 2 |
| Want PH press / Rappler pickup chance | Variant 3 |
| Posting to Show HN, r/LocalLLaMA, dev Twitter | Variant 4 |
| Faithfulness in 0.85-0.89 range, want sharp positioning | Variant 5 |

## Cross-post sequence (W2 launch day)

1. **Hour 0:** Post Variant 1 or 4 on X. Pin the post for 48 hours.
2. **Hour 0:** Submit Show HN with Variant 4 headline. Post a "Show HN:" comment with one-paragraph context (no link spam, the URL is in the post).
3. **Hour 2:** Cross-post Variant 3 to LinkedIn as a long-form post (200-300 words expanding the civic-tech framing).
4. **Hour 6:** Post Variant 2 as a reply to the original X post (thread continuation). Different framing, same link, broader audience.
5. **Day 2:** Tag relevant accounts only if the post is getting traction (avoid the cold tag-spam look). Possible: @dolephilippines, @officialgazette_, @rapplerdotcom, but only if their handles are still active and the post has > 10 organic engagements.

## Rules

- One specific number, one specific story, one specific link. The whole tweet should pass the "could I publish a screenshot of this as a headline?" test.
- Never post with placeholder numbers still in the text. The whole credibility play is that the numbers are real and reproducible from the repo.
- No threads on the launch post itself. Reserve threads for the case study writeup (CASE_STUDY.md → LinkedIn) where the long format actually fits.
- No "excited to share" or "thrilled to announce." Lead with the artifact.
- Do not tag Anthropic, OpenAI, Cohere, or Neon. If the post takes off they'll find it. Tag-bait reads as desperate.
