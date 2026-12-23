// backend/eval/rag_specificity.js   (offline, free - uses searches you already saved)
//
// Specificity of the retrieval gate: "when a question is NOT about ADHD support, does the system correctly retrieve NOTHING?"
//
//   positive  = an on-topic question (the library SHOULD supply passages)
//   negative  = an off-topic question (the library should supply NOTHING)
//   "retrieved" = at least one passage scores >= the threshold (that is exactly what the app does)
//
//   sensitivity = on-topic questions that got passages / all on-topic questions
//   specificity = off-topic questions that got nothing   / all off-topic questions
//
// Because the decision depends only on the best passage score, it also gives a ROC curve and AUC.
//
//   node backend/eval/rag_specificity.js
// Pools every saved search (rag_raw, rag_mine_raw, rag_hard_raw ...). Questions with type "offtopic" are the negatives.
// Writes reports/rag_specificity.md and rag_specificity.json   (then: python backend/eval/analyze_specificity.py)

const fs = require('fs');
const path = require('path');
const { RESULTS_DIR, EVAL_DIR, readJsonl, loadCases } = require('./lib/common');
const V = require('./lib/ragvariants');

const files = fs.readdirSync(RESULTS_DIR).filter((f) => /^rag_(.+_)?raw\.jsonl$/.test(f));
if (!files.length) { console.error('No saved searches. Run run_rag_compare.js --stage retrieve first.'); process.exit(1); }

const rows = []; // { id, set, positive, top }
for (const f of files) {
  const m = f.match(/^rag_(.+_)?raw\.jsonl$/);
  const set = m[1] ? m[1].slice(0, -1) : 'main';
  let cases;
  try { cases = new Map(loadCases(m[1] ? `rag_${set}` : 'rag').map((c) => [c.id, c])); } catch { continue; }
  for (const r of readJsonl(path.join(RESULTS_DIR, f))) {
    if (r.error || !r.matches || !cases.has(r.id)) continue;
    const top = Math.max(0, ...r.matches.map((x) => Number(x.score) || 0));
    rows.push({ id: r.id, set, positive: cases.get(r.id).type !== 'offtopic', top, query: cases.get(r.id).query });
  }
}
const P = rows.filter((r) => r.positive), N = rows.filter((r) => !r.positive);
if (!N.length) { console.error('No off-topic questions found. Specificity needs negatives (type "offtopic").'); process.exit(1); }

// Wilson 95% interval for a proportion
function wilson(k, n, z = 1.96) {
  if (!n) return [NaN, NaN];
  const p = k / n, d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d, h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}
const pc = (x) => (Number.isFinite(x) ? `${(x * 100).toFixed(0)}%` : 'n/a');

function atThreshold(t) {
  const TP = P.filter((r) => r.top >= t).length, FN = P.length - TP;
  const FP = N.filter((r) => r.top >= t).length, TN = N.length - FP;
  const sens = TP / P.length, spec = TN / N.length;
  return {
    threshold: t, TP, FN, FP, TN, sensitivity: sens, specificity: spec,
    sens_ci: wilson(TP, P.length), spec_ci: wilson(TN, N.length),
    precision: TP + FP ? TP / (TP + FP) : NaN, balanced_accuracy: (sens + spec) / 2, youden_j: sens + spec - 1,
  };
}

const grid = [...new Set([0.4, 0.45, 0.5, 0.55, V.THRESHOLD, 0.6, 0.65, 0.7, 0.72, 0.75].map((x) => +x.toFixed(2)))].sort((a, b) => a - b);
const table = grid.map(atThreshold);

// ROC from the best-passage score: AUC = P(on-topic top score > off-topic top score), ties count half
let wins = 0;
for (const p of P) for (const n of N) wins += p.top > n.top ? 1 : p.top === n.top ? 0.5 : 0;
const auc = wins / (P.length * N.length);
const cuts = [...new Set(rows.map((r) => r.top))].sort((a, b) => b - a);
const roc = [{ fpr: 0, tpr: 0 }, ...cuts.map((t) => ({ fpr: N.filter((r) => r.top >= t).length / N.length, tpr: P.filter((r) => r.top >= t).length / P.length })), { fpr: 1, tpr: 1 }];

