"use client";

import { FileText, Paperclip } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";

import {
  FILE_TYPES,
  MESSAGE_MAX,
  QUICK_REQUEST_OPTIONS,
  SEND_MESSAGES,
  attachmentUrl,
  fileProblem,
  formatFileSize,
  isPhotoType,
  messageProblem,
  withFetched,
  withSent,
  type ChatMessage,
  type ChatState,
  type LoadMessagesAction,
  type SendAction,
  type QuickRequestKind,
  type SendFileAction,
  type SendOutcome,
  type SendQuickRequestAction,
} from "@/lib/conversation";
import { liveBus } from "@/lib/live-bus";
import { shrinkPhoto } from "@/lib/shrink-photo";

// Fixed locale and time zone, so the server and the browser print the same text, and
// Portuguese time, so the hour is right in summer too.
const WHEN = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Lisbon",
});

type Props = {
  applicationId: string;
  myId: string;
  initialMessages: ChatMessage[];
  canSend: boolean;
  isOwner?: boolean;
  send: SendAction;
  sendFile: SendFileAction;
  sendQuickRequest?: SendQuickRequestAction;
  loadAfter: LoadMessagesAction;
};

// US-21: the conversation of an accepted request. New messages from the other side
// arrive live through the tab's bus; when the request ends, the page is refreshed and
// shows the conversation read-only.
export function ChatThread({
  applicationId,
  myId,
  initialMessages,
  canSend,
  isOwner = false,
  send,
  sendFile,
  sendQuickRequest,
  loadAfter,
}: Props) {
  const router = useRouter();
  const [chat, setChat] = useState<ChatState>({
    messages: initialMessages,
    cursor: initialMessages.at(-1)?.id ?? null,
  });
  const { messages } = chat;
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // How far the chat has fetched, read by the live listener without re-subscribing.
  const cursorRef = useRef(chat.cursor);
  useEffect(() => {
    cursorRef.current = chat.cursor;
  }, [chat.cursor]);

  useEffect(() => {
    function catchUp() {
      void loadAfter(applicationId, cursorRef.current).then((result) => {
        if (result.kind === "ok") {
          setChat((current) => withFetched(current, result.messages));
        }
      });
    }
    const leave = liveBus.subscribe((event) => {
      if (
        event.name === "request.changed" &&
        event.data.application_id === applicationId
      ) {
        router.refresh();
        return;
      }
      if (
        event.name === "reconnected" ||
        (event.name === "message.posted" &&
          event.data.application_id === applicationId)
      ) {
        catchUp();
      }
    });
    // A message may have arrived between rendering the page and listening.
    catchUp();
    return leave;
  }, [applicationId, loadAfter, router]);

  // Keep the newest message in view, inside the list's own scroll.
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const list = listRef.current;
    if (list) {
      list.scrollTop = list.scrollHeight;
    }
  }, [messages]);

  // The same handling for a text and a file once the backend answered.
  function settle(outcome: SendOutcome, onSent: () => void) {
    if (outcome.ok) {
      setChat((current) => withSent(current, outcome.message));
      onSent();
      return;
    }
    setError(outcome.message);
    if (outcome.problem === "closed") {
      // The request ended meanwhile: show the page as it is now.
      router.refresh();
    }
  }

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (pending) {
      return;
    }
    const problem = messageProblem(draft);
    if (problem) {
      setError(SEND_MESSAGES[problem]);
      return;
    }
    setError(null);
    startTransition(async () => {
      settle(await send(applicationId, draft), () => setDraft(""));
    });
  }

  // US-23: owner sends a predefined quick request with one tap.
  function submitQuickRequest(kind: QuickRequestKind) {
    if (pending || !sendQuickRequest) {
      return;
    }
    setError(null);
    startTransition(async () => {
      settle(await sendQuickRequest(applicationId, kind), () => {});
    });
  }

  // US-22: a photo or a PDF from the paperclip.
  const fileInput = useRef<HTMLInputElement>(null);

  function onFileChosen(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0];
    event.target.value = ""; // the same file can be chosen again
    if (!chosen || pending) {
      return;
    }
    const photo = isPhotoType(chosen.type);
    // A photo over 4 MB is fine at this point: it is shrunk first. A PDF is not.
    if (!photo) {
      const problem = fileProblem(chosen);
      if (problem) {
        setError(SEND_MESSAGES[problem]);
        return;
      }
    }
    setError(null);
    startTransition(async () => {
      let file = chosen;
      if (photo) {
        try {
          file = await shrinkPhoto(chosen);
        } catch {
          // The browser could not read it as a photo.
          setError(SEND_MESSAGES["file-type"]);
          return;
        }
      }
      const problem = fileProblem(file);
      if (problem) {
        setError(SEND_MESSAGES[problem]);
        return;
      }
      const form = new FormData();
      form.set("file", file);
      settle(await sendFile(applicationId, form), () => {});
    });
  }

  // Enter sends; Shift+Enter starts a new line.
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  }

  return (
    <section
      aria-label="Conversation"
      className="flex h-[32rem] min-w-0 flex-1 flex-col rounded-2xl bg-surface ring-1 ring-line"
    >
      <ol
        ref={listRef}
        aria-live="polite"
        className="flex flex-1 flex-col gap-3 overflow-y-auto p-4"
      >
        {messages.length === 0 ? (
          <li className="m-auto text-sm text-muted">
            No messages yet. Say hello!
          </li>
        ) : (
          messages.map((message) => {
            const mine = message.sender_id === myId;
            return (
              <li
                key={message.id}
                className={`flex max-w-[85%] flex-col gap-1 ${mine ? "items-end self-end" : "items-start self-start"}`}
              >
                <MessageContent
                  message={message}
                  mine={mine}
                  applicationId={applicationId}
                />
                <span className="text-xs text-muted">
                  {mine ? "You" : message.sender_name} ·{" "}
                  <time dateTime={message.sent_at}>
                    {WHEN.format(new Date(message.sent_at))}
                  </time>
                </span>
              </li>
            );
          })
        )}
      </ol>

      {canSend ? (
        <form
          onSubmit={submit}
          className="grid gap-2 border-t border-line p-3"
        >
          {isOwner && sendQuickRequest ? (
            <div
              role="group"
              aria-label="Quick requests"
              className="flex flex-wrap gap-2"
            >
              {QUICK_REQUEST_OPTIONS.map((option) => (
                <button
                  key={option.kind}
                  type="button"
                  disabled={pending}
                  onClick={() => submitQuickRequest(option.kind)}
                  className="rounded-full bg-background px-3 py-1.5 text-xs font-medium text-forest ring-1 ring-line transition hover:bg-surface disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
                >
                  {option.label}
                </button>
              ))}
            </div>
          ) : null}
          <label htmlFor="chat-message" className="sr-only">
            Write a message
          </label>
          <div className="flex items-end gap-2">
            <input
              ref={fileInput}
              type="file"
              accept={FILE_TYPES.join(",")}
              onChange={onFileChosen}
              className="hidden"
              tabIndex={-1}
              aria-hidden="true"
            />
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              disabled={pending}
              aria-label="Attach a photo or PDF"
              title="Attach a photo or PDF"
              className="grid size-11 shrink-0 place-items-center rounded-xl text-muted ring-1 ring-line transition hover:bg-background hover:text-ink disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
            >
              <Paperclip aria-hidden="true" className="size-5" />
            </button>
            <textarea
              id="chat-message"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
              rows={2}
              maxLength={MESSAGE_MAX + 200}
              placeholder="Write a message…"
              className="min-h-11 flex-1 resize-none rounded-xl bg-background px-3 py-2 text-sm text-ink ring-1 ring-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
            />
            <button
              type="submit"
              disabled={pending}
              className="rounded-xl bg-forest px-4 py-2 text-sm font-semibold text-white transition hover:bg-forest/90 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
            >
              {pending ? "Sending…" : "Send"}
            </button>
          </div>
          <div className="flex items-center justify-between gap-2 text-xs">
            <span role="alert" className="font-medium text-red-700">
              {error}
            </span>
            <span
              className={
                draft.trim().length > MESSAGE_MAX ? "text-red-700" : "text-muted"
              }
            >
              {draft.trim().length} / {MESSAGE_MAX}
            </span>
          </div>
        </form>
      ) : (
        <p className="border-t border-line p-4 text-sm text-muted">
          {SEND_MESSAGES.closed}
        </p>
      )}
    </section>
  );
}

