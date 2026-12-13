/**
 * Agent « Conseiller Laurentien » : POST /chat/messages et POST /chat/feedback (contrat d'API §15.5, #96).
 */
import { sendJson } from "./client";

export type ChatStatus =
  | "answered"
  | "insufficient"
  | "refused"
  | "safety"
  | "redirect"
  | "unavailable";

export interface ChatSource {
  title: string;
  source_path: string;
  category: string;
}

export interface ChatReply {
  session_id: string;
  message_id: string;
  answer: string;
  status: ChatStatus;
  sources: ChatSource[];
  grounded: boolean;
}

export const MAX_QUESTION_LENGTH = 1000;

export function askAgent(
  message: string,
  language: "fr" | "en",
  sessionId: string | null,
): Promise<ChatReply> {
  return sendJson<ChatReply>("/chat/messages", {
    message,
    language,
    session_id: sessionId,
  });
}

export function sendFeedback(
  messageId: string,
  helpful: boolean,
): Promise<void> {
  return sendJson<void>("/chat/feedback", { message_id: messageId, helpful });
}
