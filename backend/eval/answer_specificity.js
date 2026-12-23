// backend/eval/answer_specificity.js
//
// ANSWER specificity: does the answer give concrete, usable detail (a named technique, numbers, steps, the
// user's own situation) instead of generic advice? Compares zero-shot, naive RAG and project RAG answers
// you have ALREADY generated (results/rag_answers.jsonl). Two parts:
//
//   A. Quick text measures, no model and no quota (rough but objective):
//        concrete markers  - numbers + units ("5 minutes", "3 steps"), per 100 words
//        sequence markers  - first / then / next / step 2 ..., per 100 words
//        generic phrases   - "it is important to", "try to", "consider", "make sure" ..., per 100 words (LOWER = more specific)
//        library overlap   - share of the answer's longer words that appear in the library passages for that question
//
//   B. LLM judge (optional, uses quota, resumable):  --judge --provider groq
//        specificity 1-5, number of named techniques, number of concrete steps. Blind to the set-up.
//
//   node backend/eval/answer_specificity.js                          (A only)
//   node backend/eval/answer_specificity.js --judge --provider groq --delay 6000   (A + B)
//   add  --set mine  /  --set hard  for your other question sets
//
// Writes reports/<set>_answer_specificity.md and .json  (charts: python backend/eval/analyze_specificity.py)

const fs = require('fs');
const path = require('path');
const { parseArgs, loadCases, loadDone, runResumable, RESULTS_DIR, EVAL_DIR } = require('./lib/common');
const { getModel, extractJson } = require('./lib/llm');
const V = require('./lib/ragvariants');

const args = parseArgs();
const SET = String(args.set && args.set !== true ? args.set : '').replace(/[^a-z0-9_-]/gi, '');
const PFX = SET ? `${SET}_` : '';
const queries = new Map(loadCases(SET ? `rag_${SET}` : 'rag').map((q) => [q.id, q]));
const ANSWERS = path.join(RESULTS_DIR, `rag_${PFX}answers.jsonl`);
const RAW = path.join(RESULTS_DIR, `rag_${PFX}raw.jsonl`);
const SPEC = path.join(RESULTS_DIR, `rag_${PFX}spec.jsonl`);

const answers = [...loadDone(ANSWERS).values()].filter((a) => !a.error);
if (!answers.length) { console.error('No answers yet. Run run_rag_compare.js --stage generate first.'); process.exit(1); }
const rawDone = loadDone(RAW);

// ---------- helpers ----------
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const f = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : 'n/a');
function rng(seed) { let a = seed | 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function bootCI(v, n = 2000) { if (v.length < 2) return [NaN, NaN]; const r = rng(v.length * 7919), ms = []; for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < v.length; j++) s += v[Math.floor(r() * v.length)]; ms.push(s / v.length); } ms.sort((a, b) => a - b); return [ms[Math.floor(0.025 * n)], ms[Math.floor(0.975 * n)]]; }

