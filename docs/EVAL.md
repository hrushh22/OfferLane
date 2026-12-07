# Evaluation

## Resume parsing
- **Test set:** 200 synthetic resumes with known answers, in ten layout styles, each written as a real PDF and a real
  Word file (`apps/web/evals`).
- **Measure:** F1 over fields (name, email, phone, each fact's wording, title, organisation and dates, and skills).
- **Gate in CI:** at least 0.95. **Current result:** 1.000.
- **What this does not show:** the layouts are single-column and were written alongside the parser, so this is a
  regression gate, not an estimate of accuracy on real resumes. Two-column layouts, scanned pages, tables and
  organisation-before-title headers are not covered yet.

Run it with `npm run eval:parsing -w @offerlane/web`.

## Job matching (preliminary)

- **Data:** 305 job and lane pairs over the nine lanes of the demo persona (a fictional graduate student), 41 of them
  judged a good fit. The pairs were taken from the app's one-at-a-time screen on one day's feed.
- **Who judged:** an AI model, not a person. These are not human labels.
- **Rubric:** a good fit is a technical role in the lane's own field that someone early in their career could get.
  Senior and higher, management, non-technical roles and other fields are not.
- **Measure:** NDCG@10 and MRR, averaged over lanes (higher is better).

| Method | NDCG@10 | MRR |
|---|---|---|
| Keywords only (BM25) | 0.46 | 0.49 |
| Skills, title, keywords | 0.39 | 0.35 |
| Skills, title, keywords and meaning | 0.48 | 0.48 |

- **What this does not show:** the differences are too small, on too few good fits, to rank the methods. The pairs were
  chosen with the current ranker, and the rubric counts seniority, which none of these scores use. A comparison worth
  quoting needs labels from real users on their own resumes.

The answers are rebuilt by `apps/web/evals/ai-labels.audit.test.ts` from a list of judged rows.
