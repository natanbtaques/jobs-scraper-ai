import type { ScoredJob, AIAnalysis, StoredPost, PostAnalysis } from "./types.js";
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

const RETRYABLE_STATUSES = new Set([429, 503]);

// The free tier answers 503 "high demand" or 429 in short bursts; a retry a few seconds later usually succeeds
async function requestCompletion(config: Config, body: object): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), config.aiTimeoutMs);
    try {
      const response = await fetch(config.aiApiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.aiApiKey}` },
        body: JSON.stringify({ model: config.aiModel, ...body }),
        signal: controller.signal,
      });
      if (!RETRYABLE_STATUSES.has(response.status) || attempt >= config.aiMaxAttempts) return response;
      console.log(`AI returned HTTP ${response.status}, retrying (attempt ${attempt + 1}/${config.aiMaxAttempts})`);
    } finally {
      clearTimeout(timeout);
    }
    await new Promise((resolve) => setTimeout(resolve, config.aiRetryDelayMs * attempt));
  }
}

async function analyzeOneJob(
  job: ScoredJob,
  config: Config
): Promise<AIAnalysis | null> {
  try {
    const response = await requestCompletion(config, {
      max_tokens: config.aiMaxTokens,
      temperature: 0.3,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: buildUserPrompt(job) },
      ],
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
  }
}

export async function analyzeTopJobs(
  jobs: ScoredJob[],
  config: Config
): Promise<(AIAnalysis | null)[]> {
  if (!config.aiApiKey) {
    console.log("No GEMINI_API_KEY — skipping AI analysis");
    return jobs.map(() => null);
  }

  console.log(`Running AI analysis on ${jobs.length} jobs...`);
  const results = await Promise.allSettled(
    jobs.map((job) => analyzeOneJob(job, config))
  );

  return results.map((r) => (r.status === "fulfilled" ? r.value : null));
}

const POST_CLASSIFIER_PROMPT = `You classify LinkedIn posts for a Brazilian mid-level (pleno) developer focused on
frontend and mobile with React, Next.js, React Native, Vue, TypeScript and JavaScript.

A position fits ONLY if it is fully remote and one of these is true:
- Frontend or mobile role with any framework (React, Next.js, React Native, Vue, Angular, Flutter, native iOS/Android).
- Fullstack role whose backend is Node.js/TypeScript/JavaScript or Python (or not stated), with any frontend framework.

It does NOT fit when: the backend or main language is Java, .NET, C#, PHP, Go or Ruby (even with a
JavaScript frontend); the role is about SharePoint, Power Platform, SAP, low-code, data, QA, DevOps, design,
architecture, management or leadership; the role is hybrid or onsite; it requires
6 or more years of experience (he has about 5; ranges like "3-7 years" are fine); it is exclusive to people
with disabilities (PcD) — postings merely open to PcD are fine. A salary below market is NOT a reason to reject.

Answer ONLY with a JSON object, no markdown:
{"isJobPost": boolean, "matchesProfile": boolean, "role": string, "seniority": string, "workModel": string, "stack": string, "summary": string}

- isJobPost: true only if the post announces at least one open position. False for people looking for work,
  career tips, events, courses, portfolios or generic company news.
- matchesProfile: true only if isJobPost is true and at least one position fits the profile above.
- role: job title as written in the post ("" if none).
- seniority: "junior", "pleno", "senior" or "" if not stated.
- workModel: "remoto", "híbrido", "presencial" or "" if not stated.
- stack: main technologies required, comma-separated, max 6.
- summary: one sentence in Brazilian Portuguese with the most useful detail (salary, contract type, company, how to apply).`;

// The model sometimes appends text or a second object after the JSON; parse the first complete object.
function parseFirstJsonObject(text: string): unknown {
  const start = text.indexOf("{");
  if (start === -1) return null;
  for (let end = text.indexOf("}", start); end !== -1; end = text.indexOf("}", end + 1)) {
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch {
      continue;
    }
  }
  return null;
}

function asPostAnalysis(value: unknown): PostAnalysis | null {
  if (value === null || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (typeof v.isJobPost !== "boolean" || typeof v.matchesProfile !== "boolean") return null;
  const text = (field: unknown) => (typeof field === "string" ? field.trim() : "");
  // The model occasionally ignores the work-model rule; enforce it on the extracted field
  const notRemote = /^(presencial|h[íi]brido)$/.test(text(v.workModel).toLowerCase());
  return {
    isJobPost: v.isJobPost,
    matchesProfile: v.isJobPost && v.matchesProfile && !notRemote,
    role: text(v.role),
    seniority: text(v.seniority),
    workModel: text(v.workModel),
    stack: text(v.stack),
    summary: text(v.summary),
  };
}

export async function classifyPost(post: StoredPost, config: Config): Promise<PostAnalysis | null> {
  if (!config.aiApiKey) return null;

  try {
    const response = await requestCompletion(config, {
      max_tokens: 300,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: POST_CLASSIFIER_PROMPT },
        { role: "user", content: `Author: ${post.authorName} — ${post.authorHeadline}\n\nPost:\n${post.content}` },
      ],
    });

    if (!response.ok) {
      console.error(`Post classification failed for ${post.id}: HTTP ${response.status}`);
      return null;
    }

    const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    const analysis = asPostAnalysis(parseFirstJsonObject(data.choices?.[0]?.message?.content ?? ""));
    if (!analysis) console.error(`Post classification returned no valid JSON for ${post.id}`);
    return analysis;
  } catch (err) {
    console.error(`Post classification error for ${post.id}:`, err instanceof Error ? err.message : err);
    return null;
  }
}
