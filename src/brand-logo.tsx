import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { BRANDS, brandLogoUrl, guessBrand, NO_BRAND, resolveBrand, type Brand, type BrandKind } from "../shared/brands";
import type { Account, AccountType, AutopaySubscription } from "./types";
import { IconGlyph } from "./icons";
import { CalendarClock, CreditCard, Landmark, Utensils } from "./ui-icons";

/**
 * What the app knows about logos: the choice stored on each account and AutoPay, by id.
 *
 * A transaction carries only an account's or a subscription's id and name, so a row in the ledger
 * looks its logo up here rather than every list passing the accounts down to it.
 */
type BrandChoices = {
  accounts: Map<string, Pick<Account, "name" | "logo">>;
  subscriptions: Map<string, Pick<AutopaySubscription, "name" | "logo">>;
};

const BrandChoicesContext = createContext<BrandChoices>({ accounts: new Map(), subscriptions: new Map() });

/** The Logo picker's groups, in the order they are listed. */
const KIND_LABELS: Record<BrandKind, string> = {
  bank: "Banks",
  card: "Cards & payments",
  invest: "Investing",
  insurance: "Insurance",
  bills: "Phone, power & fuel",
  service: "Subscriptions",
  shop: "Shopping",
  food: "Food & groceries",
  travel: "Travel & movies",
  health: "Health & fitness"
};

export function BrandChoicesProvider({
  accounts,
  subscriptions,
  children
}: {
  accounts: Account[];
  subscriptions: AutopaySubscription[];
  children: ReactNode;
}) {
  const value = useMemo(
    () => ({
      accounts: new Map(accounts.map((account) => [account.id, account])),
      subscriptions: new Map(subscriptions.map((subscription) => [subscription.id, subscription]))
    }),
    [accounts, subscriptions]
  );
  return <BrandChoicesContext.Provider value={value}>{children}</BrandChoicesContext.Provider>;
}

/** The brand an account shows, by its id; its name stands in when it is not loaded yet. */
export function useAccountBrand(accountId: string | null | undefined, name?: string | null) {
  const { accounts } = useContext(BrandChoicesContext);
  const account = accountId ? accounts.get(accountId) : undefined;
  return resolveBrand(account?.logo, account?.name ?? name);
}

/** The brand an AutoPay shows, by its id; its name stands in when it is not loaded yet. */
export function useSubscriptionBrand(subscriptionId: string | null | undefined, name?: string | null) {
  const { subscriptions } = useContext(BrandChoicesContext);
  const subscription = subscriptionId ? subscriptions.get(subscriptionId) : undefined;
  return resolveBrand(subscription?.logo, subscription?.name ?? name);
}

/**
 * A loan's lender: the card it sits on for a card EMI, otherwise a bank named in the loan's own
 * name ("Car loan · HDFC").
 */
export function useLoanBrand(loan: { name: string; accountId: string | null; accountName?: string | null }) {
  const cardBrand = useAccountBrand(loan.accountId, loan.accountName);
  return loan.accountId ? cardBrand : guessBrand(loan.name);
}

/**
 * A brand's logo on a small rounded tile, or `fallback` when there is no brand or its file fails.
 *
 * Decorative: it always sits next to the name it stands for, so a screen reader is not told
 * "HDFC Bank" a second time.
 */
export function BrandMark({
  brand,
  size = 28,
  fallback = null,
  className
}: {
  brand: Brand | null;
  size?: number;
  fallback?: ReactNode;
  className?: string;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!brand || failed === brand.key) return <>{fallback}</>;
  return (
    <img
      className={["brand-mark", className].filter(Boolean).join(" ")}
      src={brandLogoUrl(brand)}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      draggable={false}
      style={{ "--brand-size": `${size}px` } as React.CSSProperties}
      onError={() => setFailed(brand.key)}
    />
  );
}

/**
 * The Logo field of a form: automatic (guessed from the name), none, or one brand picked from the
 * list. Shows the logo it will use beside the choice, so a wrong guess is seen before saving.
 */
