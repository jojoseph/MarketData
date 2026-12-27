"use client";

import { memo, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { api, errorMessage } from "@/lib/api";
import type { ChatMessage } from "@/lib/types";
import { useResource } from "@/lib/useResource";
import { ChatActionList } from "./ChatActionList";
import { LoadError } from "./Panel";

const MAX_LENGTH = 4000;
const suggestions = ["How is my portfolio doing?", "Buy 1 AAPL", "Add PYPL to my watchlist"];

const Message = memo(function Message({ message }: { message: ChatMessage }) {
  if (message.role === "user") {
    return (
      <li
        data-testid="chat-message-user"
        className="ml-8 self-end rounded-md bg-raised px-3 py-2 wrap-anywhere whitespace-pre-wrap"
      >
        {message.content}
      </li>
    );
  }
  return (
    <li data-testid="chat-message-assistant">
      {/* react-markdown never renders raw HTML; images are dropped because they would load from other sites. */}
      <div className="reply">
        <Markdown remarkPlugins={[remarkGfm]} disallowedElements={["img"]}>
          {message.content}
        </Markdown>
      </div>
      {message.actions && <ChatActionList actions={message.actions} />}
    </li>
  );
});

interface ChatPanelProps {
  open: boolean;
  onActions: () => void;
  onClose: () => void;
}

export function ChatPanel({ open, onActions, onClose }: ChatPanelProps) {
  const history = useResource(api.chatMessages);
  const [added, setAdded] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const nextId = useRef(0);
  const scroller = useRef<HTMLDivElement>(null);

  const messages = [...(history.data ?? []), ...added];

  useEffect(() => {
    const el = scroller.current;
    if (el && open) el.scrollTop = el.scrollHeight;
  }, [history.data, added, pending, error, open]);

  async function send(text: string) {
    const content = text.trim();
    if (!content || pending !== null) return;
    setPending(content);
    setDraft("");
    setError(null);
    try {
      const reply = await api.sendChat(content);
      const id = nextId.current++;
      setAdded((current) => [
        ...current,
        { id: `sent-${id}`, role: "user", content, actions: null },
        { id: `reply-${id}`, role: "assistant", content: reply.message, actions: reply.actions },
      ]);
      if (reply.actions.trades.length + reply.actions.watchlist_changes.length > 0) onActions();
    } catch (e) {
      // The server stores nothing when a call fails, so give the text back for another try.
      setError(errorMessage(e));
      setDraft((current) => current || content);
    } finally {
      setPending(null);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void send(draft);
  }

  function sendOnEnter(event: KeyboardEvent) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void send(draft);
  }

  return (
    <aside
      id="chat-panel"
      data-testid="chat-panel"
      aria-label="FinAlly assistant"
      hidden={!open}
      className="chat-area flex min-h-0 flex-col bg-panel [&[hidden]]:hidden"
    >
      <header className="flex h-9 shrink-0 items-center gap-2 border-b border-line px-3">
        <h2 className="font-semibold">FinAlly</h2>
        <p className="truncate text-muted">AI trading assistant</p>
        {/* On narrow screens the panel is a drawer that can cover the header button. */}
        <button type="button" onClick={onClose} className="ml-auto rounded-[3px] px-2 py-1 hover:bg-raised min-[1200px]:hidden">
          Close
        </button>
      </header>

      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto p-3">
        {history.error && history.data === null && <LoadError message={history.error} onRetry={history.reload} />}
        {history.data === null && !history.error && <p className="text-muted">Loading conversation…</p>}
        {history.data !== null && messages.length === 0 && pending === null && (
          <div>
            <p>Ask about your holdings, or tell FinAlly what to buy, sell or watch. Trades run straight away.</p>
            <ul className="mt-3 space-y-1.5">
              {suggestions.map((text) => (
                <li key={text}>
                  <button
                    type="button"
                    onClick={() => send(text)}
                    className="w-full rounded-[3px] border border-line px-3 py-1.5 text-left hover:bg-raised"
                  >
                    {text}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <ul aria-live="polite" className="flex flex-col gap-4">
          {messages.map((message) => (
            <Message key={message.id} message={message} />
          ))}
          {pending !== null && <Message message={{ id: "pending", role: "user", content: pending, actions: null }} />}
        </ul>
        {pending !== null && (
          <p role="status" data-testid="chat-loading" className="mt-4 animate-pulse text-muted motion-reduce:animate-none">
            FinAlly is thinking…
          </p>
        )}
      </div>

      <form onSubmit={submit} className="shrink-0 border-t border-line p-2">
        {error && (
          <p role="alert" data-testid="chat-error" className="mb-2 text-down">
            {error}
          </p>
        )}
        <div className="flex items-end gap-2">
          <textarea
            data-testid="chat-input"
            aria-label="Message FinAlly"
            placeholder="Message FinAlly"
            rows={2}
            maxLength={MAX_LENGTH}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={sendOnEnter}
            className="field h-auto flex-1 resize-none py-1.5"
          />
          <button type="submit" data-testid="chat-send" disabled={pending !== null || !draft.trim()} className="submit">
            Send
          </button>
        </div>
      </form>
    </aside>
  );
}
