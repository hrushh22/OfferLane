# Matcher fine-tuning

**This has not been trained or run yet.** The script has only been checked to compile. There are no results, no model file, and the app still uses the stock bge-small-en-v1.5.

`train_matcher.py` mines pairs from the public feed (title and skills against the ad's snippet, with the same role at a different level as a hard negative), fine-tunes `BAAI/bge-small-en-v1.5` with a contrastive loss, compares BM25, the base model and the fine-tuned one (NDCG@10 and MRR) on your own ratings, and exports int8 ONNX.

## Run on Kaggle (free GPU)

1. New notebook, turn on a GPU and Internet.
2. `pip install sentence-transformers datasets accelerate "optimum[onnxruntime]"`
3. Add your exported answers, your resume text files and a `resumes.json` such as `{"<laneId>": "resume.txt"}` as a private dataset. Lane ids are in the answers file.
4. `python train_matcher.py --ratings offerlane-answers.json --resumes resumes.json`

Output goes to `matcher-out/`: the model, `report.json` and `onnx/model_quantized.onnx`.

## Reading the results

- Few ratings mean the numbers move a lot; treat small differences as noise.
- Jobs closed since you rated them are judged on title and company only; the report counts them.
- The snippet pairs are a stand-in for resume-to-job matching, so a better score on pairs need not mean better ranking for you.
- The int8 file is not itself evaluated. Check it before swapping it into the app, and note that the crawler's job vectors must come from the same model.
