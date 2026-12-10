export type Language = "javascript" | "python";

export interface TestCase {
  args: unknown[];
  expected: unknown;
  /** Hidden tests run on Submit only; their input and output are never shown. */
  hidden?: boolean;
}

export interface Problem {
  id: string;
  title: string;
  difficulty: "easy" | "medium" | "hard";
  topics: string[];
  approach: string;
  complexity: { time: string; space: string };
  tips: string[];
  statement: string[];
  examples: { input: string; output: string; note?: string }[];
  constraints: string[];
  entry: Record<Language, string>;
  starter: Record<Language, string>;
  solution: Record<Language, string>;
  tests: TestCase[];
}

const t = (args: unknown[], expected: unknown): TestCase => ({ args, expected });
const h = (args: unknown[], expected: unknown): TestCase => ({ args, expected, hidden: true });
const jsStart = (name: string, params: string) => `function ${name}(${params}) {\n  // Write your solution here\n}\n`;
const pyStart = (name: string, params: string) => `def ${name}(${params}):\n    # Write your solution here\n    pass\n`;

export const PROBLEMS: Problem[] = [
  {
    id: "stable-softmax",
    title: "Stable softmax",
    difficulty: "easy",
    topics: ["Math", "Arrays"],
    approach:
      "Subtract the largest logit before taking exp so nothing overflows, then divide each value by the sum. The result is unchanged because the shift cancels out.",
    complexity: { time: "O(n)", space: "O(n)" },
    tips: ["Do not call exp on the raw logits; large values overflow to Infinity.", "Find the maximum once, not inside the loop.", "Check a single-item list and very negative values."],
    statement: [
      "A classifier produces a list of raw scores (logits). Return the matching probabilities: p[i] = exp(x[i]) divided by the sum of exp(x[j]) over all j.",
      "The logits can be very large, so computing exp(x) directly may overflow. Your answer must stay finite. Values within 0.0001 of the expected result are accepted.",
    ],
    examples: [
      { input: "logits = [0, 0]", output: "[0.5, 0.5]" },
      { input: "logits = [1000, 1000, 1000]", output: "[0.3333, 0.3333, 0.3333]", note: "A direct exp(1000) would overflow." },
    ],
    constraints: ["1 <= length <= 10000", "-10000 <= logits[i] <= 10000"],
    entry: { javascript: "softmax", python: "softmax" },
    starter: { javascript: jsStart("softmax", "logits"), python: pyStart("softmax", "logits") },
    solution: {
      javascript: `function softmax(logits) {
  const top = logits.reduce((a, b) => Math.max(a, b));
  const e = logits.map((x) => Math.exp(x - top));
  const sum = e.reduce((a, b) => a + b);
  return e.map((x) => x / sum);
}`,
      python: `import math
def softmax(logits):
    top = max(logits)
    e = [math.exp(x - top) for x in logits]
    total = sum(e)
    return [x / total for x in e]`,
    },
    tests: [
      t([[0, 0]], [0.5, 0.5]),
      t([[1000, 1000, 1000]], [1 / 3, 1 / 3, 1 / 3]),
      t([[1, 2, 3]], [0.090031, 0.244728, 0.665241]),
      h([[5]], [1]),
      h([[-1000, -1000]], [0.5, 0.5]),
      h([[10000, 0]], [1, 0]),
      h([[-1, 1]], [0.119203, 0.880797]),
    ],
  },
  {
    id: "top-k",
    title: "Top-k retrieval",
    difficulty: "easy",
    topics: ["Arrays", "Sorting"],
    approach:
      "Sort the indices by score (highest first, then smaller index) and take the first k. A heap of size k is faster when k is much smaller than n.",
    complexity: { time: "O(n log n)", space: "O(n)" },
    tips: ["Break ties by index, otherwise equal scores come back in the wrong order.", "Sort indices, not the scores, or you lose the positions.", "Handle k = 0, k larger than n and an empty list."],
    statement: [
      "A retriever has one similarity score per document. Return the indices of the k highest scoring documents, best first.",
      "When two documents have the same score, the one with the smaller index comes first. If k is larger than the number of documents, return all of them.",
    ],
    examples: [
      { input: "scores = [0.1, 0.9, 0.5], k = 2", output: "[1, 2]" },
      { input: "scores = [3, 7, 7], k = 2", output: "[1, 2]", note: "Equal scores keep index order." },
    ],
    constraints: ["0 <= length <= 100000", "0 <= k"],
    entry: { javascript: "topK", python: "top_k" },
    starter: { javascript: jsStart("topK", "scores, k"), python: pyStart("top_k", "scores, k") },
    solution: {
      javascript: `function topK(scores, k) {
  return scores.map((_, i) => i).sort((a, b) => scores[b] - scores[a] || a - b).slice(0, k);
}`,
      python: `def top_k(scores, k):
    return sorted(range(len(scores)), key=lambda i: (-scores[i], i))[:k]`,
    },
    tests: [
      t([[0.1, 0.9, 0.5], 2], [1, 2]),
      t([[3, 7, 7], 2], [1, 2]),
      h([[1, 2, 3], 10], [2, 1, 0]),
      h([[4, 4, 4], 3], [0, 1, 2]),
      h([[], 3], []),
      h([[5, 1], 0], []),
      h([[-2, -9, -1, -2], 3], [2, 0, 3]),
    ],
  },
  {
    id: "precision-recall",
    title: "Precision and recall",
    difficulty: "easy",
    topics: ["Math", "Loops", "Arrays"],
    approach:
      "Count true positives, predicted positives and actual positives in one pass, then divide, returning 0 when a denominator is 0.",
    complexity: { time: "O(n)", space: "O(1)" },
    tips: ["Guard both divisions against zero.", "One pass is enough; do not scan the lists three times in nested loops.", "Compare labels as numbers, not as truthy values."],
    statement: [
      "You are given the true labels and the predicted labels of a binary classifier (1 is positive, 0 is negative). Return [precision, recall].",
      "Precision is the share of predicted positives that are correct. Recall is the share of actual positives that were found. If a denominator is zero, that value is 0.",
    ],
    examples: [
      { input: "y_true = [1, 0, 1, 1], y_pred = [1, 1, 0, 1]", output: "[0.6667, 0.6667]" },
      { input: "y_true = [1, 1], y_pred = [0, 0]", output: "[0, 0]" },
    ],
    constraints: ["Both lists have the same length", "Every label is 0 or 1"],
    entry: { javascript: "precisionRecall", python: "precision_recall" },
    starter: { javascript: jsStart("precisionRecall", "yTrue, yPred"), python: pyStart("precision_recall", "y_true, y_pred") },
    solution: {
      javascript: `function precisionRecall(yTrue, yPred) {
  const tp = yTrue.filter((y, i) => y === 1 && yPred[i] === 1).length;
  const predicted = yPred.filter((y) => y === 1).length;
  const actual = yTrue.filter((y) => y === 1).length;
  return [predicted ? tp / predicted : 0, actual ? tp / actual : 0];
}`,
      python: `def precision_recall(y_true, y_pred):
    tp = sum(1 for a, b in zip(y_true, y_pred) if a == 1 and b == 1)
    predicted, actual = sum(y_pred), sum(y_true)
    return [tp / predicted if predicted else 0, tp / actual if actual else 0]`,
    },
    tests: [
      t([[1, 0, 1, 1], [1, 1, 0, 1]], [2 / 3, 2 / 3]),
      t([[1, 1], [0, 0]], [0, 0]),
      h([[0, 0], [1, 1]], [0, 0]),
      h([[], []], [0, 0]),
      h([[1, 0, 1], [1, 0, 1]], [1, 1]),
      h([[1, 0, 0, 0], [1, 1, 1, 1]], [0.25, 1]),
    ],
  },
  {
    id: "moving-average",
    title: "Smoothing a loss curve",
    difficulty: "easy",
    topics: ["Arrays", "Sliding window"],
    approach:
      "Keep a running sum. Add the new value, subtract the one that left the window, and divide by the number of values currently in the window.",
    complexity: { time: "O(n)", space: "O(n)" },
    tips: ["Re-summing the window at every step is O(n * window); keep a running sum.", "Divide by min(i + 1, window) near the start.", "Check window = 1 and a window larger than the list."],
    statement: [
      "Training loss is noisy. Return a new list where item i is the average of the last window values ending at position i.",
      "Near the start, where fewer than window values exist, average the values seen so far.",
    ],
    examples: [{ input: "losses = [4, 2, 6, 8], window = 2", output: "[4, 3, 4, 7]" }],
    constraints: ["0 <= length <= 100000", "1 <= window", "Aim for a single pass over the list"],
    entry: { javascript: "movingAverage", python: "moving_average" },
    starter: { javascript: jsStart("movingAverage", "losses, window"), python: pyStart("moving_average", "losses, window") },
    solution: {
      javascript: `function movingAverage(losses, window) {
  let sum = 0;
  return losses.map((x, i) => {
    sum += x;
    if (i >= window) sum -= losses[i - window];
    return sum / Math.min(i + 1, window);
  });
}`,
      python: `def moving_average(losses, window):
    out, total = [], 0
    for i, x in enumerate(losses):
        total += x
        if i >= window:
            total -= losses[i - window]
        out.append(total / min(i + 1, window))
    return out`,
    },
    tests: [
      t([[4, 2, 6, 8], 2], [4, 3, 4, 7]),
      t([[3, 6, 9], 3], [3, 4.5, 6]),
      h([[], 4], []),
      h([[5, 1, 5], 1], [5, 1, 5]),
      h([[2, 4], 10], [2, 3]),
      h([[1, -1, 1, -1, 1], 2], [1, 0, 0, 0, 0]),
    ],
  },
  {
    id: "distinct-window",
    title: "Longest window of distinct tokens",
    difficulty: "medium",
    topics: ["Hash map", "Sliding window", "Arrays"],
    approach:
      "Slide a window and remember the last index of each token. When a token repeats inside the window, move the start just past its previous position.",
    complexity: { time: "O(n)", space: "O(n)" },
    tips: ["Checking every slice is O(n^2) or worse and times out on large input.", "Never move the start backwards; take the maximum.", "Check an empty list and all-equal tokens."],
    statement: [
      "Given a list of token ids, return the length of the longest contiguous slice in which no token id appears twice.",
    ],
    examples: [
      { input: "tokens = [5, 1, 3, 5, 2]", output: "4", note: "The slice [1, 3, 5, 2]." },
      { input: "tokens = [7, 7, 7]", output: "1" },
    ],
    constraints: ["0 <= length <= 100000", "Aim for linear time"],
    entry: { javascript: "longestDistinct", python: "longest_distinct" },
    starter: { javascript: jsStart("longestDistinct", "tokens"), python: pyStart("longest_distinct", "tokens") },
    solution: {
      javascript: `function longestDistinct(tokens) {
  const last = new Map();
  let start = 0, best = 0;
  tokens.forEach((token, i) => {
    if (last.has(token)) start = Math.max(start, last.get(token) + 1);
    last.set(token, i);
    best = Math.max(best, i - start + 1);
  });
  return best;
}`,
      python: `def longest_distinct(tokens):
    last, start, best = {}, 0, 0
    for i, token in enumerate(tokens):
        if token in last:
            start = max(start, last[token] + 1)
        last[token] = i
        best = max(best, i - start + 1)
    return best`,
    },
    tests: [
      t([[5, 1, 3, 5, 2]], 4),
      t([[7, 7, 7]], 1),
      h([[]], 0),
      h([[1, 2, 3, 4]], 4),
      h([[1, 2, 2, 1]], 2),
      h([[9, 8, 9, 7, 6, 8]], 4),
      h([Array.from({ length: 20000 }, (_, i) => i % 500)], 500),
    ],
  },
  {
    id: "merge-segments",
    title: "Merge speech segments",
    difficulty: "medium",
    topics: ["Intervals", "Sorting", "Arrays"],
    approach:
      "Sort the segments by start, then sweep once, extending the last merged segment when the gap is within max_gap, otherwise starting a new one.",
    complexity: { time: "O(n log n)", space: "O(n)" },
    tips: ["Sort first; the input is in any order.", "When merging, keep the larger end, since a segment can sit inside another.", "Do not change the input list; copy before sorting."],
    statement: [
      "A voice detector returns time segments [start, end] in any order. Merge segments that overlap, or whose silence between them is at most max_gap.",
      "Return the merged segments sorted by start time.",
    ],
    examples: [
      { input: "segments = [[5, 7], [0, 2], [2, 4]], max_gap = 0", output: "[[0, 4], [5, 7]]" },
      { input: "segments = [[0, 2], [3, 4]], max_gap = 1", output: "[[0, 4]]" },
    ],
    constraints: ["0 <= number of segments <= 100000", "start <= end", "0 <= max_gap"],
    entry: { javascript: "mergeSegments", python: "merge_segments" },
    starter: { javascript: jsStart("mergeSegments", "segments, maxGap"), python: pyStart("merge_segments", "segments, max_gap") },
    solution: {
      javascript: `function mergeSegments(segments, maxGap) {
  const out = [];
  for (const [start, end] of [...segments].sort((a, b) => a[0] - b[0])) {
    const prev = out[out.length - 1];
    if (prev && start - prev[1] <= maxGap) prev[1] = Math.max(prev[1], end);
    else out.push([start, end]);
  }
  return out;
}`,
      python: `def merge_segments(segments, max_gap):
    out = []
    for start, end in sorted(segments):
        if out and start - out[-1][1] <= max_gap:
            out[-1][1] = max(out[-1][1], end)
        else:
            out.append([start, end])
    return out`,
    },
    tests: [
      t([[[5, 7], [0, 2], [2, 4]], 0], [[0, 4], [5, 7]]),
      t([[[0, 2], [3, 4]], 1], [[0, 4]]),
      h([[], 3], []),
      h([[[0, 10], [2, 3]], 0], [[0, 10]]),
      h([[[1, 2], [4, 5]], 1], [[1, 2], [4, 5]]),
      h([[[10, 12], [1, 3], [11, 15], [4, 4]], 1], [[1, 4], [10, 15]]),
    ],
  },
  {
    id: "pipeline-order",
    title: "Order a training pipeline",
    difficulty: "hard",
    topics: ["Graphs", "Topological sort", "Heap"],
    approach:
      "Count incoming dependencies per step and start from steps with none. Always take the smallest ready step (a min-heap), and unlock its dependants. If fewer than n steps run, there is a cycle.",
    complexity: { time: "O((n + m) log n)", space: "O(n + m)" },
    tips: ["Detect a cycle by comparing the order length to n.", "Use a min-heap, not a re-sort, to pick the smallest ready step.", "A step that depends on itself is a cycle."],
    statement: [
      "A pipeline has n steps numbered 0 to n - 1. Each dependency [a, b] means step a must finish before step b starts.",
      "Return an order that runs every step once. Whenever several steps are ready, pick the smallest number first. If the dependencies contain a cycle, return an empty list.",
    ],
    examples: [
      { input: "n = 4, deps = [[2, 0], [0, 1], [2, 3]]", output: "[2, 0, 1, 3]" },
      { input: "n = 2, deps = [[0, 1], [1, 0]]", output: "[]", note: "The two steps wait on each other." },
    ],
    constraints: ["1 <= n <= 2000", "0 <= number of dependencies <= 5000"],
    entry: { javascript: "pipelineOrder", python: "pipeline_order" },
    starter: { javascript: jsStart("pipelineOrder", "n, deps"), python: pyStart("pipeline_order", "n, deps") },
    solution: {
      javascript: `function pipelineOrder(n, deps) {
  const next = Array.from({ length: n }, () => []);
  const waiting = new Array(n).fill(0);
  for (const [a, b] of deps) {
    next[a].push(b);
    waiting[b]++;
  }
  const ready = waiting.flatMap((w, i) => (w ? [] : [i]));
  const order = [];
  while (ready.length) {
    ready.sort((a, b) => b - a);
    const step = ready.pop();
    order.push(step);
    for (const b of next[step]) if (--waiting[b] === 0) ready.push(b);
  }
  return order.length === n ? order : [];
}`,
      python: `import heapq
def pipeline_order(n, deps):
    nxt = [[] for _ in range(n)]
    waiting = [0] * n
    for a, b in deps:
        nxt[a].append(b)
        waiting[b] += 1
    ready = [i for i in range(n) if waiting[i] == 0]
    order = []
    while ready:
        step = heapq.heappop(ready)
        order.append(step)
        for b in nxt[step]:
            waiting[b] -= 1
            if waiting[b] == 0:
                heapq.heappush(ready, b)
    return order if len(order) == n else []`,
    },
    tests: [
      t([4, [[2, 0], [0, 1], [2, 3]]], [2, 0, 1, 3]),
      t([2, [[0, 1], [1, 0]]], []),
      h([3, []], [0, 1, 2]),
      h([1, [[0, 0]]], []),
      h([4, [[3, 2], [2, 1], [1, 0]]], [3, 2, 1, 0]),
      h([5, [[0, 1], [1, 2], [2, 1]]], []),
      h([5, [[4, 0], [1, 3]]], [1, 2, 3, 4, 0]),
    ],
  },
  {
    id: "pair-merging",
    title: "Tokenizer pair merging",
    difficulty: "hard",
    topics: ["Strings", "Hash map", "Simulation"],
    approach:
      "Each round, count adjacent pairs in a map, pick the highest count (first seen wins ties), stop if no pair appears twice, then rebuild the list merging left to right without overlap.",
    complexity: { time: "O(rounds * n)", space: "O(n)" },
    tips: ["Break ties by first appearance; a plain max may pick a later pair.", "Skip the next token after a merge so merges do not overlap.", "Stop when the best count is below 2, and handle rounds = 0."],
    statement: [
      "Subword tokenizers are built by merging frequent neighbours. Starting from a list of string tokens, repeat up to rounds times:",
      "1. Count every adjacent pair of tokens. 2. Take the pair with the highest count; on a tie, the pair that appears first. 3. Replace its occurrences, scanning left to right without overlap, with the two strings joined.",
      "Stop early if no pair appears at least twice. Return the final token list.",
    ],
    examples: [
      { input: 'tokens = ["l","o","w","l","o","w"], rounds = 2', output: '["low","low"]', note: 'First "l"+"o", then "lo"+"w".' },
      { input: 'tokens = ["a","b","c"], rounds = 5', output: '["a","b","c"]' },
    ],
    constraints: ["0 <= length <= 5000", "0 <= rounds <= 100"],
    entry: { javascript: "mergePairs", python: "merge_pairs" },
    starter: { javascript: jsStart("mergePairs", "tokens, rounds"), python: pyStart("merge_pairs", "tokens, rounds") },
    solution: {
      javascript: `function mergePairs(tokens, rounds) {
  let list = tokens;
  for (let r = 0; r < rounds; r++) {
    const counts = new Map();
    for (let i = 0; i + 1 < list.length; i++) {
      const key = JSON.stringify([list[i], list[i + 1]]);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    let best = null, top = 1;
    for (const [key, count] of counts) if (count > top) [best, top] = [key, count];
    if (!best) break;
    const [a, b] = JSON.parse(best);
    const out = [];
    for (let i = 0; i < list.length; i++) {
      if (list[i] === a && list[i + 1] === b) {
        out.push(a + b);
        i++;
      } else out.push(list[i]);
    }
    list = out;
  }
  return list;
}`,
      python: `def merge_pairs(tokens, rounds):
    for _ in range(rounds):
        counts = {}
        for pair in zip(tokens, tokens[1:]):
            counts[pair] = counts.get(pair, 0) + 1
        best = max(counts, key=counts.get, default=None)
        if best is None or counts[best] < 2:
            break
        out, i = [], 0
        while i < len(tokens):
            if tuple(tokens[i:i + 2]) == best:
                out.append(best[0] + best[1])
                i += 2
            else:
                out.append(tokens[i])
                i += 1
        tokens = out
    return tokens`,
    },
    tests: [
      t([["l", "o", "w", "l", "o", "w"], 2], ["low", "low"]),
      t([["a", "b", "c"], 5], ["a", "b", "c"]),
      h([[], 3], []),
      h([["x", "y", "x", "y"], 0], ["x", "y", "x", "y"]),
      h([["a", "a", "a"], 1], ["aa", "a"]),
      h([["a", "a", "a", "a"], 1], ["aa", "aa"]),
      h([["c", "d", "a", "b", "c", "d", "a", "b"], 1], ["cd", "a", "b", "cd", "a", "b"]),
    ],
  },
];
