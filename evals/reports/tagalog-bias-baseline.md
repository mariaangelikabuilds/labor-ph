
> cs1-labor-ph@0.1.0 probe-tagalog-bias
> tsx src/cli/probe-tagalog-bias.ts

◇ injected env (2) from .env.local // tip: ⌘ multiple files { path: ['.env.local', '.env'] }
# Tagalog Retrieval Bias Baseline

Generated: 2026-05-23T22:24:09.214Z

Probe: rank of expected citation in retrieval results for each tagalog_code_switched query.
A rank of 1 means the expected citation surfaced at the top. null means it did not appear in the top-6 results.

| Query ID | Query | Expected | Rank |
|----------|-------|----------|------|
| q-017 | Ano yung 13th month pay at kailan dapat ibigay? | Section 1 | 2 |
| q-018 | Pwede ba mag-resign kahit walang one month notice? | Article 285 | 3 |
| q-019 | Ilang araw ang paternity leave kapag may bagong... | RA 11210 | not found |

## Summary

- Total tagalog_code_switched queries: 3
- Expected citation found in top-6: 2 / 3
- Not found in top-6: 1
- Average rank when found: 2.50

## Pattern reading

The bias manifests when a Tagalog-phrased query retrieves PD 442 chunks (maternity, overtime, leave) above the RA that directly answers the question. q-019 ("Ilang araw ang paternity leave kapag may bagong anak?") is the primary signal: RA 11210 Section 6 contains the paternity allocation but ranks below PD 442 maternity chunks because the Tagalog word overlap between the query and PD 442's dense maternity-leave text outweighs the semantic signal toward RA 11210. Mitigation candidates: (1) boost RA source_type in the hybrid weight for queries that contain RA numbers or known RA-specific terms; (2) add a source-type diversification step to the top-K selection; (3) experiment with a separate Tagalog embedding model. TBD: not in scope for Phase 0.
