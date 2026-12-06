"""Job embeddings, computed once here so that visitors' browsers only need to embed their own lanes."""

from pathlib import Path

import httpx
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

# bge-small-en-v1.5 (BAAI, MIT) as an int8 ONNX file. The web app loads the same revision.
MODEL = "bge-small-en-v1.5-int8"
REVISION = "ea104dacec62c0de699686887e3f920caeb4f3e3"
BASE = f"https://huggingface.co/Xenova/bge-small-en-v1.5/resolve/{REVISION}"
DIM = 384
# Unit vectors of this size rarely have a component above 0.3, so this scale uses most of the int8 range.
SCALE = 400


def job_text(job: dict) -> str:
    """Title and skills only: the opening lines of many ads are the same company introduction."""
    return f"{job['title']}. Skills: {', '.join(job['skills'])}" if job["skills"] else job["title"]


def quantise(vectors: np.ndarray) -> bytes:
    unit = vectors / np.linalg.norm(vectors, axis=1, keepdims=True)
    return np.clip(np.round(unit * SCALE), -127, 127).astype(np.int8).tobytes()


def download(client: httpx.Client, name: str, folder: Path) -> Path:
    target = folder / REVISION[:12] / Path(name).name
    if not target.exists():
        res = client.get(f"{BASE}/{name}")
        res.raise_for_status()
        target.parent.mkdir(parents=True, exist_ok=True)
        part = target.with_suffix(".part")
        part.write_bytes(res.content)
        part.replace(target)
    return target


class Embedder:
    def __init__(self, client: httpx.Client, folder: Path):
        self.tokenizer = Tokenizer.from_file(str(download(client, "tokenizer.json", folder)))
        self.tokenizer.enable_truncation(128)
        self.tokenizer.enable_padding()
        model = download(client, "onnx/model_quantized.onnx", folder)
        self.session = ort.InferenceSession(str(model), providers=["CPUExecutionProvider"])
        self.cache: dict[str, bytes] = {}

    def __call__(self, jobs: list[dict]) -> bytes:
        """One int8 vector per job, in order."""
        texts = [job_text(job) for job in jobs]
        # One at a time: padding would change the int8 model's answers depending on the neighbours in a batch.
        for text in texts:
            if text not in self.cache:
                encoded = self.tokenizer.encode(text)
                ids = np.array([encoded.ids], dtype=np.int64)
                feed = {"input_ids": ids, "attention_mask": np.ones_like(ids), "token_type_ids": np.zeros_like(ids)}
                hidden = self.session.run(["last_hidden_state"], feed)[0]
                self.cache[text] = quantise(hidden[:, 0])
        return b"".join(self.cache[text] for text in texts)
