import type { ScoredJob, AIAnalysis, DiscordEmbed, DiscordWebhookPayload } from "./types.js";

const COLOR_FRONTEND = 0x61dafb;  // React blue
const COLOR_BACKEND = 0x68a063;   // Node green
const COLOR_FULLSTACK = 0xf1c40f; // gold
const COLOR_AI = 0x3498db;        // blue
const COLOR_ERROR = 0xe74c3c;     // red

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function trackEmoji(track: string): string {
  if (track === "frontend") return "\u{1f3a8}";
  if (track === "backend") return "\u{2699}\u{fe0f}";
  return "\u{1f3a8}\u{2699}\u{fe0f}";
}

function trackColor(track: string): number {
  if (track === "frontend") return COLOR_FRONTEND;
  if (track === "backend") return COLOR_BACKEND;
  return COLOR_FULLSTACK;
}

function countryFlag(location: string): string {
  const loc = location.toLowerCase();
  if (/united states|usa|u\.s\.a\.?|new york|san francisco|california|seattle|austin|boston|chicago|miami|los angeles/.test(loc)) return "\u{1f1fa}\u{1f1f8}"; // 🇺🇸
  if (/united kingdom|uk\b|london|manchester|edinburgh|birmingham/.test(loc)) return "\u{1f1ec}\u{1f1e7}"; // 🇬🇧
  if (/canada|toronto|vancouver|montreal|calgary/.test(loc)) return "\u{1f1e8}\u{1f1e6}"; // 🇨🇦
  if (/germany|deutschland|berlin|munich|münchen|hamburg|frankfurt/.test(loc)) return "\u{1f1e9}\u{1f1ea}"; // 🇩🇪
  if (/netherlands|amsterdam|rotterdam/.test(loc)) return "\u{1f1f3}\u{1f1f1}"; // 🇳🇱
  if (/france|paris|lyon|marseille/.test(loc)) return "\u{1f1eb}\u{1f1f7}"; // 🇫🇷
  if (/portugal|lisbon|lisboa|porto/.test(loc)) return "\u{1f1f5}\u{1f1f9}"; // 🇵🇹
  if (/australia|sydney|melbourne|brisbane/.test(loc)) return "\u{1f1e6}\u{1f1fa}"; // 🇦🇺
  if (/ireland|dublin/.test(loc)) return "\u{1f1ee}\u{1f1ea}"; // 🇮🇪
  if (/spain|españa|madrid|barcelona/.test(loc)) return "\u{1f1ea}\u{1f1f8}"; // 🇪🇸
  if (/sweden|stockholm/.test(loc)) return "\u{1f1f8}\u{1f1ea}"; // 🇸🇪
  if (/norway|oslo/.test(loc)) return "\u{1f1f3}\u{1f1f4}"; // 🇳🇴
  if (/denmark|copenhagen/.test(loc)) return "\u{1f1e9}\u{1f1f0}"; // 🇩🇰
  if (/switzerland|zurich|zürich|geneva/.test(loc)) return "\u{1f1e8}\u{1f1ed}"; // 🇨🇭
  if (/israel|tel aviv/.test(loc)) return "\u{1f1ee}\u{1f1f1}"; // 🇮🇱
  if (/singapore/.test(loc)) return "\u{1f1f8}\u{1f1ec}"; // 🇸🇬
  if (/india|bangalore|mumbai|hyderabad|delhi|chennai/.test(loc)) return "\u{1f1ee}\u{1f1f3}"; // 🇮🇳
  if (/poland|warsaw|krakow|wroclaw/.test(loc)) return "\u{1f1f5}\u{1f1f1}"; // 🇵🇱
  if (/romania|bucharest/.test(loc)) return "\u{1f1f7}\u{1f1f4}"; // 🇷🇴
  if (/ukraine|kyiv|kharkiv/.test(loc)) return "\u{1f1fa}\u{1f1e6}"; // 🇺🇦
  return "\u{1f30e}"; // 🌎 default
}

function topKeywords(job: ScoredJob, max: number = 6): string {
  const seen = new Set<string>();
  const labels: string[] = [];
  const sorted = [...job.matchedKeywords].sort((a, b) => b.weight - a.weight);
  for (const m of sorted) {
    const lower = m.keyword.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      labels.push(m.keyword);
      if (labels.length >= max) break;
    }
  }
  return labels.join(", ");
}

function aiAnalyzedEmbed(job: ScoredJob, ai: AIAnalysis, flag: string): DiscordEmbed {
  const fields = [
    { name: "Company", value: job.company || "N/A", inline: true },
    { name: "Location", value: `${flag} ${job.location || "N/A"}`, inline: true },
  ];

  if (job.salary && job.salary !== "Not listed") {
    fields.push({ name: "Salary", value: job.salary, inline: true });
  }

  fields.push({
    name: `Track: ${trackEmoji(job.track)} ${job.track === "fullstack" ? "Full Stack" : job.track === "frontend" ? "Frontend" : "Backend"}`,
    value: `Score: ${job.score} pts`,
    inline: true,
  });

  fields.push({
    name: "Keywords",
    value: topKeywords(job, 8) || "\u2014",
    inline: false,
  });

  if (ai.fitAnalysis) {
    fields.push({
      name: "Why it fits",
      value: ai.fitAnalysis.slice(0, 200),
      inline: false,
    });
  }

  if (ai.flags) {
    fields.push({
      name: "Watch for",
      value: ai.flags.slice(0, 200),
      inline: false,
    });
  }

  return {
    title: job.title.slice(0, 256),
    url: job.url || undefined,
    description: ai.companySummary
      ? `${ai.companySummary}\n\n${ai.roleSummary || ""}`.trim().slice(0, 300)
      : undefined,
    color: COLOR_AI,
    fields,
    footer: { text: `AI-analyzed | Score: ${job.score}` },
  };
}

