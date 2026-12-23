// backend/eval/lib/ragvariants.js
//
// Pure functions (no network, no LLM) shared by run_rag_compare.js.
// They replay different retrieval set-ups from ONE saved raw search (top-15 Pinecone matches per query),
// so changing a setting never needs a new search.
//
// The selection logic of "project" mirrors services/ai/tools/knowledgeTool.js (retrieveKnowledge)
// and context/knowledgeContext.js (MAX_ITEMS = 4). If you change those files, change this too.

const fs = require('fs');
const path = require('path');

const THRESHOLD = 0.58;      // the ONE threshold used for every result in this comparison
const MAX_ITEMS = 4;
const PAPER_SLOTS = 3;
const CUSTOM_SLOTS = 2;
const CUSTOM_SOURCE_TYPES = new Set(['curated_strategy', 'psychology_lens', 'motivation', 'clinical_framework']);
const SWEEP = [0.45, 0.5, 0.58, 0.65];

const score = (m) => Number(m.score ?? 0);
const srcType = (m) => m.metadata?.source_type || m.sourceType || 'unknown';

// Your curated strategies were uploaded WITHOUT a source_type, so the app cannot tell them from papers by that field.
// Fixed rule: also treat chunks whose id starts with manas_ / coping_ / therapy_ as custom (these are all of your strategy files).
// legacy = true reproduces the OLD behaviour (custom slots never used) so you can measure before/after.
const CUSTOM_ID = /^(manas|coping|therapy)_/;
function isCustom(m, legacy = false) {
  if (CUSTOM_SOURCE_TYPES.has(srcType(m))) return true;
  return !legacy && CUSTOM_ID.test(String(m.id || ''));
}

// A passage as the prompt sees it
function toItem(m) {
  const md = m.metadata || {};
  return {
    id: m.id,
    score: score(m),
    title: md.document_title || 'Unknown Document',
    category: md.category || 'unknown',
    sourceType: md.source_type || 'unknown',
    trust: md.trust_score !== undefined && md.trust_score !== '' ? md.trust_score : 'Unknown',
    text: md.text || '',
  };
}

const bySimilarity = (raw) => [...raw].sort((a, b) => score(b) - score(a));

// naive RAG: just the 4 nearest passages, whatever their score
function selectNaive(raw) {
  return bySimilarity(raw).slice(0, MAX_ITEMS).map(toItem);
}

// threshold only: nearest passages above T, no paper/custom slot mix
function selectThreshold(raw, t = THRESHOLD) {
  return bySimilarity(raw).filter((m) => score(m) >= t).slice(0, MAX_ITEMS).map(toItem);
}

// the project's retrieval: threshold + paper/custom slots (copy of retrieveKnowledge)
function selectProject(raw, t = THRESHOLD, { legacy = false } = {}) {
  const relevant = bySimilarity(raw).filter((m) => score(m) >= t);
  if (!relevant.length) return [];
  const papers = relevant.filter((m) => !isCustom(m, legacy));
  const custom = relevant.filter((m) => isCustom(m, legacy));
  let selPapers = papers.slice(0, PAPER_SLOTS);
  let selCustom = custom.slice(0, CUSTOM_SLOTS);
  if (selPapers.length < PAPER_SLOTS) selCustom = custom.slice(0, CUSTOM_SLOTS + (PAPER_SLOTS - selPapers.length));
  if (selCustom.length < CUSTOM_SLOTS) selPapers = papers.slice(0, PAPER_SLOTS + (CUSTOM_SLOTS - selCustom.length));
  return [...selPapers, ...selCustom].sort((a, b) => score(b) - score(a)).slice(0, MAX_ITEMS).map(toItem);
}

const SELECTORS = {
  naive: (raw) => selectNaive(raw),
  threshold_only: (raw) => selectThreshold(raw),
  project: (raw) => selectProject(raw),
};

// ---------- relevance: your manual labels first, keyword proxy as a fallback ----------

const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const textKey = (qid, text) => `${qid}|${norm(text).slice(0, 80)}`;

function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.length > 1);
}

// reports/rag_review.csv  ->  Map("<query id>|<first 80 chars of passage>" -> 0|1)
function loadManualLabels(reviewCsvPath) {
  const map = new Map();
  if (!fs.existsSync(reviewCsvPath)) return map;
  const rows = parseCsv(fs.readFileSync(reviewCsvPath, 'utf8'));
  if (rows.length < 2) return map;
  const head = rows[0];
  const iId = head.indexOf('id'), iStart = head.indexOf('passage_start'), iRel = head.indexOf('relevant_manual_0_or_1');
  if (iId < 0 || iStart < 0 || iRel < 0) return map;
  for (const r of rows.slice(1)) {
    const v = String(r[iRel] ?? '').trim();
    if (v === '0' || v === '1') map.set(textKey(r[iId], r[iStart]), Number(v));
  }
  return map;
}

// returns { rel: true|false, source: 'manual'|'keyword' }
function judgeRelevance(c, item, manual) {
  if (c.gold_id) return { rel: item.id === c.gold_id, source: 'gold' }; // hard set: the exact chunk the question was written from
  const key = textKey(c.id, item.text);
  if (manual.has(key)) return { rel: manual.get(key) === 1, source: 'manual' };
  const hay = `${item.title} ${item.text}`.toLowerCase();
  return { rel: (c.expect_any || []).some((k) => hay.includes(k.toLowerCase())), source: 'keyword' };
}

// ---------- metrics for one query ----------
function retrievalMetrics(c, items, manual) {
  const flags = items.map((it) => judgeRelevance(c, it, manual));
  const firstRel = flags.findIndex((f) => f.rel);
  return {
    n: items.length,
    empty: items.length === 0,
    hit: firstRel >= 0,
    rr: firstRel >= 0 ? 1 / (firstRel + 1) : 0,
    precision: items.length ? flags.filter((f) => f.rel).length / items.length : null,
    manualShare: items.length ? flags.filter((f) => f.source === 'manual').length / items.length : null,
    flags,
  };
}

function trustBand(t) {
  const n = Number(t);
  if (!Number.isFinite(n)) return 'unknown';
  if (n >= 0.7) return 'high (>=0.7)';
  if (n >= 0.4) return 'medium (0.4-0.7)';
  return 'low (<0.4)';
}

// ---------- prompts ----------
const BASE_SYSTEM =
  'You are a warm, practical ADHD-support coach for university students. Reply in plain, simple English in 3 to 6 short sentences. ' +
  'Give one or two concrete things the person can try. Never diagnose, never give medication advice, and never invent studies or statistics.';

// naive RAG: plain context dump, no confidence labels, no hedging rules
function naiveBlock(items) {
  if (!items.length) return '';
  const body = items.map((m, i) => `[${i + 1}] ${String(m.text).replace(/\s+/g, ' ').slice(0, 700)}`).join('\n\n');
  return `\n\nContext:\n${body}\n\nAnswer the user using the context above.`;
}

// the app's own block, with the confidence notes removed (ablation "no_trust_note")
function stripTrustNotes(block) {
  return block
    .replace(/^(\[\d+\] .*?\([^)]*\)) - [^\n]*$/gm, '$1')
    .replace(/Respect each passage's confidence note\.\s*/g, '');
}

module.exports = {
  THRESHOLD, MAX_ITEMS, SWEEP, isCustom, CUSTOM_ID, SELECTORS, selectNaive, selectThreshold, selectProject, toItem,
  loadManualLabels, judgeRelevance, retrievalMetrics, trustBand, BASE_SYSTEM, naiveBlock, stripTrustNotes, norm, parseCsv,
};
