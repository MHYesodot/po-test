import crypto from "crypto";

import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutBucketPolicyCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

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

export function getS3Client() {
  return getS3();
}

export function getUploadsBucket() {
  return getEnv("MINIO_BUCKET");
}

const globalForUploads = globalThis as unknown as {
  bucketReady?: boolean;
};

async function ensureBucketReady() {
  if (globalForUploads.bucketReady) return;

  const bucket = getEnv("MINIO_BUCKET");
  const s3 = getS3();

  try {
    await s3.send(new HeadBucketCommand({ Bucket: bucket }));
  } catch {
    // Best-effort: create bucket if it doesn't exist.
    try {
      await s3.send(new CreateBucketCommand({ Bucket: bucket }));
    } catch {
      // ignore
    }
  }

  // Best-effort: make bucket objects publicly readable (matches publicUrlFor usage).
  try {
    const policy = {
      Version: "2012-10-17",
      Statement: [
        {
          Sid: "PublicReadGetObject",
          Effect: "Allow",
          Principal: "*",
          Action: ["s3:GetObject"],
          Resource: [`arn:aws:s3:::${bucket}/*`],
        },
      ],
    };

    await s3.send(
      new PutBucketPolicyCommand({
        Bucket: bucket,
        Policy: JSON.stringify(policy),
      }),
    );
  } catch {
    // ignore
  }

  globalForUploads.bucketReady = true;
}

function publicUrlFor(key: string) {
  // IMPORTANT:
  // We intentionally return a same-origin URL so the app works when accessed
  // through tunnels/reverse proxies (remote clients cannot reach localhost:9000).
  return `/api/media/${encodeURIComponent(key).replace(/%2F/g, "/")}`;
}

export async function saveUploadedFiles(params: {
  userId: string;
  kind: MediaKind;
  files: unknown[];
}): Promise<string[]> {
  const { userId, kind } = params;
  const files = params.files.filter(isFile).filter((f) => f.size > 0);
  if (files.length === 0) return [];

  await ensureBucketReady();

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
