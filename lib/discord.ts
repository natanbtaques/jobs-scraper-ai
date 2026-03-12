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

function aiAnalyzedEmbed(job: ScoredJob, ai: AIAnalysis): DiscordEmbed {
  const fields = [
    { name: "Company", value: job.company || "N/A", inline: true },
    { name: "Location", value: job.location || "N/A", inline: true },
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

function regularEmbed(job: ScoredJob): DiscordEmbed {
  const fields = [
    { name: "Company", value: job.company || "N/A", inline: true },
    { name: "Location", value: job.location || "N/A", inline: true },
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

export async function notifyNewJobs(
  webhookUrl: string,
  scoredJobs: ScoredJob[],
  aiAnalyses: Map<string, AIAnalysis | null>,
  batchSize: number,
  delayMs: number
): Promise<void> {
  if (scoredJobs.length === 0) return;

  const frontCount = scoredJobs.filter((j) => j.track === "frontend").length;
  const backCount = scoredJobs.filter((j) => j.track === "backend").length;
  const fullCount = scoredJobs.filter((j) => j.track === "fullstack").length;

  const trackBreakdown = [
    frontCount > 0 ? `${frontCount} \u{1f3a8} Frontend` : "",
    backCount > 0 ? `${backCount} \u{2699}\u{fe0f} Backend` : "",
    fullCount > 0 ? `${fullCount} \u{1f3a8}\u{2699}\u{fe0f} Full Stack` : "",
  ].filter(Boolean).join(" | ");

  const today = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const header = `**\u{1f4ca} Job Scan Complete \u2014 ${today}**\nShowing top ${scoredJobs.length} matches\n${trackBreakdown}`;

  await sendWebhook(webhookUrl, { content: header });
  await sleep(delayMs);

  const aiJobs = scoredJobs.filter((j) => aiAnalyses.get(j.id) != null);
  for (const job of aiJobs) {
    const ai = aiAnalyses.get(job.id)!;
    await sendWebhook(webhookUrl, { embeds: [aiAnalyzedEmbed(job, ai)] });
    await sleep(delayMs);
  }

  const remaining = scoredJobs.filter((j) => !aiAnalyses.has(j.id) || aiAnalyses.get(j.id) == null);
  if (remaining.length > 0 && aiJobs.length > 0) {
    await sendWebhook(webhookUrl, { content: "**--- More matches ---**" });
    await sleep(delayMs);
  }

  for (let i = 0; i < remaining.length; i += batchSize) {
    const batch = remaining.slice(i, i + batchSize);
    const embeds = batch.map(regularEmbed);
    await sendWebhook(webhookUrl, { embeds });

    if (i + batchSize < remaining.length) {
      await sleep(delayMs);
    }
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
