/**
 * Fields a person adds to a record themselves: which ones to suggest, how a typed field becomes a
 * stored one and back, and which dated ones the bell should point at.
 *
 * Kept apart from the components, like the calculator's arithmetic, so the QA suite can check it
 * under Node's own type stripping, which refuses .tsx.
 */
import { CUSTOM_FIELD_LIMIT, type CustomField, type CustomFieldType } from "../shared/finance.ts";
import { formatINR, strictAmountToPaise } from "./format.ts";
import type { Page } from "./navigation.ts";

/** The six forms that take fields of your own. Loans and EMIs share a form but not suggestions. */
export type CustomFieldRecordKind = "policy" | "account" | "loan" | "emi" | "investment" | "vacation";

/** What each type is called in the picker, and what it is for. */
export const CUSTOM_FIELD_TYPE_INFO: Array<{ type: CustomFieldType; label: string; hint: string }> = [
  { type: "text", label: "Text", hint: "For short, one-line info" },
  { type: "date", label: "Date", hint: "Expiry or renewal dates, with a reminder if you want one" },
  { type: "amount", label: "Amount", hint: "Rupees, like a sum assured or a fee" },
  { type: "number", label: "Number", hint: "Counts and figures, like units or years" },
  { type: "notes", label: "Notes", hint: "For multi-line text" },
  { type: "sensitive", label: "Sensitive", hint: "Hidden until you tap. For IDs, not passwords" }
];

export function customFieldTypeLabel(type: CustomFieldType) {
  return CUSTOM_FIELD_TYPE_INFO.find((info) => info.type === type)?.label ?? type;
}

export type FieldSuggestion = { label: string; type: CustomFieldType };

/**
 * What the paperwork for each kind of record usually carries that its form does not ask for.
 * A trip already has a note of its own, so it is not offered another.
 */
export const SUGGESTED_FIELDS: Record<CustomFieldRecordKind, FieldSuggestion[]> = {
  policy: [
    { label: "Nominee", type: "text" },
    { label: "Sum assured", type: "amount" },
    { label: "Agent contact", type: "text" },
    { label: "Claim helpline", type: "text" },
    { label: "General notes", type: "notes" }
  ],
  account: [
    { label: "IFSC code", type: "text" },
    { label: "Branch", type: "text" },
    { label: "Customer ID", type: "sensitive" },
    { label: "Nominee", type: "text" },
    { label: "Card expiry", type: "date" },
    { label: "General notes", type: "notes" }
  ],
  loan: [
    { label: "Loan account number", type: "text" },
    { label: "Lender branch", type: "text" },
    { label: "Relationship manager", type: "text" },
    { label: "Collateral", type: "text" },
    { label: "General notes", type: "notes" }
  ],
  emi: [
    { label: "Item bought", type: "text" },
    { label: "Order number", type: "text" },
    { label: "Processing fee", type: "amount" },
    { label: "General notes", type: "notes" }
  ],
  investment: [
    { label: "Folio number", type: "text" },
    { label: "Demat or broker ID", type: "sensitive" },
    { label: "Nominee", type: "text" },
    { label: "Maturity date", type: "date" },
    { label: "Lock-in ends", type: "date" },
    { label: "General notes", type: "notes" }
  ],
  vacation: [
    { label: "Booking reference", type: "text" },
    { label: "Hotel", type: "text" },
    { label: "Flight or train PNR", type: "text" },
    { label: "Travel insurance", type: "text" },
    { label: "Visa expiry", type: "date" }
  ]
};

/**
 * The suggestions for one form: the fields this person made on other records of the same kind
 * first, most used first, then the built-in ones -- less anything the form already has.
 */
export function fieldSuggestions(
  kind: CustomFieldRecordKind,
  otherRecords: CustomField[][],
  alreadyAdded: Array<{ label: string }>
): { yours: FieldSuggestion[]; suggested: FieldSuggestion[] } {
  const taken = new Set(alreadyAdded.map((field) => field.label.trim().toLowerCase()));
  const builtIn = SUGGESTED_FIELDS[kind];
  const builtInKeys = new Set(builtIn.map((field) => field.label.toLowerCase()));
  const used = new Map<string, FieldSuggestion & { count: number }>();
  for (const fields of otherRecords) {
    for (const field of fields) {
      const key = field.label.toLowerCase();
      if (builtInKeys.has(key) || taken.has(key)) continue;
      const entry = used.get(key);
      if (entry) entry.count += 1;
      else used.set(key, { label: field.label, type: field.type, count: 1 });
    }
  }
  const yours = [...used.values()]
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .map(({ label, type }) => ({ label, type }));
  return { yours, suggested: builtIn.filter((field) => !taken.has(field.label.toLowerCase())) };
}

