import crypto from "crypto";

import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

type MediaKind = "images" | "videos" | "audio" | "files";

const MAX_BYTES: Record<MediaKind, number> = {
  images: 10 * 1024 * 1024,
  videos: 5000 * 1024 * 1024,
  audio: 25 * 1024 * 1024,
  files: 10 * 1024 * 1024,
};

function isFile(value: unknown): value is File {
  return typeof File !== "undefined" && value instanceof File;
}

function datePath() {
  const d = new Date();
  const y = String(d.getFullYear());
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}/${m}/${day}`;
}

function kindOk(kind: MediaKind, mime: string) {
  if (kind === "images") return mime.startsWith("image/");
  if (kind === "videos") return mime.startsWith("video/");
  if (kind === "audio") return mime.startsWith("audio/");
  // "files" is used for generic attachments.
  return true;
}

function getEnv(name: string) {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

function getS3() {
  const endpoint = getEnv("MINIO_ENDPOINT");
  const region = process.env.MINIO_REGION || "us-east-1";
  const accessKeyId = getEnv("MINIO_ACCESS_KEY");
  const secretAccessKey = getEnv("MINIO_SECRET_KEY");

  return new S3Client({
    region,
    endpoint,
    credentials: { accessKeyId, secretAccessKey },
    forcePathStyle: true,
  });
}

function publicUrlFor(key: string) {
  const bucket = getEnv("MINIO_BUCKET");
  const base = (process.env.MINIO_PUBLIC_URL || process.env.MINIO_ENDPOINT || "").replace(/\/$/, "");
  if (!base) throw new Error("MINIO_PUBLIC_URL or MINIO_ENDPOINT must be set");
  return `${base}/${bucket}/${encodeURIComponent(key).replace(/%2F/g, "/")}`;
}

export async function saveUploadedFiles(params: {
  userId: string;
  kind: MediaKind;
  files: unknown[];
}): Promise<string[]> {
  const { userId, kind } = params;
  const files = params.files.filter(isFile).filter((f) => f.size > 0);
  if (files.length === 0) return [];

  const bucket = getEnv("MINIO_BUCKET");
  const s3 = getS3();

  const urls: string[] = [];
  const prefix = `${kind}/${userId}/${datePath()}`;

  for (const file of files) {
    if (!kindOk(kind, file.type)) continue;
    const max = MAX_BYTES[kind];
    if (file.size > max) continue;

    const key = `${prefix}/${crypto.randomUUID()}`;
    const body = Buffer.from(await file.arrayBuffer());

    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentType: file.type || undefined,
      }),
    );

    urls.push(publicUrlFor(key));
  }

  return urls;
}

export async function saveUploadedFile(params: {
  userId: string;
  kind: MediaKind;
  file: unknown;
}): Promise<string | null> {
  const urls = await saveUploadedFiles({
    userId: params.userId,
    kind: params.kind,
    files: [params.file],
  });
  return urls[0] ?? null;
}
