/**
 * Widget de clavardage du « Conseiller Laurentien » (§7.1 étape 7, #97).
 *
 * - Historique conservé pour la SESSION du navigateur (sessionStorage) : il disparaît à la fermeture de
 *   l'onglet. Aucun compte n'est associé à la conversation.
 * - Chaque réponse affiche ses sources (titres des documents cités) et deux boutons de rétroaction.
 * - Les refus, « je ne sais pas » et renvois vers la fiche produit sont affichés tels que l'API les rédige.
 * - Rappel visible : ne saisir aucun renseignement personnel.
 */
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  askAgent,
  type ChatReply,
  type ChatSource,
  type ChatStatus,
  MAX_QUESTION_LENGTH,
  sendFeedback,
} from "../api/chat";
import { ApiError } from "../api/client";
import { Icon } from "./Icon";

const STORAGE_KEY = "ql-chat";
const ASK_EVENT = "ql:ask-advisor";

/** Ouvre le conseiller et lui pose une question (p. ex. depuis la fiche produit). */
export function askAdvisor(question: string): void {
  window.dispatchEvent(
    new CustomEvent<string>(ASK_EVENT, { detail: question }),
  );
}

interface Entry {
  id: string;
  role: "user" | "assistant";
  text: string;
  status?: ChatStatus;
  sources?: ChatSource[];
  messageId?: string;
  feedback?: "helpful" | "not_helpful" | "error";
}

interface Saved {
  sessionId: string | null;
  entries: Entry[];
}

function load(): Saved {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Saved;
      if (Array.isArray(parsed.entries)) return parsed;
    }
  } catch {
    // stockage indisponible (navigation privée, données effacées) : on repart d'une conversation vide
  }
  return { sessionId: null, entries: [] };
}

function save(state: Saved): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // sans stockage, la conversation reste simplement en mémoire
  }
}

function errorKey(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 429) return "chat.errors.rate_limited";
    if (error.status === 503 || error.status === 404)
      return "chat.errors.unavailable";
    if (error.status === 422) return "chat.errors.invalid";
    if (error.code === "network_error") return "chat.errors.network";
  }
  return "chat.errors.generic";
}

let counter = 0;
const nextId = () => `e${Date.now()}-${(counter += 1)}`;

