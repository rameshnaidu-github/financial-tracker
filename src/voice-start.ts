/*
 * What was said, as the fields an entry starts from.
 *
 * Its own module, apart from the screens, because this is where a payment could land on the wrong
 * account or in the wrong form without anything looking broken. Here it can be checked by itself.
 */
import { AUTOPAY_SUBCATEGORY_ID, EXPENSE_EMI_SUBCATEGORY_ID } from "../shared/finance.ts";
import type { VoiceDraft } from "../shared/voice.ts";
import { todayISO } from "./format.ts";
import type { Account, CategoryType, PaymentMethod } from "./types.ts";

/** The fields an entry starts from. A blank account is one still to be chosen, never the first. */
export type EntryStart = {
  date: string;
  accountId: string;
  method: PaymentMethod;
  merchant: string;
  typeId: string;
  subcategoryId: string;
  amount: string;
  transferAccountId: string;
};

/* The short card records these in full. The rest need a loan, a holding or a second account. */
export const ON_THE_CARD = ["expense", "income", "refund"];
export const NEEDS_THE_FORM = [AUTOPAY_SUBCATEGORY_ID, EXPENSE_EMI_SUBCATEGORY_ID];

export function startFromDraft(
  draft: VoiceDraft,
  accounts: Account[],
  categoryTypes: CategoryType[],
  defaultAccountId: string
): EntryStart {
  const typeId = draft.typeId ?? categoryTypes.find((type) => type.behavior === "expense")?.id ?? "";
  const moves = Boolean(draft.toAccountId) || categoryTypes.find((type) => type.id === typeId)?.behavior === "card_payment";
  /* An account that was said but fits two is asked about. One that was not said at all is the
     person's own default, as it is on the entry form -- unless the money could not have left it:
     the account it went to, or a card, when it was moved or paid a card's bill. A card that is not
     in the app was said, so it is asked about too. */
  const unsaid = draft.accountChoices.length === 0 && !draft.cardMissing;
  const usual = accounts.length === 1 ? accounts[0] : accounts.find((account) => account.id === defaultAccountId);
  const couldBe = usual && !(moves && (usual.type !== "bank" || usual.id === draft.toAccountId));
  const accountId = draft.accountId ?? (unsaid && couldBe ? usual.id : "");
  const today = todayISO();
  return {
    /* The server's day is India's. A device further west may not have reached it yet. */
    date: draft.date && draft.date < today ? draft.date : today,
    accountId,
    method: methodFor(accounts, accountId, draft.method),
    merchant: draft.merchant ?? "",
    typeId,
    subcategoryId: draft.subcategoryId ?? "",
    amount: draft.amountPaise === null ? "" : String(draft.amountPaise / 100),
    transferAccountId: draft.toAccountId ?? ""
  };
}

export function fitsTheCard(start: EntryStart, categoryTypes: CategoryType[]) {
  const behavior = categoryTypes.find((type) => type.id === start.typeId)?.behavior ?? "";
  return ON_THE_CARD.includes(behavior) && !NEEDS_THE_FORM.includes(start.subcategoryId);
}

/** A card is always paid by card, and nothing else ever is. */
export function methodFor(accounts: Account[], accountId: string, said: PaymentMethod | null): PaymentMethod {
  if (accounts.find((account) => account.id === accountId)?.type === "credit_card") return "credit_card";
  return said && said !== "credit_card" ? said : "upi";
}
