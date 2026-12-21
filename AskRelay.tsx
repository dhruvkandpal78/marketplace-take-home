import { useEffect, useRef, useState } from "react";

type Listing = {
  id: number;
  version: number;
  title: string;
  category: string;
  specs: Record<string, unknown>;
};
type Answer = {
  verdict?: string;
  reason: string;
  model?: string;
  evidence?: {
    label: string;
    value: string;
    source?: string;
    quote?: string;
  }[];
  recommendations?: { id: number; title: string; why: string }[];
};
type Props = {
  listing?: Listing;
  buyer: boolean;
  onListing: (id: number) => void;
  check: (request: {
    id: number;
    version: number;
    question: string;
  }) => Promise<Answer>;
};

const suggestedQuestions: Record<string, [string, string][]> = {
  Eyewear: [
    ["frame", "What are the frames made of?"],
    ["fit", "How do they fit?"],
    ["bridgeWidth", "How wide is the bridge?"],
    ["color", "Which colors are listed?"],
  ],
  Bags: [
    ["capacity", "What is its capacity?"],
    ["dimensions", "What are its dimensions?"],
    ["material", "What is it made of?"],
  ],
  Home: [
    ["lightAppearance", "Is the light warm or cool?"],
    ["temperatureKelvin", "What is the color temperature?"],
    ["colorModes", "Does it have color modes?"],
  ],
  Power: [
    ["watts", "Does it supply 45 W?"],
    ["connector", "What connector is listed?"],
  ],
  Smartphones: [
    ["storage", "How much storage is listed?"],
    ["screen", "What is the screen size?"],
    ["color", "Which colors are listed?"],
  ],
};
export default function AskRelay({ listing, buyer, check, onListing }: Props) {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [reply, setReply] = useState<{
    version: number;
    question: string;
    answer: Answer;
  }>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const widget = useRef<HTMLDivElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const focusLauncher = useRef(false);
  const composing = useRef(false);
  const leaveTimer = useRef<number | undefined>(undefined);
  const mouseOutside = useRef(false);
  const pointerSelecting = useRef(false);
  function cancelLeave() {
    window.clearTimeout(leaveTimer.current);
  }
  function dismiss(restoreFocus = false) {
    cancelLeave();
    focusLauncher.current = restoreFocus;
    mouseOutside.current = false;
    setOpen(false);
  }
  function scheduleLeave() {
    cancelLeave();
    if (!open || !mouseOutside.current) return;
    leaveTimer.current = window.setTimeout(() => {
      const container = widget.current;
      const selection = window.getSelection();
      const selectingText =
        selection &&
        !selection.isCollapsed &&
        (container?.contains(selection.anchorNode) ||
          container?.contains(selection.focusNode));
      if (
        !container ||
        container.contains(document.activeElement) ||
        composing.current ||
        pointerSelecting.current ||
        selectingText
      )
        return;
      dismiss();
    }, 420);
  }
  useEffect(() => {
    if (open) (input.current ?? close.current)?.focus({ preventScroll: true });
    else if (focusLauncher.current) {
      focusLauncher.current = false;
      launcher.current?.focus({ preventScroll: true });
    }
  }, [open]);
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (
        event.pointerType !== "mouse" &&
        event.target instanceof Node &&
        !widget.current?.contains(event.target)
      )
        dismiss();
    }
    function stopSelecting() {
      pointerSelecting.current = false;
      scheduleLeave();
    }
    function escape(event: KeyboardEvent) {
      if (
        event.key === "Escape" &&
        (widget.current?.contains(document.activeElement) ||
          document.activeElement === document.body)
      )
        dismiss(true);
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("pointerup", stopSelecting);
    document.addEventListener("pointercancel", stopSelecting);
    document.addEventListener("selectionchange", scheduleLeave);
    document.addEventListener("keydown", escape);
    return () => {
      cancelLeave();
      pointerSelecting.current = false;
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("pointerup", stopSelecting);
      document.removeEventListener("pointercancel", stopSelecting);
      document.removeEventListener("selectionchange", scheduleLeave);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div
      ref={widget}
      className="ask-relay"
      data-open={open}
      id={open ? "ask-relay-panel" : undefined}
      role={open ? "dialog" : undefined}
      aria-labelledby={open ? "ask-title" : undefined}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") {
          mouseOutside.current = false;
          cancelLeave();
        }
      }}
      onPointerLeave={(event) => {
        if (open && event.pointerType === "mouse") {
          mouseOutside.current = true;
          scheduleLeave();
        }
      }}
      onPointerDown={(event) => {
        if (open && event.pointerType === "mouse")
          pointerSelecting.current = true;
      }}
      onBlur={scheduleLeave}
    >
      {!open ? (
        <button
          ref={launcher}
          type="button"
          className="ask-launch relay-control relay-primary"
          aria-haspopup="dialog"
          aria-expanded={false}
          onClick={() => setOpen(true)}
        >
          Ask Relay
        </button>
      ) : (
        <div className="ask-panel">
          <div className="row">
            <h3 id="ask-title">Ask Relay</h3>
            <button
              ref={close}
              type="button"
              className="relay-control relay-secondary relay-compact"
              onClick={() => dismiss(true)}
            >
              Minimize
            </button>
          </div>
          <div className="ask-panel-content">
            {!listing ? (
              <p>
                Select a listing to ask about its details, compatibility or
                alternatives.
              </p>
            ) : !buyer ? (
              <>
                <p>{listing.title}</p>
                <p>Sign in as a buyer to check compatibility.</p>
              </>
            ) : (
              <>
                <p>
                  <b>{listing.title}</b>
                </p>
                <div role="status" aria-live="polite">
                  {pending ? (
                    <p>Checking listing evidence…</p>
                  ) : error ? (
                    <p>{error}</p>
                  ) : (
                    reply &&
                    (reply.version === listing.version ? (
                      <div className="ask-answer">
                        <p>{reply.question}</p>
                        <p>
                          <b>{reply.answer.verdict}</b>
                          {reply.answer.verdict ? " " : ""}
                          {reply.answer.reason}
                        </p>
                        {reply.answer.evidence?.length ? (
                          <details>
                            <summary>Listing details</summary>
                            <dl>
                              {reply.answer.evidence.map((detail) => (
                                <div key={detail.label}>
                                  <dt>{detail.label}</dt>
                                  <dd>
                                    {detail.value}
                                    {detail.source && " · " + detail.source}
                                  </dd>
                                </div>
                              ))}
                            </dl>
                          </details>
                        ) : null}
                        {reply.answer.recommendations?.map((item) => (
                          <div key={item.id}>
                            <button
                              type="button"
                              className="relay-control relay-secondary relay-compact"
                              onClick={() => onListing(item.id)}
                            >
                              {item.title}
                            </button>
                            <small>{item.why}</small>
                          </div>
                        ))}
                        {reply.answer.model && (
                          <small>{reply.answer.model}</small>
                        )}
                      </div>
                    ) : (
                      <p>
                        The listing changed. Ask again for current evidence.
                      </p>
                    ))
                  )}
                </div>
                <div className="ask-starters">
                  {(
                    suggestedQuestions[listing.category] ?? [
                      ["color", "Which colors are listed?"],
                      ["size", "What size is listed?"],
                      ["material", "What is it made of?"],
                    ]
                  )
                    .filter(([key]) => Object.hasOwn(listing.specs, key))
                    .map(([key, text]) => (
                      <button
                        key={key}
                        type="button"
                        className="relay-control relay-secondary relay-compact"
                        onClick={() => {
                          setQuestion(text);
                          input.current?.focus();
                        }}
                      >
                        {text}
                      </button>
                    ))}
                </div>
                <form
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const input = question.trim();
                    if (!input || pending) return;
                    setPending(true);
                    setReply(undefined);
                    setError("");
                    try {
                      const answer = await check({
                        id: listing.id,
                        version: listing.version,
                        question: input,
                      });
                      setReply({
                        version: listing.version,
                        question: input,
                        answer,
                      });
                      setQuestion("");
                    } catch (failure) {
                      setError(
                        failure instanceof Error
                          ? failure.message
                          : "Compatibility check unavailable. Check the listing details.",
                      );
                    } finally {
                      setPending(false);
                    }
                  }}
                >
                  <label htmlFor="ask-question">Product question</label>
                  <div className="ask-form">
                    <input
                      ref={input}
                      onCompositionStart={() => {
                        composing.current = true;
                      }}
                      onCompositionEnd={() => {
                        composing.current = false;
                        scheduleLeave();
                      }}
                      id="ask-question"
                      placeholder="Ask about this product"
                      maxLength={150}
                      value={question}
                      onChange={(event) => setQuestion(event.target.value)}
                    />
                    <button
                      type="submit"
                      className="relay-control relay-primary"
                      aria-label="Check compatibility"
                      title="Send product question"
                      disabled={pending || !question.trim()}
                    >
                      Send
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
