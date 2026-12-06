# Third-party software, models, assets and data

Everything used here must have an open licence that allows redistribution and commercial use.
`scripts/check_licences.py` checks every installed npm and Python package in CI; this file lists what is used directly,
and any model, voice, avatar, font or dataset.

| Item | Used for | Licence |
|---|---|---|
| React, React DOM | Web app | MIT |
| Vite, @vitejs/plugin-react | Web build | MIT |
| TypeScript | Type checking | Apache-2.0 |
| Tailwind CSS, @tailwindcss/vite | Styling | MIT |
| clsx, tailwind-merge | Class names | MIT |
| Zod | Runtime validation | MIT |
| Dexie, dexie-react-hooks | Browser storage | Apache-2.0 |
| pdf.js (pdfjs-dist) | Reading PDFs | Apache-2.0 |
| Mammoth | Reading Word files | BSD-2-Clause |
| JSZip (used under MIT) | Reading the LinkedIn export | MIT or GPL-3.0 |
| fake-indexeddb | Tests | Apache-2.0 |
| docx, pdf-lib | Writing tailored Word and PDF resumes; synthetic resumes for evaluation | MIT |
| json-schema-to-zod | Code generation | ISC |
| datamodel-code-generator | Code generation | MIT |
| FastAPI, Pydantic | API | MIT |
| Uvicorn, HTTPX | API server and tests | BSD-3-Clause |
| Vitest, Testing Library, jsdom, ESLint | Tests and linting | MIT |
| pytest, Ruff | Tests and linting | MIT |
| uv (build image) | Python packaging | MIT or Apache-2.0 |
| HTTPX | Crawler requests | BSD-3-Clause |
| Apache Arrow (pyarrow) | History log | Apache-2.0 |
| ONNX Runtime (onnxruntime, onnxruntime-web) | Running the embedding model | MIT |
| Hugging Face tokenizers | Tokenizing in the crawler | Apache-2.0 |
| NumPy | Crawler vectors | BSD-3-Clause |

The UI components in `apps/web/src/components/ui` follow the conventions of shadcn/ui (MIT).

Job listings come from each company's public job-board API (Greenhouse, Lever, Ashby, SmartRecruiters, Workable,
Recruitee). The feed keeps facts about each opening and a short extract, and links to the original posting.

| Model | Used for | Licence |
|---|---|---|
| [bge-small-en-v1.5](https://huggingface.co/BAAI/bge-small-en-v1.5), as the int8 ONNX file from [Xenova's conversion](https://huggingface.co/Xenova/bge-small-en-v1.5) | Meaning match | MIT |

The model is not stored in this repository: the crawler and your browser download it from Hugging Face. No voices,
avatars or fonts are included yet.
