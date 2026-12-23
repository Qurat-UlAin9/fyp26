// backend/eval/lib/common.js
//
// Shared helpers for every evaluation runner.
//
// RESUME MODEL (important):
//   - Every finished case is appended as ONE line to results/<name>.jsonl the moment it finishes.
//   - On start, a runner reads that file and skips every case id that is already there.
//   - So if your API quota ends (or the laptop sleeps, or you press Ctrl+C), nothing is lost:
//     run the same command again later and it continues where it stopped.
//   - A case that hit a rate limit is NOT saved, so it is retried on the next run.
//   - A case that failed for another reason IS saved with an "error" field. Re-run those with --retry-errors.

const fs = require('fs');
const path = require('path');

const EVAL_DIR = path.resolve(__dirname, '..');
const BACKEND_DIR = path.resolve(EVAL_DIR, '..');
try { require('dotenv').config({ path: path.join(BACKEND_DIR, '.env') }); } catch (_) { /* dotenv missing: offline suites do not need it */ }

const CASES_DIR = path.join(EVAL_DIR, 'cases');
const RESULTS_DIR = path.join(EVAL_DIR, 'results');
fs.mkdirSync(RESULTS_DIR, { recursive: true });

function parseArgs(argv = process.argv.slice(2)) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) out[key] = true;
      else { out[key] = next; i++; }
    } else out._.push(a);
  }
  return out;
}

function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l, i) => {
      try { return JSON.parse(l); } catch (e) { throw new Error(`${file} line ${i + 1} is not valid JSON: ${e.message}`); }
    });
}

function loadCases(name) {
  return readJsonl(path.join(CASES_DIR, `${name}.jsonl`));
}

function appendJsonl(file, obj) {
  fs.appendFileSync(file, JSON.stringify(obj) + '\n'); // sync = on disk before the next case starts
}

// Latest record per id (so a retried error replaces the old record)
function loadDone(file) {
  const map = new Map();
  for (const rec of readJsonl(file)) map.set(String(rec.id), rec);
  return map;
}

function rewriteJsonl(file, records) {
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, records.map((r) => JSON.stringify(r)).join('\n') + (records.length ? '\n' : ''));
  fs.renameSync(tmp, file);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function errText(e) {
  return `${e?.status || e?.code || ''} ${e?.message || e}`.trim();
}

// Rate limit / quota / provider overloaded
function isQuotaError(e) {
  if (!e) return false;
  if ([429, 503].includes(Number(e.status)) || [429, 503].includes(Number(e.statusCode))) return true;
  return /\b429\b|rate.?limit|quota|resource.?exhausted|overloaded|too many requests|tokens per (day|minute)|\bTPD\b|\bTPM\b|try again in/i.test(
    String(e.message || e)
  );
}

// "per day" limits will not clear in a minute, so do not wait for them
function isDailyLimit(e) {
  return /per day|daily|\bTPD\b|requests per day|RPD/i.test(String(e?.message || e));
}

class QuotaStop extends Error {
  constructor(inner) { super(`Quota/rate limit: ${errText(inner)}`); this.inner = inner; this.quota = true; }
}

/**
 * Generic resumable runner.
 * @param {object} o
 * @param {string} o.name         label used in the results file name
 * @param {object[]} o.cases      every case (must have a unique string "id")
 * @param {string} o.resultsFile  absolute path of the .jsonl progress file
 * @param {object} o.args         parsed CLI args
 * @param {(c:object)=>Promise<object>} o.worker  returns the fields to save for this case
 */
async function runResumable({ name, cases, resultsFile, args, worker }) {
  const delay = Number(args.delay ?? 2500);
  const limit = args.limit ? Number(args.limit) : Infinity;
  const waitOnRate = Number(args.wait ?? 65) * 1000;
  const maxRateRetries = Number(args.retries ?? 2);
  const only = args.only ? String(args.only) : null;

  const ids = new Set();
  for (const c of cases) {
    if (ids.has(String(c.id))) throw new Error(`Duplicate case id in ${name}: ${c.id}`);
    ids.add(String(c.id));
  }

  const done = loadDone(resultsFile);
  let todo = cases.filter((c) => {
    if (only && !String(c.id).startsWith(only)) return false;
    const rec = done.get(String(c.id));
    if (!rec) return true;
    return Boolean(args['retry-errors'] && rec.error);
  });

  const total = cases.length;
  console.log(`\n[${name}] ${done.size}/${total} already saved in ${path.relative(process.cwd(), resultsFile)}`);
  console.log(`[${name}] ${todo.length} to run now${Number.isFinite(limit) ? ` (limit ${limit} this run)` : ''}\n`);

  let ran = 0;
  let stoppedForQuota = false;
  for (const c of todo) {
    if (ran >= limit) break;
    let attempt = 0;
    for (;;) {
      try {
        const t0 = Date.now();
        const fields = await worker(c);
        appendJsonl(resultsFile, { id: String(c.id), ts: new Date().toISOString(), elapsed_ms: Date.now() - t0, ...fields });
        ran++;
        console.log(`  ok   ${c.id}  (${Date.now() - t0} ms)`);
        break;
      } catch (e) {
        if (e instanceof QuotaStop || isQuotaError(e)) {
          const inner = e.inner || e;
          if (isDailyLimit(inner) || attempt >= maxRateRetries) {
            console.log(`\n  !! Rate limit / quota reached at ${c.id}: ${errText(inner).slice(0, 200)}`);
            console.log('  !! Progress is saved. Run the same command again later and it will continue from here.');
            stoppedForQuota = true;
            break;
          }
          attempt++;
          console.log(`  ..   rate limit on ${c.id}, waiting ${waitOnRate / 1000}s (retry ${attempt}/${maxRateRetries})`);
          await sleep(waitOnRate);
          continue;
        }
        appendJsonl(resultsFile, { id: String(c.id), ts: new Date().toISOString(), error: errText(e).slice(0, 500) });
        ran++;
        console.log(`  FAIL ${c.id}: ${errText(e).slice(0, 160)}`);
        break;
      }
    }
    if (stoppedForQuota) break;
    await sleep(delay);
  }

  const after = loadDone(resultsFile);
  const errors = [...after.values()].filter((r) => r.error).length;
  console.log(`\n[${name}] saved ${after.size}/${total} (${errors} with errors). ${total - after.size} not yet run.`);
  if (errors) console.log(`[${name}] re-run failed ones with:  --retry-errors`);
  return { saved: after.size, total, errors, stoppedForQuota };
}

function pct(n, d) { return d ? `${((100 * n) / d).toFixed(1)}%` : 'n/a'; }

module.exports = {
  EVAL_DIR, BACKEND_DIR, CASES_DIR, RESULTS_DIR,
  parseArgs, readJsonl, loadCases, appendJsonl, loadDone, rewriteJsonl, sleep,
  isQuotaError, isDailyLimit, QuotaStop, errText, runResumable, pct,
};
