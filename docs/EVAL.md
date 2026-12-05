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
