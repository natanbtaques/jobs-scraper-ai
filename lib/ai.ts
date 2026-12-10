import type { ScoredJob, AIAnalysis, StoredPost, PostAnalysis } from "./types.js";
import type { AIProvider, Config } from "./config.js";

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

interface CompletionRequest {
  maxTokens: number;
  temperature: number;
  json: boolean;
  messages: { role: "system" | "user"; content: string }[];
}

const RETRYABLE_STATUSES = new Set([429, 503]);

async function requestFromProvider(
  provider: AIProvider,
  config: Config,
  request: CompletionRequest,
  label: string
): Promise<string | null> {
  for (let attempt = 1; attempt <= provider.maxAttempts; attempt++) {
    if (attempt > 1) await new Promise((resolve) => setTimeout(resolve, config.aiRetryDelayMs));
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), provider.timeoutMs);
    try {
      const response = await fetch(provider.apiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${provider.apiKey}` },
        body: JSON.stringify({
          model: provider.model,
          max_tokens: request.maxTokens + provider.reasoningTokens,
          temperature: request.temperature,
          ...(request.json ? { response_format: { type: "json_object" } } : {}),
          ...provider.extraBody,
          messages: request.messages,
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        console.error(`${provider.name} returned HTTP ${response.status} for ${label} (attempt ${attempt}/${provider.maxAttempts})`);
        if (RETRYABLE_STATUSES.has(response.status)) continue;
        return null;
      }
      const data = (await response.json()) as { choices?: { message?: { content?: string | null } }[] };
      const content = data.choices?.[0]?.message?.content;
      if (content) return content;
      console.error(`${provider.name} returned empty content for ${label}`);
      return null;
    } catch (err) {
      const reason = err instanceof Error && err.name === "AbortError" ? "timed out" : err instanceof Error ? err.message : String(err);
      console.error(`${provider.name} ${reason} for ${label} (attempt ${attempt}/${provider.maxAttempts})`);
    } finally {
      clearTimeout(timeout);
    }
  }
  return null;
}

// Free tiers fail in bursts (OpenRouter's daily cap, Gemini's 503 "high demand"), so each call falls through
// the providers in order until one gives a usable answer
async function completeWithFallback<T>(
  config: Config,
  request: CompletionRequest,
  parse: (content: string) => T | null,
  label: string
): Promise<T | null> {
  for (const provider of config.aiProviders) {
    const content = await requestFromProvider(provider, config, request, label);
    if (content === null) continue;
    const result = parse(content);
    if (result !== null) return result;
    console.error(`${provider.name} returned an unusable answer for ${label}`);
  }
  return null;
}

function analyzeOneJob(job: ScoredJob, config: Config): Promise<AIAnalysis | null> {
  return completeWithFallback(
    config,
    {
      maxTokens: config.aiMaxTokens,
      temperature: 0.3,
      json: false,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: buildUserPrompt(job) },
      ],
    },
    parseAIResponse,
    `job "${job.title}"`
  );
}

export async function analyzeTopJobs(
  jobs: ScoredJob[],
  config: Config
): Promise<(AIAnalysis | null)[]> {
  if (config.aiProviders.length === 0) {
    console.log("No OPENROUTER_API_KEY or GEMINI_API_KEY — skipping AI analysis");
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

export function classifyPost(post: StoredPost, config: Config): Promise<PostAnalysis | null> {
  return completeWithFallback(
    config,
    {
      maxTokens: 300,
      temperature: 0,
      json: true,
      messages: [
        { role: "system", content: POST_CLASSIFIER_PROMPT },
        { role: "user", content: `Author: ${post.authorName} — ${post.authorHeadline}\n\nPost:\n${post.content}` },
      ],
    },
    (content) => asPostAnalysis(parseFirstJsonObject(content)),
    `post ${post.id}`
  );
}
