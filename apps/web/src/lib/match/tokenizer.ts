/** BERT's WordPiece tokenizer, enough of it to feed bge-small the same ids that Python's `tokenizers` does. */
const punctuation = /([!-/:-@[-`{-~]|\p{P}|\p{Script=Han})/u;

export function wordPieces(vocabText: string) {
  const vocab = new Map(vocabText.split("\n").map((word, id) => [word.trimEnd(), id]));
  const id = (word: string) => vocab.get(word)!;

  function pieces(word: string): number[] {
    if (word.length > 100) return [id("[UNK]")];
    const out: number[] = [];
    for (let start = 0; start < word.length; ) {
      let end = word.length;
      let found: number | undefined;
      for (; end > start; end--) {
        found = vocab.get((start ? "##" : "") + word.slice(start, end));
        if (found !== undefined) break;
      }
      if (found === undefined) return [id("[UNK]")];
      out.push(found);
      start = end;
    }
    return out;
  }

  return (text: string, limit = 256): number[] => {
    const clean = text.normalize("NFD").replace(/\p{Mn}/gu, "").toLowerCase().replace(/(?![\t\n\r])\p{C}|\uFFFD/gu, "");
    const words = clean.split(/\s+/).flatMap((w) => w.split(punctuation)).filter(Boolean);
    return [id("[CLS]"), ...words.flatMap(pieces).slice(0, limit - 2), id("[SEP]")];
  };
}
