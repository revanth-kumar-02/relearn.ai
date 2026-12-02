import { createFallbackSVG } from "../../utils/createFallbackImage";
import { getCachedImage, cacheImage, clearOldCache } from "../../utils/db";
import { generateAI } from "./pipeline";

export interface PlanImageContext {
  planId?: string;
  title: string;
  subject?: string;
  category?: string;
  domain?: string;
  description?: string;
  difficulty?: string;
  topics?: string[];
  objectives?: string[];
  regenerate?: boolean;
}

export interface GenerateCoverOptions {
  signal?: AbortSignal;
  regenerate?: boolean;
  skipRemoteValidation?: boolean;
  skipAiConcept?: boolean;
}

const CACHE_VERSION = "v2";
const BANNED_NON_GAMING_TERMS = [
  "nano-banana",
  "nano banana",
  "hero-asset",
  "chunky 3d silhouette",
  "glossy plastic",
  "octane render",
  "robot",
  "mech",
  "armored",
  "soldier",
  "warrior",
  "cyborg",
  "cyberpunk",
  "weapon",
  "sword",
  "gun",
  "sci-fi character",
  "action figure",
  "gaming character",
];

const inFlightGenerations = new Map<string, Promise<string>>();

/**
 * Computes a deterministic 32-bit unsigned hash for seeds and cache keys.
 */
function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function normalizeContext(input: string | PlanImageContext): PlanImageContext {
  if (typeof input === "string") {
    return { title: input.trim() || "Learning Plan" };
  }
  return {
    planId: input.planId,
    title: (input.title || "Learning Plan").trim(),
    subject: input.subject?.trim(),
    category: input.category?.trim(),
    domain: input.domain?.trim(),
    description: input.description?.trim(),
    difficulty: input.difficulty?.trim(),
    topics: Array.isArray(input.topics)
      ? input.topics.map((t) => t.trim()).filter(Boolean).slice(0, 6)
      : undefined,
    objectives: Array.isArray(input.objectives)
      ? input.objectives.map((o) => o.trim()).filter(Boolean).slice(0, 4)
      : undefined,
    regenerate: input.regenerate,
  };
}

/**
 * Detects whether the learning plan is genuinely about game development.
 */
export function isGameDevelopmentContext(ctx: PlanImageContext): boolean {
  const combined = [ctx.title, ctx.subject, ctx.description, ...(ctx.topics || [])]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return /\b(game\s*dev|game\s*development|unity\s*3d|unreal\s*engine|godot|gamedev|video\s*game\s*design)\b/i.test(
    combined
  );
}

/**
 * Builds a stable, plan-scoped cache key that invalidates when plan context changes.
 */
export function buildImageCacheKey(input: string | PlanImageContext): string {
  const ctx = normalizeContext(input);
  const contextFingerprint = hashString(
    JSON.stringify({
      title: ctx.title.toLowerCase(),
      subject: (ctx.subject || "").toLowerCase(),
      difficulty: (ctx.difficulty || "").toLowerCase(),
      topics: (ctx.topics || []).map((t) => t.toLowerCase()),
    })
  ).toString(36);

  const scope = ctx.planId ? `plan:${ctx.planId}` : `anon:${hashString(ctx.title.toLowerCase()).toString(36)}`;
  return `cover:${CACHE_VERSION}:${scope}:${contextFingerprint}`;
}

/**
 * Removes gaming/robot/character tropes from prompts unless the plan is about game development.
 */
export function validateImagePrompt(prompt: string, allowGaming: boolean): string {
  let cleaned = prompt.replace(/\s+/g, " ").trim();
  if (!allowGaming) {
    for (const term of BANNED_NON_GAMING_TERMS) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      cleaned = cleaned.replace(new RegExp(`\\b${escaped}\\b`, "gi"), "");
    }
    cleaned = cleaned.replace(/\s{2,}/g, " ").trim();
  }
  return cleaned;
}

/**
 * Dynamically derives an educational visual scene from arbitrary plan metadata
 * without hardcoding individual plan titles.
 */
