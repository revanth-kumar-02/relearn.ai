import assert from "node:assert/strict";
import {
  buildContextAwareImagePrompt,
  buildImageCacheKey,
  isGameDevelopmentContext,
  type PlanImageContext,
} from "../imageService";
import { createFallbackSVG } from "../../../utils/createFallbackImage";

const TEST_PLANS: PlanImageContext[] = [
  {
    planId: "plan-1",
    title: "30-Day Beginner C Programming",
    subject: "C Programming",
    difficulty: "Beginner",
    topics: ["Pointers & Memory", "Arrays & Strings", "Structs", "File I/O"],
  },
  {
    planId: "plan-2",
    title: "30-Day Beginner C# Learning Plan",
    subject: "C# Programming",
    difficulty: "Beginner",
    topics: ["Classes & Objects", ".NET Types", "LINQ Basics", "Async/Await"],
  },
  {
    planId: "plan-3",
    title: "Python for Beginners",
    subject: "Python",
    difficulty: "Beginner",
    topics: ["Variables & Loops", "Functions", "Dictionaries", "File Handling"],
  },
  {
    planId: "plan-4",
    title: "Data Analyst for Beginners",
    subject: "Data Analytics",
    difficulty: "Beginner",
    topics: ["Data Cleaning", "Exploratory Charts", "KPI Dashboards", "Pivot Tables"],
  },
  {
    planId: "plan-5",
    title: "Machine Learning Fundamentals",
    subject: "Machine Learning",
    difficulty: "Intermediate",
    topics: ["Linear Regression", "Gradient Descent", "Neural Networks", "Model Evaluation"],
  },
  {
    planId: "plan-6",
    title: "Web Development Bootcamp",
    subject: "Web Development",
    difficulty: "Beginner",
    topics: ["Semantic HTML", "CSS Grid & Flexbox", "DOM Events", "REST APIs"],
  },
  {
    planId: "plan-7",
    title: "Cybersecurity Fundamentals",
    subject: "Cybersecurity",
    difficulty: "Beginner",
    topics: ["Network Defense", "Firewalls", "Encryption", "Threat Modeling"],
  },
  {
    planId: "plan-8",
    title: "Android Development with Kotlin",
    subject: "Android & Kotlin",
    difficulty: "Intermediate",
    topics: ["Jetpack Compose", "ViewModel", "Coroutines", "Room Database"],
  },
  {
    planId: "plan-9",
    title: "Game Development with Unity",
    subject: "Game Development",
    difficulty: "Intermediate",
    topics: ["3D Scene Graph", "Physics Colliders", "Shaders", "Input Loop"],
  },
  {
    planId: "plan-10",
    title: "SQL for Beginners",
    subject: "SQL Databases",
    difficulty: "Beginner",
    topics: ["SELECT & WHERE", "JOINs", "GROUP BY", "Schema Design"],
  },
  {
    planId: "plan-11",
    title: "14-Day Beginner UI/UX Design Principles Curriculum",
    subject: "Design",
    category: "Design",
    difficulty: "Beginner",
    topics: ["Design Thinking", "Wireframing", "Typography", "Color Systems"],
  },
  {
    planId: "plan-12",
    title: "Molecular Biology Essentials",
    subject: "Molecular Biology",
    difficulty: "Intermediate",
    topics: ["DNA Replication", "Gene Expression", "Protein Folding"],
  },
  {
    planId: "plan-13",
    title: "Digital Marketing Strategy",
    subject: "Digital Marketing",
    difficulty: "Beginner",
    topics: ["SEO", "Content Funnels", "Audience Analytics"],
  },
];

const BANNED_NON_GAMING_RE = /\b(nano-banana|hero-asset|chunky 3d silhouette|glossy plastic|octane render|armored|robot|mech|soldier|cyborg|weapon)\b/i;

async function runTests() {
  const results: Array<{
    title: string;
    prompt: string;
    url: string;
    cacheKey: string;
    isGameDev: boolean;
    latencyMs: number;
  }> = [];

  for (const plan of TEST_PLANS) {
    const t0 = performance.now();
    const { prompt, url, isGameDev } = await buildContextAwareImagePrompt(plan, {
      skipAiConcept: true,
    });
    const latencyMs = Number((performance.now() - t0).toFixed(2));
    const cacheKey = buildImageCacheKey(plan);

    // Strip the explicit negative exclusion clause before checking for banned visual words
    const positiveScene = prompt.split("No humanoid robots")[0];

    if (!isGameDev) {
      assert.equal(
        BANNED_NON_GAMING_RE.test(positiveScene),
        false,
        `Non-gaming plan "${plan.title}" contained banned visual term in: ${positiveScene}`
      );
    }

    assert.ok(url.startsWith("https://image.pollinations.ai/prompt/"), "Expected direct Pollinations image URL");
    const svgFallback = createFallbackSVG(plan.title, plan.subject);
    assert.ok(svgFallback.startsWith("data:image/svg+xml;base64,"), "Expected valid base64 SVG fallback");
    const decodedSvg = Buffer.from(svgFallback.replace("data:image/svg+xml;base64,", ""), "base64").toString("utf8");
    assert.equal(/<text\b/i.test(decodedSvg), false, "Fallback SVG must not embed text behind frontend titles");

    results.push({ title: plan.title, prompt, url, cacheKey, isGameDev, latencyMs });
  }

  // Verify C and C# produce distinct prompts, URLs, and cache keys
  const cResult = results[0];
  const csharpResult = results[1];
  assert.notEqual(cResult.prompt, csharpResult.prompt, "C and C# prompts must be distinct");
  assert.notEqual(cResult.cacheKey, csharpResult.cacheKey, "C and C# cache keys must be distinct");
  assert.notEqual(cResult.url, csharpResult.url, "C and C# URLs must be distinct");

  // Verify Game Development is the only plan flagged as game dev
  assert.equal(isGameDevelopmentContext(TEST_PLANS[8]), true);
  assert.equal(isGameDevelopmentContext(TEST_PLANS[1]), false);

  // Verify context change invalidates cache key
  const editedKey = buildImageCacheKey({ ...TEST_PLANS[1], difficulty: "Advanced" });
  assert.notEqual(editedKey, csharpResult.cacheKey, "Editing difficulty must invalidate cache key");

  // Verify UI/UX Design produces design-workspace visual prompt (wireframes/typography)
  const uiuxResult = results[10];
  assert.ok(/wireframe|typography|design system/i.test(uiuxResult.prompt), "UI/UX prompt must depict design visuals");

  // Verify Molecular Biology produces biology/laboratory visual prompt
  const bioResult = results[11];
  assert.ok(/molecular|biology|laboratory/i.test(bioResult.prompt), "Biology prompt must depict biology visuals");

  console.log(`ALL ${TEST_PLANS.length} LEARNING PLAN IMAGE PIPELINE TESTS PASSED`);
  console.log(JSON.stringify(results.map(r => ({
    title: r.title,
    cacheKey: r.cacheKey,
    isGameDev: r.isGameDev,
    latencyMs: r.latencyMs,
    promptPreview: r.prompt.slice(0, 120) + "...",
  })), null, 2));
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