export function ChatWidget() {
  const { t, i18n } = useTranslation();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<Saved>(load);
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const stateRef = useRef(state);

  useEffect(() => {
    stateRef.current = state;
    save(state);
  }, [state]);
  useEffect(() => {
    listRef.current?.lastElementChild?.scrollIntoView?.({ block: "end" });
  }, [state.entries.length, open, pending]);
  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const language: "fr" | "en" = i18n.language.startsWith("en") ? "en" : "fr";

  async function ask(raw: string) {
    const text = raw.trim();
    if (!text || pending) return;
    setError(null);
    setPending(true);
    setQuestion("");
    setState((s) => ({
      ...s,
      entries: [...s.entries, { id: nextId(), role: "user", text }],
    }));
    try {
      const reply: ChatReply = await askAgent(
        text,
        language,
        stateRef.current.sessionId,
      );
      setState((s) => ({
        sessionId: reply.session_id,
        entries: [
          ...s.entries,
          {
            id: nextId(),
            role: "assistant",
            text: reply.answer,
            status: reply.status,
            sources: reply.sources,
            messageId: reply.message_id,
          },
        ],
      }));
    } catch (caught) {
      setError(errorKey(caught));
    } finally {
      setPending(false);
    }
  }

  const askRef = useRef(ask);
  useEffect(() => {
    askRef.current = ask;
  });
  useEffect(() => {
    const onAsk = (event: Event) => {
      const text = (event as CustomEvent<string>).detail;
      setOpen(true);
      if (typeof text === "string") void askRef.current(text);
    };
    window.addEventListener(ASK_EVENT, onAsk);
    return () => window.removeEventListener(ASK_EVENT, onAsk);
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    void ask(question);
  }

  async function rate(entry: Entry, helpful: boolean) {
    if (!entry.messageId || entry.feedback) return;
    const value = helpful ? "helpful" : "not_helpful";
    const mark = (feedback: Entry["feedback"]) =>
      setState((s) => ({
        ...s,
        entries: s.entries.map((e) =>
          e.id === entry.id ? { ...e, feedback } : e,
        ),
      }));
    mark(value);
    try {
      await sendFeedback(entry.messageId, helpful);
    } catch (caught) {
      // 409 : rétroaction déjà enregistrée (p. ex. autre onglet) — on garde l'affichage « merci »
      if (!(caught instanceof ApiError && caught.status === 409)) mark("error");
    }
  }

  function clear() {
    setState({ sessionId: null, entries: [] });
    setError(null);
  }

  const suggestions = [
    t("chat.suggestions.returns"),
    t("chat.suggestions.pickup"),
    t("chat.suggestions.concrete"),
  ];

  return (
    <div className="advisor">
      {open && (
        <section
          id={panelId}
          className="advisor__panel"
          role="dialog"
          aria-label={t("chat.title")}
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false);
          }}
        >
          <header className="advisor__head">
            <div>
              <h2 className="advisor__title">{t("chat.title")}</h2>
              <p className="advisor__subtitle">{t("chat.subtitle")}</p>
            </div>
            <button
              type="button"
              className="advisor__close"
              aria-label={t("chat.closePanel")}
              onClick={() => setOpen(false)}
            >
              <Icon name="close" />
            </button>
          </header>
          <p className="advisor__notice">{t("chat.privacy")}</p>
          <ol className="advisor__messages" ref={listRef} aria-live="polite">
            {state.entries.length === 0 && (
              <li className="advisor__intro">
                <p>{t("chat.intro")}</p>
                <div className="advisor__suggestions">
                  {suggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className="chip"
                      disabled={pending}
                      onClick={() => void ask(s)}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </li>
            )}
            {state.entries.map((entry) => (
              <li
                key={entry.id}
                className={`msg msg--${entry.role}${
                  entry.status && entry.status !== "answered"
                    ? " msg--notice"
                    : ""
                }`}
              >
                <span className="visually-hidden">
                  {t(entry.role === "user" ? "chat.you" : "chat.agent")} :{" "}
                </span>
                <p>{entry.text}</p>
                {entry.sources && entry.sources.length > 0 && (
                  <div className="msg__sources">
                    <span>{t("chat.sources")}</span>
                    <ul>
                      {entry.sources.map((source) => (
                        <li key={source.source_path}>{source.title}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {entry.role === "assistant" && entry.messageId && (
                  <div className="msg__feedback">
                    {entry.feedback === "helpful" ||
                    entry.feedback === "not_helpful" ? (
                      <span>{t("chat.thanks")}</span>
                    ) : entry.feedback === "error" ? (
                      <span>{t("chat.errors.feedback")}</span>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => void rate(entry, true)}
                        >
                          {t("chat.helpful")}
                        </button>
                        <button
                          type="button"
                          onClick={() => void rate(entry, false)}
                        >
                          {t("chat.notHelpful")}
                        </button>
                      </>
                    )}
                  </div>
                )}
              </li>
            ))}
            {pending && (
              <li className="typing">
                <i />
                <i />
                <i />
                {t("chat.thinking")}
              </li>
            )}
          </ol>
          {error && (
            <p className="advisor__error" role="alert">
              {t(error)}
            </p>
          )}
          <form className="advisor__form" onSubmit={submit}>
            <div className="advisor__compose">
              <label htmlFor={`${panelId}-q`} className="visually-hidden">
                {t("chat.label")}
              </label>
              <textarea
                ref={inputRef}
                id={`${panelId}-q`}
                value={question}
                maxLength={MAX_QUESTION_LENGTH}
                rows={1}
                placeholder={t("chat.placeholder")}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
              />
              <button
                type="submit"
                className="advisor__send"
                aria-label={t("chat.send")}
                disabled={pending || !question.trim()}
              >
                <Icon name="send" />
              </button>
            </div>
            <button
              type="button"
              className="advisor__clear"
              onClick={clear}
              disabled={pending || state.entries.length === 0}
            >
              {t("chat.clear")}
            </button>
          </form>
        </section>
      )}
      <button
        type="button"
        className="advisor__toggle"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="advisor__bubble" aria-hidden="true">
          <Icon name={open ? "close" : "chat"} size={17} />
        </span>
        <span className="advisor__label">{t("chat.open")}</span>
      </button>
    </div>
  );
}
