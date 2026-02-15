#!/usr/bin/env node

/**
 * Authorization golden-case suite (contract-level).
 *
 * Focus: PDP contract invariants that do not depend on DB or other services.
 *
 * Usage:
 *   GH_AUTH_BASE_URL=http://localhost:7102 \
 *   GH_AUTH_INTERNAL_API_KEY=dev-internal-api-key-change-me \
 *   node git-hosting/scripts/auth-golden-cases.mjs
 */

const authBaseUrl = process.env.GH_AUTH_BASE_URL ?? 'http://localhost:7102';
const internalApiKey = process.env.GH_AUTH_INTERNAL_API_KEY ?? '';

function fail(message) {
  console.error(`FAIL: ${message}`);
  process.exitCode = 1;
}

function assert(condition, message) {
  if (!condition) fail(message);
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function isStringArray(v) {
  return Array.isArray(v) && v.every((x) => typeof x === 'string');
}

async function postJson(path, { headers = {}, body }) {
  const url = new URL(path, authBaseUrl);
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      ...headers
    },
    body: JSON.stringify(body),
    cache: 'no-store'
  });

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // ignore
  }

  return { res, text, json };
}

async function main() {
  if (!internalApiKey) {
    console.error('Missing GH_AUTH_INTERNAL_API_KEY (required to exercise /pdp/decide).');
    process.exit(2);
  }

  // 1) Missing internal key => 401
  {
    const { res, json, text } = await postJson('/pdp/decide', {
      headers: {},
      body: {
        principal_id: 'u1',
        action: 'repo.read',
        org_id: 'o1',
        workspace_id: 'w1',
        artifact_ref: { type: 'repo', id: 'r1' }
      }
    }).catch((err) => {
      console.error(`Unable to reach ${authBaseUrl}: ${String(err?.message ?? err)}`);
      process.exit(2);
    });

    assert(res.status === 401, `expected 401 for missing internal key, got ${res.status}`);
    assert(json && json.error === 'unauthorized', `expected {error:"unauthorized"}, got ${text.slice(0, 200)}`);
  }

  // 2) Invalid body with internal key => 400
  {
    const { res, json, text } = await postJson('/pdp/decide', {
      headers: { 'x-internal-api-key': internalApiKey },
      body: { not: 'valid' }
    });

    assert(res.status === 400, `expected 400 for invalid body, got ${res.status}`);
    assert(json && json.error === 'invalid_request', `expected {error:"invalid_request"}, got ${text.slice(0, 200)}`);
  }

  // 3) Unsupported artifact => allowed:false + reason
  {
    const { res, json, text } = await postJson('/pdp/decide', {
      headers: { 'x-internal-api-key': internalApiKey },
      body: {
        principal_id: 'u1',
        action: 'repo.read',
        org_id: 'o1',
        workspace_id: 'w1',
        artifact_ref: { type: 'not-repo', id: 'x' }
      }
    });

    assert(res.status === 200, `expected 200 for unsupported artifact, got ${res.status}`);
    assert(json && json.allowed === false, `expected allowed:false, got ${text.slice(0, 200)}`);
    assert(isNonEmptyString(json?.decision_id), 'expected decision_id to be a non-empty string');
    assert(isStringArray(json?.policy_ids), 'expected policy_ids to be a string[]');
    assert(json?.reason === 'unsupported_artifact', `expected reason:"unsupported_artifact", got ${text.slice(0, 200)}`);
  }

  // 4) Unsupported action => allowed:false + reason
  {
    const { res, json, text } = await postJson('/pdp/decide', {
      headers: { 'x-internal-api-key': internalApiKey },
      body: {
        principal_id: 'u1',
        action: 'repo.nonsense',
        org_id: 'o1',
        workspace_id: 'w1',
        artifact_ref: { type: 'repo', id: 'r1' }
      }
    });

    assert(res.status === 200, `expected 200 for unsupported action, got ${res.status}`);
    assert(json && json.allowed === false, `expected allowed:false, got ${text.slice(0, 200)}`);
    assert(isNonEmptyString(json?.decision_id), 'expected decision_id to be a non-empty string');
    assert(isStringArray(json?.policy_ids), 'expected policy_ids to be a string[]');
    assert(json?.reason === 'unsupported_action', `expected reason:"unsupported_action", got ${text.slice(0, 200)}`);
  }

  if (process.exitCode) {
    process.exit(process.exitCode);
  }

  console.log('OK: auth golden cases (contract-level) passed');
}

main().catch((err) => {
  console.error(`Unexpected error: ${String(err?.stack ?? err)}`);
  process.exit(2);
});
