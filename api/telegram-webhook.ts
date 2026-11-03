import { getConfig } from "../lib/config.js";
import { handlePostButton } from "../lib/telegram.js";
import type { TelegramCallbackQuery } from "../lib/types.js";

// Receives button clicks from the Telegram bot (registered once via setWebhook with secret_token = CRON_SECRET)
export async function POST(request: Request): Promise<Response> {
  const cfg = getConfig();

  if (!cfg.cronSecret || request.headers.get("x-telegram-bot-api-secret-token") !== cfg.cronSecret) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  if (!cfg.telegramBotToken || !cfg.telegramChatId) {
    return Response.json({ ok: false, error: "Telegram not configured" }, { status: 500 });
  }

  let update: unknown;
  try {
    update = await request.json();
  } catch {
    return Response.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const query = update !== null && typeof update === "object"
    ? (update as { callback_query?: TelegramCallbackQuery }).callback_query
    : undefined;
  if (!query || typeof query.id !== "string") return Response.json({ ok: true, ignored: true });

  try {
    await handlePostButton(cfg.telegramBotToken, cfg.telegramChatId, query);
  } catch (err) {
    console.error("Telegram button failed:", err instanceof Error ? err.message : err);
  }
  // Always 200: a non-2xx makes Telegram redeliver the same click repeatedly
  return Response.json({ ok: true });
}
