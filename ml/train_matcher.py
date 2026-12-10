"""Fine-tune bge-small-en-v1.5 on pairs mined from the OfferLane feed, compare it with BM25 and the base model on
your own ratings, and export an int8 ONNX file with the same inputs and outputs as the one the app runs.

Cells are marked "# %%", so this runs as a script or as a Kaggle notebook (GPU and Internet on).

    pip install sentence-transformers datasets accelerate "optimum[onnxruntime]"
    python train_matcher.py --ratings offerlane-answers.json --resumes resumes.json

--ratings is the app's "export answers" file: a list of {key, laneId, jobId, title, company, features, good, at}.
It holds no resume text, so --resumes maps each laneId to a text file of that resume: {"<laneId>": "ml.txt"}.
Keep both files private.
"""

# %% Setup
import argparse
import gzip
import json
import math
import random
import re
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path

BASE_MODEL = "BAAI/bge-small-en-v1.5"
FEED = "https://hrushh22.github.io/OfferLane/data/"
SHARDS = ["h1", "h24", "h48", "d7", "d30", "early"]
# The model card's instruction for the short side of a search.
QUERY = "Represent this sentence for searching relevant passages: "


# %% Feed
def load_jobs() -> list[dict]:
    jobs = {}
    for name in SHARDS:
        with urllib.request.urlopen(f"{FEED}{name}.json.gz", timeout=60) as res:
            data = res.read()
        if data[:2] == b"\x1f\x8b":
            data = gzip.decompress(data)
        jobs.update({job["id"]: job for job in json.loads(data)})
    return list(jobs.values())


def query_text(job: dict) -> str:
    return f"{job['title']}. Skills: {', '.join(job['skills'])}"


def job_text(job: dict) -> str:
    return f"{job['title']}. {', '.join(job['skills'])}. {job.get('snippet', '')}"


# %% Pairs
LEVEL_WORDS = re.compile(r"\b(senior|sr|staff|principal|junior|jr|lead|intern|internship|manager|director|new grad|i{1,3}|iv)\b")


def role(title: str) -> str:
    """The title without its level words, so that the same role at another level groups together."""
    return " ".join(re.sub(r"[^a-z0-9+# ]", " ", LEVEL_WORDS.sub(" ", title.lower())).split())


def mine_pairs(jobs: list[dict], skip: set[str], seed: int = 0) -> list[dict]:
    """(anchor: title and skills, positive: its own snippet, negative: same role at a different level).

    Rated jobs are left out so that the evaluation is on jobs the model never saw.
    """
    rng = random.Random(seed)
    usable = [j for j in jobs if j["id"] not in skip and j["skills"] and len(j.get("snippet", "")) > 80]
    roles = defaultdict(list)
    for job in usable:
        roles[role(job["title"])].append(job)
    rows = []
    for group in roles.values():
        for job in group:
            others = [o for o in group if o["seniority"] != job["seniority"]]
            if others:
                rows.append({"anchor": QUERY + query_text(job), "positive": job_text(job), "negative": job_text(rng.choice(others))})
    rng.shuffle(rows)
    return rows


# %% Train
def train(rows: list[dict], out: Path, epochs: int, batch: int):
    from datasets import Dataset
    from sentence_transformers import SentenceTransformer, SentenceTransformerTrainer, SentenceTransformerTrainingArguments
    from sentence_transformers.losses import MultipleNegativesRankingLoss

    model = SentenceTransformer(BASE_MODEL)
    model.max_seq_length = 256
    args = SentenceTransformerTrainingArguments(
        output_dir=str(out / "checkpoints"),
        num_train_epochs=epochs,
        per_device_train_batch_size=batch,
        learning_rate=2e-5,
        warmup_ratio=0.1,
        save_strategy="no",
        report_to="none",
        seed=0,
    )
    # In-batch contrastive loss; the third column is added to each row's negatives.
    SentenceTransformerTrainer(model=model, args=args, train_dataset=Dataset.from_list(rows), loss=MultipleNegativesRankingLoss(model)).train()
    model.save(str(out / "model"))
    return model


