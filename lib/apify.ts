import { ApifyClient } from "apify-client";
import type { StoredJob } from "./types.js";
import type { Config } from "./config.js";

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
    description: String(raw.descriptionText ?? raw.description ?? "").slice(0, 1500),
    postedAt: String(raw.postedAt ?? ""),
    applicants: String(raw.applicantsCount ?? raw.applicants ?? ""),
    scrapedAt: new Date().toISOString(),
    searchQuery: searchUrl,
  };
}

async function scrapeOneQuery(
  client: ApifyClient,
  searchUrl: string,
  config: Config
): Promise<StoredJob[]> {
  console.log(`Scraping: ${searchUrl.slice(0, 80)}...`);
  const run = await client.actor(ACTOR_ID).call(
    {
      urls: [searchUrl],
      limitPerSource: config.maxItemsPerQuery,
    },
    {
      timeout: config.apifyTimeoutSecs,
      maxTotalChargeUsd: config.apifyMaxChargePerRunUsd,
      waitSecs: config.apifyTimeoutSecs,
    }
  );

  console.log(`  Run status: ${run.status}, dataset: ${run.defaultDatasetId}`);
  const { items } = await client.dataset(run.defaultDatasetId).listItems();
  console.log(`  Got ${items.length} items`);

  return items.map((item) => normalizeJob(item, searchUrl));
}

export async function startAllQueriesAsync(
  urls: string[],
  config: Config,
  webhookUrl: string
): Promise<string> {
  const client = new ApifyClient({ token: config.apifyToken });
  const run = await client.actor(ACTOR_ID).start(
    { urls, limitPerSource: config.maxItemsPerQuery },
    {
      maxTotalChargeUsd: config.apifyMaxChargePerRunUsd,
      webhooks: [
        { eventTypes: ["ACTOR.RUN.SUCCEEDED"], requestUrl: webhookUrl },
      ],
    }
  );
  console.log(`Started Apify run: ${run.id}, webhook: ${webhookUrl}`);
  return run.id;
}

export async function scrapeAllQueries(urls: string[], config: Config): Promise<StoredJob[]> {
  const client = new ApifyClient({ token: config.apifyToken });

  const results = await Promise.allSettled(
    urls.map((url) => scrapeOneQuery(client, url, config))
  );

  const allJobs: StoredJob[] = [];
  for (const result of results) {
    if (result.status === "fulfilled") {
      allJobs.push(...result.value);
    } else {
      console.error("Query failed:", result.reason);
    }
  }

  console.log(`Total scraped: ${allJobs.length} jobs from ${urls.length} queries`);
  return allJobs;
}
