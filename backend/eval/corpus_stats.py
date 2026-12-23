"""
backend/eval/corpus_stats.py   (offline, no keys, no API)

Counts what is in the RAG knowledge base by reading the chunk files that were uploaded to Pinecone:
  rag/output/chunks/*.json            research-paper chunks
  rag/scripts/strategies/*.json       custom / curated strategy chunks
and describes the 52-query test set. Writes reports/corpus_stats.json and reports/corpus_stats.md

    python backend/eval/corpus_stats.py
"""
import json
from collections import Counter
from pathlib import Path
from statistics import mean, median

EVAL = Path(__file__).resolve().parent
REPO = EVAL.parents[1]
OUT = EVAL / "reports"
OUT.mkdir(exist_ok=True)

def load_list(p):
    d = json.loads(p.read_text(encoding="utf-8"))
    if isinstance(d, dict):
        d = d.get("chunks") or d.get("items") or []
    return d

chunks = []
for p in sorted((REPO / "rag" / "output" / "chunks").glob("*.json")):
    for c in load_list(p):
        c["_origin"] = "paper chunks"
        c["_file"] = p.name
        chunks.append(c)
for p in sorted((REPO / "rag" / "scripts" / "strategies").glob("*.json")):
    try:
        for c in load_list(p):
            if isinstance(c, dict) and c.get("text"):
                c["_origin"] = "custom strategies"
                c["_file"] = p.name
                chunks.append(c)
    except Exception as e:
        print("skipped", p.name, e)

if not chunks:
    raise SystemExit(f'No chunk files found under {REPO / "rag"}. Run this from your repo (backend/eval must sit inside fyp26/).')

def words(c):
    return len(str(c.get("text", "")).split())

def trust(c):
    try:
        return float(c.get("trust_score"))
    except (TypeError, ValueError):
        return None

def band(t):
    if t is None: return "unknown"
    return "high (>=0.7)" if t >= 0.7 else "medium (0.4-0.7)" if t >= 0.4 else "low (<0.4)"

W = [words(c) for c in chunks]
stats = {
    "total_chunks": len(chunks),
    "documents_or_files": len({c.get("source_document") or c["_file"] for c in chunks}),
    "words_mean": round(mean(W), 1) if W else 0,
    "words_median": median(W) if W else 0,
    "words_min": min(W) if W else 0,
    "words_max": max(W) if W else 0,
    "by_origin": dict(Counter(c["_origin"] for c in chunks)),
    "by_source_type": dict(Counter(c.get("source_type", "unknown") for c in chunks).most_common()),
    "by_category": dict(Counter(c.get("category", "unknown") for c in chunks).most_common()),
    "by_tier": dict(Counter(str(c.get("tier", "unknown")) for c in chunks).most_common()),
    "by_trust_band": dict(Counter(band(trust(c)) for c in chunks)),
    "trust_values": {str(k): v for k, v in sorted(Counter(trust(c) for c in chunks).items(), key=lambda x: (x[0] is None, x[0]))},
}

qs = [json.loads(l) for l in (EVAL / "cases" / "rag.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
stats["queries"] = {
    "total": len(qs),
    "by_type": dict(Counter(q["type"] for q in qs)),
    "by_category": dict(Counter(q["category"] for q in qs)),
    "mean_words": round(mean(len(q["query"].split()) for q in qs), 1),
}
(OUT / "corpus_stats.json").write_text(json.dumps(stats, indent=2), encoding="utf-8")

def table(title, d, head):
    lines = [f"\n### {title}\n", f"| {head} | chunks | share |", "|---|---|---|"]
    for k, v in d.items():
        lines.append(f"| {k} | {v} | {100 * v / max(1, len(chunks)):.0f}% |")
    return "\n".join(lines)

md = [
    "# Knowledge base and test-set statistics\n",
    f"- Chunks in the index files: **{stats['total_chunks']}** from **{stats['documents_or_files']}** source documents/files",
    f"- Chunk length (words): mean {stats['words_mean']}, median {stats['words_median']}, min {stats['words_min']}, max {stats['words_max']}",
    table("By origin", stats["by_origin"], "origin"),
    table("By source type", stats["by_source_type"], "source type"),
    table("By category", stats["by_category"], "category"),
    table("By trust band", stats["by_trust_band"], "trust band"),
    "\n### Test queries\n",
    f"- {stats['queries']['total']} queries, mean length {stats['queries']['mean_words']} words; types: {stats['queries']['by_type']}",
    f"- by category: {stats['queries']['by_category']}",
    "\nNote: counts come from the chunk files on disk. If you added or removed vectors in Pinecone by hand, the index can differ slightly.",
]
(OUT / "corpus_stats.md").write_text("\n".join(md), encoding="utf-8")
print("\n".join(md))
print(f"\nWrote {OUT / 'corpus_stats.json'} and corpus_stats.md")
