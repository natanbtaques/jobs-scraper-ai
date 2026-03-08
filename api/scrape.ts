import { getConfig } from "../lib/config.js";
import { loadJobs, saveJobs, mergeJobs } from "../lib/storage.js";
import { scrapeAllQueries } from "../lib/apify.js";
import { scoreJobs } from "../lib/scoring.js";
import { analyzeTopJobs } from "../lib/ai.js";
import { notifyNewJobs, notifyError } from "../lib/discord.js";
import type { AIAnalysis } from "../lib/types.js";

export const config = { maxDuration: 300 };

export async function GET(request: Request): Promise<Response> {
  const cfg = getConfig();

  // Auth check disabled for local development
  // if (cfg.cronSecret) {
  //   const authHeader = request.headers.get("authorization");
  //   if (authHeader !== `Bearer ${cfg.cronSecret}`) {
  //     return new Response("Unauthorized", { status: 401 });
  //   }
  // }

  try {
    console.log("Starting scrape run...");

    const existingDb = await loadJobs();
    console.log(`Existing database: ${existingDb.totalJobs} jobs`);

    const scraped = await scrapeAllQueries(cfg);
    console.log(`Scraped ${scraped.length} total jobs`);

    const { merged, newJobs } = mergeJobs(existingDb.jobs, scraped);
    console.log(
      `New jobs: ${newJobs.length}, Total after merge: ${merged.length}`,
    );

    await saveJobs({
      lastUpdated: new Date().toISOString(),
      totalJobs: merged.length,
      jobs: merged,
    });

    // Score and classify new jobs locally
    const scoredJobs = scoreJobs(newJobs);
    console.log(
      `Scored: ${scoredJobs.length} matched out of ${newJobs.length} new jobs`,
    );

    // Cap at maxDiscordJobs
    const top = scoredJobs.slice(0, cfg.maxDiscordJobs);

    // AI analysis on top 5
    const top5 = top.slice(0, 5);
    const aiResults = await analyzeTopJobs(top5, cfg);
    const aiMap = new Map<string, AIAnalysis | null>(
      top5.map((j, i) => [j.id, aiResults[i]]),
    );

    if (top.length > 0) {
      await notifyNewJobs(
        cfg.discordWebhookUrl,
        top,
        aiMap,
        cfg.discordBatchSize,
        cfg.discordDelayMs,
      );
    }

    return Response.json({
      ok: true,
      scraped: scraped.length,
      new: newJobs.length,
      matched: scoredJobs.length,
      notified: top.length,
      aiAnalyzed: aiResults.filter(Boolean).length,
      total: merged.length,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("Scrape failed:", message);

    try {
      await notifyError(cfg.discordWebhookUrl, message);
    } catch {
      console.error("Failed to send error notification to Discord");
    }

    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}
