import { getConfig } from "../lib/config.js";
import { loadJobs, saveJobs, mergeJobs } from "../lib/storage.js";
import { scrapeAllQueries } from "../lib/apify.js";
import { scoreJobs } from "../lib/scoring.js";
import { analyzeTopJobs } from "../lib/ai.js";
import { notifyNewJobs, notifyError } from "../lib/discord.js";
import type { AIAnalysis } from "../lib/types.js";

export const config = { maxDuration: 60 };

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

    // Scrape Brazil and international in parallel
    const [scrapedBrazil, scrapedIntl] = await Promise.all([
      scrapeAllQueries(cfg.brazilSearchUrls, cfg),
      scrapeAllQueries(cfg.internationalSearchUrls, cfg),
    ]);
    const scraped = [...scrapedBrazil, ...scrapedIntl];
    console.log(`Scraped ${scrapedBrazil.length} Brazil + ${scrapedIntl.length} intl = ${scraped.length} total`);

    const { merged, newJobs } = mergeJobs(existingDb.jobs, scraped);
    console.log(
      `New jobs: ${newJobs.length}, Total after merge: ${merged.length}`,
    );

    await saveJobs({
      lastUpdated: new Date().toISOString(),
      totalJobs: merged.length,
      jobs: merged,
    });

    // Separate new jobs by actual location
    function isBrazilLocation(location: string): boolean {
      const loc = (location || "").toLowerCase();
      return /brazil|brasil|são paulo|sao paulo|rio de janeiro|curitiba|belo horizonte|brasília|brasilia/.test(loc);
    }
    const newBrazilJobs = newJobs.filter((j) => isBrazilLocation(j.location));
    const newIntlJobs = newJobs.filter((j) => !isBrazilLocation(j.location));

    // Score each group with market-specific seniority and cap at their respective limits
    const topBrazil = scoreJobs(newBrazilJobs, "brazil").slice(0, cfg.maxBrazilJobs);
    const topAbroad = scoreJobs(newIntlJobs, "intl").slice(0, cfg.maxAbroadJobs);
    const top = [...topBrazil, ...topAbroad];
    console.log(
      `Scored: ${topBrazil.length} Brazil + ${topAbroad.length} abroad (${top.length} total)`,
    );

    // AI analysis on top 5 overall (by score)
    const top5 = [...top].sort((a, b) => b.score - a.score).slice(0, 5);
    const aiResults = await analyzeTopJobs(top5, cfg);
    const aiMap = new Map<string, AIAnalysis | null>(
      top5.map((j, i) => [j.id, aiResults[i]]),
    );

    if (top.length > 0) {
      await notifyNewJobs(
        cfg.discordWebhookUrl,
        topBrazil,
        topAbroad,
        aiMap,
        cfg.discordBatchSize,
        cfg.discordDelayMs,
      );
    }

    return Response.json({
      ok: true,
      scraped: scraped.length,
      new: newJobs.length,
      notifiedBrazil: topBrazil.length,
      notifiedAbroad: topAbroad.length,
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
