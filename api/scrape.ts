import { getConfig } from "../lib/config.js";
import { startAllQueriesAsync } from "../lib/apify.js";
import { notifyError } from "../lib/discord.js";

export const config = { maxDuration: 30 };

export async function GET(request: Request): Promise<Response> {
  const cfg = getConfig();

  try {
    const url = new URL(request.url);
    const webhookUrl = `${url.protocol}//${url.host}/api/collect`;

    const allUrls = [...cfg.brazilSearchUrls, ...cfg.internationalSearchUrls];
    const runId = await startAllQueriesAsync(allUrls, cfg, webhookUrl);

    console.log(`Apify run started: ${runId}`);
    return Response.json({ ok: true, started: true, runId, webhook: webhookUrl });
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
