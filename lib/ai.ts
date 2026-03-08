import type { ScoredJob, AIAnalysis } from "./types.js";
import type { Config } from "./config.js";

const SYSTEM_PROMPT = `Analyze this job for a developer with two profiles:

PROFILE A - Frontend & Mobile:
Experienced with React, Next.js, Vue.js, TypeScript. Mobile development with React Native
and Flutter. UI/UX sensibility, responsive design, accessibility. State management
(Redux, Zustand). Testing (Jest, Cypress, Playwright). Design systems and component libraries.

PROFILE B - Backend & Full Stack:
Node.js, Express, NestJS. REST APIs and GraphQL. Databases (PostgreSQL, MongoDB, Redis).
Cloud infrastructure (AWS, GCP, Vercel). Docker, CI/CD pipelines. Authentication (OAuth, JWT).
Real-time systems (WebSocket). Serverless architecture.

Respond in EXACTLY this format:
COMPANY: [1-2 sentences about company]
ROLE: [1-2 sentences about day-to-day work]
FIT: [1-2 sentences on why it matches]
FLAGS: [1 sentence: red flags or standout positives]`;

function buildUserPrompt(job: ScoredJob): string {
  return `Title: ${job.title}
Company: ${job.company}
Location: ${job.location}
Salary: ${job.salary}

Description:
${job.description}`;
}

function parseAIResponse(raw: string): AIAnalysis {
  const lines = raw.trim().split("\n");
  let companySummary = "";
  let roleSummary = "";
  let fitAnalysis = "";
  let flags = "";

  for (const line of lines) {
    if (line.startsWith("COMPANY:")) companySummary = line.slice(8).trim();
    else if (line.startsWith("ROLE:")) roleSummary = line.slice(5).trim();
    else if (line.startsWith("FIT:")) fitAnalysis = line.slice(4).trim();
    else if (line.startsWith("FLAGS:")) flags = line.slice(6).trim();
  }

  // If parsing failed, store raw in companySummary
  if (!companySummary && !roleSummary && !fitAnalysis) {
    return { companySummary: raw.slice(0, 500), roleSummary: "", fitAnalysis: "", flags: "", raw };
  }

  return { companySummary, roleSummary, fitAnalysis, flags, raw };
}

async function analyzeOneJob(
  job: ScoredJob,
  config: Config
): Promise<AIAnalysis | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.aiTimeoutMs);

  try {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.openRouterApiKey}`,
      },
      body: JSON.stringify({
        model: config.aiModel,
        max_tokens: config.aiMaxTokens,
        temperature: 0.3,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: buildUserPrompt(job) },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      console.error(`AI analysis failed for "${job.title}": HTTP ${response.status}`);
      return null;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: any = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (!content) {
      console.error(`AI returned empty content for "${job.title}"`);
      return null;
    }

    return parseAIResponse(content);
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      console.error(`AI analysis timed out for "${job.title}"`);
    } else {
      console.error(`AI analysis error for "${job.title}":`, err);
    }
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function analyzeTopJobs(
  jobs: ScoredJob[],
  config: Config
): Promise<(AIAnalysis | null)[]> {
  if (!config.openRouterApiKey) {
    console.log("No OPENROUTER_API_KEY — skipping AI analysis");
    return jobs.map(() => null);
  }

  console.log(`Running AI analysis on ${jobs.length} jobs...`);
  const results = await Promise.allSettled(
    jobs.map((job) => analyzeOneJob(job, config))
  );

  return results.map((r) => (r.status === "fulfilled" ? r.value : null));
}
