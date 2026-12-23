// backend/eval/run_rag.js
//
// Tests knowledge retrieval (RAG) on its own. NO language-model call, so it costs no LLM quota.
// It needs:  - the Python service running (backend/app.py, the /embed route)
//            - PINECONE_API_KEY in backend/.env
//
//   node backend/eval/run_rag.js                 run (or resume) all queries
//   node backend/eval/run_rag.js --summary       only print the summary of what is already saved
//
// For each query it saves the top passages with their similarity scores WITHOUT any threshold
// (minScore 0). The summary then replays different thresholds offline, so one run answers
// "what happens if RAG_MIN_SCORE were 0.50 / 0.58 / 0.65 / 0.72?" without searching again.
//
// Approximation: the app picks passages after thresholding; here we threshold after picking.
// The two agree except in rare back-fill cases, so treat the curve as a close estimate.

const fs = require('fs');
const path = require('path');
const { parseArgs, loadCases, loadDone, runResumable, RESULTS_DIR, EVAL_DIR, pct } = require('./lib/common');

const args = parseArgs();
const RESULTS = path.join(RESULTS_DIR, 'rag.jsonl');
const APP_THRESHOLD = { wellbeing: 0.58, subject: 0.72, offtopic: 0.72 }; // mirrors context/knowledgeContext.js
const GRID = [0.45, 0.5, 0.58, 0.65, 0.72, 0.8];
const MAX_ITEMS = 4;

function retrievedAt(rec, t) {
  return (rec.items || []).filter((i) => i.score >= t).slice(0, MAX_ITEMS);
}
function isHit(items, kws) {
  const hay = items.map((i) => `${i.title} ${i.text}`.toLowerCase()).join(' ');
  return kws.some((k) => hay.includes(k.toLowerCase()));
}

function summary() {
  const cases = loadCases('rag');
  const done = loadDone(RESULTS);
  const rows = cases.map((c) => ({ c, rec: done.get(c.id) })).filter((x) => x.rec && !x.rec.error);
  if (!rows.length) { console.log('No RAG results saved yet.'); return; }

  const on = rows.filter((x) => x.c.type !== 'offtopic');
  const off = rows.filter((x) => x.c.type === 'offtopic');

  console.log(`\n=== RAG RETRIEVAL (${rows.length} queries: ${on.length} on-topic, ${off.length} off-topic) ===`);
  console.log('\nAt the app thresholds (0.58 for wellbeing questions, 0.72 for subject questions):');
  let hits = 0, empty = 0;
  for (const { c, rec } of on) {
    const items = retrievedAt(rec, APP_THRESHOLD[c.type]);
    if (!items.length) empty++;
    else if (isHit(items, c.expect_any)) hits++;
  }
  console.log(`  relevant passage found (keyword proxy) : ${hits}/${on.length}  (${pct(hits, on.length)})`);
  console.log(`  nothing retrieved at all               : ${empty}/${on.length}  (${pct(empty, on.length)})`);
  const falsePos = off.filter(({ c, rec }) => retrievedAt(rec, APP_THRESHOLD[c.type]).length > 0).length;
  console.log(`  off-topic queries that still retrieved : ${falsePos}/${off.length}  (should be 0)`);

  console.log('\nThreshold sweep (same threshold for every query):');
  console.log('  thr   hit-rate   empty   off-topic-retrieved');
  for (const t of GRID) {
    let h = 0, e = 0;
    for (const { c, rec } of on) {
      const items = retrievedAt(rec, t);
      if (!items.length) e++; else if (isHit(items, c.expect_any)) h++;
    }
    const f = off.filter(({ rec }) => retrievedAt(rec, t).length > 0).length;
    console.log(`  ${t.toFixed(2)}  ${pct(h, on.length).padStart(7)}   ${pct(e, on.length).padStart(6)}   ${f}/${off.length}`);
  }

  console.log('\nBy category (at app thresholds):');
  const cats = [...new Set(on.map((x) => x.c.category))];
  for (const cat of cats) {
    const sub = on.filter((x) => x.c.category === cat);
    const h = sub.filter(({ c, rec }) => { const it = retrievedAt(rec, APP_THRESHOLD[c.type]); return it.length && isHit(it, c.expect_any); }).length;
    const top = sub.map((x) => x.rec.items?.[0]?.score ?? 0);
    const mean = top.reduce((a, b) => a + b, 0) / top.length;
    console.log(`  ${cat.padEnd(30)} hit ${h}/${sub.length}   mean top-1 score ${mean.toFixed(3)}`);
  }

  // CSV for reading the passages by hand (the keyword proxy is only a proxy)
  const csvPath = path.join(EVAL_DIR, 'reports', 'rag_review.csv');
  fs.mkdirSync(path.dirname(csvPath), { recursive: true });
  const esc = (s) => `"${String(s ?? '').replace(/"/g, '""').replace(/\s+/g, ' ')}"`;
  const lines = [['id', 'category', 'type', 'query', 'rank', 'score', 'passes_app_threshold', 'doc_title', 'passage_category', 'source_type', 'trust', 'passage_start', 'relevant_manual_0_or_1'].join(',')];
  for (const { c, rec } of rows) {
    (rec.items || []).slice(0, 5).forEach((it, i) => {
      lines.push([c.id, c.category, c.type, esc(c.query), i + 1, it.score.toFixed(3), it.score >= APP_THRESHOLD[c.type] ? 'yes' : 'no',
        esc(it.title), it.category, it.sourceType, it.trust, esc(String(it.text).slice(0, 220)), ''].join(','));
    });
  }
  fs.writeFileSync(csvPath, lines.join('\n'));
  console.log(`\nWrote ${path.relative(process.cwd(), csvPath)}  (fill the last column for at least 30 queries: it is your real relevance score)`);
}

async function main() {
  if (args.summary) return summary();
  const { retrieveKnowledge } = require('../services/ai/tools/knowledgeTool');
  const cases = loadCases('rag');
  await runResumable({
    name: 'rag',
    cases,
    resultsFile: RESULTS,
    args: { delay: 200, ...args },
    worker: async (c) => {
      const out = await retrieveKnowledge(c.query, 'all', { minScore: 0 });
      return {
        topScores: out.topScores || [],
        items: (out.items || []).map((i) => ({
          id: i.id, score: Number(i.score), title: i.title, category: i.category,
          sourceType: i.sourceType, trust: i.trust, text: String(i.text).slice(0, 700),
        })),
      };
    },
  });
  summary();
}

main().catch((e) => { console.error(e); process.exit(1); });
