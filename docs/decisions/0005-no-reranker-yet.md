# 0005. No reranker until it can be judged

- **Status:** accepted
- **Date:** 2026-12-05

## Context
A cross-encoder can re-read the top results more carefully than a vector comparison. The candidate is
ms-marco-MiniLM-L6-v2 (Apache-2.0), about 23 MB as an int8 ONNX file.

## Options
- Ship it now: another download for every visitor, with unknown quality on job ads.
- Wait for labelled answers, or fine-tune it first.

## Decision
Wait. In a trial on 40 candidates from one day's feed it moved a sales job from the top of a Computer Vision lane to
near the bottom, and ordered Data Engineering well, but for Computer Vision it preferred general backend and
reliability roles to vision ones. That is an impression from reading the lists, not a measurement.

## Consequences
Some wrong matches stay at the top for now. Revisit with labelled answers and a fine-tuned model.
