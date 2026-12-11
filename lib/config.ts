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
  aiProviders: AIProvider[];    // tried in order; only providers with an API key are listed
  aiMaxTokens: number;
  aiRetryDelayMs: number;
  analyzerApiUrl: string;       // "" disables the analyzer API: jobs are scored and analyzed locally
  analyzerApiKey: string;
  analyzerTimeoutMs: number;
  analyzerBatchSize: number;
  postSearchQuery: string;
  maxPostsPerRun: number;
  telegramBotToken: string;
  telegramChatId: string;
  telegramDelayMs: number;
}

export interface AIProvider {
  name: string;
  apiUrl: string;
  apiKey: string;
  model: string;
  extraBody: Record<string, unknown>;
  reasoningTokens: number;      // added to max_tokens: reasoning models spend tokens thinking before the answer
  timeoutMs: number;
  maxAttempts: number;
}

// LinkedIn post search accepts at most 5 boolean operators (AND/OR/NOT combined) — a 6th returns zero results.
// Quotes do not count as operators. Mirrored in the Apify posts task input.
const POST_SEARCH_QUERY = '(vaga OR contratando) AND ("full stack" OR fullstack OR React OR frontend)';

// BRAZIL: 4 queries targeting Brazil (geoId=106057199) + Remote (f_WT=2)
// geoId=106057199 = Brazil | f_WT=2 = Remote | f_E=3,4 = Associate/Mid-Senior | f_TPR=r86400 = last 24h
// f_E was 2,3 (Entry/Associate), which pulled graduate and intern postings; pleno sits in Associate and Mid-Senior.
// The Apify actor converts these filters into AI-search text, so f_E is a hint, not a hard filter.
const BRAZIL_SEARCH_URLS = [
  // JS/Python fullstack: ("Node.js" OR "NestJS" OR "Python") AND ("React" OR "Next.js" OR "Vue" OR "Angular") AND ("desenvolvedor" OR "developer" OR "engenheiro" OR "engineer")
  // Replaced the broad PT fullstack query (Dec/2026): it ranked last in yield and mostly brought .NET/Java/Sitecore
  "https://www.linkedin.com/jobs/search/?keywords=(%22Node.js%22+OR+%22NestJS%22+OR+%22Python%22)+AND+(%22React%22+OR+%22Next.js%22+OR+%22Vue%22+OR+%22Angular%22)+AND+(%22desenvolvedor%22+OR+%22developer%22+OR+%22engenheiro%22+OR+%22engineer%22)&f_TPR=r86400&f_WT=2&f_E=3%2C4&geoId=106057199&sortBy=DD",
  // Fullstack Hybrid: "fullstack" AND ("desenvolvedor" OR "programador" OR "engenheiro" OR "developer" OR "engineer") AND ("React" OR "TypeScript" OR "Next.js")
  "https://www.linkedin.com/jobs/search/?keywords=%22fullstack%22+AND+%28%22desenvolvedor%22+OR+%22programador%22+OR+%22engenheiro%22+OR+%22developer%22+OR+%22engineer%22%29+AND+%28%22React%22+OR+%22TypeScript%22+OR+%22Next.js%22%29&f_TPR=r86400&f_WT=2&f_E=3%2C4&geoId=106057199&sortBy=DD",
  // Mobile — "React Native" AND ("desenvolvedor" OR "programador" OR "engenheiro" OR "developer" OR "engineer")
  "https://www.linkedin.com/jobs/search/?keywords=%22React+Native%22+AND+%28%22desenvolvedor%22+OR+%22programador%22+OR+%22engenheiro%22+OR+%22developer%22+OR+%22engineer%22%29&f_TPR=r86400&f_WT=2&f_E=3%2C4&geoId=106057199&sortBy=DD",
  // Frontend — ("frontend" OR "front-end") AND "React" AND ("desenvolvedor" OR "programador" OR "engenheiro" OR "developer" OR "engineer")
  "https://www.linkedin.com/jobs/search/?keywords=%28%22frontend%22+OR+%22front-end%22%29+AND+%22React%22+AND+%28%22desenvolvedor%22+OR+%22programador%22+OR+%22engenheiro%22+OR+%22developer%22+OR+%22engineer%22%29&f_TPR=r86400&f_WT=2&f_E=3%2C4&geoId=106057199&sortBy=DD",
];

