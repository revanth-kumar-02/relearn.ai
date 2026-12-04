import type { Context, Config } from "@netlify/functions";
import { createClient } from "@supabase/supabase-js";

let supabaseClient: any = null;

function getSupabase() {
  if (supabaseClient) return supabaseClient;
  
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
  
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error("Supabase environment variables (SUPABASE_URL / VITE_SUPABASE_URL and SUPABASE_ANON_KEY / VITE_SUPABASE_ANON_KEY) are missing in the Netlify environment.");
  }
  
  supabaseClient = createClient(supabaseUrl, supabaseAnonKey);
  return supabaseClient;
}

const ALLOWED_ORIGINS = [
  "https://relearn-ai.netlify.app",
  "https://relearn.ai",
  "http://localhost:3000",
  "http://localhost:5173",
  "http://localhost:8888"
];

/**
 * ─────────────────────────────────────────────────────────────────
 *  Netlify Serverless Function — YouTube API Proxy
 * ─────────────────────────────────────────────────────────────────
 *
 *  Keeps the YouTube Data API key server-side so it is never
 *  exposed in the client-side JavaScript bundle.
 *
 *  The client sends:
 *    POST /api/youtube  { endpoint: "search" | "videos", params: {...} }
 *
 *  This function appends the secret API key and forwards the
 *  request to Google, returning the JSON response.
 * ─────────────────────────────────────────────────────────────────
 */

const YOUTUBE_API_URL = "https://www.googleapis.com/youtube/v3";

export default async (req: Request, _context: Context) => {
  const origin = req.headers.get("origin") || "";
  const isAllowedOrigin = ALLOWED_ORIGINS.includes(origin);
  const corsHeaders = {
    "Access-Control-Allow-Origin": isAllowedOrigin ? origin : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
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
    console.error("[youtube-proxy] Configuration Error:", err.message);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const token = authHeader.replace("Bearer ", "");
  const { data: { user }, error: authError } = await supabase.auth.getUser(token);

  if (authError || !user) {
    console.error("[youtube-proxy] Auth Error:", authError?.message);
    return new Response(JSON.stringify({ error: "Unauthorized: Invalid token" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  // Only allow POST
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  const apiKeys = Array.from(new Set([
    (process.env.YOUTUBE_API_KEY || process.env.VITE_YOUTUBE_API_KEY || "").trim(),
    (process.env.YOUTUBE_API_KEY_2 || process.env.VITE_YOUTUBE_API_KEY_2 || "").trim(),
  ].filter(Boolean)));
  if (apiKeys.length === 0) {
    return new Response(
      JSON.stringify({ error: { message: "YouTube API key is not configured on the server." } }),
      { status: 500, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  }

  try {
    const body = await req.json();
    const { endpoint, params } = body as {
      endpoint: "search" | "videos";
      params: Record<string, string>;
    };

    if (!endpoint || !params) {
      return new Response(
        JSON.stringify({ error: { message: "Missing 'endpoint' or 'params' in request body." } }),
        { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    // Whitelist allowed endpoints
    if (!["search", "videos"].includes(endpoint)) {
      return new Response(
        JSON.stringify({ error: { message: `Invalid endpoint: "${endpoint}"` } }),
        { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    // Build the Google API URL — inject the secret key server-side with automatic quota failover
    let finalStatus = 500;
    let finalData: any = null;
    for (let i = 0; i < apiKeys.length; i++) {
      const searchParams = new URLSearchParams({ ...params, key: apiKeys[i] });
      const googleUrl = `${YOUTUBE_API_URL}/${endpoint}?${searchParams}`;
      const googleRes = await fetch(googleUrl);
      finalData = await googleRes.json();
      finalStatus = googleRes.status;
      if (googleRes.ok || (googleRes.status !== 403 && googleRes.status !== 429)) {
        break;
      }
    }

    if (finalStatus < 200 || finalStatus >= 300) {
      return new Response(JSON.stringify(finalData), {
        status: finalStatus,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    return new Response(JSON.stringify(finalData), {
      status: 200,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  } catch (err: any) {
    console.error("[youtube-proxy] Error:", err);
    return new Response(
      JSON.stringify({ error: { message: err?.message || "Internal server error" } }),
      { status: 500, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  }
};

export const config: Config = {
  path: "/api/youtube",
};
