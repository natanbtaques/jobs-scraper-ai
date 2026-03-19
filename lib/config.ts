export interface Config {
  apifyToken: string;
  discordWebhookUrl: string;
  blobToken: string;
  cronSecret: string;
  searchUrls: string[];         // combined (Brazil + international) — used by test script
  brazilSearchUrls: string[];
  internationalSearchUrls: string[];
  maxItemsPerQuery: number;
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

// BRAZIL: 6 queries targeting Brazil (geoId=106057199) + Remote (f_WT=2)
// geoId=106057199 = Brazil | f_WT=2 = Remote | f_E=2,3 = Pleno/Senior | f_TPR=r86400 = last 24h
const BRAZIL_SEARCH_URLS = [
  // Fullstack 1 — PT: desenvolvedor AND fullstack AND React AND (Node OR TypeScript)
  "https://www.linkedin.com/jobs/search/?keywords=desenvolvedor+AND+fullstack+AND+React+AND+%28Node+OR+TypeScript%29&f_TPR=r86400&f_WT=2&f_E=2%2C3&geoId=106057199&sortBy=DD",
  // Fullstack 2 — PT broad: desenvolvedor AND fullstack AND (pleno OR senior)
  "https://www.linkedin.com/jobs/search/?keywords=desenvolvedor+AND+fullstack+AND+%28pleno+OR+senior+OR+s%C3%AAnior%29&f_TPR=r86400&f_WT=2&f_E=2%2C3&geoId=106057199&sortBy=DD",
  // Fullstack 3 — EN: fullstack AND React AND (developer OR engineer) AND TypeScript
  "https://www.linkedin.com/jobs/search/?keywords=fullstack+AND+React+AND+%28developer+OR+engineer%29+AND+TypeScript&f_TPR=r86400&f_WT=2&f_E=2%2C3&geoId=106057199&sortBy=DD",
  // Fullstack 4 — Hybrid: fullstack AND (desenvolvedor OR developer) AND (React OR TypeScript OR "Next.js")
  "https://www.linkedin.com/jobs/search/?keywords=fullstack+AND+%28desenvolvedor+OR+developer%29+AND+%28React+OR+TypeScript+OR+%22Next.js%22%29&f_TPR=r86400&f_WT=2&f_E=2%2C3&geoId=106057199&sortBy=DD",
  // Mobile — "React Native" AND (desenvolvedor OR developer OR engineer)
  "https://www.linkedin.com/jobs/search/?keywords=%22React+Native%22+AND+%28desenvolvedor+OR+developer+OR+engineer%29&f_TPR=r86400&f_WT=2&f_E=2%2C3&geoId=106057199&sortBy=DD",
  // Frontend — (frontend OR "front-end") AND React AND (desenvolvedor OR developer OR engineer)
  "https://www.linkedin.com/jobs/search/?keywords=%28frontend+OR+%22front-end%22%29+AND+React+AND+%28desenvolvedor+OR+developer+OR+engineer%29&f_TPR=r86400&f_WT=2&f_E=2%2C3&geoId=106057199&sortBy=DD",
];

// INTERNATIONAL: 3 queries worldwide (no geoId) + Remote (f_WT=2) — for foreign positions
const INTERNATIONAL_SEARCH_URLS = [
  // Intl Fullstack — fullstack AND React AND TypeScript AND (developer OR engineer)
  "https://www.linkedin.com/jobs/search/?keywords=fullstack+AND+React+AND+TypeScript+AND+%28developer+OR+engineer%29&f_TPR=r86400&f_WT=2&f_E=2%2C3&sortBy=DD",
  // Intl React Native — "React Native" AND (developer OR engineer)
  "https://www.linkedin.com/jobs/search/?keywords=%22React+Native%22+AND+%28developer+OR+engineer%29&f_TPR=r86400&f_WT=2&f_E=2%2C3&sortBy=DD",
  // Intl Frontend — (frontend OR "front-end") AND React AND TypeScript AND (developer OR engineer)
  "https://www.linkedin.com/jobs/search/?keywords=%28frontend+OR+%22front-end%22%29+AND+React+AND+TypeScript+AND+%28developer+OR+engineer%29&f_TPR=r86400&f_WT=2&f_E=2%2C3&sortBy=DD",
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
    maxItemsPerQuery: 40, // 40 jobs per query × 9 queries = up to 360 total
    discordBatchSize: 5,
    discordDelayMs: 1500,
    maxDiscordJobs: 30,   // top 30 total (15 Brazil + 15 abroad)
    maxBrazilJobs: 15,
    maxAbroadJobs: 15,
    apifyTimeoutSecs: 240,
    openRouterApiKey,
    aiModel: "google/gemini-2.0-flash-001",
    aiMaxTokens: 400,
    aiTimeoutMs: 15000,
  };
}
