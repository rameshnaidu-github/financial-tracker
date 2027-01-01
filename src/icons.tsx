import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { CATEGORY_ICONS, ICON_OPTIONS, logoForName, type CategoryIcon } from "../shared/category-icons";
import { COLOR_OPTIONS } from "../shared/finance";
import { CATEGORY_GLYPHS } from "./category-glyphs";

/**
 * The logo of a Type or SubType: a filled picture in its own colour, on a round badge of that
 * colour. Round is a category and square is a company, so the two never read as one another where
 * they sit side by side in the ledger.
 *
 * It is always drawn beside the name it stands for, so it says nothing to a screen reader.
 */
export function CategoryLogo({ icon, color, size = 24 }: { icon: string; color: string; size?: number }) {
  return (
    <span
      className="category-logo"
      style={{ "--cat-color": color, "--logo-size": `${size}px` } as CSSProperties}
      aria-hidden="true"
    >
      <svg viewBox="0 0 256 256">
        <path d={CATEGORY_GLYPHS[icon as CategoryIcon] ?? CATEGORY_GLYPHS["circle-question"]} />
      </svg>
    </span>
  );
}

/** A Type or SubType field with the logo of what is chosen in it. A list's own options cannot hold a picture. */
export function LogoSelect({ logo, children }: { logo?: { icon: string; color: string } | null; children: ReactNode }) {
  return (
    <span className="logo-select">
      {logo && <CategoryLogo icon={logo.icon} color={logo.color} size={26} />}
      {children}
    </span>
  );
}

/** What a new Type or SubType starts with: the logo its name asks for, or else the one it sits under. */
export function startingLogo(name: string, parent?: { icon: string; color: string }) {
  return (
    logoForName(name) ?? {
      icon: ICON_OPTIONS.find((icon) => icon === parent?.icon) ?? "receipt",
      color: COLOR_OPTIONS.find((color) => color === parent?.color) ?? COLOR_OPTIONS[0]
    }
  );
}

/**
 * Choosing a logo: every picture in a colour of its own, the chosen one solid, and the colours under
 * them. A picture arrives in its own colour, and the row below changes it.
 */
export function LogoPicker({
  icon,
  color,
  onChange
}: {
  icon: string;
  color: string;
  onChange: (logo: { icon: string; color: string }) => void;
}) {
  const chosen = useRef<HTMLButtonElement>(null);
  /* Ninety pictures are more than fit, so the list scrolls inside itself and opens, or follows a
     name being typed, at the one chosen. Only the list moves: scrollIntoView would move the page. */
  useEffect(() => {
    const button = chosen.current;
    const list = button?.parentElement;
    if (!button || !list) return;
    const above = button.offsetTop < list.scrollTop;
    const below = button.offsetTop + button.offsetHeight > list.scrollTop + list.clientHeight;
    if (above || below) list.scrollTop = button.offsetTop - (list.clientHeight - button.offsetHeight) / 2;
  }, [icon]);

  return (
    <>
      <div className="logo-field">
        <span className="field-label">
          Logo: {CATEGORY_ICONS.find((option) => option.id === icon)?.label ?? "Not sure"}
        </span>
        <div className="logo-grid" role="group" aria-label="Logo">
          {CATEGORY_ICONS.map((option) => (
            <button
              key={option.id}
              ref={icon === option.id ? chosen : undefined}
              type="button"
              aria-label={option.label}
              aria-pressed={icon === option.id}
              title={option.label}
              onClick={() => onChange({ icon: option.id, color: option.color })}
            >
              <CategoryLogo icon={option.id} color={icon === option.id ? color : option.color} size={40} />
            </button>
          ))}
        </div>
      </div>
      <div className="logo-field">
        <span className="field-label">Color</span>
        <div className="color-grid">
          {COLOR_OPTIONS.map((option) => (
            <button
              key={option}
              type="button"
              className={color === option ? "selected" : ""}
              style={{ background: option }}
              onClick={() => onChange({ icon, color: option })}
              aria-pressed={color === option}
              title={option}
            />
          ))}
        </div>
      </div>
    </>
  );
}
