// backend/eval/rag_usage.js   (offline, free - uses searches you already saved)
//
// Which parts of the knowledge base ever reach the model? For every question set you have run through
// "--stage retrieve", it counts how often each source type / category / chunk was
//   - in the top-15 search results, and
//   - actually SELECTED for the prompt (threshold 0.58 + slots, same as the app).
// Chunks that are never selected are "dead weight" for the questions you tested.
//
//   node backend/eval/rag_usage.js            with the fixed custom-chunk rule (manas_/coping_/therapy_ ids)
//   node backend/eval/rag_usage.js --legacy   how the app behaved BEFORE the fix
// -> prints the tables and writes reports/rag_usage.md

const fs = require('fs');
const path = require('path');
const { RESULTS_DIR, EVAL_DIR, readJsonl } = require('./lib/common');
const V = require('./lib/ragvariants');

const files = fs.readdirSync(RESULTS_DIR).filter((f) => /^rag_(.+_)?raw\.jsonl$/.test(f));
if (!files.length) { console.error('No saved searches. Run run_rag_compare.js --stage retrieve first.'); process.exit(1); }

const seen = new Map();   // chunk id -> { type, category, title, trust, top15, selected }
let queries = 0, withAnySelection = 0, withCustomSelected = 0;
const CUSTOM = new Set(['curated_strategy', 'psychology_lens', 'motivation', 'clinical_framework']);
for (const f of files) {
  for (const r of readJsonl(path.join(RESULTS_DIR, f))) {
    if (r.error || !r.matches) continue;
    queries++;
    const sel = V.selectProject(r.matches, V.THRESHOLD, { legacy: process.argv.includes('--legacy') });
    const selIds = new Set(sel.map((i) => i.id));
    if (sel.length) withAnySelection++;
    if (sel.some((i) => V.isCustom({ id: i.id, metadata: { source_type: i.sourceType } }, process.argv.includes('--legacy')))) withCustomSelected++;
    for (const m of r.matches) {
      const md = m.metadata || {};
      const e = seen.get(m.id) || { type: md.source_type || 'MISSING', category: md.category || 'unknown', title: md.document_title || '', trust: md.trust_score, top15: 0, selected: 0 };
      e.top15++; if (selIds.has(m.id)) e.selected++;
      seen.set(m.id, e);
    }
  }
}

const group = (key) => {
  const g = {};
  for (const e of seen.values()) { const k = e[key]; g[k] = g[k] || { chunks: 0, top15: 0, selected: 0, everSelected: 0 }; g[k].chunks++; g[k].top15 += e.top15; g[k].selected += e.selected; if (e.selected) g[k].everSelected++; }
  return g;
};
let corpus = {};
try { corpus = JSON.parse(fs.readFileSync(path.join(EVAL_DIR, 'reports', 'corpus_stats.json'), 'utf8')).by_source_type || {}; } catch (_) {}
const totalSel = [...seen.values()].reduce((a, e) => a + e.selected, 0);

const md = [`# Knowledge-base usage (${queries} saved searches from ${files.join(', ')})\n`];
md.push(`- Questions where at least one passage was selected: ${withAnySelection}/${queries}`);
md.push(`- Questions where a curated strategy / motivation / psychology-lens passage was selected: ${withCustomSelected}/${queries}\n`);
const table = (title, key) => {
  md.push(`\n## By ${title}\n\n| ${title} | chunks seen in top-15 | in corpus${key === 'type' ? ' (all)' : ''} | times in top-15 | times SELECTED | share of selections |\n|---|---|---|---|---|---|`);
  const g = group(key);
  for (const [k, v] of Object.entries(g).sort((a, b) => b[1].selected - a[1].selected)) {
    md.push(`| ${k} | ${v.chunks} (${v.everSelected} ever selected) | ${key === 'type' ? (corpus[k] ?? '?') : '-'} | ${v.top15} | ${v.selected} | ${totalSel ? ((100 * v.selected) / totalSel).toFixed(0) : 0}% |`);
  }
};
table('source type', 'type'); table('category', 'category');
const never = [...seen.values()].filter((e) => !e.selected).length;
md.push(`\n## Chunk coverage\n\n- Distinct chunks that appeared in any top-15: ${seen.size}`);
md.push(`- Of those, never selected for a prompt: ${never} (${((100 * never) / seen.size).toFixed(0)}%)`);
const mot = [...seen.entries()].filter(([, e]) => ['motivation', 'psychology_lens'].includes(e.type) || e.category === 'motivation');
md.push(`\n## Motivation / psychology-lens chunks\n`);
if (!mot.length) md.push('None of them appeared in ANY top-15 search. For these questions they are never found.');
else { md.push('| chunk | title | in top-15 | selected |\n|---|---|---|---|'); for (const [id, e] of mot.sort((a, b) => b[1].selected - a[1].selected)) md.push(`| ${id} | ${e.title} | ${e.top15} | ${e.selected} |`); }
md.push('\nNote: only chunks that appeared in at least one top-15 are listed; corpus_stats.md shows how many exist in total.');
const out = path.join(EVAL_DIR, 'reports', 'rag_usage.md');
fs.writeFileSync(out, md.join('\n'));
console.log(md.join('\n')); console.log(`\nWrote ${path.relative(process.cwd(), out)}`);
