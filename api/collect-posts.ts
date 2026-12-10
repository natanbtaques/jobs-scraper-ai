import { waitUntil } from "@vercel/functions";
import { getConfig } from "../lib/config.js";
import type { Config } from "../lib/config.js";
import { fetchPostsFromDataset } from "../lib/apify.js";
import { loadPosts, savePosts, mergePosts } from "../lib/storage.js";
import { isJobSeekerPost } from "../lib/scoring.js";
import { classifyPost } from "../lib/ai.js";
import { notifyPosts } from "../lib/telegram.js";
import { notifyError } from "../lib/discord.js";

export const config = { maxDuration: 60 };

const DATASET_ID_PATTERN = /^[A-Za-z0-9]{1,64}$/;

async function processPosts(datasetId: string, cfg: Config): Promise<void> {
  try {
    if (!cfg.telegramBotToken || !cfg.telegramChatId) {
      throw new Error("Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID");
    }

    const scraped = await fetchPostsFromDataset(datasetId, cfg.apifyToken);
    const existingDb = await loadPosts();
    const { merged, newPosts } = mergePosts(existingDb.posts, scraped);

    // Saved before notifying so an Apify webhook retry cannot send the same post twice
    await savePosts({ lastUpdated: new Date().toISOString(), totalPosts: merged.length, posts: merged });

    const candidates = newPosts.filter((post) => !isJobSeekerPost(post.content));
    const results = await Promise.allSettled(candidates.map((post) => classifyPost(post, cfg)));
    const analyzed = candidates.map((post, i) => {
      const result = results[i];
      return { post, analysis: result.status === "fulfilled" ? result.value : null };
    });

    // Unanalyzed posts are dropped, not sent: in Dec/2026 the AI was out of credit for a whole day and every
    // unfiltered post (internships, Java, hybrid, job seekers) flooded the chat
    const toNotify = analyzed.flatMap(({ post, analysis }) => (analysis?.matchesProfile ? [{ post, analysis }] : []));
    const unanalyzed = analyzed.filter(({ analysis }) => analysis === null).length;
    const sent = await notifyPosts(cfg.telegramBotToken, cfg.telegramChatId, toNotify, cfg.telegramDelayMs);

    console.log(
      `Posts: scraped ${scraped.length}, new ${newPosts.length}, after seeker filter ${candidates.length}, ` +
        `AI-unavailable ${unanalyzed}, sent ${sent}`
    );
    if (unanalyzed > 0) {
      throw new Error(`AI classification failed for ${unanalyzed}/${candidates.length} posts — they were not sent (OpenRouter and Gemini both failed — check the Vercel logs)`);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("Collect posts failed:", message);
    try {
      await notifyError(cfg.discordWebhookUrl, `[posts] ${message}`);
    } catch {}
  }
}

export async function POST(request: Request): Promise<Response> {
  const cfg = getConfig();

  // Without this anyone who finds the URL could push arbitrary dataset content to the Telegram chat
  if (!cfg.cronSecret || new URL(request.url).searchParams.get("secret") !== cfg.cronSecret) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const resource = body !== null && typeof body === "object" ? (body as { resource?: { status?: unknown; defaultDatasetId?: unknown } }).resource : undefined;
  const status = resource?.status;
  const datasetId = resource?.defaultDatasetId;

  if (status !== "SUCCEEDED" || typeof datasetId !== "string" || !DATASET_ID_PATTERN.test(datasetId)) {
    return Response.json({ ok: false, reason: `Skipped: status=${String(status)}` });
  }

  waitUntil(processPosts(datasetId, cfg));
  return Response.json({ ok: true, accepted: true, datasetId }, { status: 202 });
}
