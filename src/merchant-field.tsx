/*
 * The merchant field, with the merchants already in the history offered as it is typed into.
 *
 * A plain text field first: anything can still be typed and saved, and the suggestions only
 * ever save typing. They come up under the field once something is typed and at least one past
 * merchant matches, and they go the moment the field loses focus, Escape is pressed, or one is
 * picked. Arrow keys move through them and Enter takes the one marked; a click or a tap takes
 * the one under it.
 *
 * The list is drawn on the page body, not inside the form. The entry form sits in a dialog that
 * scrolls, and a list positioned inside it would be cut off at the dialog's edge or would push
 * the dialog to scroll; on the body it is placed against the field each time it opens and
 * follows it while the dialog scrolls.
 *
 * A merchant the history knows also brings back the Type and SubType it was last recorded under,
 * through onRecognised, when one is picked or the name typed matches one exactly. The form decides
 * whether to use it: it never overwrites a SubType already chosen.
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Api } from "./api";
import { matchStart, suggestMerchants, type MerchantCount } from "./merchant-suggest";

/** The list's tallest, as set in the stylesheet, and the room it wants under the field. */
const LIST_ROOM = 256;

/** A past merchant, with the category it was last recorded under (null when never categorised). */
export type KnownMerchant = MerchantCount & { typeId: string | null; subcategoryId: string | null };

/** Fetched each time a form opens, so a merchant saved a minute ago is already on offer. */
function useMerchants() {
  const [merchants, setMerchants] = useState<KnownMerchant[]>([]);
  useEffect(() => {
    let live = true;
    Api.merchants()
      .then((list) => {
        if (live) setMerchants(list);
      })
      .catch(() => {
        /* Suggestions are a convenience. Without them the field is an ordinary text field. */
      });
    return () => {
      live = false;
    };
  }, []);
  return merchants;
}

export function MerchantField({
  value,
  onChange,
  placeholder,
  autoFocus,
  onRecognised
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  /** A merchant from the history was picked or typed in full. */
  onRecognised?: (merchant: KnownMerchant) => void;
}) {
  const merchants = useMerchants();
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [place, setPlace] = useState<{ left: number; width: number; top?: number; bottom?: number } | null>(null);
  const suggestions = useMemo(() => suggestMerchants(merchants, value), [merchants, value]);
  const showing = open && suggestions.length > 0;

  /* Against the field, and kept there while anything around it scrolls or the window changes.
     Under it, unless the field is low on the screen and there is more room above. */
  useLayoutEffect(() => {
    if (!showing) return;
    const measure = () => {
      const box = input.current?.getBoundingClientRect();
      if (!box) return;
      const below = window.innerHeight - box.bottom;
      const above = box.top;
      setPlace(
        below < LIST_ROOM && above > below
          ? { left: box.left, width: box.width, bottom: window.innerHeight - box.top + 4 }
          : { left: box.left, width: box.width, top: box.bottom + 4 }
      );
    };
    measure();
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
    };
  }, [showing]);

  function recognise(name: string) {
    if (!onRecognised) return;
    const key = name.trim().toLocaleLowerCase();
    if (!key) return;
    const known = merchants.find((merchant) => merchant.name.toLocaleLowerCase() === key);
    if (known) onRecognised(known);
  }

  function take(name: string) {
    onChange(name);
    setOpen(false);
    setActive(-1);
    recognise(name);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (!showing) {
      if (event.key === "ArrowDown" && suggestions.length > 0) {
        setOpen(true);
        setActive(0);
        event.preventDefault();
      }
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const last = suggestions.length - 1;
      /* Round at both ends, as a list on any phone or computer does. */
      setActive((current) =>
        event.key === "ArrowDown" ? (current >= last ? 0 : current + 1) : current <= 0 ? last : current - 1
      );
      return;
    }
    if (event.key === "Enter" && active >= 0 && active < suggestions.length) {
      /* Taking a suggestion, not submitting the form. */
      event.preventDefault();
      take(suggestions[active]);
      return;
    }
    if (event.key === "Escape") {
      /* Closes the list and nothing else: the dialog around it listens for Escape too. */
      event.preventDefault();
      event.nativeEvent.stopPropagation();
      setOpen(false);
      setActive(-1);
    }
  }

  const typed = value.trim().toLocaleLowerCase();

  return (
    <>
      <input
        ref={input}
        value={value}
        autoFocus={autoFocus}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showing}
        aria-controls={showing ? listId : undefined}
        aria-activedescendant={showing && active >= 0 ? `${listId}-${active}` : undefined}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          setActive(-1);
          recognise(value);
        }}
        onKeyDown={onKeyDown}
      />
      {showing &&
        place &&
        createPortal(
          <ul
            id={listId}
            role="listbox"
            aria-label="Past merchants"
            className="merchant-suggestions"
            style={{ left: place.left, top: place.top, bottom: place.bottom, width: place.width }}
          >
            {suggestions.map((name, index) => {
              /* The letters typed, marked where they matched, so the eye goes to the rest. */
              const at = matchStart(name, value);
              return (
                <li
                  key={name}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={index === active}
                  className={index === active ? "is-active" : undefined}
                  /* Keeps the focus in the field, so the blur does not close the list first. */
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => take(name)}
                  onMouseEnter={() => setActive(index)}
                >
                  {at >= 0 ? (
                    <>
                      {name.slice(0, at)}
                      <mark>{name.slice(at, at + typed.length)}</mark>
                      {name.slice(at + typed.length)}
                    </>
                  ) : (
                    name
                  )}
                </li>
              );
            })}
          </ul>,
          document.body
        )}
    </>
  );
}