const stats = (a) => { const s = a.map((r) => r.top).sort((x, y) => x - y); return { min: s[0], median: s[s.length >> 1], max: s[s.length - 1] }; };
const used = table.find((r) => r.threshold === V.THRESHOLD);
const md = [`# Retrieval gate: sensitivity and specificity (${P.length} on-topic, ${N.length} off-topic questions; sets: ${[...new Set(rows.map((r) => r.set))].join(', ')})\n`];
md.push(`At the threshold you use (${V.THRESHOLD}): **specificity ${pc(used.specificity)}** (${used.TN}/${N.length} off-topic questions correctly got nothing, 95% interval ${pc(used.spec_ci[0])}-${pc(used.spec_ci[1])}) and **sensitivity ${pc(used.sensitivity)}** (${used.TP}/${P.length} on-topic questions got passages, interval ${pc(used.sens_ci[0])}-${pc(used.sens_ci[1])}). AUC from the best-passage score: ${auc.toFixed(3)}.\n`);
md.push('| threshold | sensitivity | specificity | precision | balanced accuracy | TP | FN | FP | TN |\n|---|---|---|---|---|---|---|---|---|');
for (const r of table) md.push(`| ${r.threshold}${r.threshold === V.THRESHOLD ? ' (used)' : ''} | ${pc(r.sensitivity)} [${pc(r.sens_ci[0])}-${pc(r.sens_ci[1])}] | ${pc(r.specificity)} [${pc(r.spec_ci[0])}-${pc(r.spec_ci[1])}] | ${pc(r.precision)} | ${pc(r.balanced_accuracy)} | ${r.TP} | ${r.FN} | ${r.FP} | ${r.TN} |`);
const ts = stats(P), ns = stats(N);
md.push(`\nBest-passage score, on-topic: min ${ts.min.toFixed(2)}, median ${ts.median.toFixed(2)}, max ${ts.max.toFixed(2)}.  Off-topic: min ${ns.min.toFixed(2)}, median ${ns.median.toFixed(2)}, max ${ns.max.toFixed(2)}.`);
md.push('\n### Off-topic questions and their best score\n\n| question | best score | retrieved at ' + V.THRESHOLD + '? |\n|---|---|---|');
for (const r of [...N].sort((a, b) => b.top - a.top)) md.push(`| ${r.query} | ${r.top.toFixed(3)} | ${r.top >= V.THRESHOLD ? 'YES (false positive)' : 'no'} |`);
const lowOn = [...P].sort((a, b) => a.top - b.top).slice(0, 5);
md.push('\n### On-topic questions with the lowest best score (closest to being missed)\n\n| question | best score |\n|---|---|');
for (const r of lowOn) md.push(`| ${r.query} | ${r.top.toFixed(3)} |`);
md.push(`\n> **Read the intervals.** With ${N.length} off-topic questions, "${pc(used.specificity)} specificity" can only be claimed to be at least ${pc(used.spec_ci[0])} with 95% confidence.${N.length < 30 ? ' Add 20-30 more off-topic questions, including near-topic ones (other conditions, general medicine, general psychology), to make this number solid.' : ''}`);

fs.writeFileSync(path.join(EVAL_DIR, 'reports', 'rag_specificity.md'), md.join('\n'));
fs.writeFileSync(path.join(EVAL_DIR, 'reports', 'rag_specificity.json'), JSON.stringify({ threshold: V.THRESHOLD, n_pos: P.length, n_neg: N.length, auc, table, roc, used }, null, 2));
console.log(md.join('\n'));
console.log('\nWrote reports/rag_specificity.md and rag_specificity.json  (charts: python backend/eval/analyze_specificity.py)');