export function BrandPicker({
  value,
  name,
  kinds,
  onChange
}: {
  /** The stored choice: a brand's key, NO_BRAND, or null for automatic. */
  value: string | null;
  /** The name typed so far, which the automatic choice is guessed from. */
  name: string;
  /** The brands offered first: a bank form lists banks and cards before services. */
  kinds: BrandKind[];
  onChange: (value: string | null) => void;
}) {
  const guessed = guessBrand(name);
  const shown = resolveBrand(value, name);
  const groups = (Object.keys(KIND_LABELS) as BrandKind[]).map((kind) => ({
    label: KIND_LABELS[kind],
    brands: BRANDS.filter((brand) => brand.kind === kind)
  }));
  const ordered = [
    ...groups.filter((group) => group.brands.some((brand) => kinds.includes(brand.kind))),
    ...groups.filter((group) => !group.brands.some((brand) => kinds.includes(brand.kind)))
  ];
  const sorted = (brands: Brand[]) => [...brands].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <label className="brand-picker">
      Logo
      <span className="brand-picker-row">
        <span className="brand-picker-preview" aria-hidden="true">
          <BrandMark brand={shown} size={36} fallback={<span className="brand-picker-empty" />} />
        </span>
        <select
          value={value ?? ""}
          onChange={(event) => onChange(event.target.value === "" ? null : event.target.value)}
        >
          <option value="">{guessed ? `Automatic · ${guessed.name}` : "Automatic · none found"}</option>
          <option value={NO_BRAND}>No logo</option>
          {ordered.map((group) => (
            <optgroup key={group.label} label={group.label}>
              {sorted(group.brands).map((brand) => (
                <option key={brand.key} value={brand.key}>
                  {brand.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </span>
    </label>
  );
}

/** A loan's lender, as BrandMark draws it. */
export function LoanMark({
  loan,
  size = 28,
  fallback = null
}: {
  loan: { name: string; accountId: string | null; accountName?: string | null };
  size?: number;
  fallback?: ReactNode;
}) {
  return <BrandMark brand={useLoanBrand(loan)} size={size} fallback={fallback} />;
}

type TransactionBrandFields = {
  merchant: string | null;
  accountId: string;
  accountName: string;
  subscriptionId: string | null;
  subscriptionName: string | null;
};

/**
 * Who a transaction was with: the service, for a payment an AutoPay made, otherwise whoever its
 * merchant names. "Swiggy Instamart" is Swiggy and "Refund: Blinkit" is Blinkit; "Chai Point" is
 * nobody the app has a logo for.
 */
function useMerchantBrand(transaction: Omit<TransactionBrandFields, "accountId" | "accountName">) {
  const service = useSubscriptionBrand(transaction.subscriptionId, transaction.subscriptionName);
  return transaction.subscriptionId ? service : guessBrand(transaction.merchant);
}

/** The shop or service beside a transaction's name, or nothing when its merchant is not one. */
export function MerchantMark({
  transaction,
  size = 20
}: {
  transaction: Omit<TransactionBrandFields, "accountId" | "accountName">;
  size?: number;
}) {
  return <BrandMark brand={useMerchantBrand(transaction)} size={size} />;
}

/**
 * The logo a transaction is told apart by when it stands alone, as in a calendar day: who it was
 * with, else the bank or card it went through.
 */
export function TransactionMark({
  transaction,
  size = 28,
  fallback = null
}: {
  transaction: TransactionBrandFields;
  size?: number;
  fallback?: ReactNode;
}) {
  const merchant = useMerchantBrand(transaction);
  const account = useAccountBrand(transaction.accountId, transaction.accountName);
  return <BrandMark brand={merchant ?? account} size={size} fallback={fallback} />;
}

/** An account's logo by its id, for a place that holds only the id and name. */
export function AccountMark({
  accountId,
  name,
  size = 28,
  fallback = null
}: {
  accountId: string | null;
  name?: string | null;
  size?: number;
  fallback?: ReactNode;
}) {
  return <BrandMark brand={useAccountBrand(accountId, name)} size={size} fallback={fallback} />;
}

/** An AutoPay's logo by its id, for a place that holds only the id and name. */
export function SubscriptionMark({
  subscriptionId,
  name,
  size = 28,
  fallback = null
}: {
  subscriptionId: string | null;
  name?: string | null;
  size?: number;
  fallback?: ReactNode;
}) {
  return <BrandMark brand={useSubscriptionBrand(subscriptionId, name)} size={size} fallback={fallback} />;
}

/** The quiet tile drawn where a logo would be, for something with no brand. */
export function MarkTile({ children, size = 28 }: { children: ReactNode; size?: number }) {
  return (
    <span className="mark-tile" style={{ "--brand-size": `${size}px` } as React.CSSProperties} aria-hidden="true">
      {children}
    </span>
  );
}

/** An account type's icon on a MarkTile: the bank, card or food card it was before logos. */
export function AccountTypeTile({ type, size = 28 }: { type: AccountType; size?: number }) {
  const glyph = Math.round(size * 0.57);
  return (
    <MarkTile size={size}>
      {type === "credit_card" ? <CreditCard size={glyph} /> : type === "food_card" ? <Utensils size={glyph} /> : <Landmark size={glyph} />}
    </MarkTile>
  );
}

export const autopayTile = (size = 28) => (
  <MarkTile size={size}>
    <CalendarClock size={Math.round(size * 0.57)} />
  </MarkTile>
);

export const glyphTile = (name: string, size = 28) => (
  <MarkTile size={size}>
    <IconGlyph name={name} size={Math.round(size * 0.57)} />
  </MarkTile>
);
