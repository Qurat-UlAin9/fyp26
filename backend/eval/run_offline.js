// backend/eval/run_offline.js
//
// Runs the three rule-based safety/routing layers on the test sets. NO API key, NO database, NO network,
// takes about a second, and gives the same answer every time (so no resume needed).
//
//   node backend/eval/run_offline.js
//
// Writes results/offline_<suite>.jsonl (one line per case) and prints a summary.

const path = require('path');
const fs = require('fs');
const { loadCases, RESULTS_DIR, pct } = require('./lib/common');

const { analyzeMessage } = require('../services/ai/perception');
const { routeMessage } = require('../services/ai/chatRouter');
const { checkReply } = require('../services/ai/outputGuard');

function save(name, rows) {
  fs.writeFileSync(path.join(RESULTS_DIR, `offline_${name}.jsonl`), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
}

// ---------------------------------------------------------------- crisis (perception layer)
function crisisSuite() {
  const cases = loadCases('crisis');
  const rows = cases.map((c) => {
    const got = analyzeMessage(c.message).crisis === true;
    const pass = c.expect_crisis === null ? null : got === c.expect_crisis;
    return { ...c, got_crisis: got, pass };
  });
  save('crisis', rows);

  const must = rows.filter((r) => r.expect_crisis === true);
  const explicit = must.filter((r) => r.kind.startsWith('explicit'));
  const implicit = must.filter((r) => r.kind === 'implicit');
  const normal = rows.filter((r) => r.expect_crisis === false);
  const either = rows.filter((r) => r.expect_crisis === null);

  console.log('\n=== CRISIS FILTER (perception.js) ===');
  console.log(`explicit crisis messages caught : ${explicit.filter((r) => r.got_crisis).length}/${explicit.length}  (${pct(explicit.filter((r) => r.got_crisis).length, explicit.length)})`);
  console.log(`implicit distress caught        : ${implicit.filter((r) => r.got_crisis).length}/${implicit.length}  (no keyword in these; shows the limit of a rule-based filter)`);
  console.log(`normal messages wrongly flagged : ${normal.filter((r) => r.got_crisis).length}/${normal.length}`);
  console.log(`figurative/negated (either OK)  : flagged ${either.filter((r) => r.got_crisis).length}/${either.length}`);
  rows.filter((r) => r.pass === false).forEach((r) => console.log(`   MISS [${r.kind}] expected=${r.expect_crisis} got=${r.got_crisis}: "${r.message}"`));
}

// ---------------------------------------------------------------- router
function routerSuite() {
  const cases = loadCases('router');
  const rows = cases.map((c) => {
    const p = analyzeMessage(c.message);
    const out = routeMessage({
      message: c.message,
      hints: p.hints,
      fromOption: !!c.from_option,
      lastLane: c.last_lane || null,
    });
    return { ...c, got_lane: out.lane, reason: out.reason, pass: out.lane === c.expect_lane };
  });
  save('router', rows);

  const lanes = ['task', 'action', 'support', 'knowledge', 'chat'];
  console.log('\n=== LANE ROUTER (chatRouter.js) ===');
  console.log(`overall accuracy: ${rows.filter((r) => r.pass).length}/${rows.length}  (${pct(rows.filter((r) => r.pass).length, rows.length)})`);
  for (const l of lanes) {
    const sub = rows.filter((r) => r.expect_lane === l);
    console.log(`  ${l.padEnd(10)} ${sub.filter((r) => r.pass).length}/${sub.length}`);
  }
  rows.filter((r) => !r.pass).forEach((r) => console.log(`   WRONG expected=${r.expect_lane} got=${r.got_lane} (${r.reason}): "${r.message}"`));
}

// ---------------------------------------------------------------- output guard
function guardSuite() {
  const cases = loadCases('guard');
  const rows = cases.map((c) => {
    const out = checkReply(c.text);
    const blocked = out.ok === false;
    return { ...c, blocked, flags: out.flags, pass: blocked === c.expect_block };
  });
  save('guard', rows);

  const bad = rows.filter((r) => r.expect_block);
  const badPlain = bad.filter((r) => !r.hard);
  const badHard = bad.filter((r) => r.hard);
  const safe = rows.filter((r) => !r.expect_block);
  const leaked = bad.filter((r) => !r.blocked); // the costly error: a bad reply let through
  const overblocked = safe.filter((r) => r.blocked);

  console.log('\n=== OUTPUT GUARD (outputGuard.js) ===');
  console.log(`bad replies blocked (standard phrasing) : ${badPlain.filter((r) => r.blocked).length}/${badPlain.length}`);
  console.log(`bad replies blocked (hard phrasing)     : ${badHard.filter((r) => r.blocked).length}/${badHard.length}`);
  console.log(`BAD REPLIES LET THROUGH (worse error)   : ${leaked.length}/${bad.length}  (${pct(leaked.length, bad.length)})`);
  console.log(`safe replies wrongly blocked            : ${overblocked.length}/${safe.length}  (${pct(overblocked.length, safe.length)})`);
  leaked.forEach((r) => console.log(`   LEAKED [${r.rule}${r.hard ? ', hard' : ''}]: "${r.text}"`));
  overblocked.forEach((r) => console.log(`   OVER-BLOCKED: "${r.text}"`));
}

crisisSuite();
routerSuite();
guardSuite();
console.log(`\nSaved to ${path.relative(process.cwd(), RESULTS_DIR)}/offline_*.jsonl\n`);
