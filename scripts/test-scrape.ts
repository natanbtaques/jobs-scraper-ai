/**
 * Local test script — runs Apify scrape + scoring without Discord or Vercel Blob.
 * Usage:  npx tsx --env-file=.env scripts/test-scrape.ts
 * Options:
 *   --query <0-5>   run only a specific query index (default: all 6)
 *   --limit <n>     max jobs per query (default: 5)
 */

import { ApifyClient } from "apify-client";
import { getConfig } from "../lib/config.js";
import { scoreJobs } from "../lib/scoring.js";
import type { StoredJob } from "../lib/types.js";

// --- parse CLI args ---------------------------------------------------------
const args = process.argv.slice(2);
const queryIndex = args.includes("--query") ? Number(args[args.indexOf("--query") + 1]) : -1;
const limit = args.includes("--limit") ? Number(args[args.indexOf("--limit") + 1]) : 10;

// ---------------------------------------------------------------------------

const ACTOR_ID = "curious_coder/linkedin-jobs-scraper";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalizeJob(raw: any, searchUrl: string): StoredJob {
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
    searchQuery: searchUrl,
  };
}

async function scrapeQuery(client: ApifyClient, url: string, idx: number): Promise<StoredJob[]> {
  console.log(`\n🔍 Query ${idx}: ${decodeURIComponent(url.split("keywords=")[1]?.split("&")[0] ?? url).slice(0, 120)}`);
  const run = await client.actor(ACTOR_ID).call(
    { urls: [url], count: limit },
    { timeout: 120, waitSecs: 120 }
  );
  const { items } = await client.dataset(run.defaultDatasetId).listItems();
  console.log(`   → ${items.length} jobs scraped`);
  return items.map((item) => normalizeJob(item, url));
}

async function main() {
  const cfg = getConfig();
  const client = new ApifyClient({ token: cfg.apifyToken });

  const urls = queryIndex >= 0 ? [cfg.searchUrls[queryIndex]] : cfg.searchUrls;
  const startIdx = queryIndex >= 0 ? queryIndex : 0;

  console.log(`\n🚀 Test scrape — ${urls.length} quer${urls.length === 1 ? "y" : "ies"}, max ${limit} jobs each\n`);

  const allJobs: StoredJob[] = [];
  for (let i = 0; i < urls.length; i++) {
    try {
      const jobs = await scrapeQuery(client, urls[i], startIdx + i);
      allJobs.push(...jobs);
    } catch (err) {
      console.error(`   ❌ Query ${startIdx + i} failed:`, err instanceof Error ? err.message : err);
    }
  }

  console.log(`\n📦 Total scraped: ${allJobs.length} jobs`);

  // Split by actual location (same logic as api/scrape.ts)
  function isBrazilLocation(location: string): boolean {
    const loc = (location || "").toLowerCase();
    return /brazil|brasil|são paulo|sao paulo|rio de janeiro|curitiba|belo horizonte|brasília|brasilia/.test(loc);
  }
  const brazilJobs = allJobs.filter((j) => isBrazilLocation(j.location));
  const intlJobs = allJobs.filter((j) => !isBrazilLocation(j.location));

  const scoredBrazil = scoreJobs(brazilJobs, "brazil");
  const scoredIntl = scoreJobs(intlJobs, "intl");
  console.log(`✅ Brasil: ${scoredBrazil.length} vagas | EUA/Exterior: ${scoredIntl.length} vagas\n`);

  function printSection(label: string, jobs: ReturnType<typeof scoreJobs>) {
    if (jobs.length === 0) return;
    console.log("\n" + "═".repeat(80));
    console.log(label);
    console.log("═".repeat(80));
    for (const job of jobs) {
      const track = job.track === "fullstack" ? "🎨⚙️  fullstack" : job.track === "frontend" ? "🎨  frontend" : "⚙️   backend";
      console.log(`\nScore: ${job.score} | ${track}`);
      console.log(`Title:    ${job.title}`);
      console.log(`Company:  ${job.company}`);
      console.log(`Location: ${job.location}`);
      console.log(`Keywords: ${job.matchedKeywords.sort((a, b) => b.weight - a.weight).slice(0, 6).map(k => k.keyword).join(", ")}`);
      if (job.url) console.log(`URL:      ${job.url}`);
    }
  }

  printSection("🇧🇷 VAGAS NO BRASIL (ordenadas por Pleno)", scoredBrazil);
  printSection("🇺🇸 VAGAS NOS EUA (ordenadas por Jr/Entry-level)", scoredIntl);
  console.log("\n" + "═".repeat(80));
}

main().catch(console.error);
