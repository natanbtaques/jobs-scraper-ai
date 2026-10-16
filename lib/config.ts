export interface Config {
  apifyToken: string;
  discordWebhookUrl: string;
  blobToken: string;
  cronSecret: string;
  searchUrls: string[];         // combined (Brazil + international) — used by test script
  brazilSearchUrls: string[];
  internationalSearchUrls: string[];
  maxItemsPerQuery: number;
  apifyMaxChargePerRunUsd: number;
  discordBatchSize: number;
  discordDelayMs: number;
  maxDiscordJobs: number;       // total = maxBrazilJobs + maxAbroadJobs
  maxBrazilJobs: number;
  maxAbroadJobs: number;
  apifyTimeoutSecs: number;
  openRouterApiKey: string;
  aiModel: string;
  aiMaxTokens: number;
  aiTimeoutMs: number;
}

// BRAZIL: 4 queries targeting Brazil (geoId=106057199) + Remote (f_WT=2)
// geoId=106057199 = Brazil | f_WT=2 = Remote | f_E=2,3 = Entry/Associate | f_TPR=r86400 = last 24h
// The Apify actor converts these filters into AI-search text, so f_E is a hint, not a hard filter.
const BRAZIL_SEARCH_URLS = [
  // Fullstack PT broad: ("desenvolvedor" OR "programador" OR "engenheiro") AND "fullstack" AND ("pleno" OR "senior" OR "sênior")
  "https://www.linkedin.com/jobs/search/?keywords=%28%22desenvolvedor%22+OR+%22programador%22+OR+%22engenheiro%22%29+AND+%22fullstack%22+AND+%28%22pleno%22+OR+%22senior%22+OR+%22s%C3%AAnior%22%29&f_TPR=r86400&f_WT=2&f_E=2%2C3&geoId=106057199&sortBy=DD",
  // Fullstack Hybrid: "fullstack" AND ("desenvolvedor" OR "programador" OR "engenheiro" OR "developer" OR "engineer") AND ("React" OR "TypeScript" OR "Next.js")
  "https://www.linkedin.com/jobs/search/?keywords=%22fullstack%22+AND+%28%22desenvolvedor%22+OR+%22programador%22+OR+%22engenheiro%22+OR+%22developer%22+OR+%22engineer%22%29+AND+%28%22React%22+OR+%22TypeScript%22+OR+%22Next.js%22%29&f_TPR=r86400&f_WT=2&f_E=2%2C3&geoId=106057199&sortBy=DD",
  // Mobile — "React Native" AND ("desenvolvedor" OR "programador" OR "engenheiro" OR "developer" OR "engineer")
  "https://www.linkedin.com/jobs/search/?keywords=%22React+Native%22+AND+%28%22desenvolvedor%22+OR+%22programador%22+OR+%22engenheiro%22+OR+%22developer%22+OR+%22engineer%22%29&f_TPR=r86400&f_WT=2&f_E=2%2C3&geoId=106057199&sortBy=DD",
  // Frontend — ("frontend" OR "front-end") AND "React" AND ("desenvolvedor" OR "programador" OR "engenheiro" OR "developer" OR "engineer")
  "https://www.linkedin.com/jobs/search/?keywords=%28%22frontend%22+OR+%22front-end%22%29+AND+%22React%22+AND+%28%22desenvolvedor%22+OR+%22programador%22+OR+%22engenheiro%22+OR+%22developer%22+OR+%22engineer%22%29&f_TPR=r86400&f_WT=2&f_E=2%2C3&geoId=106057199&sortBy=DD",
];

// INTERNATIONAL: 3 queries in Latin America (geoId=91000011) + Remote (f_WT=2) — foreign companies hiring in LATAM.
// Worldwide (no geoId) returns almost only US-located jobs, which Brazilians cannot apply to.
const INTERNATIONAL_SEARCH_URLS = [
  // Intl Fullstack — "fullstack" AND "React" AND "TypeScript" AND ("developer" OR "engineer" OR "programmer")
  "https://www.linkedin.com/jobs/search/?keywords=%22fullstack%22+AND+%22React%22+AND+%22TypeScript%22+AND+%28%22developer%22+OR+%22engineer%22+OR+%22programmer%22%29&f_TPR=r86400&f_WT=2&f_E=2%2C3&geoId=91000011&sortBy=DD",
  // Intl React Native — "React Native" AND ("developer" OR "engineer" OR "programmer")
  "https://www.linkedin.com/jobs/search/?keywords=%22React+Native%22+AND+%28%22developer%22+OR+%22engineer%22+OR+%22programmer%22%29&f_TPR=r86400&f_WT=2&f_E=2%2C3&geoId=91000011&sortBy=DD",
  // Intl Frontend — ("frontend" OR "front-end") AND "React" AND "TypeScript" AND ("developer" OR "engineer" OR "programmer")
  "https://www.linkedin.com/jobs/search/?keywords=%28%22frontend%22+OR+%22front-end%22%29+AND+%22React%22+AND+%22TypeScript%22+AND+%28%22developer%22+OR+%22engineer%22+OR+%22programmer%22%29&f_TPR=r86400&f_WT=2&f_E=2%2C3&geoId=91000011&sortBy=DD",
];

export function getConfig(): Config {
  const apifyToken = process.env.APIFY_TOKEN;
  if (!apifyToken) throw new Error("Missing APIFY_TOKEN");

  const discordWebhookUrl = process.env.DISCORD_WEBHOOK_URL;
  if (!discordWebhookUrl) throw new Error("Missing DISCORD_WEBHOOK_URL");

  const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
  if (!blobToken) throw new Error("Missing BLOB_READ_WRITE_TOKEN");

  const cronSecret = process.env.CRON_SECRET ?? "";
  const openRouterApiKey = process.env.OPENROUTER_API_KEY ?? "";

  return {
    apifyToken,
    discordWebhookUrl,
    blobToken,
    cronSecret,
    brazilSearchUrls: BRAZIL_SEARCH_URLS,
    internationalSearchUrls: INTERNATIONAL_SEARCH_URLS,
    searchUrls: [...BRAZIL_SEARCH_URLS, ...INTERNATIONAL_SEARCH_URLS], // combined for test script
    // Apify free plan: $5/month at $0.002 per item → 6 × 7 queries × 2 runs = 84 items/weekday ≈ $3.86/month (23 weekdays)
    maxItemsPerQuery: 6,
    apifyMaxChargePerRunUsd: 0.15,
    discordBatchSize: 5,
    discordDelayMs: 1500,
    maxDiscordJobs: 40,   // top 40 total (20 Brazil + 20 abroad)
    maxBrazilJobs: 20,
    maxAbroadJobs: 20,
    apifyTimeoutSecs: 240,
    openRouterApiKey,
    aiModel: "google/gemini-2.0-flash-001",
    aiMaxTokens: 400,
    aiTimeoutMs: 15000,
  };
}
