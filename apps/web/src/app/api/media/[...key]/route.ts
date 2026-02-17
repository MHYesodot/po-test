import { GetObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import type { NextRequest } from "next/server";
import { Readable } from "node:stream";

import { createApiResponder } from "@/lib/observability/http";
import { getS3Client, getUploadsBucket } from "@/lib/uploads";

export const runtime = "nodejs";

function joinKey(parts: string[]) {
  const key = parts.join("/");

  // Basic hardening.
  if (!key || key.includes("..") || key.startsWith("/")) return null;
  return key;
}

function parseRange(rangeHeader: string, size: number) {
  // Only supports a single range: bytes=start-end / bytes=start- / bytes=-suffix
  const m = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!m) return null;

  const startRaw = m[1];
  const endRaw = m[2];

  let start: number;
  let end: number;

  if (startRaw === "") {
    // Suffix range: last N bytes
    const suffix = Number(endRaw);
    if (!Number.isFinite(suffix) || suffix <= 0) return null;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(startRaw);
    if (!Number.isFinite(start) || start < 0) return null;
    end = endRaw === "" ? size - 1 : Number(endRaw);
    if (!Number.isFinite(end) || end < start) return null;
    end = Math.min(end, size - 1);
  }

  if (start >= size) return null;
  return { start, end };
}

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ key: string[] }> },
) {
  const api = createApiResponder(req, "GET");
  const { key: raw } = await ctx.params;
  const key = joinKey(raw);
  if (!key) return api.response(new Response("Not found", { status: 404 }));

  const bucket = getUploadsBucket();
  const s3 = getS3Client();

  try {
    const head = await s3.send(
      new HeadObjectCommand({
        Bucket: bucket,
        Key: key,
      }),
    );

    const size = head.ContentLength;
    const contentType = head.ContentType || "application/octet-stream";
    if (!Number.isFinite(size) || !size || size <= 0) return api.response(new Response("Not found", { status: 404 }));

    const rangeHeader = req.headers.get("range");
    const range = rangeHeader ? parseRange(rangeHeader, size) : null;

    if (range) {
      const { start, end } = range;
      const obj = await s3.send(
        new GetObjectCommand({
          Bucket: bucket,
          Key: key,
          Range: `bytes=${start}-${end}`,
        }),
      );

      const body = obj.Body;
      if (!body) return api.response(new Response("Not found", { status: 404 }));
      const responseBody = body instanceof Readable ? (Readable.toWeb(body) as unknown) : body;

      const chunkSize = end - start + 1;

      return api.response(new Response(responseBody as BodyInit, {
        status: 206,
        headers: {
          "content-type": contentType,
          "accept-ranges": "bytes",
          "content-range": `bytes ${start}-${end}/${size}`,
          "content-length": String(chunkSize),
          "cache-control": "public, max-age=3600",
        },
      }));
    }

    const obj = await s3.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: key,
      }),
    );

    const body = obj.Body;
    if (!body) return api.response(new Response("Not found", { status: 404 }));
    const responseBody = body instanceof Readable ? (Readable.toWeb(body) as unknown) : body;

    return api.response(new Response(responseBody as BodyInit, {
      status: 200,
      headers: {
        "content-type": contentType,
        "accept-ranges": "bytes",
        "content-length": String(size),
        // Media objects are immutable in practice (UUID keys). Cache a bit.
        "cache-control": "public, max-age=3600",
      },
    }));
  } catch {
    return api.response(new Response("Not found", { status: 404 }));
  }
}
