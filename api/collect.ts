import { getConfig } from "../lib/config.js";
import { loadJobs, saveJobs, mergeJobs } from "../lib/storage.js";
import { scoreJobs } from "../lib/scoring.js";
import { notifyNewJobs, notifyError } from "../lib/discord.js";
import type { StoredJob } from "../lib/types.js";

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
    description: String(raw.descriptionText ?? raw.description ?? "").slice(0, 1500),
    postedAt: String(raw.postedAt ?? ""),
    applicants: String(raw.applicantsCount ?? raw.applicants ?? ""),
    scrapedAt: new Date().toISOString(),
    searchQuery: datasetId,
  };
}

export async function POST(request: Request): Promise<Response> {
  const cfg = getConfig();

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const body = await request.json() as any;

    // Apify webhook payload: resource has the run info
    const status = body.resource?.status;
    const datasetId = body.resource?.defaultDatasetId;

    if (status !== "SUCCEEDED" || !datasetId) {
      return Response.json({ ok: false, reason: `Skipped: status=${status}` });
    }

    // Fetch scraped items directly from Apify dataset API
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

    const scoredJobs = scoreJobs(newJobs);
    const top = scoredJobs.slice(0, cfg.maxDiscordJobs);
    console.log(`Matched: ${scoredJobs.length}, Notifying: ${top.length}`);

    if (top.length > 0) {
      // No AI analysis to stay within 10s Vercel free limit
      const emptyAiMap = new Map<string, null>();
      await notifyNewJobs(cfg.discordWebhookUrl, top, [], emptyAiMap, 10, 200);
    }

    return Response.json({
      ok: true,
      scraped: scraped.length,
      new: newJobs.length,
      matched: scoredJobs.length,
      notified: top.length,
      total: merged.length,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("Collect failed:", message);
    try {
      await notifyError(cfg.discordWebhookUrl, message);
    } catch {}
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}
