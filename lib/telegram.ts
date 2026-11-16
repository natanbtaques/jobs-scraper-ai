import type {
  StoredPost,
  PostAnalysis,
  PostAction,
  TelegramInlineKeyboard,
  TelegramCallbackQuery,
} from "./types.js";

const TELEGRAM_MAX_LENGTH = 4096;
const POST_EXCERPT_CHARS = 700;
const CALLBACK_DATA_PATTERN = /^(seen|applied|skip|reset):([A-Za-z0-9_-]{1,50})$/;

const STATUS_LABELS: Record<Exclude<PostAction, "reset">, string> = {
  seen: "👀 Vista",
  applied: "📨 Candidatei",
  skip: "🚫 Não interessa",
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// slice() counts UTF-16 units: cutting inside an emoji leaves half a surrogate pair, and Telegram rejects
// the whole message with "text must be encoded in UTF-8"
function truncate(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  const end = /[\uD800-\uDBFF]/.test(text[maxLength - 1]) ? maxLength - 1 : maxLength;
  return text.slice(0, end);
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

async function callTelegram(botToken: string, method: string, payload: object): Promise<void> {
  const url = `https://api.telegram.org/bot${botToken}/${method}`;
  const body = JSON.stringify(payload);

  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body });
    if (response.ok) return;

    const data = (await response.json().catch(() => ({}))) as { description?: string; parameters?: { retry_after?: number } };
    const retryAfter = data.parameters?.retry_after;
    if (response.status === 429 && retryAfter && attempt === 0) {
      console.log(`Telegram rate limited on ${method}, retrying after ${retryAfter}s`);
      await sleep(retryAfter * 1000);
      continue;
    }
    throw new Error(`Telegram ${method} failed: HTTP ${response.status} ${data.description ?? ""}`.trim());
  }
}

function actionKeyboard(postId: string): TelegramInlineKeyboard {
  return {
    inline_keyboard: [[
      { text: "👀 Vi", callback_data: `seen:${postId}` },
      { text: "📨 Candidatei", callback_data: `applied:${postId}` },
      { text: "🚫 Não interessa", callback_data: `skip:${postId}` },
    ]],
  };
}

function statusKeyboard(postId: string, status: Exclude<PostAction, "reset">): TelegramInlineKeyboard {
  return {
    inline_keyboard: [[
      { text: STATUS_LABELS[status], callback_data: `reset:${postId}` },
      { text: "↩️ Desfazer", callback_data: `reset:${postId}` },
    ]],
  };
}

export function formatPostMessage(post: StoredPost, analysis: PostAnalysis | null): string {
  const lines: string[] = [];

  if (analysis) {
    lines.push(`💼 <b>${escapeHtml(analysis.role || "Vaga em post do LinkedIn")}</b>`);
    const details = [analysis.seniority, analysis.workModel].filter(Boolean).join(" · ");
    if (details) lines.push(`📍 ${escapeHtml(details)}`);
    if (analysis.stack) lines.push(`🛠 ${escapeHtml(analysis.stack)}`);
    if (analysis.summary) lines.push("", escapeHtml(analysis.summary));
  } else {
    lines.push("💼 <b>Vaga em post do LinkedIn</b> <i>(sem análise de IA)</i>");
  }

  const author = [post.authorName, post.authorHeadline].filter(Boolean).join(" — ");
  if (author) lines.push("", `👤 ${escapeHtml(author)}`);

  const excerpt = post.content.length > POST_EXCERPT_CHARS ? `${truncate(post.content, POST_EXCERPT_CHARS)}…` : post.content;
  lines.push("", `<blockquote>${escapeHtml(excerpt)}</blockquote>`);

  if (post.url.startsWith("https://")) lines.push(`🔗 <a href="${escapeHtml(post.url)}">Abrir post</a>`);

  return truncate(lines.join("\n"), TELEGRAM_MAX_LENGTH);
}

export async function notifyPosts(
  botToken: string,
  chatId: string,
  items: { post: StoredPost; analysis: PostAnalysis | null }[],
  delayMs: number
): Promise<number> {
  let sent = 0;
  const failures: string[] = [];
  // Posts are saved before notifying, so a post that fails here is never retried — don't let it block the rest
  for (const [index, { post, analysis }] of items.entries()) {
    try {
      await callTelegram(botToken, "sendMessage", {
        chat_id: chatId,
        text: formatPostMessage(post, analysis),
        parse_mode: "HTML",
        disable_web_page_preview: true,
        reply_markup: actionKeyboard(post.id),
      });
      sent++;
    } catch (err) {
      failures.push(`${post.url || post.id}: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (index < items.length - 1) await sleep(delayMs);
  }
  if (failures.length > 0) throw new Error(`${failures.length}/${items.length} Telegram messages failed — ${failures.join(" | ")}`);
  return sent;
}

// Swaps the action buttons for the chosen status (or back), so the chat itself records what was handled
export async function handlePostButton(botToken: string, ownerChatId: string, query: TelegramCallbackQuery): Promise<void> {
  const match = query.data?.match(CALLBACK_DATA_PATTERN);
  const message = query.message;
  const isOwner = message !== undefined && String(message.chat.id) === ownerChatId;

  if (!match || !message || !isOwner) {
    await callTelegram(botToken, "answerCallbackQuery", { callback_query_id: query.id });
    return;
  }

  const action = match[1] as PostAction;
  const postId = match[2];
  const keyboard = action === "reset" ? actionKeyboard(postId) : statusKeyboard(postId, action);

  await callTelegram(botToken, "editMessageReplyMarkup", {
    chat_id: message.chat.id,
    message_id: message.message_id,
    reply_markup: keyboard,
  });
  await callTelegram(botToken, "answerCallbackQuery", {
    callback_query_id: query.id,
    text: action === "reset" ? "Desfeito" : STATUS_LABELS[action],
  });
}