/** A field as the form holds it while it is being typed: an amount is rupees, not paise. */
export type DraftField = { id: string; label: string; type: CustomFieldType; value: string; remind: boolean };

export function newDraftField(label: string, type: CustomFieldType): DraftField {
  return { id: `f_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, label, type, value: "", remind: false };
}

export function toDraftFields(fields: CustomField[] | undefined): DraftField[] {
  return (fields ?? []).map((field) => ({
    id: field.id,
    label: field.label,
    type: field.type,
    value: field.type === "amount" ? (Number(field.value) / 100).toFixed(2).replace(/\.00$/, "") : field.value,
    remind: Boolean(field.remind)
  }));
}

/**
 * What the form saves. A field left empty is dropped rather than refused: adding one and then
 * changing your mind should not stop the record from saving. Throws, in words, on anything else.
 */
export function fromDraftFields(drafts: DraftField[]): CustomField[] {
  if (drafts.length > CUSTOM_FIELD_LIMIT) throw new Error(`A record can carry at most ${CUSTOM_FIELD_LIMIT} fields of your own.`);
  const seen = new Set<string>();
  const fields: CustomField[] = [];
  for (const draft of drafts) {
    const label = draft.label.trim();
    const value = draft.value.trim();
    if (!label) throw new Error("Give each of your fields a name.");
    const key = label.toLowerCase();
    if (seen.has(key)) throw new Error(`Two fields are both called "${label}".`);
    seen.add(key);
    if (!value) continue;
    if (draft.type === "amount") {
      const paise = strictAmountToPaise(value, label);
      fields.push({ id: draft.id, label, type: "amount", value: String(paise) });
    } else if (draft.type === "number") {
      const plain = value.replace(/,/g, "");
      if (!/^-?\d{1,12}(\.\d{1,6})?$/.test(plain)) throw new Error(`${label}: "${value}" isn't a number.`);
      fields.push({ id: draft.id, label, type: "number", value: plain });
    } else if (draft.type === "date") {
      fields.push(draft.remind ? { id: draft.id, label, type: "date", value, remind: true } : { id: draft.id, label, type: "date", value });
    } else {
      fields.push({ id: draft.id, label, type: draft.type, value });
    }
  }
  return fields;
}

/** A stored value as a card shows it. A sensitive one is shown by the card only when asked. */
export function displayCustomValue(field: CustomField, formatDate: (iso: string) => string) {
  if (field.type === "amount") return formatINR(Number(field.value));
  if (field.type === "date") return formatDate(field.value);
  if (field.type === "number") {
    const [whole, fraction] = field.value.split(".");
    return `${Number(whole).toLocaleString("en-IN")}${fraction ? `.${fraction}` : ""}`;
  }
  return field.value;
}

/** How far ahead a dated field with a reminder starts showing in the bell. */
export const CUSTOM_REMINDER_DAYS = 30;

export type RemindableRecord = { id: string; name: string; page: Page; customFields: CustomField[] };

/**
 * The dated fields asking to be looked at: a reminder switched on, a date within the next
 * thirty days, and not yet past. Soonest first. Once the day has gone it stops, because the
 * person either did the thing or will move the date; a field that stayed lit forever would turn
 * the bell into wallpaper.
 */
export function customFieldReminders(records: RemindableRecord[], today: string) {
  const day = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
  const due: Array<{ record: RemindableRecord; field: CustomField; daysLeft: number }> = [];
  for (const record of records) {
    for (const field of record.customFields) {
      if (field.type !== "date" || !field.remind) continue;
      const daysLeft = Math.round((day(field.value) - day(today)) / 86_400_000);
      if (daysLeft < 0 || daysLeft > CUSTOM_REMINDER_DAYS) continue;
      due.push({ record, field, daysLeft });
    }
  }
  return due.sort((a, b) => a.daysLeft - b.daysLeft);
}