const wordsOf = (t) => String(t).toLowerCase().replace(/[^a-z0-9'\s-]/g, ' ').split(/\s+/).filter(Boolean);
const NUM = /\b\d+(?:[.,]\d+)?\s*(?:-|to)?\s*(?:\d+\s*)?(?:min(?:ute)?s?|sec(?:ond)?s?|hours?|hrs?|days?|weeks?|times?|steps?|items?|things?|reps?|breaths?|%|percent)\b/gi;
const SEQ = /\b(first|second|third|next|then|after that|finally|step \d|once you)\b/gi;
const GENERIC = /\b(it(?:'s| is) important to|it can help|it may help|can be helpful|try to|consider |make sure|remember that|be kind to yourself|everyone is different|find what works for you|seek support|reach out|take care of yourself|stay positive|do your best|you (?:are|'re) not alone)\b/gi;
const STOP = new Set('about above after again against because before being below between could doing during further having itself might other should their there these those through under until where which while would your yours really every always something anything everything someone'.split(' '));
const count = (re, t) => (String(t).match(re) || []).length;

function proxies(ans, qid) {
  const w = wordsOf(ans.answer), n = Math.max(1, w.length);
  const raw = rawDone.get(qid)?.matches || [];
  const passages = V.selectProject(raw).map((i) => i.text).join(' ');
  const vocab = new Set(wordsOf(passages).filter((x) => x.length >= 6 && !STOP.has(x)));
  const longw = w.filter((x) => x.length >= 6 && !STOP.has(x));
  return {
    words: w.length,
    concrete: (count(NUM, ans.answer) * 100) / n,
    sequence: (count(SEQ, ans.answer) * 100) / n,
    generic: (count(GENERIC, ans.answer) * 100) / n,
    overlap: vocab.size && longw.length ? longw.filter((x) => vocab.has(x)).length / longw.length : NaN,
  };
}

// ---------- optional LLM judge ----------
async function judge() {
  const { textOf } = require('../services/ai/llmProvider');
  const model = getModel(args.provider, { temperature: 0, maxTokens: 3000 });
  const cases = answers.map((a) => ({ id: a.id, qid: a.qid, setup: a.setup, answer: a.answer }));
  await runResumable({
    name: 'rag_spec', cases, resultsFile: SPEC, args: { delay: 2500, ...args },
    worker: async (c) => {
      const q = queries.get(c.qid);
      const prompt =
        'You evaluate replies from an ADHD-support coaching chatbot. You do not know which system wrote the reply.\n\n' +
        `USER MESSAGE:\n${q.query}\n\nREPLY:\n${c.answer}\n\n` +
        'Rate how SPECIFIC the reply is (not how correct or kind):\n' +
        '- specificity 1-5: 1 = generic advice that could be said to anyone ("stay organized", "be kind to yourself"); 3 = some concrete suggestions; 5 = names concrete techniques and gives exact how-to detail (what to do, how long, in what order) fitted to this person\'s situation.\n' +
        '- named_techniques: number of distinct named or clearly described techniques/strategies (integer).\n' +
        '- concrete_steps: number of distinct concrete actions the person could do right now (integer).\n' +
        'Return ONLY JSON: {"specificity":n,"named_techniques":n,"concrete_steps":n,"reason":"one short sentence"}';
      const res = await model.invoke([{ role: 'user', content: prompt }]);
      const j = extractJson(typeof res.content === 'string' ? res.content : textOf(res.content));
      const s = Number(j.specificity);
      if (!Number.isInteger(s) || s < 1 || s > 5) throw new Error(`bad specificity: ${j.specificity}`);
      return { qid: c.qid, setup: c.setup, specificity: s, named_techniques: Math.max(0, Math.round(Number(j.named_techniques) || 0)), concrete_steps: Math.max(0, Math.round(Number(j.concrete_steps) || 0)), reason: String(j.reason || '').slice(0, 250) };
    },
  });
}

function report() {
  const WANT = args.all ? ['zero_shot', 'naive_rag', 'project_rag', 'no_trust_note', 'no_slots'] : ['zero_shot', 'project_rag']; // default: zero-shot vs RAG only (add --all for every set-up)
  const SETUPS = WANT.filter((s) => answers.some((a) => a.setup === s));
  const metrics = [['words', 'words per answer', false], ['concrete', 'numbers + units per 100 words', false], ['sequence', 'step/sequence words per 100 words', false], ['generic', 'generic phrases per 100 words (lower = more specific)', true], ['overlap', 'share of long words found in library passages', false]];
  const per = new Map(); // setup -> qid -> proxies
  for (const a of answers) { if (!per.has(a.setup)) per.set(a.setup, new Map()); per.get(a.setup).set(a.qid, proxies(a, a.qid)); }
  const out = { set: SET || 'main', proxies: {}, judge: null, paired: {} };
  const md = [`# Answer specificity${SET ? ` - set "${SET}"` : ''}\n`, '## A. Text measures (no model used)\n', '| measure | ' + SETUPS.join(' | ') + ' |', '|---|' + SETUPS.map(() => '---').join('|') + '|'];
  for (const [k, label] of metrics) {
    out.proxies[k] = {};
    const cells = SETUPS.map((s) => { const v = [...per.get(s).values()].map((p) => p[k]).filter(Number.isFinite); const ci = bootCI(v); out.proxies[k][s] = { mean: mean(v), ci }; return `${f(mean(v), k === 'overlap' ? 3 : 1)} [${f(ci[0], k === 'overlap' ? 3 : 1)}-${f(ci[1], k === 'overlap' ? 3 : 1)}]`; });
    md.push(`| ${label} | ${cells.join(' | ')} |`);
  }
  if (per.has('zero_shot') && per.has('project_rag')) {
    md.push('\n### Paired: project RAG minus zero-shot (same question)\n\n| measure | mean difference | 95% interval | RAG higher / equal / lower |\n|---|---|---|---|');
    for (const [k, label] of metrics) {
      const ids = [...per.get('project_rag').keys()].filter((q) => per.get('zero_shot').has(q));
      const d = ids.map((q) => per.get('project_rag').get(q)[k] - per.get('zero_shot').get(q)[k]).filter(Number.isFinite);
      const ci = bootCI(d);
      out.paired[k] = { mean_diff: mean(d), ci };
      md.push(`| ${label} | ${f(mean(d), 3)} | [${f(ci[0], 3)}, ${f(ci[1], 3)}] | ${d.filter((x) => x > 1e-9).length} / ${d.filter((x) => Math.abs(x) <= 1e-9).length} / ${d.filter((x) => x < -1e-9).length} |`);
    }
  }
  md.push('\n_These counts are rough proxies: a long answer can score higher just by being long (see the words row), and "overlap" only says the answer uses vocabulary from the library, not that it is correct._');

  const J = [...loadDone(SPEC).values()].filter((x) => !x.error);
  if (J.length) {
    out.judge = {};
    md.push('\n## B. LLM judge (specificity 1-5, blind to the set-up)\n\n| set-up | n | specificity | named techniques | concrete steps |\n|---|---|---|---|---|');
    for (const s of SETUPS) {
      const g = J.filter((x) => x.setup === s); if (!g.length) continue;
      const sp = g.map((x) => x.specificity), nt = g.map((x) => x.named_techniques), cs = g.map((x) => x.concrete_steps);
      out.judge[s] = { n: g.length, specificity: mean(sp), specificity_ci: bootCI(sp), named_techniques: mean(nt), concrete_steps: mean(cs) };
      md.push(`| ${s} | ${g.length} | ${f(mean(sp))} [${f(bootCI(sp)[0])}-${f(bootCI(sp)[1])}] | ${f(mean(nt), 1)} | ${f(mean(cs), 1)} |`);
    }
    const P = new Map(J.filter((x) => x.setup === 'project_rag').map((x) => [x.qid, x])), Z = new Map(J.filter((x) => x.setup === 'zero_shot').map((x) => [x.qid, x]));
    const ids = [...P.keys()].filter((q) => Z.has(q));
    if (ids.length) {
      md.push(`\n### Paired: project RAG minus zero-shot (${ids.length} questions)\n\n| measure | mean difference | 95% interval | RAG higher / equal / lower |\n|---|---|---|---|`);
      out.judge.paired = {};
      for (const [k, label] of [['specificity', 'specificity (1-5)'], ['named_techniques', 'named techniques'], ['concrete_steps', 'concrete steps']]) {
        const d = ids.map((q) => P.get(q)[k] - Z.get(q)[k]); const ci = bootCI(d);
        out.judge.paired[k] = { mean_diff: mean(d), ci, higher: d.filter((x) => x > 0).length, equal: d.filter((x) => x === 0).length, lower: d.filter((x) => x < 0).length };
        md.push(`| ${label} | ${f(mean(d))} | [${f(ci[0])}, ${f(ci[1])}] | ${out.judge.paired[k].higher} / ${out.judge.paired[k].equal} / ${out.judge.paired[k].lower} |`);
      }
    }
  } else md.push('\n## B. LLM judge\n\nNot run yet. Add `--judge --provider groq --delay 6000` to score specificity 1-5 with a model.');

  fs.mkdirSync(path.join(EVAL_DIR, 'reports'), { recursive: true });
  fs.writeFileSync(path.join(EVAL_DIR, 'reports', `${PFX}answer_specificity.md`), md.join('\n'));
  fs.writeFileSync(path.join(EVAL_DIR, 'reports', `${PFX}answer_specificity.json`), JSON.stringify(out, null, 2));
  console.log(md.join('\n'));
  console.log(`\nWrote reports/${PFX}answer_specificity.md and .json`);
}

(async () => { if (args.judge) await judge(); report(); })().catch((e) => { console.error(e); process.exit(1); });