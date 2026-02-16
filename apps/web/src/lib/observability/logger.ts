export type LogLevel = "debug" | "info" | "warn" | "error";

function inferEnv(): "dev" | "staging" | "prod" | "ci" {
  if (process.env.CI) return "ci";
  // Keep this minimal; map NODE_ENV to the platform env label.
  if (process.env.NODE_ENV === "production") return "prod";
  return "dev";
}

function safeJsonStringify(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return JSON.stringify({ message: "json_stringify_failed" });
  }
}

export function serializeError(err: unknown): Record<string, unknown> {
  if (err instanceof Error) {
    return {
      name: err.name,
      message: err.message,
      stack: err.stack,
    };
  }
  return { message: String(err) };
}

export function logJson(level: LogLevel, event: string, fields: Record<string, unknown> = {}): void {
  const msg = typeof fields.msg === "string" && fields.msg.trim() ? fields.msg : event;
  const service = typeof fields.service === "string" && fields.service.trim() ? fields.service : "web";
  const env = typeof fields.env === "string" && fields.env.trim() ? fields.env : inferEnv();

  const payload = {
    ts: new Date().toISOString(),
    level,
    service,
    env,
    msg,
    event,
    ...fields,
  };

  const line = safeJsonStringify(payload);

  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.log(line);
  }
}
