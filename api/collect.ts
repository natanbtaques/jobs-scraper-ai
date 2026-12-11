import { waitUntil } from "@vercel/functions";
import { getConfig } from "../lib/config.js";
import type { Config } from "../lib/config.js";
import { loadJobs, saveJobs, mergeJobs } from "../lib/storage.js";
import { scoreJobs } from "../lib/scoring.js";
import { analyzeTopJobs } from "../lib/ai.js";
import { notifyNewJobs, notifyError } from "../lib/discord.js";
import { isAnalyzerEnabled, rankWithAnalyzer, warmUpAnalyzer } from "../lib/analyzer.js";
import type { RankedJobs } from "../lib/analyzer.js";
import type { StoredJob, AIAnalysis } from "../lib/types.js";

export const config = { maxDuration: 60 };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalizeJob(raw: any, datasetId: string): StoredJob {
  const salaryInfo = Array.isArray(raw.salaryInfo)
    ? raw.salaryInfo.filter(Boolean).join(", ")
    : String(raw.salaryInfo ?? "");

  return {
    id: String(raw.id ?? raw.jobId ?? `${Date.now()}-${Math.random()}`),
    title: String(raw.title ?? "Unknown Title"),
    company: String(raw.companyName ?? raw.company ?? "Unknown Company"),
    location: String(raw.location ?? "Unknown"),
    url: String(raw.link ?? raw.url ?? ""),
    salary: salaryInfo || String(raw.salary ?? "Not listed"),
    description: String(raw.descriptionText ?? raw.description ?? "").slice(0, 5000),
    postedAt: String(raw.postedAt ?? ""),
    applicants: String(raw.applicantsCount ?? raw.applicants ?? ""),
    scrapedAt: new Date().toISOString(),
    searchQuery: datasetId,
  };
}

function isBrazilLocation(location: string): boolean {
  const loc = (location || "").toLowerCase();
  return /brazil|brasil|são paulo|sao paulo|rio de janeiro|curitiba|belo horizonte|brasília|brasilia|recife|salvador|fortaleza|porto alegre|florianópolis|florianopolis|campinas|goiânia|goiania|manaus|belém|belem|vitória|joão pessoa|joao pessoa|natal|maceió|maceio/.test(loc);
}

async function rankLocally(newJobs: StoredJob[], cfg: Config, withAI: boolean): Promise<RankedJobs> {
  const newBrazilJobs = newJobs.filter((j) => isBrazilLocation(j.location));
  const newIntlJobs = newJobs.filter((j) => !isBrazilLocation(j.location));
  const brazil = scoreJobs(newBrazilJobs, "brazil").slice(0, cfg.maxBrazilJobs);
  const abroad = scoreJobs(newIntlJobs, "intl").slice(0, cfg.maxAbroadJobs);
  if (!withAI) return { brazil, abroad, aiAnalyses: new Map() };

  const top5 = [...brazil, ...abroad].sort((a, b) => b.score - a.score).slice(0, 5);
  const aiResults = await analyzeTopJobs(top5, cfg);
  const aiAnalyses = new Map<string, AIAnalysis | null>(top5.map((j, i) => [j.id, aiResults[i]]));
  return { brazil, abroad, aiAnalyses };
}

async function rankNewJobs(newJobs: StoredJob[], cfg: Config): Promise<RankedJobs> {
  if (!isAnalyzerEnabled(cfg)) return rankLocally(newJobs, cfg, true);
  if (newJobs.length === 0) return { brazil: [], abroad: [], aiAnalyses: new Map() };
  try {
    return await rankWithAnalyzer(newJobs, cfg);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("Analyzer API failed, scoring locally:", message);
    try {
      await notifyError(cfg.discordWebhookUrl, `Analyzer API failed (${message}). Jobs were scored locally, without AI.`);
    } catch {}
    // Local AI can take 42 s, which no longer fits in the 60 s function after waiting for the API
    return rankLocally(newJobs, cfg, false);
  }
}

async function processDataset(datasetId: string, cfg: Config): Promise<void> {
  try {
    if (isAnalyzerEnabled(cfg)) warmUpAnalyzer(cfg);
    const apifyUrl = `https://api.apify.com/v2/datasets/${datasetId}/items?token=${cfg.apifyToken}`;
    const res = await fetch(apifyUrl);
    if (!res.ok) throw new Error(`Failed to fetch dataset: ${res.status}`);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rawItems = await res.json() as any[];
    const scraped = rawItems.map((item) => normalizeJob(item, datasetId));
    console.log(`Fetched ${scraped.length} jobs from dataset ${datasetId}`);

    const existingDb = await loadJobs();
    const { merged, newJobs } = mergeJobs(existingDb.jobs, scraped);
    console.log(`New: ${newJobs.length}, Total: ${merged.length}`);

    await saveJobs({
      lastUpdated: new Date().toISOString(),
      totalJobs: merged.length,
      jobs: merged,
    });

    const { brazil: topBrazil, abroad: topAbroad, aiAnalyses } = await rankNewJobs(newJobs, cfg);
    const top = [...topBrazil, ...topAbroad];
    console.log(`Scored: ${topBrazil.length} Brazil + ${topAbroad.length} abroad (${top.length} total)`);

    if (top.length > 0) {
      await notifyNewJobs(
        cfg.discordWebhookUrl,
        topBrazil,
        topAbroad,
        aiAnalyses,
        cfg.discordBatchSize,
        cfg.discordDelayMs,
      );
    }

    const analyzed = [...aiAnalyses.values()].filter(Boolean).length;
    console.log(`Collect done: notified ${top.length}, AI analyzed ${analyzed}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("Collect failed:", message);
    try {
      await notifyError(cfg.discordWebhookUrl, message);
    } catch {}
  }
}

// Apify retries webhooks that do not respond quickly, which would re-send the same jobs to Discord.
// Acknowledge immediately and keep processing in the background.
export async function POST(request: Request): Promise<Response> {
  const cfg = getConfig();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let body: any;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const status = body?.resource?.status;
  const datasetId = body?.resource?.defaultDatasetId;

  if (status !== "SUCCEEDED" || typeof datasetId !== "string" || !datasetId) {
    return Response.json({ ok: false, reason: `Skipped: status=${status}` });
  }

  waitUntil(processDataset(datasetId, cfg));
  return Response.json({ ok: true, accepted: true, datasetId }, { status: 202 });
}
