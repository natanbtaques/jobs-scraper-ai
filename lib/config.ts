export interface Config {
  apifyToken: string;
  discordWebhookUrl: string;
  blobToken: string;
  cronSecret: string;
  searchUrls: string[];
  maxItemsPerQuery: number;
  discordBatchSize: number;
  discordDelayMs: number;
  maxDiscordJobs: number;
  apifyTimeoutSecs: number;
  openRouterApiKey: string;
  aiModel: string;
  aiMaxTokens: number;
  aiTimeoutMs: number;
}

// PRODUCTION MODE: 6 queries — all targeting Brazil (geoId=106057199) + Remote (f_WT=2)
// geoId=106057199 = Brazil | f_WT=2 = Remote | f_E=2,3 = Pleno/Senior | f_TPR=r86400 = last 24h
const SEARCH_URLS = [
  // Brazil remote — Portuguese frontend
  "https://www.linkedin.com/jobs/search/?keywords=%22desenvolvedor+frontend%22+OR+%22desenvolvedor+React%22+OR+%22desenvolvedor+Next.js%22+OR+%22desenvolvedor+pleno%22&f_TPR=r86400&f_WT=2&f_E=2%2C3&geoId=106057199&sortBy=DD",
  // Brazil remote — Portuguese backend/fullstack
  "https://www.linkedin.com/jobs/search/?keywords=%22desenvolvedor+backend%22+OR+%22desenvolvedor+fullstack%22+OR+%22desenvolvedor+Node%22+OR+%22desenvolvedor+de+software%22&f_TPR=r86400&f_WT=2&f_E=2%2C3&geoId=106057199&sortBy=DD",
  // Brazil remote — Portuguese mobile
  "https://www.linkedin.com/jobs/search/?keywords=%22desenvolvedor+mobile%22+OR+%22React+Native%22+OR+%22Flutter%22+OR+%22desenvolvedor+pleno%22+mobile&f_TPR=r86400&f_WT=2&f_E=2%2C3&geoId=106057199&sortBy=DD",
  // Brazil remote — English frontend
  "https://www.linkedin.com/jobs/search/?keywords=%22frontend+developer%22+OR+%22React+developer%22+OR+%22front-end+engineer%22+OR+%22software+engineer%22+React&f_TPR=r86400&f_WT=2&f_E=2%2C3&geoId=106057199&sortBy=DD",
  // Brazil remote — English backend/fullstack
  "https://www.linkedin.com/jobs/search/?keywords=%22backend+developer%22+OR+%22Node.js+developer%22+OR+%22full+stack+developer%22+OR+%22software+engineer%22+Node&f_TPR=r86400&f_WT=2&f_E=2%2C3&geoId=106057199&sortBy=DD",
  // Brazil remote — TypeScript/JavaScript engineer
  "https://www.linkedin.com/jobs/search/?keywords=%22TypeScript+developer%22+OR+%22JavaScript+engineer%22+OR+%22engenheiro+de+software%22+OR+%22desenvolvedor+TypeScript%22&f_TPR=r86400&f_WT=2&f_E=2%2C3&geoId=106057199&sortBy=DD",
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
    searchUrls: SEARCH_URLS,
    maxItemsPerQuery: 40, // 40 jobs per query × 6 queries = up to 240 total
    discordBatchSize: 5,
    discordDelayMs: 1500,
    maxDiscordJobs: 20, // top 20 scored jobs sent to Discord
    apifyTimeoutSecs: 240,
    openRouterApiKey,
    aiModel: "google/gemini-2.0-flash-001",
    aiMaxTokens: 400,
    aiTimeoutMs: 15000,
  };
}
