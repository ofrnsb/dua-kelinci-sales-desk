// Posts a summary to the sales managers' Telegram chat through the Bot API. Sending is always a person's act: the
// dashboard's button, or the agent's proposal after Confirm. Plain text, so nothing in the summary is read as markup.
import { env } from "../../config/env.ts";
import { TELEGRAM } from "../../config/sales.ts";
import { SALES_UI } from "../../copy/sales.ts";

export const telegramReady = () => Boolean(env.telegramBotToken && env.telegramChatId);

export type Sent = { chat: string; messageId: number; sentAt: string };

export async function sendTelegram(text: string, fetcher: typeof fetch = fetch): Promise<Sent> {
  const token = env.telegramBotToken;
  const chat = env.telegramChatId;
  if (!token || !chat) throw new Error(SALES_UI.telegramOff);
  const body = text.trim().slice(0, TELEGRAM.maxChars);
  if (!body) throw new Error(SALES_UI.telegramFailed);
  const res = await fetcher(`${TELEGRAM.api}/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chat, text: body, disable_web_page_preview: true }),
    signal: AbortSignal.timeout(TELEGRAM.timeoutMs),
  });
  const json = (await res.json().catch(() => null)) as { ok?: boolean; description?: string; result?: { message_id: number; chat?: { title?: string; username?: string } } } | null;
  // The token is part of the URL, so an error never repeats the request; only Telegram's own description is shown.
  if (!res.ok || !json?.ok || !json.result) throw new Error(`${SALES_UI.telegramFailed}${json?.description ? `: ${json.description}` : ""}`);
  return { chat: json.result.chat?.title ?? json.result.chat?.username ?? chat, messageId: json.result.message_id, sentAt: new Date().toISOString() };
}
