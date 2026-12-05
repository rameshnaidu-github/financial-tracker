import { useEffect, useId, useRef, useState } from "react";
import { CUSTOM_FIELD_LABEL_MAX, CUSTOM_FIELD_LIMIT, type CustomField, type CustomFieldType } from "../shared/finance.ts";
import {
  CUSTOM_FIELD_TYPE_INFO,
  CUSTOM_REMINDER_DAYS,
  customFieldTypeLabel,
  displayCustomValue,
  fieldSuggestions,
  newDraftField,
  type CustomFieldRecordKind,
  type DraftField,
  type FieldSuggestion
} from "./custom-fields.ts";
import { Check, ChevronLeft, ChevronRight, Copy, Eye, EyeSlash, Plus, X } from "./ui-icons";

type PickerStep = "closed" | "suggest" | "type" | "name";

/**
 * The fields a person adds to a record, inside that record's form.
 *
 * "Add a field" opens a short list in place rather than a sheet over the form: the form is
 * already a dialog, and a second layer on a phone hides the very field being added. The list
 * offers this person's own fields from other records first, then the usual ones for the kind,
 * then "Create your own field", which asks for a type and a name.
 */
export function CustomFieldsEditor({
  kind,
  value,
  onChange,
  otherRecords
}: {
  kind: CustomFieldRecordKind;
  value: DraftField[];
  onChange: (next: DraftField[]) => void;
  /** The fields on the other records of the same kind, which is where "yours" come from. */
  otherRecords: CustomField[][];
}) {
  const [step, setStep] = useState<PickerStep>("closed");
  const [newType, setNewType] = useState<CustomFieldType>("text");
  const [newLabel, setNewLabel] = useState("");
  const [nameProblem, setNameProblem] = useState("");
  const focusId = useRef<string | null>(null);
  const nameInput = useRef<HTMLInputElement | null>(null);
  const baseId = useId();
  const { yours, suggested } = fieldSuggestions(kind, otherRecords, value);
  const full = value.length >= CUSTOM_FIELD_LIMIT;

  // A field just added gets the caret, so choosing "Nominee" is followed by typing the nominee.
  useEffect(() => {
    if (!focusId.current) return;
    document.getElementById(`${baseId}-${focusId.current}`)?.focus();
    focusId.current = null;
  }, [value, baseId]);

  useEffect(() => {
    if (step === "name") nameInput.current?.focus();
  }, [step]);

  const add = (label: string, type: CustomFieldType) => {
    const field = newDraftField(label, type);
    focusId.current = field.id;
    onChange([...value, field]);
    setStep("closed");
    setNewLabel("");
    setNameProblem("");
  };

  const update = (id: string, patch: Partial<DraftField>) =>
    onChange(value.map((field) => (field.id === id ? { ...field, ...patch } : field)));

  const addOwn = () => {
    const label = newLabel.trim();
    if (!label) {
      setNameProblem("Give the field a name.");
      return;
    }
    if (value.some((field) => field.label.trim().toLowerCase() === label.toLowerCase())) {
      setNameProblem(`This record already has a field called "${label}".`);
      return;
    }
    add(label, newType);
  };

  const choice = (item: FieldSuggestion) => (
    <li key={item.label}>
      <button type="button" className="custom-field-choice" onClick={() => add(item.label, item.type)}>
        <span>{item.label}</span>
        <small>{customFieldTypeLabel(item.type)}</small>
      </button>
    </li>
  );

  return (
    <div className="custom-fields">
      {value.map((field) => (
        <DraftFieldRow
          key={field.id}
          field={field}
          inputId={`${baseId}-${field.id}`}
          onChange={(patch) => update(field.id, patch)}
          onRemove={() => onChange(value.filter((other) => other.id !== field.id))}
        />
      ))}

      {step === "closed" ? (
        <button type="button" className="secondary-action custom-field-add" onClick={() => setStep("suggest")} disabled={full}>
          <Plus size={17} />
          {full ? `${CUSTOM_FIELD_LIMIT} fields is the most a record can have` : "Add a field"}
        </button>
      ) : (
        <div className="custom-field-picker" role="group" aria-label="Add a field">
          {step === "suggest" && (
            <>
              <div className="custom-field-picker-head">
                <span>Choose a field</span>
                <button type="button" className="icon-button" aria-label="Close the list" onClick={() => setStep("closed")}>
                  <X size={17} />
                </button>
              </div>
              {yours.length > 0 && (
                <>
                  <p className="custom-field-group">Your fields</p>
                  <ul className="custom-field-choices">{yours.map(choice)}</ul>
                </>
              )}
              {suggested.length > 0 && (
                <>
                  {yours.length > 0 && <p className="custom-field-group">Suggested</p>}
                  <ul className="custom-field-choices">{suggested.map(choice)}</ul>
                </>
              )}
              <button type="button" className="custom-field-choice custom-field-own" onClick={() => setStep("type")}>
                <span>Create your own field</span>
                <ChevronRight size={17} />
              </button>
            </>
          )}

          {step === "type" && (
            <>
              <div className="custom-field-picker-head">
                <button type="button" className="custom-field-back" onClick={() => setStep("suggest")}>
                  <ChevronLeft size={17} />
                  Create your own field
                </button>
              </div>
              <ul className="custom-field-choices">
                {CUSTOM_FIELD_TYPE_INFO.map((info) => (
                  <li key={info.type}>
                    <button
                      type="button"
                      className="custom-field-choice is-type"
                      onClick={() => {
                        setNewType(info.type);
                        setStep("name");
                      }}
                    >
                      <span>{info.label}</span>
                      <small>{info.hint}</small>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          {step === "name" && (
            <>
              <div className="custom-field-picker-head">
                <button type="button" className="custom-field-back" onClick={() => setStep("type")}>
                  <ChevronLeft size={17} />
                  {customFieldTypeLabel(newType)} field
                </button>
              </div>
              <label className="custom-field-name">
                Name
                <input
                  ref={nameInput}
                  value={newLabel}
                  maxLength={CUSTOM_FIELD_LABEL_MAX}
                  placeholder={NAME_EXAMPLES[newType]}
                  onChange={(event) => {
                    setNewLabel(event.target.value);
                    setNameProblem("");
                  }}
                  onKeyDown={(event) => {
                    // Enter here adds the field; it must not submit the record's form around it.
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addOwn();
                    }
                  }}
                />
              </label>
              {newType === "sensitive" && (
                <p className="field-hint">Hidden until you tap it, and left out of exports. Keep passwords and PINs in a password manager.</p>
              )}
              {nameProblem && <p className="field-problem">{nameProblem}</p>}
              <div className="custom-field-name-actions">
                <button type="button" className="secondary-action" onClick={addOwn}>
                  <Plus size={17} />
                  Add field
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

const NAME_EXAMPLES: Record<CustomFieldType, string> = {
  text: "Agent's phone, Locker number...",
  date: "PUC renewal, Passport expiry...",
  amount: "Sum assured, Deposit...",
  number: "Units, Years...",
  notes: "Claim history, Documents...",
  sensitive: "Customer ID, CRN..."
};

function DraftFieldRow({
  field,
  inputId,
  onChange,
  onRemove
}: {
  field: DraftField;
  inputId: string;
  onChange: (patch: Partial<DraftField>) => void;
  onRemove: () => void;
}) {
  const [revealed, setRevealed] = useState(false);
  const common = { id: inputId, value: field.value, autoComplete: "off" } as const;
  const set = (event: { target: { value: string } }) => onChange({ value: event.target.value });

  return (
    <div className="custom-field">
      <div className="custom-field-head">
        <label htmlFor={inputId}>{field.label}</label>
        <button type="button" className="icon-button custom-field-remove" aria-label={`Remove ${field.label}`} onClick={onRemove}>
          <X size={16} />
        </button>
      </div>
      {field.type === "notes" ? (
        <textarea {...common} rows={3} maxLength={2000} onChange={set} />
      ) : field.type === "date" ? (
        <input {...common} type="date" min="1900-01-01" max="2200-12-31" onChange={set} />
      ) : field.type === "sensitive" ? (
        <div className="custom-field-secret">
          <input {...common} type={revealed ? "text" : "password"} maxLength={200} spellCheck={false} onChange={set} />
          <button
            type="button"
            className="icon-button"
            aria-label={revealed ? `Hide ${field.label}` : `Show ${field.label}`}
            aria-pressed={revealed}
            onClick={() => setRevealed((value) => !value)}
          >
            {revealed ? <EyeSlash size={17} /> : <Eye size={17} />}
          </button>
        </div>
      ) : (
        <input
          {...common}
          maxLength={field.type === "text" ? 200 : 24}
          inputMode={field.type === "amount" || field.type === "number" ? "decimal" : undefined}
          placeholder={field.type === "amount" ? "₹0" : undefined}
          onChange={set}
        />
      )}
      {field.type === "date" && (
        <label className="vacation-check custom-field-remind">
          <input type="checkbox" checked={field.remind} onChange={(event) => onChange({ remind: event.target.checked })} />
          Remind me in the bell, {CUSTOM_REMINDER_DAYS} days before
        </label>
      )}
    </div>
  );
}

/**
 * The fields on a record's card, under the details the app keeps itself. A sensitive value is
 * dots until asked for, and every value but a note can be copied: a folio or account number is
 * usually wanted somewhere else.
 */
export function CustomFieldsView({ fields, formatDate }: { fields: CustomField[]; formatDate: (iso: string) => string }) {
  if (fields.length === 0) return null;
  return (
    <dl className="custom-fields-view">
      {fields.map((field) => (
        <CustomFieldValue key={field.id} field={field} formatDate={formatDate} />
      ))}
    </dl>
  );
}

function CustomFieldValue({ field, formatDate }: { field: CustomField; formatDate: (iso: string) => string }) {
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const hidden = field.type === "sensitive" && !revealed;
  const shown = displayCustomValue(field, formatDate);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      // The figure as an amount field takes it, not the formatted one with ₹ and commas.
      await navigator.clipboard.writeText(field.type === "amount" ? String(Number(field.value) / 100) : field.value);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className={`custom-field-value${field.type === "notes" ? " is-notes" : ""}`}>
      <dt>{field.label}</dt>
      <dd>
        <span className={hidden ? "is-hidden" : undefined}>{hidden ? "••••••••" : shown}</span>
        {field.type === "sensitive" && (
          <button
            type="button"
            className="icon-button"
            aria-label={revealed ? `Hide ${field.label}` : `Show ${field.label}`}
            aria-pressed={revealed}
            onClick={() => setRevealed((value) => !value)}
          >
            {revealed ? <EyeSlash size={16} /> : <Eye size={16} />}
          </button>
        )}
        {field.type !== "notes" && (
          <button type="button" className="icon-button" aria-label={copied ? "Copied" : `Copy ${field.label}`} onClick={copy}>
            {copied ? <Check size={16} /> : <Copy size={16} />}
          </button>
        )}
      </dd>
    </div>
  );
}
