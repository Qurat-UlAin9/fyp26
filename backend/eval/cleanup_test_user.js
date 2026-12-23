// backend/eval/cleanup_test_user.js
//
// Deletes the rows the live agent test created for the EVAL test user (tasks, habits, memories, ...).
//   node backend/eval/cleanup_test_user.js          shows what WOULD be deleted
//   node backend/eval/cleanup_test_user.js --yes    deletes it
//
// Only ever touches rows whose user_id equals EVAL_USER_ID. Use a dedicated test user.

const { parseArgs, BACKEND_DIR } = require('./lib/common');
const args = parseArgs();

const TABLES = ['tasks', 'habits', 'user_memories', 'mood_logs', 'focus_sessions', 'ai_conversations'];

(async () => {
  const userId = process.env.EVAL_USER_ID;
  if (!userId) { console.error('EVAL_USER_ID is not set in backend/.env'); process.exit(1); }
  const { supabaseAdmin } = require('../config/supabase');
  console.log(`Test user: ${userId}  (${args.yes ? 'DELETING' : 'dry run, add --yes to delete'})\n`);

  for (const table of TABLES) {
    try {
      const { count, error } = await supabaseAdmin.from(table).select('*', { count: 'exact', head: true }).eq('user_id', userId);
      if (error) { console.log(`  ${table.padEnd(18)} skipped (${error.message})`); continue; }
      if (args.yes && count) {
        const del = await supabaseAdmin.from(table).delete().eq('user_id', userId);
        console.log(`  ${table.padEnd(18)} deleted ${count}${del.error ? `  (error: ${del.error.message})` : ''}`);
      } else console.log(`  ${table.padEnd(18)} ${count} rows`);
    } catch (e) {
      console.log(`  ${table.padEnd(18)} skipped (${e.message})`);
    }
  }
})();