// INTERNATIONAL: disabled. Worldwide returned almost only US-only jobs, and Latin America (geoId=91000011)
// returned country-restricted Spanish-speaking postings. Foreign companies hiring Brazilians post with
// location "Brazil", so the Brazil queries already find them.
const INTERNATIONAL_SEARCH_URLS: string[] = [];

export function getConfig(): Config {
  const apifyToken = process.env.APIFY_TOKEN;
  if (!apifyToken) throw new Error("Missing APIFY_TOKEN");

  const discordWebhookUrl = process.env.DISCORD_WEBHOOK_URL;
  if (!discordWebhookUrl) throw new Error("Missing DISCORD_WEBHOOK_URL");

  const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
  if (!blobToken) throw new Error("Missing BLOB_READ_WRITE_TOKEN");

  const cronSecret = process.env.CRON_SECRET ?? "";
  const openRouterApiKey = process.env.OPENROUTER_API_KEY?.trim() ?? "";
  const geminiApiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  const telegramBotToken = process.env.TELEGRAM_BOT_TOKEN ?? "";
  const telegramChatId = process.env.TELEGRAM_CHAT_ID ?? "";
  const analyzerApiUrl = (process.env.ANALYZER_API_URL?.trim() ?? "").replace(/\/+$/, "");
  const analyzerApiKey = process.env.ANALYZER_API_KEY?.trim() ?? "";

  return {
    apifyToken,
    discordWebhookUrl,
    blobToken,
    cronSecret,
    brazilSearchUrls: BRAZIL_SEARCH_URLS,
    internationalSearchUrls: INTERNATIONAL_SEARCH_URLS,
    searchUrls: [...BRAZIL_SEARCH_URLS, ...INTERNATIONAL_SEARCH_URLS], // combined for test script
    // Apify free plan: $5/month at $0.002 per item → 6 × 4 queries × 2 runs = 48 items/weekday ≈ $2.21/month (23 weekdays)
    maxItemsPerQuery: 6,
    apifyMaxChargePerRunUsd: 0.15,
    discordBatchSize: 5,
    discordDelayMs: 1500,
    maxDiscordJobs: 40,   // top 40 total (20 Brazil + 20 abroad)
    maxBrazilJobs: 20,
    maxAbroadJobs: 20,
    apifyTimeoutSecs: 240,
    // Free models only — never a paid one: the OpenRouter key has $0 credit and the AI Studio project no billing.
    // Worst case per call: 15 s + 12 s + 3 s wait + 12 s = 42 s, inside the 60 s function limit
    aiProviders: [
      {
        // ":free" models cost $0 but allow 50 requests/day on this key; past that, 429 sends the call to Gemini
        name: "OpenRouter",
        apiUrl: "https://openrouter.ai/api/v1/chat/completions",
        apiKey: openRouterApiKey,
        model: "meta/muse-ember-1.1:free",
        extraBody: { reasoning: { effort: "low" } },
        reasoningTokens: 1700,
        timeoutMs: 15000,
        maxAttempts: 1,
      },
      {
        // The free tier answers 503 "high demand" in bursts that can outlast a few retries (Dec/2026)
        name: "Gemini",
        apiUrl: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        apiKey: geminiApiKey,
        model: "gemini-3.5-flash-lite",
        extraBody: {},
        reasoningTokens: 0,
        timeoutMs: 12000,
        maxAttempts: 2,
      },
    ].filter((provider) => provider.apiKey !== ""),
    aiMaxTokens: 400,
    aiRetryDelayMs: 3000,
    analyzerApiUrl,
    analyzerApiKey,
    // Under API Gateway's 30 s limit, and leaves room for the local fallback and Discord within the 60 s function
    analyzerTimeoutMs: 28000,
    analyzerBatchSize: 100,       // the API accepts at most 100 jobs per request
    postSearchQuery: POST_SEARCH_QUERY,
    // Hourly 8h–19h Cuiabá on weekdays: 4 posts × 12 runs × 22 days × $0.002 ≈ $2.11/month
    maxPostsPerRun: 4,
    telegramBotToken,
    telegramChatId,
    telegramDelayMs: 1100,
  };
}