# %% Metrics
def tokens(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+(?:[+#]+)?", text.lower())


def bm25(docs: list[list[str]], query: str) -> list[float]:
    """The same scoring as the app's lib/search/bm25.ts."""
    average = sum(map(len, docs)) / (len(docs) or 1)
    counts = [Counter(d) for d in docs]
    scores = [0.0] * len(docs)
    for term in dict.fromkeys(tokens(query)):
        containing = sum(term in c for c in counts)
        idf = math.log(1 + (len(docs) - containing + 0.5) / (containing + 0.5))
        for i, c in enumerate(counts):
            n = c[term]
            if n:
                scores[i] += idf * n * 2.2 / (n + 1.2 * (0.25 + 0.75 * len(docs[i]) / average))
    return scores


def ndcg(order: list[bool], k: int = 10) -> float:
    gain = lambda found: sum(good / math.log2(i + 2) for i, good in enumerate(found[:k]))
    return gain(order) / gain(sorted(order, reverse=True))


def mrr(order: list[bool]) -> float:
    return 1 / (order.index(True) + 1)


def evaluate(ratings: list[dict], resumes: dict[str, str], jobs: dict[str, dict], models: dict) -> dict:
    """Averages over lanes with at least 5 answers of both kinds, as the app does. Ties keep job id order."""
    lanes = defaultdict(list)
    for label in sorted(ratings, key=lambda r: r["jobId"]):
        lanes[label["laneId"]].append(label)
    found = defaultdict(list)
    answers = closed = 0
    for lane, labels in lanes.items():
        goods = [bool(x["good"]) for x in labels]
        if lane not in resumes or len(labels) < 5 or all(goods) or not any(goods):
            continue
        answers += len(labels)
        closed += sum(x["jobId"] not in jobs for x in labels)
        # A job that has closed since you rated it is judged on the title and company kept with the answer.
        texts = [job_text(jobs[x["jobId"]]) if x["jobId"] in jobs else f"{x['title']}. {x['company']}" for x in labels]
        scores = {"bm25": bm25([tokens(t) for t in texts], resumes[lane])}
        for name, model in models.items():
            vectors = model.encode(texts, normalize_embeddings=True)
            scores[name] = vectors @ model.encode(QUERY + resumes[lane], normalize_embeddings=True)
        for name, values in scores.items():
            order = [goods[i] for i in sorted(range(len(goods)), key=lambda i: -values[i])]
            found[name].append((ndcg(order), mrr(order)))
    if not found:
        raise SystemExit("No lane has 5 or more answers of both kinds and a resume text.")
    return {
        "answers": answers,
        "closed_jobs": closed,
        "methods": {name: {"ndcg@10": sum(v[0] for v in rows) / len(rows), "mrr": sum(v[1] for v in rows) / len(rows)} for name, rows in found.items()},
    }


# %% Export
def export_onnx(out: Path) -> Path:
    """int8 ONNX with input_ids, attention_mask and token_type_ids in, last_hidden_state out."""
    from onnxruntime.quantization import QuantType, quantize_dynamic
    from optimum.onnxruntime import ORTModelForFeatureExtraction

    folder = out / "onnx"
    ORTModelForFeatureExtraction.from_pretrained(str(out / "model"), export=True).save_pretrained(folder)
    target = folder / "model_quantized.onnx"
    quantize_dynamic(folder / "model.onnx", target, weight_type=QuantType.QInt8)
    return target


# %% Run
def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--ratings", type=Path, help="answers exported from the app; without it, training only")
    parser.add_argument("--resumes", type=Path, help="JSON mapping laneId to a resume text file")
    parser.add_argument("--out", type=Path, default=Path("matcher-out"))
    parser.add_argument("--epochs", type=int, default=2)
    parser.add_argument("--batch", type=int, default=64)
    args, _ = parser.parse_known_args()  # notebooks add their own arguments
    if bool(args.ratings) != bool(args.resumes):
        parser.error("--ratings and --resumes go together")

    ratings = json.loads(args.ratings.read_text()) if args.ratings else []
    jobs = load_jobs()
    rows = mine_pairs(jobs, {r["jobId"] for r in ratings})
    if len(rows) < args.batch:
        raise SystemExit(f"Only {len(rows)} training pairs; the feed may be incomplete.")
    print(f"{len(jobs)} jobs, {len(rows)} training pairs")

    args.out.mkdir(parents=True, exist_ok=True)
    tuned = train(rows, args.out, args.epochs, args.batch)
    if ratings:
        from sentence_transformers import SentenceTransformer

        resumes = {lane: (args.resumes.parent / path).read_text() for lane, path in json.loads(args.resumes.read_text()).items()}
        models = {"base": SentenceTransformer(BASE_MODEL), "fine-tuned": tuned}
        report = evaluate(ratings, resumes, {j["id"]: j for j in jobs}, models)
        (args.out / "report.json").write_text(json.dumps(report, indent=2))
        print(json.dumps(report, indent=2))
    # The ratings are measured on the full-precision models, not on the int8 file.
    print(f"Exported {export_onnx(args.out)}")


if __name__ == "__main__":
    main()