const BUBBLE_MINE = "rounded-br-sm bg-forest text-white";
const BUBBLE_THEIRS = "rounded-bl-sm bg-background text-ink ring-1 ring-line";

// What one message shows: its text, a photo, a document, or that its file is gone.
function MessageContent({
  message,
  mine,
  applicationId,
}: {
  message: ChatMessage;
  mine: boolean;
  applicationId: string;
}) {
  const bubble = mine ? BUBBLE_MINE : BUBBLE_THEIRS;
  const { file } = message;
  if (message.kind === "text" || file === null) {
    return (
      <p
        className={`whitespace-pre-wrap break-words rounded-2xl px-4 py-2 text-sm ${bubble}`}
      >
        {message.body}
      </p>
    );
  }
  if (!file.available) {
    // Rule (b): the request ended without an adoption.
    return (
      <p className="rounded-2xl bg-background px-4 py-2 text-sm italic text-muted ring-1 ring-line">
        {file.name} · File no longer available
      </p>
    );
  }
  const url = attachmentUrl(applicationId, message.id);
  if (message.kind === "photo") {
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener"
        className={`block overflow-hidden rounded-2xl p-1 ${bubble} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest`}
      >
        <Image
          src={url}
          alt={`Photo from ${mine ? "you" : message.sender_name}: ${file.name}`}
          width={256}
          height={256}
          unoptimized
          className="h-auto max-h-64 w-auto max-w-64 rounded-xl object-contain"
        />
      </a>
    );
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener"
      className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-sm ${bubble} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest`}
    >
      <FileText aria-hidden="true" className="size-6 shrink-0" />
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium">{file.name}</span>
        <span className="text-xs opacity-80">
          PDF · {formatFileSize(file.size)} · Open
        </span>
      </span>
    </a>
  );
}
