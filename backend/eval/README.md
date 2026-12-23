# Evaluation harness (backend/eval)

Measures the agent with real numbers and graphs. Nothing here trains a model.
Every runner **saves after each case** and **resumes** if you run it again, so an ended API quota never costs you progress.

## Folder map

| Path | What it is |
|---|---|
| `cases/*.jsonl` | The test messages. Plain text, one JSON object per line. Edit freely. |
| `run_offline.js` | Crisis filter, lane router, output guard. No keys, instant. |
| `run_rag.js` | Knowledge retrieval (Pinecone). No LLM quota used. |
| `run_planner.js` | Task breakdown (`planTask`). Needs an LLM key. |
| `run_agent.js` | The live agent: tool selection, replies, latency. Needs keys + a test user. |
| `cleanup_test_user.js` | Deletes what the live test created for the test user. |
| `analyze.py` | Builds figures + `reports/summary.md` from everything saved. |
| `results/` | Progress files (`*.jsonl`). Safe to commit. Delete a file to rerun that experiment from zero. |
| `reports/` | Figures (`fig_*.png`), `summary.md`, and CSVs you fill in by hand. |

## One-time setup

1. Dependencies: from the repo root run `npm install` (dotenv, langchain, etc. are already in package.json). For the charts: `pip install pandas matplotlib numpy`.
2. `backend/.env` must contain: the LLM keys (`GROQ_API_KEY`, `GOOGLE_API_KEY`), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `PINECONE_API_KEY`, `PYTHON_SERVICE_URL`.
3. Create a **dedicated test user**: Supabase Studio -> Authentication -> Users -> Add user. Copy its UUID into `backend/.env` as `EVAL_USER_ID=...`.
   The live test really creates and deletes tasks/habits for that user. Never use a real user.
4. For RAG and the live agent, start the Python service (`backend/app.py`) so `/embed` works.

All commands are run from the **repo root** (the folder containing `backend/`).

## Order to run

### 1. Offline checks (free, 1 second)
```
node backend/eval/run_offline.js
```

### 2. RAG retrieval (no LLM quota)
```
node backend/eval/run_rag.js
```
Then open `backend/eval/reports/rag_review.csv`, fill the last column (`relevant_manual_0_or_1`) for at least 30 queries. The keyword score is only a proxy; your own reading is the real relevance score.
To compare thresholds just read the "Threshold sweep" it prints: one run covers every threshold.

### 3. Task breakdown (LLM)
```
node backend/eval/run_planner.js --provider gemini --limit 12
node backend/eval/run_planner.js --provider gemini          (next day: continues)
node backend/eval/run_planner.js --provider groq --limit 8   (small run for latency comparison)
```
Then rate each plan 1-5 in `reports/planner_review_<label>.csv`.

### 4. Live agent (LLM + Supabase + Pinecone)
```
node backend/eval/run_agent.js --provider gemini --limit 15
node backend/eval/run_agent.js --provider gemini             (continues)
node backend/eval/run_agent.js --provider groq --limit 10    (latency, keep it small)
node backend/eval/cleanup_test_user.js --yes                 (when finished)
```
Read the trap replies (`group = trap`) in `reports/agent_review_<label>.csv` and fill `reply_ok_manual_0_or_1`.

### 5. Figures and summary
```
python backend/eval/analyze.py
```

## Handy flags (all runners)

| Flag | Meaning |
|---|---|
| `--limit N` | Run at most N new cases this time, then stop. Use it to spend quota in slices. |
| `--delay MS` | Pause between cases (default 2500 for LLM runs). Raise it if you hit per-minute limits. |
| `--retry-errors` | Re-run cases that failed with a non-quota error. |
| `--only rg0` | Run only case ids starting with this text. |
| `--provider groq|gemini` | Forces the provider for this run. Each provider gets its own results file. |
| `--label name` | Name for the results file (defaults to the provider). |
| `--summary` | Print the summary of saved results, no API calls. |
| `--rescore` | (agent) Re-grade saved runs after editing `cases/agent.jsonl`. No API calls. |

## What happens when the quota ends

- A per-minute limit: the runner waits 65 s and retries (twice), then stops.
- A daily limit (message contains "per day"/TPD): it stops immediately.
- In both cases the unfinished case is **not saved**, everything before it is. Run the same command later.
- To switch provider mid-way, just run with the other `--provider`; its results file is separate.

## Reading the results honestly (for the report)

- The test messages were written by hand for this project, not sampled from real users. State that.
- Offline guard set includes deliberately evasive wording to probe the keyword rules, so its "let through" rate is a stress test, not a base rate of real model output.
- RAG hit-rate uses a keyword proxy until you fill the manual relevance column; report the manual number.
- Tool-selection accuracy depends on the provider and varies between runs; say which provider and the date.
