import { Context } from "@netlify/functions";
import { createClient } from "@supabase/supabase-js";
import { initServerSentry, captureServerException } from "./utils/sentry";

initServerSentry();

let supabaseClient: any = null;

function getSupabase() {
  if (supabaseClient) return supabaseClient;
  
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
  
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error("Supabase configuration is missing.");
  }
  
  supabaseClient = createClient(supabaseUrl, supabaseAnonKey);
  return supabaseClient;
}

const ALLOWED_ORIGINS = [
  "https://relearn-ai.netlify.app",
  "https://relearn.ai",
  "http://localhost:5173",
  "http://localhost:3000",
  "http://localhost:8888"
];

export default async (req: Request, context: Context) => {
  const origin = req.headers.get("origin") || "";
  const isAllowedOrigin = ALLOWED_ORIGINS.includes(origin);
  const corsHeaders = {
    "Access-Control-Allow-Origin": isAllowedOrigin ? origin : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, x-groq-scope",
    "Access-Control-Allow-Credentials": "true",
  };

  if (req.method === "OPTIONS") {
    return new Response("OK", {
      headers: corsHeaders,
    });
  }

  // 🔐 Authentication Check
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) {
    return new Response(JSON.stringify({ error: "Unauthorized: Missing token" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  let supabase;
  try {
    supabase = getSupabase();
  } catch (err: any) {
    console.error("[groq-proxy] Configuration Error:", err.message);
    await captureServerException(err, { functionName: 'groq-proxy', statusCode: 500 });
    return new Response(JSON.stringify({ error: "Service configuration error." }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const token = authHeader.replace("Bearer ", "");
  const { data: { user }, error: authError } = await supabase.auth.getUser(token);

  if (authError || !user) {
    console.error("[groq-proxy] Auth Error:", authError?.message);
    return new Response(JSON.stringify({ error: "Unauthorized: Invalid token" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const scope = (req.headers.get("x-groq-scope") || "").toLowerCase().trim();
  const planChatKey = (process.env.GROQ_API_KEY_PLAN_CHAT || "").trim();
  const workspaceKey = (process.env.GROQ_API_KEY_WORKSPACE || "").trim();
  const defaultKey = (process.env.GROQ_API_KEY || "").trim();

  // Build ordered, deduplicated failover chain (scoped key first, then alternate/default keys).
  const orderedKeys = scope === "workspace"
    ? [workspaceKey, planChatKey, defaultKey]
    : scope === "plan_chat"
      ? [planChatKey, workspaceKey, defaultKey]
      : [defaultKey, planChatKey, workspaceKey];
  const apiKeys = Array.from(new Set(orderedKeys.filter(Boolean)));

  if (apiKeys.length === 0) {
    return new Response(JSON.stringify({ 
      error: `Groq API Key not configured on server${scope ? ` for scope '${scope}'` : ''}.` 
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const url = new URL(req.url);
  // Get path from query parameter (injected by netlify.toml splat) or fallback to pathname
  let cleanPath = url.searchParams.get('path') || url.pathname.replace(/^\/api\/groq/, '');
  if (!cleanPath.startsWith('/')) cleanPath = '/' + cleanPath;

  const groqEndpoint = `https://api.groq.com/openai/v1${cleanPath}`;

  try {
    const requestBody = req.method !== 'GET' ? await req.text() : undefined;
    let response: Response | null = null;

    for (let i = 0; i < apiKeys.length; i++) {
      response = await fetch(groqEndpoint, {
        method: req.method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKeys[i]}`,
        },
        body: requestBody,
      });

      const isFailoverStatus =
        response.status === 401 || response.status === 403 || response.status === 429;
      if (!isFailoverStatus || i === apiKeys.length - 1) {
        break;
      }

      console.warn(
        `[groq-proxy] Key #${i + 1} returned HTTP ${response.status}; failing over to backup key #${i + 2}.`
      );
      // Cancel unused response body before trying the next key.
      await response.body?.cancel().catch(() => {});
    }

    if (!response) {
      throw new Error("No Groq response received.");
    }

    // Handle streaming vs non-streaming response
    if (response.headers.get("Content-Type")?.includes("text/event-stream")) {
      return new Response(response.body, {
        status: response.status,
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          "Connection": "keep-alive",
          ...corsHeaders
        },
      });
    }

    const responseText = await response.text();

    return new Response(responseText, {
      status: response.status,
      headers: {
        "Content-Type": response.headers.get("Content-Type") || "application/json",
        ...corsHeaders
      },
    });
  } catch (error: any) {
    console.error("[groq-proxy] Fetch Error:", error.message);
    await captureServerException(error, { functionName: 'groq-proxy', statusCode: 500 });
    return new Response(JSON.stringify({ error: "Proxy connection error." }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', ...corsHeaders }
    });
  }
};
