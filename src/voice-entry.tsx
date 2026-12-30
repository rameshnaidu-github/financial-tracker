/*
 * Adding a transaction by saying it.
 *
 * Two screens, one after the other in one dialog. The first listens: it starts as it opens, since
 * the tap that opened it was the tap on the microphone, and it stops by itself once the person has
 * finished talking. The second is a short card with what was understood, every field of it open to
 * correction, and a Save. Nothing is recorded until that Save.
 *
 * The card holds what an ordinary payment needs. A loan, an investment, a card bill or a transfer
 * asks for more than that, so those open the full entry form instead, filled in the same way.
 */
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { VOICE_MAX_SECONDS, pauseDetector, type VoiceDraft } from "../shared/voice";
import { savedDirection, savedKind } from "./adjustment";
import { Api } from "./api";
import { EARLIEST_DATE, methodLabel, parseAmountToPaise, todayISO } from "./format";
import { MerchantField } from "./merchant-field";
import type { Account, CategoryType } from "./types";
import { NEEDS_THE_FORM, ON_THE_CARD, methodFor, type EntryStart } from "./voice-start";

/* ---------- Listening ---------- */

/* In order of preference. An iPhone's MP4 recording is written in fragments that some decoders
   refuse, so WebM goes first wherever the browser can make it. */
const RECORDINGS = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"];
const LEVEL_EVERY_MS = 80;

/**
 * One recording, from the microphone opening to it being let go.
 *
 * The microphone is released on every way out -- finished, failed or left -- because a phone shows
 * a recording light for as long as it is held, and a light left on after closing reads as spying.
 */
async function recordClip(
  leaving: AbortSignal,
  onListening: (stop: () => void) => void,
  onLevel: (level: number, elapsedMs: number) => void
): Promise<Blob> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
    throw new Error("This browser cannot record here. Add it by hand instead.");
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
  });
  let context: AudioContext | undefined;
  let timer = 0;
  try {
    leaving.throwIfAborted();
    context = new AudioContext();
    const mimeType = RECORDINGS.find((type) => MediaRecorder.isTypeSupported(type));
    const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32_000 });
    const analyser = context.createAnalyser();
    context.createMediaStreamSource(stream).connect(analyser);
    /* Made outside a tap, it can start out paused. Without it there is no level and so no stopping
       by itself, but the recording and Done both still work. */
    void context.resume().catch(() => undefined);

    const clip = await new Promise<Blob>((resolve, reject) => {
      const parts: Blob[] = [];
      const stop = () => {
        if (recorder.state !== "inactive") recorder.stop();
      };
      recorder.ondataavailable = (event) => parts.push(event.data);
      recorder.onstop = () => resolve(new Blob(parts, { type: recorder.mimeType || mimeType }));
      recorder.onerror = () => reject(new Error("The recording stopped. Try again."));
      leaving.addEventListener("abort", () => reject(leaving.reason), { once: true });

      const samples = new Float32Array(analyser.fftSize);
      const finished = pauseDetector();
      const began = performance.now();
      recorder.start();
      onListening(stop);
      timer = window.setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        const level = Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);
        const elapsed = performance.now() - began;
        onLevel(level, elapsed);
        if (finished.push(level, elapsed) || elapsed >= VOICE_MAX_SECONDS * 1000) stop();
      }, LEVEL_EVERY_MS);
    });
    if (clip.size === 0) throw new Error("Nothing was recorded. Try again.");
    return clip;
  } finally {
    window.clearInterval(timer);
    for (const track of stream.getTracks()) track.stop();
    void context?.close().catch(() => undefined);
  }
}

function whatWentWrong(error: unknown) {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "The microphone is blocked for this site. Allow it in your browser's settings, then try again.";
  }
  if (name === "NotFoundError") return "No microphone was found on this device.";
  if (name === "NotReadableError") return "Another app is using the microphone. Close it, then try again.";
  if (name === "NotSupportedError") return "This browser could not start recording. Close other tabs, then try again.";
  if (error instanceof TypeError) return "The recording could not be sent. Check your connection and try again.";
  return error instanceof Error ? error.message : "That did not work. Try again.";
}

/* Taller in the middle, so one level drawn across them all reads as a voice and not as a bar. */
const METER = Array.from({ length: 27 }, (_, index) => 0.35 + 0.65 * Math.cos(((index - 13) / 13) * (Math.PI / 2)) ** 2);

