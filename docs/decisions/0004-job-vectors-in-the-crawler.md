# 0004. Job vectors are made in the crawler, lane vectors in the browser

- **Status:** accepted
- **Date:** 2026-12-05

## Context

Meaning match needs a vector for every job and every lane. Embedding about 1,400 jobs on each visitor's device would
be slow and repeated by everyone. Resume text must not leave the browser.

## Options
- Embed everything in the browser: no crawler dependency, but slow on every visit.
- Embed on the API: needs a server that is awake and would receive resume text.
- Split the work between crawler and browser.

## Decision

The crawler embeds each job's title and skills with bge-small-en-v1.5 (int8 ONNX) and writes one `.vec` file beside
each feed shard. The browser runs the same model file only for lanes, and only after the visitor switches meaning
match on.

## Consequences

- Visitors download the model and runtime once (about 45 MB); without them the other three score parts still work.
- Both sides must pin the same model revision. The browser has its own WordPiece tokenizer; on 2,331 texts it
  produced the same ids as Python's `tokenizers`, and job vectors from the two runtimes had a cosine of at least 0.99
  on 40 samples (local check, 2026-12-05).
- The score is a weighted sum of four named parts. Its quality has not been measured against labelled data yet.