function synthesizeContextualScene(ctx: PlanImageContext): string {
  const combined = [
    ctx.title,
    ctx.subject,
    ctx.category,
    ctx.domain,
    ctx.description,
    ...(ctx.topics || []),
    ...(ctx.objectives || []),
  ]
    .filter(Boolean)
    .join(" ");
  const lower = combined.toLowerCase();
  const isGameDev = isGameDevelopmentContext(ctx);
  const topicsText =
    ctx.topics && ctx.topics.length > 0
      ? `incorporating visual concepts of ${ctx.topics.slice(0, 4).join(", ")}`
      : "";
  const levelTone =
    ctx.difficulty?.toLowerCase() === "beginner"
      ? "approachable, clear, foundational"
      : ctx.difficulty?.toLowerCase() === "advanced"
      ? "architectural, detailed, systems-level"
      : "structured, modern, professional";

  // Dynamically derive subject-accurate educational scenes from plan context
  let domainVisuals = `clean modern educational workspace with domain-specific diagrams, notebooks, and structured visual models representing ${ctx.subject || ctx.title}`;

  if (isGameDev) {
    domainVisuals =
      "modern game development studio desk with a 3D viewport wireframe scene, physics collider nodes, and level editor terrain on an ultrawide monitor";
  } else if (/\b(ui\/ux|ux|ui\s+design|product\s+design|design\s+principles|design\s+system|figma|wirefram|typography|usability)\b/i.test(lower)) {
    domainVisuals =
      "professional product design workspace featuring mobile and web interface wireframes, grid layout cards, typography specimen sheets, color palette swatches, and design system component boards";
  } else if (/\b(molecular\s*biology|biology|genetics|dna|rna|protein|cell\s+biology|biochem|microbiology|neuroscience)\b/i.test(lower)) {
    domainVisuals =
      "modern molecular biology research laboratory desk with 3D double-helix molecular models, glass petri dishes, precision micropipettes, and microscopic cellular structure visuals";
  } else if (/\b(digital\s*marketing|marketing|seo|content\s+strategy|branding|social\s+media|conversion|growth)\b/i.test(lower)) {
    domainVisuals =
      "modern digital marketing strategy studio featuring campaign funnel diagrams, audience analytics charts, editorial moodboards, and clean media planning displays";
  } else if (/\bc#\b|\bc-sharp\b|\bcsharp\b|\.net\b/i.test(lower)) {
    domainVisuals =
      "clean software engineering workstation displaying structured C-Sharp (.NET) class hierarchies, object-oriented module blocks, and a calm dark-slate IDE editor on a crisp monitor";
  } else if (/\bc\s+programming\b|\bbeginner\s+c\b|\blanguage\s+c\b|\bpointers?\b|\bmalloc\b/i.test(lower) && !/\bc\+\+|\bc#|css/i.test(lower)) {
    domainVisuals =
      "minimalist systems programming desk showing low-level memory address blocks, pointer diagrams, and a clean C code editor on a matte studio monitor";
  } else if (/\bpython\b/i.test(lower)) {
    domainVisuals =
      "bright modern coding workspace with clean Python script modules, interactive notebook cells, and clear geometric flowcharts on a sleek display";
  } else if (/\bandroid\b|\bkotlin\b|\bflutter\b|\bios\b|\bswift\b|\bmobile\b/i.test(lower)) {
    domainVisuals =
      "mobile app engineering desk with a clean smartphone UI wireframe prototype beside structured component code on a studio monitor";
  } else if (/\bsql\b|\bdatabase\b|\bpostgres\b|\bmysql\b|\bsqlite\b|\bschema\b/i.test(lower)) {
    domainVisuals =
      "clean database engineering workstation showing relational table schemas, entity-relationship connections, and structured query results on a crisp display";
  } else if (/\bmachine\s*learning\b|\bdeep\s*learning\b|\bneural\b|\bartificial\s+intelligence\b|\bmodel\s+training\b/i.test(lower)) {
    domainVisuals =
      "modern research desk featuring layered neural network node graphs, loss-curve training charts, and mathematical vector diagrams on an editorial display";
  } else if (/\bdata\s*analy|\banalytics\b|\btableau\b|\bpower\s*bi\b|\bpandas\b|\bdata\s+visual/i.test(lower)) {
    domainVisuals =
      "clean data analytics workspace displaying multi-chart dashboards, bar and scatter plots, and structured statistical tables in warm natural daylight";
  } else if (/\bcyber\s*security\b|\bsecurity\b|\bnetwork\s*defense\b|\bpenetration\b|\bencryption\b/i.test(lower)) {
    domainVisuals =
      "defensive cybersecurity operations desk showing encrypted network topology diagrams, firewall shield layers, and packet inspection telemetry";
  } else if (/\b(cloud|aws|azure|gcp|docker|kubernetes|devops|terraform)\b/i.test(lower)) {
    domainVisuals =
      "cloud architecture workstation showing distributed server cluster diagrams, container orchestration nodes, and clean infrastructure pipelines";
  } else if (/\bweb\b|\bhtml\b|\bcss\b|\bjavascript\b|\breact\b|\bfrontend\b/i.test(lower)) {
    domainVisuals =
      "modern web development studio showing responsive browser layout wireframes, UI grid components, and clean frontend code on a wide display";
  }

  const exclusions = isGameDev
    ? "No readable text, no watermarks, no weapons."
    : "No humanoid robots, no armored soldiers, no sci-fi game characters, no weapons, no readable text, no title overlays, no fabricated logos.";

  return validateImagePrompt(
    `Editorial educational illustration of ${domainVisuals}${topicsText ? `, ${topicsText}` : ""}. Aesthetic: ${levelTone}, warm studio lighting, clean architectural composition, soft depth of field, high-resolution modern editorial photography. ${exclusions}`,
    isGameDev
  );
}

/**
 * Optionally refines the visual prompt using the configured text LLM,
 * falling back cleanly to synthesizeContextualScene if offline or unauthenticated.
 */
