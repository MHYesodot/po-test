#!/usr/bin/env node

/**
 * Authorization golden-case suite (contract-level).
 *
 * Focus: PDP contract invariants that do not depend on DB or other services.
 *
 * Usage:
 *   GH_AUTH_BASE_URL=http://localhost:7102 \
 *   GH_AUTH_INTERNAL_API_KEY=dev-internal-api-key-change-me \
 *   GH_METADATA_BASE_URL=http://localhost:7101 \
 *   node git-hosting/scripts/auth-golden-cases.mjs
 */

const authBaseUrl = process.env.GH_AUTH_BASE_URL ?? 'http://localhost:7102';
const internalApiKey = process.env.GH_AUTH_INTERNAL_API_KEY ?? '';
const metadataBaseUrl = process.env.GH_METADATA_BASE_URL ?? 'http://localhost:7101';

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

async function requestJson(baseUrl, path, { method, headers = {}, body }) {
  const url = new URL(path, baseUrl);
  const res = await fetch(url, {
    method,
    headers: {
      accept: 'application/json',
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...headers
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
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

function randomSuffix() {
  return Math.random().toString(16).slice(2, 10);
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

  // 5) Seeded RBAC cases (requires gh-metadata reachable)
  {
    // Probe metadata service. If it isn't reachable, skip seeded tests.
    let metadataOk = false;
    try {
      const probe = await requestJson(metadataBaseUrl, '/repos?ownerType=USER&ownerId=probe', {
        method: 'GET',
        headers: { 'x-internal-api-key': internalApiKey }
      });
      metadataOk = probe.res.ok;
    } catch {
      metadataOk = false;
    }

    if (!metadataOk) {
      console.log(`SKIP: seeded RBAC cases (unable to reach GH_METADATA_BASE_URL=${metadataBaseUrl})`);
    } else {
      const suffix = randomSuffix();
      const ownerUserId = `golden-owner-${suffix}`;
      const otherUserId = `golden-user-${suffix}`;

      // Create repo in metadata.
      const createRepo = await requestJson(metadataBaseUrl, '/repos', {
        method: 'POST',
        headers: { 'x-internal-api-key': internalApiKey },
        body: {
          ownerType: 'USER',
          ownerId: ownerUserId,
          ownerHandle: `owner_${suffix}`,
          name: `golden-${suffix}`,
          visibility: 'PRIVATE',
          actorUserId: ownerUserId,
          actorUserHandle: `owner_${suffix}`
        }
      });

      assert(createRepo.res.status === 201, `expected 201 creating repo, got ${createRepo.res.status}`);
      const repoId = createRepo.json?.repo?.id;
      assert(isNonEmptyString(repoId), 'expected created repo.id to be a non-empty string');

      // Owner read allowed via owner fallback.
      {
        const { res, json, text } = await postJson('/pdp/decide', {
          headers: { 'x-internal-api-key': internalApiKey },
          body: {
            principal_id: ownerUserId,
            action: 'repo.read',
            org_id: 'o1',
            workspace_id: 'w1',
            artifact_ref: { type: 'repo', id: repoId }
          }
        });
        assert(res.status === 200, `expected 200 for owner read, got ${res.status}`);
        assert(json && json.allowed === true, `expected allowed:true for owner read, got ${text.slice(0, 200)}`);
      }

      // Other user denied without grant.
      {
        const { res, json, text } = await postJson('/pdp/decide', {
          headers: { 'x-internal-api-key': internalApiKey },
          body: {
            principal_id: otherUserId,
            action: 'repo.read',
            org_id: 'o1',
            workspace_id: 'w1',
            artifact_ref: { type: 'repo', id: repoId }
          }
        });
        assert(res.status === 200, `expected 200 for deny decision, got ${res.status}`);
        assert(json && json.allowed === false, `expected allowed:false for non-member read, got ${text.slice(0, 200)}`);
        assert(json?.reason === 'forbidden', `expected reason:"forbidden", got ${text.slice(0, 200)}`);
      }

      // Grant READ to other user => read allowed, write denied.
      {
        const grantRes = await requestJson(authBaseUrl, '/grants', {
          method: 'POST',
          headers: { 'x-internal-api-key': internalApiKey },
          body: {
            userId: otherUserId,
            userHandle: `user_${suffix}`,
            repoId,
            role: 'READ',
            actorUserId: ownerUserId,
            actorUserHandle: `owner_${suffix}`
          }
        });
        assert(grantRes.res.status === 201, `expected 201 creating READ grant, got ${grantRes.res.status}`);
        assert(grantRes.json?.grant?.role === 'READ', 'expected created grant role READ');

        const decideRead = await postJson('/pdp/decide', {
          headers: { 'x-internal-api-key': internalApiKey },
          body: {
            principal_id: otherUserId,
            action: 'repo.read',
            org_id: 'o1',
            workspace_id: 'w1',
            artifact_ref: { type: 'repo', id: repoId }
          }
        });
        assert(decideRead.res.status === 200, `expected 200 for member read, got ${decideRead.res.status}`);
        assert(decideRead.json && decideRead.json.allowed === true, 'expected allowed:true for READ grant');

        const decideWrite = await postJson('/pdp/decide', {
          headers: { 'x-internal-api-key': internalApiKey },
          body: {
            principal_id: otherUserId,
            action: 'repo.write',
            org_id: 'o1',
            workspace_id: 'w1',
            artifact_ref: { type: 'repo', id: repoId }
          }
        });
        assert(decideWrite.res.status === 200, `expected 200 for write decision, got ${decideWrite.res.status}`);
        assert(decideWrite.json && decideWrite.json.allowed === false, 'expected allowed:false for READ grant on write');
        assert(decideWrite.json?.reason === 'forbidden', 'expected forbidden for READ grant on write');
      }

      // Upgrade to WRITE => write allowed.
      {
        const grantRes = await requestJson(authBaseUrl, '/grants', {
          method: 'POST',
          headers: { 'x-internal-api-key': internalApiKey },
          body: {
            userId: otherUserId,
            userHandle: `user_${suffix}`,
            repoId,
            role: 'WRITE',
            actorUserId: ownerUserId,
            actorUserHandle: `owner_${suffix}`
          }
        });
        assert(grantRes.res.status === 201, `expected 201 creating WRITE grant, got ${grantRes.res.status}`);
        assert(grantRes.json?.grant?.role === 'WRITE', 'expected created grant role WRITE');

        const decideWrite = await postJson('/pdp/decide', {
          headers: { 'x-internal-api-key': internalApiKey },
          body: {
            principal_id: otherUserId,
            action: 'repo.write',
            org_id: 'o1',
            workspace_id: 'w1',
            artifact_ref: { type: 'repo', id: repoId }
          }
        });
        assert(decideWrite.res.status === 200, `expected 200 for member write, got ${decideWrite.res.status}`);
        assert(decideWrite.json && decideWrite.json.allowed === true, 'expected allowed:true for WRITE grant');
      }

      // Archive repo => repo.write denied (even for owner).
      {
        const archiveRes = await requestJson(metadataBaseUrl, `/repos/${encodeURIComponent(repoId)}`, {
          method: 'PATCH',
          headers: { 'x-internal-api-key': internalApiKey },
          body: {
            archived: true,
            actorUserId: ownerUserId,
            actorUserHandle: `owner_${suffix}`
          }
        });
        assert(archiveRes.res.status === 200, `expected 200 archiving repo, got ${archiveRes.res.status}`);

        const decideOwnerWrite = await postJson('/pdp/decide', {
          headers: { 'x-internal-api-key': internalApiKey },
          body: {
            principal_id: ownerUserId,
            action: 'repo.write',
            org_id: 'o1',
            workspace_id: 'w1',
            artifact_ref: { type: 'repo', id: repoId }
          }
        });
        assert(decideOwnerWrite.res.status === 200, `expected 200 for owner write decision, got ${decideOwnerWrite.res.status}`);
        assert(decideOwnerWrite.json && decideOwnerWrite.json.allowed === false, 'expected allowed:false for archived write');
        assert(decideOwnerWrite.json?.reason === 'archived', 'expected archived reason for repo.write');

        const decideOtherRead = await postJson('/pdp/decide', {
          headers: { 'x-internal-api-key': internalApiKey },
          body: {
            principal_id: otherUserId,
            action: 'repo.read',
            org_id: 'o1',
            workspace_id: 'w1',
            artifact_ref: { type: 'repo', id: repoId }
          }
        });
        assert(decideOtherRead.res.status === 200, `expected 200 for archived read decision, got ${decideOtherRead.res.status}`);
        assert(decideOtherRead.json && decideOtherRead.json.allowed === true, 'expected read still allowed when archived');
      }
    }
  }

  if (process.exitCode) {
    process.exit(process.exitCode);
  }

  console.log('OK: auth golden cases passed');
}

main().catch((err) => {
  console.error(`Unexpected error: ${String(err?.stack ?? err)}`);
  process.exit(2);
});