function regularEmbed(job: ScoredJob, flag: string): DiscordEmbed {
  const fields = [
    { name: "Company", value: job.company || "N/A", inline: true },
    { name: "Location", value: `${flag} ${job.location || "N/A"}`, inline: true },
  ];

  if (job.salary && job.salary !== "Not listed") {
    fields.push({ name: "Salary", value: job.salary, inline: true });
  }

  fields.push({
    name: "Keywords",
    value: topKeywords(job) || "\u2014",
    inline: false,
  });

  return {
    title: job.title.slice(0, 256),
    url: job.url || undefined,
    color: trackColor(job.track),
    fields,
    footer: { text: `Score: ${job.score} | ${trackEmoji(job.track)} ${job.track}` },
  };
}

async function sendWebhook(
  webhookUrl: string,
  payload: DiscordWebhookPayload
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    console.error("Discord webhook fetch failed (network error):", err);
    return;
  }

  if (response.status === 429) {
    const retryAfter = Number(response.headers.get("Retry-After") ?? "3");
    console.log(`Discord rate limited, retrying after ${retryAfter}s`);
    await sleep(retryAfter * 1000);

    try {
      const retry = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!retry.ok) {
        console.error(`Discord webhook retry failed: ${retry.status}`);
      }
    } catch (err) {
      console.error("Discord webhook retry fetch failed (network error):", err);
    }
    return;
  }

  if (!response.ok) {
    console.error(`Discord webhook failed: ${response.status}`);
  }
}

const BR_FLAG = "\u{1f1e7}\u{1f1f7}"; // 🇧🇷

function jobFlag(job: ScoredJob, isBrazil: boolean): string {
  return isBrazil ? BR_FLAG : countryFlag(job.location);
}

async function sendJobSection(
  webhookUrl: string,
  jobs: ScoredJob[],
  aiAnalyses: Map<string, AIAnalysis | null>,
  sectionHeader: string,
  isBrazil: boolean,
  batchSize: number,
  delayMs: number
): Promise<void> {
  if (jobs.length === 0) return;

  await sendWebhook(webhookUrl, { content: sectionHeader });
  await sleep(delayMs);

  const aiJobs = jobs.filter((j) => aiAnalyses.get(j.id) != null);
  for (const job of aiJobs) {
    const ai = aiAnalyses.get(job.id)!;
    await sendWebhook(webhookUrl, { embeds: [aiAnalyzedEmbed(job, ai, jobFlag(job, isBrazil))] });
    await sleep(delayMs);
  }

  const remaining = jobs.filter((j) => !aiAnalyses.has(j.id) || aiAnalyses.get(j.id) == null);
  if (remaining.length > 0 && aiJobs.length > 0) {
    await sendWebhook(webhookUrl, { content: "**\u2014 mais vagas \u2014**" });
    await sleep(delayMs);
  }

  for (let i = 0; i < remaining.length; i += batchSize) {
    const batch = remaining.slice(i, i + batchSize);
    const embeds = batch.map((job) => regularEmbed(job, jobFlag(job, isBrazil)));
    await sendWebhook(webhookUrl, { embeds });

    if (i + batchSize < remaining.length) {
      await sleep(delayMs);
    }
  }
}

export async function notifyNewJobs(
  webhookUrl: string,
  brazilJobs: ScoredJob[],
  abroadJobs: ScoredJob[],
  aiAnalyses: Map<string, AIAnalysis | null>,
  batchSize: number,
  delayMs: number
): Promise<void> {
  const total = brazilJobs.length + abroadJobs.length;
  if (total === 0) return;

  const today = new Date().toLocaleDateString("pt-BR", { day: "numeric", month: "short" });
  const header = [
    `**\u{1f4ca} Job Scan \u2014 ${today}**`,
    brazilJobs.length > 0 ? `\u{1f1e7}\u{1f1f7} ${brazilJobs.length} vagas no Brasil` : "",
    abroadJobs.length > 0 ? `\u{1f30e} ${abroadJobs.length} vagas no exterior` : "",
  ].filter(Boolean).join("  |  ");

  await sendWebhook(webhookUrl, { content: header });
  await sleep(delayMs);

  // Brazil section
  if (brazilJobs.length > 0) {
    const brazilHeader = `### \u{1f1e7}\u{1f1f7} Vagas no Brasil (${brazilJobs.length})`;
    await sendJobSection(webhookUrl, brazilJobs, aiAnalyses, brazilHeader, true, batchSize, delayMs);
  }

  // Abroad section
  if (abroadJobs.length > 0) {
    const abroadHeader = `### \u{1f30e} Vagas no Exterior (${abroadJobs.length})`;
    await sendJobSection(webhookUrl, abroadJobs, aiAnalyses, abroadHeader, false, batchSize, delayMs);
  }
}

export async function notifyError(
  webhookUrl: string,
  error: string
): Promise<void> {
  await sendWebhook(webhookUrl, {
    embeds: [
      {
        title: "Job Scraper Error",
        description: error.slice(0, 2000),
        color: COLOR_ERROR,
        timestamp: new Date().toISOString(),
      },
    ],
  });
}
