// Small helpers to talk to the other services, with timeouts and retries.
import soap from 'soap';

const TIMEOUT_MS = 4000;
export const sleep = ms => new Promise(r => setTimeout(r, ms));

// Retry a failing call with exponential backoff: wait 300 ms, 600 ms, 1200 ms...
// Errors marked retryable=false (the caller's own mistake, e.g. 404) are NOT retried:
// asking again would give the same answer.
export async function withRetry(fn, { tries = 3, base = 300 } = {}) {
  let last;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); }
    catch (e) {
      last = e;
      if (e.retryable === false) break;
      if (i < tries - 1) await sleep(base * 2 ** i);
    }
  }
  throw last;
}

function httpError(message, status) {
  const e = new Error(message);
  e.retryable = status >= 500;      // 5xx = their problem, maybe temporary; 4xx = ours, permanent
  return e;
}

// REST: POST JSON, fail on non-2xx
export async function postJson(url, body) {
  const r = await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw httpError(`POST ${url} -> ${r.status} ${data?.error ?? ''}`.trim(), r.status);
  return data;
}

export async function getJson(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw httpError(`GET ${url} -> ${r.status} ${data?.error ?? ''}`.trim(), r.status);
  return data;
}

// GraphQL: always POST { query, variables }; errors come back in body.errors (often with HTTP 200)
export async function graphql(url, query, variables) {
  const r = await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const j = await r.json();
  if (j.errors) { const e = new Error(j.errors.map(x => x.message).join('; ')); e.retryable = false; throw e; }
  return j.data;
}

// SOAP: the client is built from the WSDL, which needs the SOAP service to be up.
// Create it lazily (on first use) and retry later if it fails, instead of crashing at startup.
export function soapClientFactory(wsdlUrl, endpoint) {
  let clientPromise = null;
  return async function getClient() {
    if (!clientPromise) {
      clientPromise = soap.createClientAsync(wsdlUrl, { endpoint })
        .catch(e => { clientPromise = null; throw e; });   // forget the failure, try again next time
    }
    return clientPromise;
  };
}

// Call a SOAP operation; a soap:Client Fault (bad input) is not retryable
export async function soapCall(getClient, operation, args) {
  const client = await getClient();
  try {
    const [result] = await client[`${operation}Async`](args, { timeout: TIMEOUT_MS });
    return result;
  } catch (err) {
    const f = err.root?.Envelope?.Body?.Fault;
    if (f) {
      const e = new Error(`SOAP Fault ${f.faultcode} ${f.detail}: ${f.faultstring}`);
      e.retryable = !String(f.faultcode).includes('Client');
      throw e;
    }
    throw err;
  }
}