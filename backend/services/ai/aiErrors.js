// backend/services/ai/aiErrors.js
// Classifies AI/network failures, retries the safe ones, and produces friendly user-facing text.

const NETWORK_CODES = new Set([
  'ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'EAI_AGAIN', 'ECONNABORTED', 'EPIPE',
  'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_SOCKET', 'UND_ERR_HEADERS_TIMEOUT',
]);

function classifyAiError(err) {
  const msg = String(err?.message || err || '').toLowerCase();
  const code = err?.code || err?.cause?.code;
  const status = Number(err?.status || err?.statusCode || err?.response?.status) || 0;

  if (err?.name === 'AiTimeoutError' || err?.name === 'AbortError' || err?.name === 'TimeoutError') return 'timeout';
  if (
    NETWORK_CODES.has(code) ||
    /fetch failed|network|socket hang up|failed to reach|connection error|getaddrinfo|econn|enotfound/.test(msg)
  ) return 'network';
  if (/timed out|timeout/.test(msg)) return 'timeout';
  if (status === 429 || /rate limit|quota|too many requests/.test(msg)) return 'rate_limit';
  if (status === 401 || status === 403) return 'config';
  if (status >= 500 || /overloaded|unavailable|bad gateway/.test(msg)) return 'provider_down';
  return 'unknown';
}

const isRetryable = (kind) => ['network', 'timeout', 'rate_limit', 'provider_down'].includes(kind);

const MESSAGES = {
  network: "I can't reach my brain right now. It looks like a connection problem. Check your internet and try again in a moment.",
  timeout: 'That took longer than expected. Please try sending it again.',
  rate_limit: "I'm getting a lot of requests right now. Give me a minute and try again.",
  provider_down: 'The AI service is having a hiccup on its side. Please try again shortly.',
  config: "I can't answer right now because of a setup problem on my side. Please try again later.",
  unknown: 'Something went wrong on my side. Please try again.',
};

function friendlyReply(kind, { hasTools = false } = {}) {
  const base = MESSAGES[kind] || MESSAGES.unknown;
  return hasTools
    ? `${base} If you asked me to save or change something, take a quick look at your list before trying again.`
    : base;
}

// Runs fn(signal) and rejects with AiTimeoutError if it takes longer than ms.
async function withTimeout(fn, ms = 45000) {
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      const e = new Error(`AI call timed out after ${ms}ms`);
      e.name = 'AiTimeoutError';
      reject(e);
    }, ms);
  });
  try {
    return await Promise.race([fn(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

// Retries only transient failures, with exponential backoff.
async function withRetry(fn, { retries = 2, baseMs = 700, label = 'ai' } = {}) {
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (err) {
      const kind = classifyAiError(err);
      if (attempt >= retries || !isRetryable(kind)) throw err;
      attempt += 1;
      const wait = baseMs * 2 ** (attempt - 1);
      console.warn(`[${label}] ${kind} error, retry ${attempt}/${retries} in ${wait}ms: ${err?.message}`);
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}

module.exports = { classifyAiError, isRetryable, friendlyReply, withTimeout, withRetry };