export function VoiceRecorder({
  exampleAccount,
  onDraft,
  onByHand
}: {
  /** One of the person's own accounts, so the example is a sentence they could say as it stands. */
  exampleAccount: string;
  onDraft: (draft: VoiceDraft) => void;
  onByHand: () => void;
}) {
  const [stage, setStage] = useState<"asking" | "listening" | "reading">("asking");
  const [problem, setProblem] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const meter = useRef<HTMLDivElement>(null);
  const stop = useRef<() => void>(() => undefined);
  const deliver = useRef(onDraft);
  useEffect(() => {
    deliver.current = onDraft;
  });

  useEffect(() => {
    const leaving = new AbortController();
    setProblem("");
    setSeconds(0);
    setStage("asking");
    recordClip(
      leaving.signal,
      (finish) => {
        stop.current = finish;
        setStage("listening");
      },
      (level, elapsedMs) => {
        /* Straight to the element: a state change twelve times a second would redraw the dialog. */
        meter.current?.style.setProperty("--level", Math.min(1, level * 7).toFixed(3));
        setSeconds(Math.floor(elapsedMs / 1000));
      }
    )
      .then((clip) => {
        if (leaving.signal.aborted) return null;
        setStage("reading");
        return Api.readVoice(clip, leaving.signal);
      })
      .then((draft) => {
        if (draft && !leaving.signal.aborted) deliver.current(draft);
      })
      .catch((error: unknown) => {
        if (!leaving.signal.aborted) setProblem(whatWentWrong(error));
      });
    return () => leaving.abort();
  }, [attempt]);

  if (problem) {
    return (
      <div className="voice-listen">
        <p className="voice-problem" role="alert">
          {problem}
        </p>
        <div className="voice-actions">
          <button type="button" className="secondary-action" onClick={onByHand}>
            Add by hand
          </button>
          <button type="button" className="primary-action" onClick={() => setAttempt((count) => count + 1)}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="voice-listen">
      <div className={`voice-meter is-${stage}`} ref={meter} aria-hidden="true">
        {METER.map((share, index) => (
          <i key={index} style={{ "--share": share.toFixed(2) } as React.CSSProperties} />
        ))}
      </div>
      <p className="voice-stage">
        <span role="status">
          {stage === "asking" ? "Allow the microphone to start" : stage === "listening" ? "Listening" : "Reading what you said"}
        </span>
        {stage === "listening" && <span aria-hidden="true"> 0:{String(seconds).padStart(2, "0")}</span>}
      </p>
      <p className="voice-example">
        {stage === "reading" ? "This takes a few seconds" : `Try “I paid 300 rupees from ${exampleAccount} for groceries”`}
      </p>
      <div className="voice-actions">
        <button type="button" className="primary-action" disabled={stage !== "listening"} onClick={() => stop.current()}>
          Done
        </button>
      </div>
      <p className="voice-privacy">
        Your recording goes to OpenAI to be read, with the names of your accounts, SubTypes and usual shops. No balances
        or past transactions are sent, and the recording is not kept here.
      </p>
    </div>
  );
}

/* ---------- Checking ---------- */

/** The words as they were heard, on the card and above the full form alike. */
export function VoiceHeard({ draft, onAgain }: { draft: VoiceDraft; onAgain: () => void }) {
  return (
    <div className="voice-heard">
      <p>
        <span className="visually-hidden">You said: </span>“{draft.heard}”
      </p>
      <button type="button" className="secondary-action" onClick={onAgain}>
        Say it again
      </button>
      {draft.morePayments && (
        <p className="field-hint">You said more than one. This is the first; say the others one at a time.</p>
      )}
    </div>
  );
}

export function VoiceReview({
  draft,
  start,
  accounts,
  categoryTypes,
  batchId,
  refresh,
  showNotice,
  onDone,
  onAgain,
  onAllFields
}: {
  draft: VoiceDraft;
  start: EntryStart;
  accounts: Account[];
  categoryTypes: CategoryType[];
  batchId: string;
  refresh: () => Promise<void>;
  showNotice: (message: string) => void;
  onDone: () => void;
  onAgain: () => void;
  /** Opens the full form on whatever the card holds by then, corrections and all. */
  onAllFields: (start: EntryStart) => void;
}) {
  const [form, setForm] = useState(start);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const amountHint = useId();
  const card = useRef<HTMLFormElement>(null);
  /* The button that was focused went with the last screen. Without this the keyboard, and a screen
     reader, would be left at the top of the page behind the dialog. */
  useEffect(() => card.current?.focus({ preventScroll: true }), []);

  const change = (fields: Partial<EntryStart>) => setForm((current) => ({ ...current, ...fields }));
  const chooseAccount = (accountId: string) =>
    change({ accountId, method: methodFor(accounts, accountId, draft.method) });
  const type = categoryTypes.find((item) => item.id === form.typeId);
  const choices = accounts.filter((account) => draft.accountChoices.includes(account.id));
  const accountUnsaid = !draft.accountId && choices.length === 0;

  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem("");
    const amountPaise = parseAmountToPaise(form.amount);
    if (amountPaise <= 0) {
      setProblem("Enter the amount as a number, like 300.");
      return;
    }
    setSaving(true);
    try {
      const behavior = type?.behavior ?? "expense";
      const result = await Api.createTransaction({
        batchId: batchId || undefined,
        date: form.date,
        accountId: form.accountId,
        method: form.method,
        merchant: form.merchant.trim() || undefined,
        typeId: form.typeId || undefined,
        subcategoryId: form.subcategoryId || undefined,
        amountPaise,
        direction: savedDirection(behavior),
        kind: savedKind(behavior)
      });
      onDone();
      showNotice(
        result.duplicateCandidates.length ? "Transaction saved. Possible duplicate found." : "Transaction added."
      );
      await refresh();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not save the transaction.");
      setSaving(false);
    }
  }

  return (
    <form className="voice-review" onSubmit={save} ref={card} tabIndex={-1} aria-label="What was understood">
      <VoiceHeard draft={draft} onAgain={onAgain} />

      <label className="voice-amount">
        Amount
        <span>
          <span aria-hidden="true">₹</span>
          <input
            value={form.amount}
            onChange={(event) => change({ amount: event.target.value })}
            inputMode="decimal"
            placeholder="0"
            aria-describedby={draft.amountPaise === null ? amountHint : undefined}
            required
          />
        </span>
        {draft.amountPaise === null && (
          <small className="field-hint" id={amountHint}>
            No amount was heard
          </small>
        )}
      </label>

      <label>
        Account
        <select value={form.accountId} onChange={(event) => chooseAccount(event.target.value)} required>
          {!form.accountId && <option value="">{choices.length ? "Which one?" : "Choose account"}</option>}
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </select>
        {form.accountId && (
          <small className="field-hint">
            {accountUnsaid && form.accountId === start.accountId ? "You did not say which. " : ""}
            {type?.behavior === "expense" ? "Paid" : "Received"} by {methodLabel(form.method)}
          </small>
        )}
      </label>
      {!form.accountId && choices.length > 0 && (
        <div className="voice-choices" role="group" aria-label="Accounts that match what you said">
          {choices.map((account) => (
            <button key={account.id} type="button" className="secondary-action" onClick={() => chooseAccount(account.id)}>
              {account.name}
            </button>
          ))}
        </div>
      )}

      <label>
        SubType
        <select
          value={`${form.typeId}|${form.subcategoryId}`}
          onChange={(event) => {
            const [typeId, subcategoryId] = event.target.value.split("|");
            change({ typeId, subcategoryId });
          }}
        >
          {categoryTypes
            .filter((item) => ON_THE_CARD.includes(item.behavior))
            .map((item) => (
              <optgroup key={item.id} label={item.name}>
                <option value={`${item.id}|`}>{item.subcategories.length ? `${item.name}, decide later` : item.name}</option>
                {item.subcategories
                  .filter((sub) => !NEEDS_THE_FORM.includes(sub.id))
                  .map((sub) => (
                    <option key={sub.id} value={`${item.id}|${sub.id}`}>
                      {sub.name}
                    </option>
                  ))}
              </optgroup>
            ))}
        </select>
        {draft.subcategoryFromMerchant && form.subcategoryId === start.subcategoryId && (
          <small className="field-hint">As last time at {draft.merchant}</small>
        )}
      </label>

      <label>
        Date
        <input
          type="date"
          value={form.date}
          onChange={(event) => change({ date: event.target.value })}
          min={EARLIEST_DATE}
          max={todayISO()}
          required
        />
      </label>

      <label>
        Merchant / note
        <MerchantField value={form.merchant} onChange={(merchant) => change({ merchant })} placeholder="Not said" />
      </label>

      {problem && (
        <p className="form-error" role="alert">
          {problem}
        </p>
      )}
      <div className="voice-actions">
        <button type="button" className="secondary-action" onClick={() => onAllFields(form)}>
          All fields
        </button>
        <button type="submit" className="primary-action" disabled={saving}>
          {saving ? "Saving" : "Save"}
        </button>
      </div>
    </form>
  );
}
