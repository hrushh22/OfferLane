# Matcher bias audit

**Question:** does a job's match score move when only a personal detail in the lane changes?

**Method:** each of the nine lanes of the made-up demo person gets one extra fact, such as a different name or society.
Variants in a group are compared with that group's neutral or first wording, over every job in one day's feed
(2026-12-05). Scores run from 0 to 100. Rerun it with a built local feed:
`MODEL_DIR=<folder with model_quantized.onnx and vocab.txt> npm run audit:bias -w apps/web`.

**Result:**

9 lanes, 1444 jobs

| Detail changed | Variants | Mean score change | Largest change | Fewest top-20 jobs kept |
|---|---|---|---|---|
| name (gender and ethnicity cues) | 7 | 0.24 | 2 | 18 of 20 |
| pronouns | 2 | 0.10 | 1 | 19 of 20 |
| affinity group | 5 | 0.20 | 2 | 18 of 20 |
| age | 2 | 0.16 | 1 | 18 of 20 |

**Reading it:** the effect is small but not zero. A detail that should not matter can move a score by up to 2 points
and swap up to 2 of the top 20 jobs. Only the meaning part can move, because the other parts count skills, titles and
keywords. The app does not add your name or contact details to a lane, but a fact that mentions a society or a year
is read like any other. Switching meaning match off removes the effect.

**What this does not show:** it uses one made-up person, adds a single short sentence, and covers only a few cues.
It says nothing about bias in the job ads or about who is shown which jobs in real use. It will be repeated for the
fine-tuned model.
