import { request } from 'undici';
import { getOrCreateCorrelationId, type PdpDecideRequestV1, type PdpDecideResponseV1 } from '@po/kernel';

export type PdpDecideClientError =
  | { kind: 'pdp_unauthorized' }
  | { kind: 'pdp_invalid_response'; detail: string }
  | { kind: 'pdp_http_error'; statusCode: number; bodyText: string };

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export async function pdpDecideV1(opts: {
  authBaseUrl: string;
  internalApiKey: string;
  reqHeaders?: Record<string, unknown>;
  body: Omit<PdpDecideRequestV1, 'correlation_id' | 'causation_id'> & Partial<Pick<PdpDecideRequestV1, 'correlation_id' | 'causation_id'>>;
  timeoutMs?: number;
  forwardedFor?: string;
  realIp?: string;
  cfConnectingIp?: string;
}): Promise<{ correlationId: string; decision: PdpDecideResponseV1 }> {
  const correlationId = getOrCreateCorrelationId((opts.reqHeaders ?? {}) as any);
  const url = new URL('/pdp/decide', opts.authBaseUrl);

  const body: PdpDecideRequestV1 = {
    ...(opts.body as any),
    correlation_id: asNonEmptyString((opts.body as any).correlation_id) ?? correlationId,
    causation_id: asNonEmptyString((opts.body as any).causation_id) ?? correlationId
  };

  const resp = await request(url.toString(), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      'x-internal-api-key': opts.internalApiKey,
      'x-correlation-id': correlationId,
      ...(opts.forwardedFor ? { 'x-forwarded-for': opts.forwardedFor } : {}),
      ...(opts.realIp ? { 'x-real-ip': opts.realIp } : {}),
      ...(opts.cfConnectingIp ? { 'cf-connecting-ip': opts.cfConnectingIp } : {})
    },
    body: JSON.stringify(body),
    headersTimeout: opts.timeoutMs ?? 5000,
    bodyTimeout: opts.timeoutMs ?? 5000
  });

  if (resp.statusCode === 401) {
    const err: PdpDecideClientError = { kind: 'pdp_unauthorized' };
    throw Object.assign(new Error(err.kind), err);
  }

  if (resp.statusCode < 200 || resp.statusCode >= 300) {
    const bodyText = await resp.body.text();
    const err: PdpDecideClientError = { kind: 'pdp_http_error', statusCode: resp.statusCode, bodyText };
    throw Object.assign(new Error(`${err.kind}:${err.statusCode}`), err);
  }

  let json: any = null;
  try {
    json = await resp.body.json();
  } catch {
    const err: PdpDecideClientError = { kind: 'pdp_invalid_response', detail: 'invalid_json' };
    throw Object.assign(new Error(err.kind), err);
  }

  if (!json || typeof json.allowed !== 'boolean' || typeof json.decision_id !== 'string' || !Array.isArray(json.policy_ids)) {
    const err: PdpDecideClientError = { kind: 'pdp_invalid_response', detail: 'missing_fields' };
    throw Object.assign(new Error(err.kind), err);
  }

  return { correlationId, decision: json as PdpDecideResponseV1 };
}