async function buildAiRefinedScene(ctx: PlanImageContext): Promise<string | null> {
  if (typeof window === "undefined") return null;

  const isGameDev = isGameDevelopmentContext(ctx);
  const meta = [
    `Title: ${ctx.title}`,
    ctx.subject ? `Subject: ${ctx.subject}` : "",
    ctx.difficulty ? `Level: ${ctx.difficulty}` : "",
    ctx.topics?.length ? `Key Topics: ${ctx.topics.join(", ")}` : "",
    ctx.description ? `Summary: ${ctx.description.slice(0, 180)}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);

  try {
    const res = await generateAI({
      task: "chatbot",
      prompt: `Convert this learning plan into a concise 1-sentence visual scene prompt for an image generator.
Rules:
- Depict real, subject-accurate educational imagery (workstation, diagrams, charts, hardware, code structure, or architecture).
- ${isGameDev ? "Game development studio visuals are allowed." : "NEVER include robots, armored characters, soldiers, sci-fi figures, weapons, or gaming imagery."}
- Do NOT include text overlays or logos.

${meta}`,
      systemPrompt:
        "You write concise, photorealistic editorial image prompts for educational course covers. Output ONLY the 1-sentence image prompt.",
      options: { temperature: 0.2 },
    });

    const text = (res?.text || "").replace(/\s+/g, " ").trim();
    if (text.length >= 24 && text.length <= 420) {
      return validateImagePrompt(text, isGameDev);
    }
  } catch {
    // Silent fallback to deterministic synthesizer
  } finally {
    clearTimeout(timeout);
  }
  return null;
}

/**
 * Builds the final context-aware prompt and Pollinations URL for a learning plan.
 */
export async function buildContextAwareImagePrompt(
  input: string | PlanImageContext,
  options?: { skipAiConcept?: boolean }
): Promise<{ prompt: string; url: string; seed: number; isGameDev: boolean }> {
  const ctx = normalizeContext(input);
  const isGameDev = isGameDevelopmentContext(ctx);

  const aiScene = options?.skipAiConcept ? null : await buildAiRefinedScene(ctx);
  const prompt = aiScene || synthesizeContextualScene(ctx);

  const seedInput = `${ctx.planId || ctx.title}:${ctx.subject || ""}:${ctx.regenerate ? Date.now() : "stable"}`;
  const seed = (hashString(seedInput) % 900000) + 100000;

  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=1280&height=720&seed=${seed}&model=flux&nologo=true`;
  return { prompt, url, seed, isGameDev };
}

/**
 * Verifies that a generated image URL resolves cleanly in the browser before caching.
 */
function verifyImageLoads(url: string, signal?: AbortSignal, timeoutMs = 25000): Promise<boolean> {
  if (typeof window === "undefined" || typeof Image === "undefined") {
    return Promise.resolve(true);
  }

  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;

    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", onAbort);
      img.onload = null;
      img.onerror = null;
      resolve(ok);
    };

    const onAbort = () => finish(false);
    if (signal?.aborted) {
      finish(false);
      return;
    }
    signal?.addEventListener("abort", onAbort);

    const timer = setTimeout(() => finish(false), timeoutMs);
    img.onload = () => finish(img.naturalWidth > 0);
    img.onerror = () => finish(false);
    img.src = url;
  });
}

const setCache = async (cacheKey: string, url: string) => {
  await cacheImage(cacheKey, url);
  await clearOldCache(100);
};

export const generatePlanCoverImage = async (
  input: string | PlanImageContext,
  signalOrOptions?: AbortSignal | GenerateCoverOptions
): Promise<string> => {
  const ctx = normalizeContext(input);
  const opts: GenerateCoverOptions =
    signalOrOptions instanceof AbortSignal
      ? { signal: signalOrOptions }
      : signalOrOptions || {};

  const regenerate = Boolean(opts.regenerate || ctx.regenerate);
  const cacheKey = buildImageCacheKey(ctx);

  if (!regenerate) {
    const cached = await getCachedImage(cacheKey);
    if (cached) {
      return cached;
    }
  }

  const existingInFlight = inFlightGenerations.get(cacheKey);
  if (existingInFlight && !regenerate) {
    return existingInFlight;
  }

  const generationPromise = (async () => {
    try {
      const { url } = await buildContextAwareImagePrompt(
        { ...ctx, regenerate },
        { skipAiConcept: opts.skipAiConcept }
      );

      if (opts.signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }

      if (!opts.skipRemoteValidation) {
        const loaded = await verifyImageLoads(url, opts.signal);
        if (!loaded) {
          return createFallbackSVG(ctx.title, ctx.subject);
        }
      }

      await setCache(cacheKey, url);
      return url;
    } catch (e: any) {
      if (e?.message === "AbortError" || e?.name === "AbortError") {
        throw e;
      }
      return createFallbackSVG(ctx.title, ctx.subject);
    } finally {
      inFlightGenerations.delete(cacheKey);
    }
  })();

  inFlightGenerations.set(cacheKey, generationPromise);
  return generationPromise;
};

export const getCoverGenerationInfo = () => ({
  engine: "Context-Aware Flux & Vector Fallback Engine",
  capabilities: [
    "Context Extraction",
    "Prompt Guardrails",
    "Plan-Scoped Caching",
    "Load Verification",
    "Subject SVG Fallback",
  ],
  isOperational: true,
});
