/*
 * Saying a transaction instead of filling it in.
 *
 * The recording is turned into words and the words into the fields below, on the server. Nothing
 * here is saved: a draft fills the card the person checks, and only their Save records it.
 */
import type { CreateTransactionInput } from "./finance.ts";

/** What one sentence came to. A field nobody said is null, and is never made up. */
export type VoiceDraft = {
  /** The words as they were heard, shown back so a misheard one is easy to spot. */
  heard: string;
  amountPaise: number | null;
  /** Null when no day was said, which means today. */
  date: string | null;
  accountId: string | null;
  /** Two or more accounts fit what was said ("HDFC", with a savings account and a card there). */
  accountChoices: string[];
  /** A credit card was said, and none of their accounts is that card. */
  cardMissing: boolean;
  /** The other account, for a card bill or a move between the person's own accounts. */
  toAccountId: string | null;
  typeId: string | null;
  subcategoryId: string | null;
  /** The SubType is the one this merchant was last recorded under, not one that was said. */
  subcategoryFromMerchant: boolean;
  merchant: string | null;
  method: CreateTransactionInput["method"] | null;
  /** More than one payment was said. Only the first is in the draft. */
  morePayments: boolean;
};

/** The longest recording: a payment takes a few seconds to say. */
export const VOICE_MAX_SECONDS = 30;
/** Half a minute at the bit rate an iPhone records at, with room to spare. */
export const VOICE_MAX_BYTES = 600_000;
/** How many a person can say in a day. Each one costs the site a little, and anyone can sign up. */
export const VOICE_PER_DAY = 40;
/** How many the whole site can take in a day, however many people sign up: five people's worth. */
export const VOICE_SITE_PER_DAY = 200;

/** A level, 0 to 1, below which a microphone is hearing the room rather than a person. */
const QUIET_ROOM = 0.015;
/** How far above the room's own level counts as speech. */
const ABOVE_ROOM = 2.5;
/** How long somebody has to have been talking before a pause can mean they have finished. */
const SPOKEN_MS = 400;
/** A pause this long is the end. Shorter ones are somebody thinking of the word. */
const PAUSE_MS = 1_800;

/**
 * Decides when somebody has finished talking, from the microphone's level over time.
 *
 * The room is measured as it goes, as the quietest level heard so far, so a fan or a street does
 * not read as endless speech. Until speech has been heard nothing ends: a person who takes a
 * moment to start is not cut off, and Done is always there for a room too loud to judge.
 */
export function pauseDetector() {
  let room = Number.POSITIVE_INFINITY;
  let spokenMs = 0;
  let quietMs = 0;
  let last: number | null = null;
  let before = 0;
  return {
    /** True once they have talked and then stopped. */
    push(level: number, atMs: number): boolean {
      const elapsed = last === null ? 0 : Math.max(0, atMs - last);
      last = atMs;
      /* Until sound arrives the level is exactly 0, and the first reading after that is partly 0.
         Neither is the room, and counted as it they would make any noise at all read as speech. */
      if (level > 0 && before > 0) room = Math.min(room, level);
      before = level;
      if (level > Math.max(QUIET_ROOM, room * ABOVE_ROOM)) {
        spokenMs += elapsed;
        quietMs = 0;
      } else {
        quietMs += elapsed;
      }
      return spokenMs >= SPOKEN_MS && quietMs >= PAUSE_MS;
    }
  };
}
