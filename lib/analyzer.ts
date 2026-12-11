import type { Config } from "./config.js";
import type { AIAnalysis, JobTrack, KeywordMatch, ScoredJob, StoredJob } from "./types.js";

// The API rejects a whole batch over one invalid field, so values it would refuse are left out instead.
// The id excludes the random `${Date.now()}-${Math.random()}` fallback from normalizeJob, which has a dot.
const EXTERNAL_ID = /^[A-Za-z0-9_-]{1,100}$/;
const NO_SALARY = "Not listed";

interface AnalyzerJobIn {
  title: string;
  company: string;
  location: string;
  description: string;
  salary?: string;
  url?: string;
  external_id?: string;
  posted_at?: string;
}

interface AnalyzerResult {
  duplicate: boolean;
  market: "brazil" | "international";
  score: number;
  qualified: boolean;
  track: JobTrack;
  frontend_score: number;
  backend_score: number;
  breakdown: { keywords: KeywordMatch[] };
  ai_analysis: { company: string; role: string; fit: string; flags: string } | null;
}

export interface RankedJobs {
  brazil: ScoredJob[];
  abroad: ScoredJob[];
  aiAnalyses: Map<string, AIAnalysis | null>;
}

export function isAnalyzerEnabled(config: Config): boolean {
  return config.analyzerApiUrl !== "" && config.analyzerApiKey !== "";
}

// Wakes the Lambda and the Neon database while the dataset downloads, so the real call skips the cold start
export function warmUpAnalyzer(config: Config): void {
  fetch(`${config.analyzerApiUrl}/health`).catch(() => undefined);
}

function toAnalyzerJob(job: StoredJob): AnalyzerJobIn {
  const salary = job.salary.trim();
  const url = job.url.trim();
  const postedAt = job.postedAt.trim();
  return {
    title: job.title.trim().slice(0, 300) || "Unknown Title",
    company: job.company.trim().slice(0, 200) || "Unknown Company",
    location: job.location.trim().slice(0, 200),
    description: job.description.slice(0, 20000),
    ...(salary && salary !== NO_SALARY ? { salary: salary.slice(0, 200) } : {}),
    ...(/^https?:\/\//i.test(url) && url.length <= 2048 ? { url } : {}),
    ...(EXTERNAL_ID.test(job.id) ? { external_id: job.id } : {}),
    ...(postedAt ? { posted_at: postedAt.slice(0, 50) } : {}),
  };
}

async function postBatch(jobs: StoredJob[], config: Config, signal: AbortSignal): Promise<AnalyzerResult[]> {
  const response = await fetch(`${config.analyzerApiUrl}/api/analyze/batch`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": config.analyzerApiKey },
    body: JSON.stringify({ jobs: jobs.map(toAnalyzerJob) }),
    signal,
  });
  if (!response.ok) throw new Error(`Analyzer API returned HTTP ${response.status}`);
  const body = (await response.json()) as { results?: AnalyzerResult[] };
  if (!Array.isArray(body.results) || body.results.length !== jobs.length) {
    throw new Error("Analyzer API returned an unexpected body");
  }
  return body.results;
}

// Scores, stores and analyzes the jobs in the analyzer API, then ranks them the same way collect.ts does locally
export async function rankWithAnalyzer(jobs: StoredJob[], config: Config): Promise<RankedJobs> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.analyzerTimeoutMs);
  const results: AnalyzerResult[] = [];
  try {
    for (let start = 0; start < jobs.length; start += config.analyzerBatchSize) {
      const batch = jobs.slice(start, start + config.analyzerBatchSize);
      results.push(...(await postBatch(batch, config, controller.signal)));
    }
  } catch (err) {
    if (controller.signal.aborted) throw new Error(`Analyzer API timed out after ${config.analyzerTimeoutMs} ms`);
    throw err;
  } finally {
    clearTimeout(timeout);
  }

  const brazil: ScoredJob[] = [];
  const abroad: ScoredJob[] = [];
  const aiAnalyses = new Map<string, AIAnalysis | null>();
  jobs.forEach((job, i) => {
    const result = results[i];
    // A duplicate was stored, and notified, by an earlier run
    if (result.duplicate || !result.qualified) return;
    const scored: ScoredJob = {
      ...job,
      score: result.score,
      frontendScore: result.frontend_score,
      backendScore: result.backend_score,
      track: result.track,
      matchedKeywords: result.breakdown.keywords,
    };
    (result.market === "brazil" ? brazil : abroad).push(scored);
    if (result.ai_analysis) {
      const ai = result.ai_analysis;
      aiAnalyses.set(job.id, { companySummary: ai.company, roleSummary: ai.role, fitAnalysis: ai.fit, flags: ai.flags, raw: "" });
    }
  });

  const byScore = (a: ScoredJob, b: ScoredJob) => b.score - a.score;
  return {
    brazil: brazil.sort(byScore).slice(0, config.maxBrazilJobs),
    abroad: abroad.sort(byScore).slice(0, config.maxAbroadJobs),
    aiAnalyses,
  };
}
