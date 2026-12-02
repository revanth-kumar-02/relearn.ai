import { Context } from "@netlify/functions";

const ALLOWED_ORIGINS = [
  "https://relearn-ai.netlify.app",
  "https://relearn.ai",
  "http://localhost:5173",
  "http://localhost:3000",
  "http://localhost:8888",
];

const MAX_CODE_BYTES = 100 * 1024;
const MAX_STDIN_BYTES = 64 * 1024;

interface RunnerFile {
  name: string;
  content: string;
}

const CODAPI_SANDBOX_MAP: Record<string, { sandbox: string; command: string }> = {
  cpp: { sandbox: "cpp", command: "run" },
  c: { sandbox: "c", command: "run" },
  rust: { sandbox: "rust", command: "run" },
  java: { sandbox: "java", command: "run" },
  go: { sandbox: "go", command: "run" },
  python: { sandbox: "python", command: "run" },
  javascript: { sandbox: "javascript", command: "run" },
  typescript: { sandbox: "typescript", command: "run" },
  sqlite3: { sandbox: "sqlite", command: "run" },
};

export default async (req: Request, _context: Context) => {
  const origin = req.headers.get("origin") || "";
  const isAllowedOrigin = ALLOWED_ORIGINS.includes(origin);
  const corsHeaders = {
    "Access-Control-Allow-Origin": isAllowedOrigin ? origin : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };

  if (req.method === "OPTIONS") {
    return new Response("OK", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method Not Allowed" }, 405, corsHeaders);
  }

  let body: { language?: string; files?: RunnerFile[]; stdin?: string; args?: string[] };
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON payload" }, 400, corsHeaders);
  }

  const language = (body.language || "").toLowerCase().trim();
  const files = Array.isArray(body.files) ? body.files : [];
  const stdin = typeof body.stdin === "string" ? body.stdin : "";

  if (!language || files.length === 0) {
    return jsonResponse({ error: "Missing language or files" }, 400, corsHeaders);
  }

  const totalCodeBytes = files.reduce((sum, f) => sum + (f.content?.length || 0), 0);
  if (totalCodeBytes > MAX_CODE_BYTES || stdin.length > MAX_STDIN_BYTES) {
    return jsonResponse({ error: "Payload exceeds maximum size limits (100 KB code / 64 KB stdin)" }, 413, corsHeaders);
  }

  const startTime = Date.now();

  // 1. Optional self-hosted Piston runner
  const pistonUrl = process.env.PISTON_URL;
  if (pistonUrl) {
    try {
      const res = await fetch(`${pistonUrl.replace(/\/$/, "")}/execute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language,
          version: "*",
          files,
          stdin,
          args: body.args || [],
          compile_timeout: 10000,
          run_timeout: 5000,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const run = data.run || {};
        const compile = data.compile || {};
        const stdout = run.stdout || compile.stdout || "";
        const stderr = [compile.stderr, run.stderr].filter(Boolean).join("\n");
        const exitCode = typeof run.code === "number" ? run.code : typeof compile.code === "number" ? compile.code : 0;
        return jsonResponse(
          {
            success: exitCode === 0 && !stderr,
            stdout,
            stderr,
            exitCode,
            executionTimeMs: Date.now() - startTime,
            runner: "piston",
          },
          200,
          corsHeaders
        );
      }
    } catch (err) {
      console.warn("[code-runner-proxy] Piston runner failed:", err);
    }
  }

  // 2. OneCompiler free-tier API (no credit card required)
  const oneCompilerKey = process.env.ONECOMPILER_API_KEY;
  if (oneCompilerKey) {
    try {
      const res = await fetch(`https://onecompiler.com/api/v1/run?access_token=${encodeURIComponent(oneCompilerKey)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language,
          stdin,
          files: files.map((f) => ({ name: f.name, content: f.content })),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const stdout = data.stdout || "";
        const stderr = data.stderr || data.exception || "";
        const exitCode = data.status === "success" && !stderr ? 0 : 1;
        return jsonResponse(
          {
            success: exitCode === 0,
            stdout,
            stderr,
            exitCode,
            executionTimeMs: data.executionTime || Date.now() - startTime,
            runner: "onecompiler",
          },
          200,
          corsHeaders
        );
      }
    } catch (err) {
      console.warn("[code-runner-proxy] OneCompiler runner failed:", err);
    }
  }

  // 3. Codapi Cloud fallback (free tier, no credit card or API key required)
  const codapiTarget = CODAPI_SANDBOX_MAP[language];
  if (codapiTarget) {
    try {
      const filesMap: Record<string, string> = {};
      files.forEach((f, idx) => {
        filesMap[idx === 0 ? "" : f.name] = f.content;
      });

      const res = await fetch("https://api.codapi.org/v1/exec", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sandbox: codapiTarget.sandbox,
          command: codapiTarget.command,
          files: filesMap,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        return jsonResponse(
          {
            success: Boolean(data.ok),
            stdout: data.stdout || "",
            stderr: data.stderr || "",
            exitCode: data.ok ? 0 : 1,
            executionTimeMs: data.duration || Date.now() - startTime,
            runner: "codapi",
          },
          200,
          corsHeaders
        );
      }
    } catch (err) {
      console.warn("[code-runner-proxy] Codapi runner failed:", err);
    }
  }

  return jsonResponse(
    {
      error: "No remote execution runner is configured or reachable for this language.",
    },
    503,
    corsHeaders
  );
};

function jsonResponse(payload: unknown, status: number, corsHeaders: Record<string, string>) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
