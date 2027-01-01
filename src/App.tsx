import {
  ArrowDownRight,
  ArrowDownUp,
  ArrowUpRight,
  BarChart3,
  CalendarClock,
  ShieldCheck,
  CalendarDays,
  Check,
  CircleHelp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CreditCard,
  Download,
  Eye,
  EyeSlash,
  FileSpreadsheet,
  Flag,
  Home,
  Info,
  Landmark,
  LayoutGrid,
  Loader2,
  Megaphone,
  Microphone,
  Moon,
  MoreVertical,
  Pause,
  Pencil,
  Play,
  PiggyBank,
  Plane,
  Plus,
  RotateCcw,
  Scale,
  Search,
  Send,
  SlidersHorizontal,
  Sun,
  Tags,
  Target,
  Trash2,
  TrendingUp,
  Upload,
  UserCircle,
  Utensils,
  WalletCards,
  X
} from "./ui-icons";
import {
  Fragment,
  FormEvent,
  lazy,
  Suspense,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { createPortal } from "react-dom";
import { MerchantField } from "./merchant-field";
import { SplitWithPeople } from "./split-bill";
import { askMessage, readSplit, splitFromBill, type SplitDraft } from "./split-draft";
import { trendScale } from "./trend-scale";
import { VoiceHeard, VoiceRecorder, VoiceReview } from "./voice-entry";
import { fitsTheCard, startFromDraft, type EntryStart } from "./voice-start";
import type { VoiceDraft } from "../shared/voice";
import { GettingStarted, PageHint } from "./onboarding";
import { WelcomeTour } from "./welcome-tour";
import { AUTH_COPY, SignInForm, type AuthMode } from "./sign-in-form";
import { Api, SESSION_ENDED_EVENT, withoutCleared } from "./api";
import { AutopayCalendar, LoanCalendar, TransactionsCalendar } from "./schedule-calendars";
import { AccountMark, BrandChoicesProvider, BrandMark, BrandPicker, LoanMark, MerchantMark } from "./brand-logo";
import { guessBrand, resolveBrand } from "../shared/brands";
import {
  MONTH_CHOICES,
  compactINR,
  currentMonth,
  formatINR,
  formatINRWhole,
  formatMonth,
  EARLIEST_DATE,
  LATEST_DATE,
  methodLabel,
  formatDayHeading,
  groupHoldingsByPeriod,
  countedInLedger,
  groupTransactionsByDay,
  formatShortDate,
  ordinalDay,
  mondayWeekRange,
  monthValue,
  outstandingSpendLabel,
  balanceHeadline,
  cardRoomLabel,
  limitShareLabel,
  outstandingSplit,
  parseAmountToPaise,
  strictAmountToPaise,
  countFormatterFor,
  parseSignedAmount,
  signedAmount,
  splitMonth,
  addYearsToISO,
  todayISO,
  yearChoices,
  splitLoansByStanding,
  formatMonthShort,
} from "./format";
import { CategoryLogo, LogoPicker, LogoSelect, startingLogo } from "./icons";
import { WHATS_NEW, hasUnreadNews, newestNewsDate, type NewsEntry } from "./whats-new";
import { NewsList } from "./whats-new-view";
import { adjustmentDirection, adjustmentShiftPaise, savedDirection, savedKind } from "./adjustment";
import { flushSync } from "react-dom";
import { leaveOnUnmount, markArrival, prefersReducedMotion, useCountUp, useExitRef, useScrollReveal } from "./motion";
import { MonthlyStory, StoryMark, useMonthlyStory } from "./monthly-story";
import { MonthlyReportPrint, defaultReportMonth, monthLabel, reportMonthOptions } from "./monthly-report";
import type { MonthlyStatement } from "../shared/statement.ts";
import { ownSharePaise } from "../shared/split-bill.ts";
import type { Milestone, Nudges, RepeatingPayment, SavingsGoal } from "../shared/engagement.ts";
import { cashflowPartsFromTypes } from "./report-cashflow";
import { BudgetReport, TrendsReport } from "./report-trends";
import { CARD_FACES, CardEngraving, MonthSeal, RupeeMark, noteColor } from "./money-art";
import { Disti } from "./disti";
import type {
  Account,
  AutopaySubscription,
  BackupStatus,
  Bootstrap,
  BudgetLine,
  BudgetPlan,
  BudgetScope,
  Category,
  CategoryType,
  CreateTransactionPayload,
  Investment,
  GoldPrices,
  GoldPurity,
  InsurancePolicy,
  LentLoan,
  InvestmentType,
  PayoutFrequency,
  Vacation,
  Loan,
  LoanPaymentType,
  MonthlyReport,
  Overview,
  CardSpendHistory,
  PaymentHistory,
  PaymentMethod,
  Subcategory,
  TaxonomyBehavior,
  Transaction,
  TransactionKind,
  UserProfile,
  WealthSummary,
} from "./types";
import { attentionItems, cardUsagePercent, type AttentionItem } from "./attention.ts";
import { addDays, phoneReminders } from "./phone-reminders.ts";
import { TopbarCalculator } from "./topbar-calculator";
import { CustomFieldsEditor, CustomFieldsView } from "./custom-fields-editor";
import { fromDraftFields, toDraftFields, type DraftField, type RemindableRecord } from "./custom-fields.ts";
import autopayArt from "./assets/empty/autopay.webp";
import budgetArt from "./assets/empty/budget.webp";
import cardEmisArt from "./assets/empty/card-emis.webp";
import insuranceArt from "./assets/empty/insurance.webp";
import investmentsArt from "./assets/empty/investments.webp";
import loansArt from "./assets/empty/loans.webp";
import transactionsArt from "./assets/empty/transactions.webp";
import vacationsArt from "./assets/empty/vacations.webp";
import {
  PAYMENT_CADENCES,
  cadenceLabel,
  cadenceMonths,
  pausedOn,
  INSURANCE_KINDS,
  INSURANCE_REMINDER_DEFAULT_DAYS,
  insuranceKindLogo,
  insuranceKindLabel,
  insuranceReminderDaysFromSettings,
  policyExpiry,
  policyExpiryLabel,
  AUTOPAY_SUBCATEGORY_ID,
  ADJUSTMENT_SUBCATEGORY_ID,
  ADJUSTMENT_TYPE_ID,
  EMI_SUBCATEGORY_ID,
  EXPENSE_EMI_SUBCATEGORY_ID,
  SELF_TRANSFER_SUBCATEGORY_ID,
  LENT_SUBCATEGORY_ID,
  LOAN_REPAID_SUBCATEGORY_ID,
  LENDING_SUBCATEGORY_IDS,
  lendingMovement,
  DEFAULT_HOLDING_GROUPING,
  HOLDING_GROUPINGS,
  HOLDING_GROUPING_IDS,
  INVESTMENT_TYPES,
  PAYOUT_FREQUENCIES,
  isPayoutInvestmentType,
  type HoldingGrouping,
  calculateEmiPaise,
  cardEmiSettlementPaise,
  builtInInvestmentType,
  holdingIsOfKind,
  PAGE_HINT_PAGES,
  type PageHintPage,
  type CustomField
} from "../shared/finance";

// System Type that ties a refund to the purchase it came from (see shared/finance.ts).
const REFUND_TYPE_ID = "type_refund";

/*
 * Which sections exist, which simple mode keeps and what the phone bar carries all live in
 * src/navigation.ts, which imports no React so the suite can read those answers instead of a
 * person reading them off a screen. Re-exported here because callers already import them from
 * this module.
 */
export {
  SIMPLE_MODE_PAGES,
  MOBILE_PRIMARY_PAGES,
  simpleModeFromSettings,
  pageAllowedIn,
  mobileLabelFor
} from "./navigation";
import {
  SIMPLE_MODE_PAGES,
  navigationPagesFor,
  pageAllowedIn,
  simpleModeFromSettings,
  mobileLabelFor,
  type Page
} from "./navigation";
export type { Page };
type Theme = "light" | "dark";
type DonutSegment = {
  id: string;
  name: string;
  color: string;
  amountPaise: number;
  labelShare?: number;
  /** A ceiling this figure is measured against, such as a credit card's limit. */
  maxPaise?: number;
};
type NoticeAction = { label: string; onClick: () => void };
type NoticeOptions = { action?: NoticeAction; durationMs?: number };
type Navigate = (page: Page, filters?: Record<string, string | undefined>) => void;
type ConfirmRequest = {
  message: string;
  detail?: string;
  confirmLabel?: string;
  tone?: "danger" | "neutral";
  onConfirm: () => Promise<void> | void;
};

const emptyProfile: UserProfile = {
  name: "",
  email: "",
  age: ""
};

type NavGroup = "Daily" | "Plan" | "Own & owe" | "Setup";

// Grouped by how often people reach for them: everyday entry first, setup last.
const navItems: Array<{ page: Page; label: string; icon: typeof Home; group?: NavGroup }> = [
  { page: "overview", label: "Overview", icon: Home, group: "Daily" },
  { page: "transactions", label: "Transactions", icon: ArrowDownUp, group: "Daily" },
  { page: "reports", label: "Reports", icon: BarChart3, group: "Daily" },
  { page: "budgets", label: "Budget Planner", icon: Target, group: "Plan" },
  { page: "goals", label: "Goals", icon: PiggyBank, group: "Plan" },
  { page: "subscriptions", label: "AutoPay", icon: CalendarClock, group: "Plan" },
  { page: "insurance", label: "Insurance", icon: ShieldCheck, group: "Plan" },
  { page: "vacations", label: "Vacations", icon: Plane, group: "Plan" },
  { page: "accounts", label: "Accounts", icon: WalletCards, group: "Own & owe" },
  { page: "loans", label: "Loans", icon: Landmark, group: "Own & owe" },
  { page: "investments", label: "Investments", icon: TrendingUp, group: "Own & owe" },
  { page: "cardEmis", label: "EMI", icon: CreditCard, group: "Own & owe" },
  { page: "categories", label: "Categories", icon: Tags, group: "Setup" },
  { page: "whatsNew", label: "What's new", icon: Megaphone, group: "Setup" },
  { page: "faq", label: "FAQ", icon: CircleHelp, group: "Setup" },
  { page: "profile", label: "Profile", icon: UserCircle }
];

/**
 * The sidebar's list of sections.
 *
 * Takes the sections rather than reading the whole list, so what it shows is a question about the
 * mode and not about this component -- and so the two navigations can be rendered against a mode
 * and read, rather than taken on trust.
 */
export function SidebarNav({
  items,
  activePage,
  newsUnread,
  badges,
  person,
  onNavigate
}: {
  items: typeof navItems;
  activePage: Page;
  newsUnread: boolean;
  /** How many things each section is waiting on. A page with nothing waiting is not in here. */
  badges?: Partial<Record<Page, number>>;
  person?: { name: string; email: string };
  onNavigate: (page: Page) => void;
}) {
  const groups = NAV_GROUPS.filter((group) => items.some((item) => item.group === group));
  return (
    <>
      <nav className="nav-list" aria-label="Main">
        {groups.map((group) => (
          <div
            className="nav-group"
            key={group}
            role="group"
            aria-labelledby={`nav-group-${group.replace(/\W+/g, "-")}`}
            data-tour={`group-${group.replace(/\W+/g, "-")}`}
          >
            <span className="nav-group-label" id={`nav-group-${group.replace(/\W+/g, "-")}`}>
              {group}
            </span>
            {items
              .filter((item) => item.group === group)
              .map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.page}
                    data-tour={`nav-${item.page}`}
                    className={`nav-item ${activePage === item.page ? "active" : ""}`}
                    aria-current={activePage === item.page ? "page" : undefined}
                    onClick={() => onNavigate(item.page)}
                  >
                    <Icon size={18} />
                    <span>{item.label}</span>
                    {/* A count, where there is something to count. Never a zero: a badge reading
                        nought is a thing to read and dismiss on every single render. */}
                    {badges?.[item.page] ? (
                      <span className="nav-badge" aria-label={`${badges[item.page]} waiting`}>
                        {badges[item.page]}
                      </span>
                    ) : null}
                    {item.page === "whatsNew" && newsUnread && <span className="nav-dot" aria-label="Unread" />}
                  </button>
                );
              })}
          </div>
        ))}
      </nav>
      {/* The person sits below the list so a short window scrolls the sections past them rather
          than scrolling them away. A standing "safe to spend" figure used to sit above them;
          the owner asked for it gone. */}
      <button
        data-tour="profile"
        className={`nav-item profile-nav-item ${activePage === "profile" ? "active" : ""}`}
        aria-current={activePage === "profile" ? "page" : undefined}
        onClick={() => onNavigate("profile")}
      >
        {person ? (
          <>
            <span className="sidebar-avatar" aria-hidden="true">
              {person.name || person.email ? initialsOf(person.name, person.email) : <UserCircle size={18} />}
            </span>
            <span className="sidebar-person">
              <strong>{person.name || "Your profile"}</strong>
              {person.email ? <small>{person.email}</small> : null}
            </span>
          </>
        ) : (
          <>
            <UserCircle size={18} />
            <span>Profile</span>
          </>
        )}
      </button>
    </>
  );
}

/**
 * One or two letters to stand for a person: their initials where they have given a name, the
 * first letter of their address where they have not, and a neutral mark where there is neither.
 * Never a generic avatar glyph -- an initial says which account this is, and a silhouette does
 * not.
 */
export function initialsOf(name: string, email: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[words.length - 1][0]).toUpperCase();
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  const local = email.trim();
  return local ? local[0].toUpperCase() : "\u00b7";
}

/**
 * The bell in the top bar, and what is behind it.
 *
 * Lit only when something is actually waiting, carrying the count rather than a dot, and opening
 * a list in which every line goes somewhere the thing can be dealt with. With nothing waiting it
 * is still pressable and still says so -- a control that disappears when there is no news leaves
 * you wondering whether it was ever there.
 *
 * It closes on Escape, on a click outside it, and on going somewhere, which is every way out a
 * small popover needs. It is not a dialog: it traps nothing and holds nothing still behind it.
 */
export function AttentionMenu({
  items,
  onGo,
  onRecord
}: {
  items: AttentionItem[];
  onGo: (page: Page, filters?: Record<string, string>) => void;
  /** For an item that asks for an entry rather than a page: the quiet-week nudge. */
  onRecord?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement | null>(null);
  const panel = useRef<HTMLDivElement | null>(null);
  const panelRef = useExitRef(panel);
  const listId = useId();
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);

  /*
   * Where the panel goes, measured from the button rather than positioned against it.
   *
   * It used to sit inside this wrapper, absolutely positioned, and the page drew straight over
   * it: every child of the content area carries `animation: rise ... both`, whose fill leaves a
   * permanent transform behind, and a transformed element is a stacking context of its own. The
   * page's sections therefore painted above anything in the top bar, whatever z-index it asked
   * for -- the owner's screenshot has a summary card and an attention banner cutting through
   * the middle of the list.
   *
   * So the panel is portalled onto the body, out of every one of those contexts, and anchored
   * to the button's rectangle instead. Re-measured on scroll and resize, because a fixed thing
   * anchored to a moving button drifts away from it otherwise.
   */
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const button = wrap.current?.querySelector("button");
      if (!button) return;
      const rect = button.getBoundingClientRect();
      // Right edge under the button's right edge, but never past either side of the screen. On a
      // phone the bell sits near the left of the bar, and a panel anchored by its right edge ran
      // 250px off the screen there. 380 is the panel's width in the stylesheet.
      const width = Math.min(380, window.innerWidth - 32);
      const left = Math.min(Math.max(16, rect.right - width), window.innerWidth - width - 16);
      setAt({ top: Math.round(rect.bottom + 8), left: Math.round(left) });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      // The panel is no longer inside the wrapper, so closing on an outside click has to ask
      // both of them whether the click was theirs.
      if (wrap.current?.contains(target) || panel.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [open]);

  const count = items.length;
  return (
    <div className="attention-wrap" ref={wrap}>
      <button
        type="button"
        className={`icon-button attention-button${count > 0 ? " has-items" : ""}`}
        aria-label={count === 0 ? "Nothing needs attention" : `${count} ${count === 1 ? "thing needs" : "things need"} attention`}
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((value) => !value)}
      >
        <CircleAlert size={17} />
        {count > 0 && <span className="attention-count" aria-hidden="true">{count}</span>}
      </button>
      {open && at && portalled(
        <div
          className="attention-panel"
          id={listId}
          role="group"
          aria-label="Needs attention"
          ref={panelRef}
          style={{ top: at.top, left: at.left }}
        >
          {count === 0 ? (
            <p className="attention-empty">Nothing needs attention.</p>
          ) : (
            <ul className="attention-list">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`attention-item tone-${item.tone}`}
                    onClick={() => {
                      setOpen(false);
                      if (item.action === "record" && onRecord) onRecord();
                      else onGo(item.page, item.filters);
                    }}
                  >
                    <strong>{item.label}</strong>
                    <small>{item.detail}</small>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/** Onto the body, where no page section's stacking context can paint over it. */
function portalled(content: React.ReactNode) {
  return typeof document === "undefined" ? content : createPortal(content, document.body);
}

/** What sits behind More on a phone, when there is more than one of them. */
export function MoreSheet({
  pages,
  activePage,
  onNavigate,
  onClose
}: {
  pages: Page[];
  activePage: Page;
  onNavigate: (page: Page) => void;
  onClose: () => void;
}) {
  return (
    <div className="mobile-more-backdrop" ref={leaveOnUnmount} onClick={onClose}>
      <div
        className="mobile-more-sheet"
        id="mobile-more-sheet"
        role="dialog"
        aria-label="More pages"
        onClick={(event) => event.stopPropagation()}
      >
        {pages.map((page) => {
          const item = navItems.find((candidate) => candidate.page === page);
          if (!item) return null;
          const Icon = item.icon;
          return (
            <button
              key={page}
              type="button"
              className={activePage === page ? "active" : ""}
              onClick={() => {
                onClose();
                onNavigate(page);
              }}
            >
              <Icon size={20} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * The phone bar.
 *
 * Four sections and, in the middle, the one thing this application exists to let you do in a
 * hurry: record what you just spent. The product's own account of itself puts that first --
 * "quick capture, usually on a phone, soon after the transaction" -- and until now it took two
 * presses and a hunt: go to Transactions, find Add transaction up in the page header.
 *
 * The middle is not decoration. Holding a phone one-handed, the centre of the bar is where the
 * thumb already rests; the corners are the reach. The action you do most often gets the place
 * you have to move least to touch.
 *
 * What is *not* here: Profile, which the avatar in the header opens, and More, which moved to
 * the header too. Both were competing for the slot that the record button now has, and both
 * are things you press occasionally rather than daily. The bar is therefore the same five
 * buttons whether simple mode is on or off, which is one less thing to re-learn.
 */
export function MobileNav({
  primary,
  activePage,
  moreOpen,
  onNavigate,
  onRecord,
  onSpeak
}: {
  primary: Page[];
  activePage: Page;
  moreOpen: boolean;
  onNavigate: (page: Page) => void;
  onRecord: () => void;
  /** Opens the microphone. Absent where the site has no way to hear, and the bar is five again. */
  onSpeak?: () => void;
}) {
  const half = Math.ceil(primary.length / 2);
  const renderPage = (page: Page) => {
    const item = navItems.find((candidate) => candidate.page === page);
    if (!item) return null;
    const Icon = item.icon;
    return (
      <button
        key={page}
        data-tour={`nav-${page}`}
        className={activePage === page && !moreOpen ? "active" : ""}
        onClick={() => onNavigate(page)}
      >
        <Icon size={19} />
        <span>{mobileLabelFor(page)}</span>
      </button>
    );
  };

  return (
    <nav className="mobile-nav" aria-label="Main">
      {primary.slice(0, half).map(renderPage)}
      <button
        type="button"
        className="mobile-nav-record"
        data-tour="record-bar"
        onClick={onRecord}
        aria-label="Record a transaction"
      >
        <Plus size={22} weight="bold" />
        <span>Record</span>
      </button>
      {onSpeak && (
        <button type="button" className="mobile-nav-speak" onClick={onSpeak} aria-label="Record a transaction by voice">
          <Microphone size={22} />
          <span>Speak</span>
        </button>
      )}
      {primary.slice(half).map(renderPage)}
    </nav>
  );
}

/**
 * Page changes animate through the View Transitions API where the browser has it. Without it,
 * or when the person asks for less motion, the page simply swaps.
 *
 * `direction` says which way the navigation went down the sidebar, so the outgoing page leaves
 * the way the incoming one arrives: go further down the list and the new page rises from below,
 * go back up and it drops from above. A cross-fade alone said a page had changed; this says
 * which way you moved. The attribute is read by the ::view-transition rules in theme.css and is
 * cleared when the transition finishes, so a swap with no direction still cross-fades.
 */
function withPageTransition(update: () => void, direction: "forward" | "back" | "none" = "none") {
  const doc = document as Document & {
    startViewTransition?: (callback: () => void) => {
      finished?: Promise<void>;
      ready?: Promise<void>;
      updateCallbackDone?: Promise<void>;
    };
  };
  // A hidden page cannot capture the snapshots a transition needs, so it would only throw.
  if (typeof doc.startViewTransition !== "function" || prefersReducedMotion() || document.hidden) {
    // Marked and drawn in one go: marked first and drawn later, the old page would fade out of
    // view on its way out, for as long as the new one took to render.
    flushSync(() => {
      markArrival("load");
      update();
    });
    return;
  }
  if (direction !== "none") {
    document.documentElement.dataset.pageDirection = direction;
  }
  /*
   * The browser decides when to run this callback: it waits until it can take the "before"
   * snapshot. A page that is not being painted -- which a browser will still report as visible --
   * may never reach that point, and then the page simply never changes, because the state update
   * is inside the callback. The floor below applies the update directly if the transition has
   * not done it shortly; `update` only sets the page it was given, so applying it twice settles
   * on the same place.
   */
  let applied = false;
  const apply = () => {
    if (applied) return;
    applied = true;
    // Marked here, inside the swap, and not before the transition: the browser photographs the
    // old page after this call is queued, and a mark already on would have set the old page's
    // sections fading from nothing, so the outgoing picture was blank. A directed transition
    // slides the page itself; a plain cross-fade leaves the moving to the content.
    markArrival(direction === "none" ? "load" : "page");
    update();
  };
  const transition = doc.startViewTransition(() => flushSync(apply));
  const floor = window.setTimeout(apply, 400);
  const clearDirection = () => {
    window.clearTimeout(floor);
    delete document.documentElement.dataset.pageDirection;
  };
  transition?.finished?.then(clearDirection, clearDirection);
  transition?.updateCallbackDone?.then(() => window.clearTimeout(floor), () => window.clearTimeout(floor));
  // An interrupted or skipped transition rejects all three of these. The page has already changed
  // by then, so none of them is an error worth surfacing; leaving any uncaught logs to the console.
  transition?.finished?.catch(() => {});
  transition?.ready?.catch(() => {});
  transition?.updateCallbackDone?.catch(() => {});
}

const NAV_GROUPS: NavGroup[] = ["Daily", "Plan", "Own & owe", "Setup"];

/* Pages that draw their own header. The shell prints the page's name in the top bar for every
   other one; these say it in their own body instead, and must not be told twice. */
/*
 * Pages that draw their own header -- a title on the left and the way to add on the right -- so
 * the shell's topbar does not name them a second time. Every section that can add something is
 * on this list now; the inline fold-out form each of them used to lead with is gone.
 */
const PAGES_WITH_OWN_HEADER: Page[] = [
  "budgets",
  "goals",
  "accounts",
  "transactions",
  "loans",
  "cardEmis",
  "investments",
  "vacations",
  "subscriptions",
  "insurance",
  "categories"
];
const THEME_KEY = "finance-theme";
const INTRO_ON_LAUNCH_KEY = "finance-intro-on-launch";
/** Set once the film has been watched through or skipped on this device. */
const INTRO_SEEN_KEY = "finance-intro-seen";

function storedTheme(): Theme | null {
  try {
    const value = window.localStorage.getItem(THEME_KEY);
    return value === "dark" || value === "light" ? value : null;
  } catch {
    return null;
  }
}

function systemTheme(): Theme {
  if (typeof window.matchMedia !== "function") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/**
 * Whether the film is wanted at launch at all. On by default, so a browser that refuses storage
 * still gets it rather than silently losing it; "0" is the only way off. This is the switch in
 * Profile, and it answers "do you want the film", not "are you getting it this time".
 */
function introWantedOnLaunch(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(INTRO_ON_LAUNCH_KEY) !== "0";
  } catch {
    return true;
  }
}

/**
 * Whether to play it on *this* open.
 *
 * The film is twenty-two seconds and it used to run on every open of the app, for everybody, with
 * a Skip button as the only way past. This is a thing people reach for on a phone to record a
 * spend in the seconds after making it; a film in front of that is a toll gate, however good the
 * film is. So it plays once on a device and then gets out of the way, and turning the switch back
 * on in Profile makes it play again next launch -- which is what somebody wanting to show it to
 * another person is actually asking for.
 */
function shouldPlayIntroNow(): boolean {
  if (!introWantedOnLaunch()) return false;
  try {
    return window.localStorage.getItem(INTRO_SEEN_KEY) !== "1";
  } catch {
    return true;
  }
}

/*
 * Simple mode needs no exception any more. Recording used to live on a Weekly Entry page that was
 * not one of the five sections, so the mode had to keep it reachable through a Record button.
 * The form is now a dialog on Transactions, which is one of the five, so the mode is exactly its
 * list and nothing beside it.
 */
/**
 * What each navigation offers in this mode.
 *
 * One answer for both navigations, so the sidebar and the phone bar cannot drift apart: `items`
 * is every section that can be reached by navigating, `primary` is what the phone bar shows as
 * its own buttons, and `more` is what sits behind it. When `more` holds a single section the bar
 * shows it directly instead -- a sheet that opens on one row is a door to a cupboard.
 */
export function navigationFor(simpleMode: boolean) {
  const pages = navigationPagesFor(simpleMode);
  return {
    items: pages.items
      .map((page) => navItems.find((item) => item.page === page))
      .filter((item): item is (typeof navItems)[number] => Boolean(item)),
    primary: pages.primary,
    more: pages.more
  };
}


/** The page as the iPhone app sees it: WebKit adds a named listener for each native handler. */
type PhoneAppWindow = Window & {
  webkit?: { messageHandlers?: { reminders?: { postMessage: (message: string) => void } } };
};

const pagePaths: Record<Page, string> = {
  overview: "/overview",
  transactions: "/transactions",
  reports: "/reports",
  budgets: "/budgets",
  goals: "/goals",
  accounts: "/accounts",
  loans: "/loans",
  investments: "/investments",
  cardEmis: "/emi",
  vacations: "/vacations",
  subscriptions: "/subscriptions",
  insurance: "/insurance",
  categories: "/categories",
  whatsNew: "/whats-new",
  faq: "/faq",
  profile: "/profile"
};

// The EMI page was called Card EMIs and lived at /card-emis. A bookmark from then still opens it.
const legacyPagePaths: Record<string, Page> = { "/card-emis": "cardEmis" };

/**
 * The dates the Transactions tiles add up: the reader's own From and To when they set either,
 * otherwise the whole of `month`, first day to last.
 */
const LEDGER_VIEW_KEY = "ft.transactions.view";

function readStoredLedgerView() {
  try {
    return window.localStorage.getItem(LEDGER_VIEW_KEY);
  } catch {
    return null;
  }
}

function transactionTileRange(month: string, from?: string, to?: string) {
  if (from || to) return { from: from || undefined, to: to || undefined };
  const [year, monthNumber] = month.split("-").map(Number);
  const lastDay = new Date(year, monthNumber, 0).getDate();
  return { from: `${month}-01`, to: `${month}-${String(lastDay).padStart(2, "0")}` };
}

function pageFromPath(pathname: string): Page {
  const match = (Object.entries(pagePaths) as Array<[Page, string]>).find(([, path]) => path === pathname);
  return match?.[0] ?? legacyPagePaths[pathname] ?? "overview";
}

const UNDO_WINDOW_MS = 8000;
const INITIAL_TRANSACTION_LIMIT = 12;
const TRANSACTION_PAGE_SIZE = 10;


/**
 * Everything the application does needs a person, so nothing is rendered until there is one.
 * Somebody without an account makes one here; the form switches between the two.
 */
function SignInScreen({ onSignedIn }: { onSignedIn: () => void }) {
  const [mode, setMode] = useState<AuthMode>("sign-in");
  return (
    <div className="sign-in-page">
      {/* The month's own seal, at the size of the wall: the first thing the app shows you is
          what day it is. */}
      <div className="sign-in-plate">
        <MonthSeal days={Number(monthEndForInput(todayISO().slice(0, 7)).slice(8, 10))} today={Number(todayISO().slice(8, 10))} />
      </div>
      <div className="sign-in-panel">
        <RupeeMark />
        <h1>Financial Tracker</h1>
        <p className="sign-in-lead">
          {mode === "create"
            ? "Make an account to keep track of your money."
            : mode === "forgot"
              ? AUTH_COPY.forgot.lead
              : "Sign in to see your money."}
        </p>
        <SignInForm onSignedIn={onSignedIn} autoFocus mode={mode} onModeChange={setMode} />
      </div>
    </div>
  );
}

/**
 * Where the link in a reset email lands: a new password, twice, and then straight into the app.
 * Signs out first -- a reset link is only honoured for somebody nobody is signed in as -- so a link
 * opened in a browser that is still signed in to some account still works.
 */
function ResetPasswordScreen({ token, onDone }: { token: string; onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [shown, setShown] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (password !== confirmation) {
      setError("The two passwords do not match.");
      setConfirmation("");
      return;
    }
    setBusy(true);
    try {
      await Api.signOut().catch(() => {});
      await Api.resetPassword(token, password);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset the password.");
    } finally {
      setBusy(false);
    }
  };

  const type = shown ? "text" : "password";
  return (
    <div className="sign-in-page">
      <div className="sign-in-plate">
        <MonthSeal days={Number(monthEndForInput(todayISO().slice(0, 7)).slice(8, 10))} today={Number(todayISO().slice(8, 10))} />
      </div>
      <div className="sign-in-panel">
        <RupeeMark />
        <h1>Choose a new password</h1>
        <p className="sign-in-lead">At least 12 characters. Every device you were signed in on will be signed out.</p>
        <form className="sign-in-form" onSubmit={submit} aria-label="Choose a new password">
          <label className="control-field password-field">
            <span className="control-label">New password</span>
            <input
              type={type}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              minLength={12}
              required
              autoFocus
            />
            <button
              type="button"
              className="password-reveal"
              onClick={() => setShown((value) => !value)}
              aria-pressed={shown}
              aria-label={shown ? "Hide password" : "Show password"}
              title={shown ? "Hide password" : "Show password"}
            >
              {shown ? <EyeSlash size={18} /> : <Eye size={18} />}
            </button>
          </label>
          <label className="control-field">
            <span className="control-label">New password again</span>
            <input
              type={type}
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              autoComplete="new-password"
              required
            />
          </label>
          {error && (
            <p className="sign-in-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="primary-action sign-in-submit" disabled={busy}>
            {busy ? "Saving…" : "Save and sign in"}
          </button>
          <p className="sign-in-switch">
            <a className="sign-in-switch-button" href="/">
              Back to sign in
            </a>
          </p>
        </form>
      </div>
    </div>
  );
}

/*
 * The landing page, for whoever is signed out. Its own chunk, so nobody signed in ever downloads
 * it. If the chunk cannot be fetched, the plain sign-in screen stands in: being able to sign in
 * matters more than the film.
 */
const Landing = lazy(() => import("./landing/Landing").catch(() => ({ default: SignInScreen })));

export default function App() {
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);

  // A reset link's token, read once and taken straight out of the address bar, so it is not left
  // in the history or in a copied link.
  const [resetToken] = useState(() => {
    if (typeof window === "undefined") return "";
    const token = new URLSearchParams(window.location.search).get("reset") ?? "";
    if (token) window.history.replaceState(null, "", window.location.pathname);
    return token;
  });

  /**
   * The monthly report: one month on three pages, printed or saved as a PDF.
   *
   * The server assembles every figure in one request; the report is mounted only once they are
   * here, opens the print dialog itself, and is taken away again when the dialog closes.
   */
  const [reportMonth, setReportMonth] = useState(() => defaultReportMonth(todayISO()));
  const [reportAppendix, setReportAppendix] = useState(false);
  const [preparingReport, setPreparingReport] = useState(false);
  const [statement, setStatement] = useState<MonthlyStatement | null>(null);
  const closeReport = useCallback(() => setStatement(null), []);
  // Null until the first request answers: rendering the sign-in screen before knowing would
  // flash it at somebody who is already signed in.
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  /* Signed out by the server rather than by the person, so the sign-in can say why. */
  const [sessionEnded, setSessionEnded] = useState(false);
  /* Only a session that was in use can end. A first visit while signed out also meets a 401 --
     the opening load -- and that is the ordinary landing, not a session that ran out. */
  const inUse = useRef(false);
  useEffect(() => {
    inUse.current = bootstrap !== null;
  }, [bootstrap]);
  useEffect(() => {
    const ended = () => {
      if (!inUse.current) return;
      setSessionEnded(true);
      setSignedIn(false);
      setBootstrap(null);
    };
    window.addEventListener(SESSION_ENDED_EVENT, ended);
    return () => window.removeEventListener(SESSION_ENDED_EVENT, ended);
  }, []);
  const [activePage, setActivePage] = useState<Page>(() =>
    typeof window === "undefined" ? "overview" : pageFromPath(window.location.pathname)
  );
  /* Where the page was before this navigation, for working out which way it moved. A ref rather
     than the state value: `navigate` is a stable callback and must not be rebuilt on every page
     change, which closing over `activePage` would force. */
  const activePageRef = useRef(activePage);
  useEffect(() => {
    activePageRef.current = activePage;
  }, [activePage]);
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ message: string; action?: NoticeAction } | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  /*
   * Recording from the bar.
   *
   * A counter rather than a boolean, and a counter rather than a URL flag. The form belongs to
   * the Transactions page and is opened by its own state; pressing Record while already on
   * Transactions has to open it again, which a boolean that is already true cannot say and a
   * `?add=1` URL cannot either -- that page reads its filters once, when it mounts.
   */
  const [recordNonce, setRecordNonce] = useState(0);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const contentRef = useRef<HTMLElement>(null);
  useScrollReveal(contentRef, activePage);
  // The content area appearing (after sign-in, or on load) is an arrival; see markArrival.
  const contentArrives = useCallback((node: HTMLElement | null) => {
    contentRef.current = node;
    if (node) markArrival("load");
  }, []);
  const noticeTimer = useRef<number | undefined>(undefined);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [profileDraft, setProfileDraft] = useState<UserProfile>(emptyProfile);
  const [profileSaving, setProfileSaving] = useState(false);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  const [backupStatus, setBackupStatus] = useState<BackupStatus | null>(null);
  // Whether this person owns the installation. null until asked, so the Profile page shows neither
  // the owner's rows nor their absence while the answer is still in flight.
  const [isOwner, setIsOwner] = useState<boolean | null>(null);
  // The intro plays on every open of the app, whatever page was asked for. Decided here,
  // synchronously at mount, so it is the first thing painted rather than something that
  // waits for the app's data; the owner can turn it off in Profile.
  const [introOnLaunch, setIntroOnLaunch] = useState(introWantedOnLaunch);
  const [introOpen, setIntroOpen] = useState(() => shouldPlayIntroNow());
  const story = useMonthlyStory();

  // Follows the system light/dark setting until the person picks one on Profile.
  const [theme, setTheme] = useState<Theme>(() => (typeof window === "undefined" ? "light" : storedTheme() ?? systemTheme()));

  const loadBootstrap = useCallback(async () => {
    setError("");
    const data = await Api.bootstrap();
    setBootstrap(data);
  }, []);

  useEffect(() => {
    loadBootstrap()
      .catch((err: Error & { notSignedIn?: boolean }) => {
        // Not being signed in is not an error to report; it is a screen to show.
        if (err.notSignedIn) setSignedIn(false);
        else setError(err.message);
      })
      .finally(() => setLoading(false));
  }, [loadBootstrap, refreshKey]);

  // Before paint, so a dark-mode visitor never sees a light frame.
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);


  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const follow = () => {
      if (!storedTheme()) setTheme(systemTheme());
    };
    media.addEventListener("change", follow);
    return () => media.removeEventListener("change", follow);
  }, []);

  // Each page names its own browser tab, so history and open tabs are recognisable.
  useEffect(() => {
    const label = navItems.find((item) => item.page === activePage)?.label;
    document.title = label ? `${label} · Financial Tracker` : "Financial Tracker";
  }, [activePage]);

  useEffect(() => {
    const onPopState = () => withPageTransition(() => setActivePage(pageFromPath(window.location.pathname)));
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  /* Transactions reads its filters as it opens, so one asked for while it is already open has to
     open it again. */
  const [filteredVisit, setFilteredVisit] = useState(0);
  const navigate = useCallback((page: Page, filters?: Record<string, string | undefined>) => {
    // Optional filters travel in the URL so a page can open pre-filtered (e.g. drill-down).
    const params = new URLSearchParams();
    Object.entries(filters ?? {}).forEach(([key, value]) => {
      if (value) params.set(key, value);
    });
    if (params.size > 0) setFilteredVisit((visit) => visit + 1);
    const target = params.toString() ? `${pagePaths[page]}?${params}` : pagePaths[page];
    if (`${window.location.pathname}${window.location.search}` !== target) {
      window.history.pushState({}, "", target);
    }
    /* Which way down the sidebar this went. A page outside the navigation -- the profile, say --
       has no place in that order, so it gets no direction and cross-fades instead. Read from a
       ref rather than from state: a state updater must stay free of side effects, and React
       calls it twice in development to prove it. */
    const from = navItems.findIndex((item) => item.page === activePageRef.current);
    const to = navItems.findIndex((item) => item.page === page);
    const direction = from < 0 || to < 0 || from === to ? "none" : to > from ? "forward" : "back";
    activePageRef.current = page;
    withPageTransition(() => setActivePage(page), direction);
  }, []);

  const requestRecord = useCallback(() => {
    setMoreOpen(false);
    navigate("transactions");
    setRecordNonce((n) => n + 1);
  }, [navigate]);

  /* Opens over whatever page is showing: saying a transaction is not a reason to lose your place. */
  const openVoice = useCallback(() => {
    setMoreOpen(false);
    setVoiceOpen(true);
  }, []);

  useEffect(() => {
    let isMounted = true;
    Api.me()
      .then((who) => {
        if (!isMounted) return;
        setIsOwner(Boolean(who.isOwner));
      })
      .catch(() => {
        if (isMounted) setIsOwner(false);
      });
    return () => {
      isMounted = false;
    };
  }, [refreshKey]);

  useEffect(() => {
    // The backup is the owner's. Asking for it as anybody else earns a 403, so don't ask: a
    // console full of refusals is how a real problem goes unnoticed.
    if (isOwner !== true) {
      setBackupStatus(null);
      return undefined;
    }
    let isMounted = true;

    async function loadBackupStatus() {
      try {
        const status = await Api.backupStatus();
        if (isMounted) setBackupStatus(status);
      } catch {
        if (isMounted) setBackupStatus(null);
      }
    }

    loadBackupStatus();
    const timer = window.setInterval(loadBackupStatus, 60_000);
    return () => {
      isMounted = false;
      window.clearInterval(timer);
    };
  }, [isOwner]);

  const refresh = useCallback(async () => {
    await loadBootstrap();
    setRefreshKey((key) => key + 1);
  }, [loadBootstrap]);

  const showNotice = useCallback((message: string, options: NoticeOptions = {}) => {
    // Cancel the previous timer so a new message is never cut short by an old one.
    window.clearTimeout(noticeTimer.current);
    setNotice({ message, action: options.action });
    noticeTimer.current = window.setTimeout(() => setNotice(null), options.durationMs ?? 3200);
  }, []);

  const downloadReport = useCallback(async () => {
    setPreparingReport(true);
    try {
      setStatement(await Api.statement(reportMonth, reportAppendix));
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Could not prepare the report.");
    } finally {
      setPreparingReport(false);
    }
  }, [reportMonth, reportAppendix, showNotice]);

  const dismissNotice = useCallback(() => {
    window.clearTimeout(noticeTimer.current);
    setNotice(null);
  }, []);

  const requestConfirm = useCallback((request: ConfirmRequest) => {
    setConfirmRequest(request);
  }, []);

  const saveProfile = useCallback(async (currentPassword?: string): Promise<boolean> => {
    setProfileSaving(true);
    try {
      const updated = await Api.updateProfile(currentPassword ? { ...profileDraft, currentPassword } : profileDraft);
      setBootstrap((current) =>
        current
          ? {
              ...current,
              profile: updated,
              settings: {
                ...current.settings,
                profile_name: updated.name,
                profile_email: updated.email,
                profile_age: updated.age
              }
            }
          : current
      );
      setProfileDraft(updated);
      showNotice("Profile saved.");
      return true;
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Could not save profile.");
      return false;
    } finally {
      setProfileSaving(false);
    }
  }, [profileDraft, showNotice]);

  const saveInsuranceReminder = useCallback(
    async (days: number) => {
      try {
        const settings = await Api.updateSettings({ insuranceReminderDays: days });
        setBootstrap((current) => (current ? { ...current, settings } : current));
        showNotice("Policy reminder saved.");
      } catch (err) {
        showNotice(err instanceof Error ? err.message : "Could not save the setting.");
      }
    },
    [showNotice]
  );

  const saveCardAlert = useCallback(
    async (percent: number) => {
      try {
        const settings = await Api.updateSettings({ cardUtilizationAlertPercent: percent });
        setBootstrap((current) => (current ? { ...current, settings } : current));
        showNotice("Card alert threshold saved.");
      } catch (err) {
        showNotice(err instanceof Error ? err.message : "Could not save the setting.");
      }
    },
    [showNotice]
  );

  const accounts = bootstrap?.accounts ?? [];
  const loans = bootstrap?.loans ?? [];
  const cardEmis = bootstrap?.cardEmis ?? [];
  const subscriptions = bootstrap?.subscriptions ?? [];
  const insurancePolicies = bootstrap?.insurancePolicies ?? [];
  const lentLoans = bootstrap?.lentLoans ?? [];
  const investments = bootstrap?.investments ?? [];
  const goldPrices: GoldPrices = bootstrap?.goldPrices ?? { "24k": null, "22k": null, "18k": null };
  const vacations = bootstrap?.vacations ?? [];
  const categoryTypes = bootstrap?.categoryTypes ?? [];
  const categories = flattenSubcategories(categoryTypes);
  const profile = bootstrap?.profile ?? emptyProfile;
  const holdingGrouping = (HOLDING_GROUPING_IDS.includes(bootstrap?.settings?.holding_grouping ?? "")
    ? bootstrap?.settings?.holding_grouping
    : DEFAULT_HOLDING_GROUPING) as HoldingGrouping;

  const saveHoldingGrouping = useCallback(
    async (next: HoldingGrouping) => {
      try {
        const settings = await Api.updateSettings({ holdingGrouping: next });
        setBootstrap((current) => (current ? { ...current, settings } : current));
        showNotice("Holdings grouping saved.");
      } catch (err) {
        showNotice(err instanceof Error ? err.message : "Could not save the setting.");
      }
    },
    [showNotice]
  );

  const simpleMode = simpleModeFromSettings(bootstrap?.settings);
  /*
   * Simple mode is a flag on the root element, not on the shell inside it.
   *
   * It used to sit on `.app-shell`, which was enough for rules that only needed an ancestor to
   * test. It is not enough for the type scale: bringing every size down in this mode means one
   * `font-size` on the element that `rem` is measured from, and that element is `:root`. With
   * the flag one level lower, every size would have to be hunted down and rewritten by hand,
   * and the next size added would be missed.
   *
   * Before paint, for the same reason as the theme: nothing should be seen at one scale and
   * then jump to another.
   */
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (simpleMode) root.dataset.simpleMode = "on";
    else delete root.dataset.simpleMode;
    return () => { delete root.dataset.simpleMode; };
  }, [simpleMode]);
  const navigationModel = navigationFor(simpleMode);

  /*
   * The sidebar's standing figure and the top bar's attention list both need the month as the
   * server sees it, and the shell outlives every page, so it holds that one payload itself
   * rather than each page handing it upward. It is refetched on the same key a page refetches
   * on, so recording something moves the figure above the fold at the same moment it moves the
   * page. A failure here leaves the figure absent rather than wrong: the sidebar shows nothing
   * where it would have been, and nothing else on screen depends on it.
   */
  const [shellOverview, setShellOverview] = useState<Overview | null>(null);
  useEffect(() => {
    /* `signedIn` is three-valued, and null is the ordinary case: it means nobody has been asked
       to sign in because a session was already there, which is every visit after the first. Only
       an explicit false is "not signed in" -- the shell itself renders on null too. Reading it as
       a boolean is why the first version of this never fetched anything at all. */
    if (signedIn === false) return;
    let cancelled = false;
    Api.overview()
      .then((next) => {
        if (!cancelled) setShellOverview(next);
      })
      .catch(() => {
        if (!cancelled) setShellOverview(null);
      });
    return () => {
      cancelled = true;
    };
  }, [signedIn, refreshKey]);

  /*
   * What the bell and Overview ring for beyond bills: a budget going over, a quiet week, a
   * payment that keeps repeating, good news. Read on the same key as the figures above, so
   * recording a spend that tips a budget over rings the bell at once. A failure leaves them out
   * rather than wrong.
   */
  const [nudges, setNudges] = useState<Nudges | null>(null);
  useEffect(() => {
    if (signedIn === false) return;
    let cancelled = false;
    Api.nudges()
      .then((next) => {
        if (!cancelled) setNudges(next);
      })
      .catch(() => {
        if (!cancelled) setNudges(null);
      });
    return () => {
      cancelled = true;
    };
  }, [signedIn, refreshKey]);

  /* Puts a milestone away for good, on every device, then reads the nudges again: the server
     knows which smaller ones it outranks and puts those away with it. */
  const markMilestoneSeen = useCallback(async (key: string) => {
    setNudges((current) => (current ? { ...current, milestones: current.milestones.filter((item) => item.key !== key) } : current));
    try {
      await Api.milestoneSeen(key);
      setNudges(await Api.nudges());
    } catch {
      /* Shown again next time rather than lost: nothing here is worth an error message. */
    }
  }, []);

  /* "Not a subscription": never offered again, on any device. */
  const dismissRepeating = useCallback(async (key: string) => {
    setNudges((current) => (current ? { ...current, repeating: current.repeating.filter((item) => item.key !== key) } : current));
    try {
      await Api.dismissRepeating(key);
    } catch {
      /* Offered again next time rather than lost. */
    }
  }, []);

  /* What each section is waiting on. Only counts the application can account for, and only
     where the count is not zero -- SidebarNav drops a falsy one rather than drawing a nought. */
  const sidebarBadges: Partial<Record<Page, number>> = shellOverview
    ? { transactions: shellOverview.summary.uncategorizedCount }
    : {};

  /* One way to turn the theme over, now that two places offer it: the switch on the profile page
     and the one in the top bar. Written here rather than twice, so they cannot drift over
     whether the choice is remembered. */
  const toggleTheme = useCallback(() => {
    setTheme((value) => {
      const next = value === "dark" ? "light" : "dark";
      try {
        window.localStorage.setItem(THEME_KEY, next);
      } catch {
        // Private windows can refuse storage; the choice still applies for this visit.
      }
      return next;
    });
  }, []);

  const canOpen = useCallback((page: Page) => pageAllowedIn(page, simpleMode), [simpleMode]);

  const saveEmailSetting = useCallback(
    async (change: { emailMonthly?: boolean; emailBills?: boolean }) => {
      try {
        const settings = await Api.updateSettings(change);
        setBootstrap((current) => (current ? { ...current, settings } : current));
        const on = change.emailMonthly ?? change.emailBills;
        showNotice(
          change.emailMonthly !== undefined
            ? on ? "Monthly summary email on." : "Monthly summary email off."
            : on ? "Bill reminder emails on." : "Bill reminder emails off."
        );
      } catch (err) {
        showNotice(err instanceof Error ? err.message : "Could not save the setting.");
      }
    },
    [showNotice]
  );

  const saveSimpleMode = useCallback(
    async (next: boolean) => {
      try {
        const settings = await Api.updateSettings({ simpleMode: next });
        setBootstrap((current) => (current ? { ...current, settings } : current));
        showNotice(
          next
            ? `Simple mode on. ${SIMPLE_MODE_PAGES.length} sections, everywhere. Turn it off here to get the rest back.`
            : "Simple mode off. Every section is back."
        );
      } catch (err) {
        showNotice(err instanceof Error ? err.message : "Could not save the setting.");
      }
    },
    [showNotice]
  );

  const cardAlertPercent = (() => {
    const parsed = Number(bootstrap?.settings?.card_utilization_alert_percent ?? "30");
    return Number.isFinite(parsed) && parsed >= 1 && parsed <= 100 ? Math.round(parsed) : 30;
  })();
  const activeAccounts = accounts.filter((account) => !account.isArchived);
  /* A microphone that could not hear, or had no account to record against, is not offered. */
  const canSpeak = Boolean(bootstrap?.voiceAvailable) && activeAccounts.length > 0;

  /* What needs attention, worked out from what the shell already holds. The list is the rule's
     output: nothing qualifying means an empty list, and the control says so rather than hiding. */
  const insuranceReminderDays = insuranceReminderDaysFromSettings(bootstrap?.settings);
  const attentionRemindable: RemindableRecord[] = [
    ...insurancePolicies.map((record) => ({ ...record, page: "insurance" as const })),
    ...activeAccounts.map((record) => ({ ...record, page: "accounts" as const })),
    ...loans.filter((record) => !record.isArchived).map((record) => ({ ...record, page: "loans" as const })),
    ...cardEmis.filter((record) => !record.isArchived).map((record) => ({ ...record, page: "cardEmis" as const })),
    ...investments.map((record) => ({ ...record, page: "investments" as const })),
    ...vacations.filter((record) => !record.isArchived).map((record) => ({ ...record, page: "vacations" as const }))
  ];
  const attention = attentionItems({
    accounts: activeAccounts,
    loans: [...loans, ...cardEmis],
    subscriptions,
    policies: insurancePolicies,
    uncategorizedCount: shellOverview?.summary.uncategorizedCount ?? 0,
    cardAlertPercent,
    insuranceReminderDays,
    remindable: attentionRemindable,
    budget: nudges?.budget ?? [],
    lastRecordedOn: nudges?.lastRecordedOn ?? null,
    /* AutoPay is not a section in simple mode, so an offer to track one there has nowhere to go. */
    repeating: simpleMode ? [] : nudges?.repeating ?? [],
    today: todayISO()
  });

  /*
   * The iPhone app's lock-screen reminders.
   *
   * Inside the app there is a native listener called "reminders"; in a browser there is not, and
   * this does nothing. The app books its notifications from whatever arrives, replacing what it
   * had, so signing out sends an empty list and the phone stops reminding about this person's
   * bills. Nothing is sent while the data is still loading: a half-loaded list would cancel
   * reminders for the records not yet in.
   */
  const phoneReminderList =
    signedIn === false
      ? "[]"
      : bootstrap && !loading
        ? JSON.stringify(
            phoneReminders({
              accounts: activeAccounts,
              loans: [...loans, ...cardEmis],
              subscriptions,
              policies: insurancePolicies,
              remindable: attentionRemindable,
              today: todayISO()
            }).map(({ id, what, dueDate, page }) => ({ id, what, dueDate, path: pagePaths[page] }))
          )
        : null;
  useEffect(() => {
    if (phoneReminderList === null) return;
    (window as PhoneAppWindow).webkit?.messageHandlers?.reminders?.postMessage(phoneReminderList);
  }, [phoneReminderList]);

  // A failed boot must not sit behind a film: if the app cannot load, show why at once.
  useEffect(() => {
    if (error) setIntroOpen(false);
  }, [error]);

  const closeIntro = useCallback(() => {
    setIntroOpen(false);
    try {
      // Watched or skipped, it counts as seen: either way this person has had their chance at it.
      window.localStorage.setItem(INTRO_SEEN_KEY, "1");
    } catch {
      // Nothing to remember it with; it will offer itself once more next time.
    }
  }, []);

  const toggleIntroOnLaunch = useCallback(() => {
    setIntroOnLaunch((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(INTRO_ON_LAUNCH_KEY, next ? "1" : "0");
        // Switching it back on means "play it again", not "play it again only if I have not
        // already seen it" -- which would be a switch that visibly does nothing.
        if (next) window.localStorage.removeItem(INTRO_SEEN_KEY);
      } catch {
        // Nothing to remember it with; the preference lasts for this session only.
      }
      return next;
    });
  }, []);

  const selectedAccount = accounts.find((account) => account.id === selectedAccountId);
  const showAccountFilter =
    activePage !== "accounts" &&
    activePage !== "budgets" &&
    activePage !== "goals" &&
    activePage !== "loans" &&
    activePage !== "cardEmis" &&
    activePage !== "investments" &&
    activePage !== "vacations" &&
    activePage !== "subscriptions" &&
    activePage !== "insurance" &&
    activePage !== "categories" &&
    activePage !== "whatsNew" &&
    activePage !== "faq" &&
    activePage !== "profile";

  /* Whether there is an entry on What's new that has not been read here. Kept per browser:
     "have I read this" is a question about this device, not about the account. */
  const [newsSeen, setNewsSeen] = useState<string | null>(() => storedNewsSeen());
  const newsUnread = hasUnreadNews(WHATS_NEW, newsSeen);
  const markNewsRead = useCallback(() => {
    const newest = newestNewsDate(WHATS_NEW);
    if (!newest) return;
    setNewsSeen(newest);
    try {
      window.localStorage.setItem(NEWS_SEEN_KEY, newest);
    } catch {
      // Nothing to do: the mark simply stays on in a browser that keeps nothing.
    }
  }, []);

  useEffect(() => {
    setProfileDraft(profile);
  }, [profile]);

  /* A bookmark, a shared link or the back button can land on a section simple mode hides. Rather
     than a title with no page under it, the app moves to Overview -- which the mode always has --
     and says what happened and how to undo it. Waits for the data: until then nothing is known
     about the mode, and redirecting on a guess would bounce the page people actually asked for. */
  useEffect(() => {
    if (!bootstrap || pageAllowedIn(activePage, simpleMode)) {
      return;
    }
    const name = navItems.find((item) => item.page === activePage)?.label ?? "That section";
    navigate("overview");
    showNotice(`${name} is hidden while simple mode is on. Turn it off in Profile to get it back.`);
  }, [activePage, bootstrap, navigate, showNotice, simpleMode]);

  useEffect(() => {
    if (selectedAccountId && !activeAccounts.some((account) => account.id === selectedAccountId)) {
      setSelectedAccountId("");
    }
  }, [activeAccounts, selectedAccountId]);

  /*
   * The welcome tour. A new sign-up has it waiting (only sign-up sets the flag), and it starts the
   * first time they reach the app proper -- after their first account, with the film and the
   * monthly story out of the way, and a moment after the page has settled so the tour is not the
   * first thing to move. Anyone can ask for it again from the FAQ.
   */
  const [tourOpen, setTourOpen] = useState(false);
  const tourPending = bootstrap?.settings?.tour_pending === "1";
  const inApp = Boolean(bootstrap) && activeAccounts.length > 0;
  useEffect(() => {
    if (!tourPending || !inApp || tourOpen || introOpen || story.open) return;
    const timer = window.setTimeout(() => setTourOpen(true), 700);
    return () => window.clearTimeout(timer);
  }, [tourPending, inApp, tourOpen, introOpen, story.open]);
  const closeTour = useCallback(() => {
    setTourOpen(false);
    if (!tourPending) return;
    // Cleared here at once so it cannot start again before the server answers. If the save
    // fails, the worst is the tour offering itself once more next time.
    setBootstrap((current) =>
      current ? { ...current, settings: { ...current.settings, tour_pending: "0" } } : current
    );
    Api.updateSettings({ tourPending: false })
      .then((settings) => setBootstrap((current) => (current ? { ...current, settings } : current)))
      .catch(() => {});
  }, [tourPending]);
  /*
   * The getting-started checklist on Overview and the one-line hint on a page's first visit. Both
   * are a new sign-up's only, and both are put away by saving a setting -- cleared here at once,
   * so they do not linger while the server answers.
   */
  const checklistOn = bootstrap?.settings?.checklist === "1";
  const hintsSeen = (bootstrap?.settings?.page_hints_seen ?? "").split(",");
  const hintPage =
    bootstrap?.settings?.page_hints === "1" &&
    (PAGE_HINT_PAGES as readonly string[]).includes(activePage) &&
    !hintsSeen.includes(activePage)
      ? (activePage as PageHintPage)
      : null;
  const saveOnboardingSetting = useCallback(
    (local: Record<string, string>, body: { checklistDismissed?: true; pageHintSeen?: string }) => {
      setBootstrap((current) => (current ? { ...current, settings: { ...current.settings, ...local } } : current));
      Api.updateSettings(body)
        .then((settings) => setBootstrap((current) => (current ? { ...current, settings } : current)))
        .catch(() => {});
    },
    []
  );
  const dismissChecklist = useCallback(
    () => saveOnboardingSetting({ checklist: "0" }, { checklistDismissed: true }),
    [saveOnboardingSetting]
  );
  const dismissHint = useCallback(
    (page: PageHintPage) =>
      saveOnboardingSetting(
        { page_hints_seen: [...hintsSeen.filter(Boolean), page].join(",") },
        { pageHintSeen: page }
      ),
    // hintsSeen is derived from the settings, which is what changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [saveOnboardingSetting, bootstrap?.settings?.page_hints_seen]
  );

  const tourNavigate = useCallback(
    (page: Page) => {
      setMoreOpen(false);
      navigate(page);
    },
    [navigate]
  );

  if (resetToken) {
    return <ResetPasswordScreen token={resetToken} onDone={() => window.location.assign("/overview")} />;
  }

  // The film covers the boot, so the data loads behind it and there is nothing to wait for
  // when it ends. A spinner under the overlay would only be a flash on the handoff, so the
  // loading screen stands down while the intro is up.
  if (loading) {
    return (
      <>
        {introOpen && <IntroVideo onClose={closeIntro} />}
        {!introOpen && <FullScreenState icon={<Loader2 className="spin" />} title="Loading Financial Tracker" />}
      </>
    );
  }

  if (signedIn === false) {
    // No film in front of the sign-in. It is a tour of somebody's money, shown to whoever opens
    // the address; it belongs behind the password, not in front of it. The landing page shows
    // the app's own note and a sample household instead, and nobody's real figures.
    return (
      <>
        <Suspense fallback={<div className="landing-boot" />}>
          <Landing
            sessionEnded={sessionEnded}
            onSignedIn={() => {
              setSessionEnded(false);
              setSignedIn(true);
              setLoading(true);
              setRefreshKey((key) => key + 1);
            }}
          />
        </Suspense>
      </>
    );
  }

  if (error) {
    return (
      <>
        {introOpen && <IntroVideo onClose={closeIntro} />}
        <FullScreenState icon={<CircleAlert />} title="Could not load app" detail={error} />
      </>
    );
  }

  if (!bootstrap || activeAccounts.length === 0) {
    return (
      <>
        {introOpen && <IntroVideo onClose={closeIntro} />}
        <SetupPage
        categories={categories}
        onCreated={async () => {
          await refresh();
          navigate("overview");
          showNotice("First account added. Welcome in.");
        }}
        />
      </>
    );
  }

  /**
   * One page, by name.
   *
   * This was thirteen `activePage === x &&` branches. The report prints every page, which
   * means something has to be able to render a page that is not the one being looked at, and
   * a condition on the current page cannot do that. The bodies are unchanged.
   */
  const renderPage = (page: Page) => {
    switch (page) {
      case "overview":
        return (
        <OverviewPage
                      cardAlertPercent={cardAlertPercent}
                      selectedAccountId={selectedAccountId}
                      selectedAccount={selectedAccount}
                      refreshKey={refreshKey}
                      onNavigate={navigate}
                      canOpen={canOpen}
                      milestone={nudges?.milestones.find((item) => item.page === "overview" || canOpen(item.page)) ?? null}
                      onMilestoneSeen={markMilestoneSeen}
                    />
        );
      case "transactions":
        return (
        <TransactionsPage
                      key={filteredVisit}
                      selectedAccountId={selectedAccountId}
                      accounts={activeAccounts}
                      loans={loans.filter((loan) => !loan.isArchived)}
                      cardEmis={cardEmis.filter((emi) => !emi.isArchived)}
                      subscriptions={subscriptions}
                      holdings={investments}
                      vacations={vacations.filter((vacation) => !vacation.isArchived)}
                      lentLoans={lentLoans}
                      categoryTypes={categoryTypes}
                      refresh={refresh}
                      refreshKey={refreshKey}
                      showNotice={showNotice}
                      requestConfirm={requestConfirm}
                      onAccountSelect={setSelectedAccountId}
                      recordNonce={recordNonce}
                      onRecordOpened={() => setRecordNonce(0)}
                      onSpeak={canSpeak ? openVoice : undefined}
                      defaultAccountId={bootstrap?.settings?.default_account_id ?? ""}
                    />
        );
      case "reports":
        return (
        <ReportsPage
                      selectedAccountId={selectedAccountId}
                      categoryTypes={categoryTypes}
                      refreshKey={refreshKey}
                      onNavigate={navigate}
                    />
        );
      case "budgets":
        return (
        <BudgetPlannerPage
                      refreshKey={refreshKey}
                      refresh={refresh}
                      showNotice={showNotice}
                      requestConfirm={requestConfirm}
                    />
        );
      case "accounts":
        return (
        <AccountsPage
                      accounts={accounts}
                      defaultAccountId={bootstrap?.settings?.default_account_id ?? ""}
                      cardAlertPercent={cardAlertPercent}
                      refresh={refresh}
                      showNotice={showNotice}
                      requestConfirm={requestConfirm}
                    />
        );
      case "loans":
        return (
        <LoansPage
                      loans={loans}
                      lentLoans={lentLoans}
                      bankAccounts={activeAccounts.filter((account) => account.type === "bank")}
                      categoryTypes={categoryTypes}
                      refresh={refresh}
                      showNotice={showNotice}
                      requestConfirm={requestConfirm}
                    />
        );
      case "investments":
        return (
        <InvestmentsPage
                      investments={investments}
                      goldPrices={goldPrices}
                      categoryTypes={categoryTypes}
                      accounts={activeAccounts}
                      grouping={holdingGrouping}
                      refresh={refresh}
                      showNotice={showNotice}
                      requestConfirm={requestConfirm}
                    />
        );
      case "cardEmis":
        return (
          <LoansPage
            loans={cardEmis}
            categoryTypes={categoryTypes}
            cards={activeAccounts.filter((account) => account.type === "credit_card")}
            refresh={refresh}
            showNotice={showNotice}
            requestConfirm={requestConfirm}
          />
        );
      case "goals":
        return (
          <GoalsPage
            accounts={activeAccounts}
            investments={investments}
            refreshKey={refreshKey}
            refresh={refresh}
            showNotice={showNotice}
            requestConfirm={requestConfirm}
          />
        );
      case "vacations":
        return (
        <VacationsPage
                      vacations={vacations}
                      refresh={refresh}
                      showNotice={showNotice}
                      requestConfirm={requestConfirm}
                    />
        );
      case "subscriptions":
        return (
        <SubscriptionsPage
                      subscriptions={subscriptions}
                      accounts={activeAccounts}
                      repeating={nudges?.repeating ?? []}
                      onDismissRepeating={dismissRepeating}
                      refresh={refresh}
                      showNotice={showNotice}
                      requestConfirm={requestConfirm}
                    />
        );
      case "insurance":
        return (
        <InsurancePage
                      policies={insurancePolicies}
                      accounts={activeAccounts}
                      reminderDays={insuranceReminderDays}
                      refresh={refresh}
                      showNotice={showNotice}
                      requestConfirm={requestConfirm}
                    />
        );
      case "categories":
        return (
        <CategoriesPage
                      categoryTypes={categoryTypes}
                      refresh={refresh}
                      showNotice={showNotice}
                      requestConfirm={requestConfirm}
                    />
        );
      case "whatsNew":
        return (
        <WhatsNewPage entries={WHATS_NEW} onRead={markNewsRead} />
        );
      case "faq":
        return (
        <FaqPage
          onTour={() => {
            setMoreOpen(false);
            setTourOpen(true);
          }}
        />
        );
      case "profile":
        return (
        <ProfilePage
                      onSignOut={() => {
                        void Api.signOut()
                          .catch(() => undefined)
                          .finally(() => {
                            setSignedIn(false);
                            setBootstrap(null);
                          });
                      }}
                      onAccountDeleted={() => {
                        setSignedIn(false);
                        setBootstrap(null);
                        window.history.replaceState(null, "", "/");
                      }}
                      onPlayIntro={() => setIntroOpen(true)}
                      introOnLaunch={introOnLaunch}
                      onToggleIntroOnLaunch={toggleIntroOnLaunch}
                      profile={profileDraft}
                      savedProfile={bootstrap.profile}
                      settings={bootstrap.settings}
                      backupStatus={backupStatus}
                      isOwner={isOwner}
                      theme={theme}
                      saving={profileSaving}
                      cardAlertPercent={cardAlertPercent}
                      insuranceReminderDays={insuranceReminderDays}
                      onProfileChange={setProfileDraft}
                      onSaveProfile={saveProfile}
                      onSaveCardAlert={saveCardAlert}
                      onSaveInsuranceReminder={saveInsuranceReminder}
                      holdingGrouping={holdingGrouping}
                      simpleMode={simpleMode}
                      onSaveHoldingGrouping={saveHoldingGrouping}
                      onSaveSimpleMode={saveSimpleMode}
                      onSaveEmailSetting={saveEmailSetting}
                      reportMonth={reportMonth}
                      onReportMonthChange={setReportMonth}
                      reportAppendix={reportAppendix}
                      onReportAppendixChange={setReportAppendix}
                      onDownloadReport={downloadReport}
                      preparingReport={preparingReport}
                      onThemeToggle={toggleTheme}
                    />
        );
      default:
        return null;
    }
  };

  return (
    /* Simple mode reaches the stylesheet, not just the navigation: how much a page says is as
       much a part of it as which pages exist. The flag itself is set on the root element in a
       layout effect above, because the type scale hangs off it. Read only at phone width; a
       laptop in simple mode is unchanged. */
    <BrandChoicesProvider accounts={accounts} subscriptions={subscriptions}>
    <div className="app-shell">
      {/* The first thing a keyboard reaches: past the navigation, straight to the page. */}
      <a
        className="skip-link"
        href="#main-content"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("main-content")?.focus();
        }}
      >
        Skip to content
      </a>
      {introOpen && <IntroVideo onClose={closeIntro} />}
      {story.open && story.month && <MonthlyStory month={story.month} onClose={story.close} />}
      {tourOpen && <WelcomeTour onNavigate={tourNavigate} onClose={closeTour} />}
      <aside className="sidebar">
        <div className="brand">
          <StoryMark story={story} />
          <div>
            <strong>Financial Tracker</strong>
            {/* The month this is all about, so the figure below the list has a period attached
                to it rather than floating free. */}
            <small>{formatMonth(shellOverview?.month ?? todayISO().slice(0, 7))}</small>
          </div>
        </div>

        <SidebarNav
          items={navigationModel.items}
          activePage={activePage}
          newsUnread={newsUnread}
          badges={sidebarBadges}
          person={{ name: profileDraft.name, email: profileDraft.email }}
          onNavigate={navigate}
        />
      </aside>

      <main className="main-shell" id="main-content" tabIndex={-1}>
        <header className="topbar" ref={measureTopbar}>
          {/* Phones only: the sidebar and its mark are hidden there, so the story needs a door. */}
          <StoryMark story={story} className="topbar-mark" />
          <div className="topbar-title" id={PAGE_TITLE_SLOT}>
            {activePage === "overview" ? (
              <MonthTitle month={shellOverview?.month ?? todayISO().slice(0, 7)} />
            ) : (
              !PAGES_WITH_OWN_HEADER.includes(activePage) && (
                <h1>{navItems.find((item) => item.page === activePage)?.label}</h1>
              )
            )}
          </div>
          <div className="topbar-actions">
            {showAccountFilter && (
            <label className="control-field account-filter">
              <span className="control-label">Filter account/card</span>
              <select value={selectedAccountId} onChange={(event) => setSelectedAccountId(event.target.value)}>
                <option value="">All accounts and cards</option>
                {activeAccounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name} · {accountTypeLabel(account.type)}
                  </option>
                ))}
              </select>
              <ChevronDown size={16} />
            </label>
            )}

            {/* No search here. Searching is the ledger's own job, and only the ledger can
                answer it, so the field lives on that page beside the filters it works with.
                A copy of it in the shell was a second way in to the same box -- and on every
                other page it was a field that could not search what was in front of you. */}
            {/* The rest of the sections, on a phone. This used to be the bar's fifth button,
                and the bar's fifth button is now Record -- the thing you press daily, not the
                one you press when you go looking for Vacations. In simple mode there is no
                "rest", so nothing renders. Hidden above phone width by the stylesheet: a
                laptop has the sidebar. */}
            {navigationModel.more.length > 1 && (
              <button
                type="button"
                className="icon-button topbar-more"
                data-tour="more"
                aria-expanded={moreOpen}
                aria-controls="mobile-more-sheet"
                aria-label={moreOpen ? "Close the list of other sections" : "Other sections"}
                onClick={() => setMoreOpen((open) => !open)}
              >
                <LayoutGrid size={17} />
              </button>
            )}

            <AttentionMenu items={attention} onGo={navigate} onRecord={requestRecord} />

            <TopbarCalculator />

            <button
              type="button"
              className="icon-button topbar-theme"
              aria-label={theme === "dark" ? "Switch to the light theme" : "Switch to the dark theme"}
              onClick={toggleTheme}
            >
              {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
            </button>

            <button
              type="button"
              className="topbar-person"
              data-tour="profile"
              aria-label={`${profileDraft.name || profileDraft.email || "Your profile"} — open your profile`}
              onClick={() => navigate("profile")}
            >
              <span aria-hidden="true">
                {profileDraft.name || profileDraft.email ? initialsOf(profileDraft.name, profileDraft.email) : <UserCircle size={18} />}
              </span>
            </button>
          </div>
          <div className="topbar-page-actions" id={PAGE_ACTIONS_SLOT} />
        </header>

        <section className="content-area" ref={contentArrives}>
          {activePage === "overview" && checklistOn && (
            <GettingStarted refreshKey={refreshKey} onGo={navigate} onRecord={requestRecord} onDismiss={dismissChecklist} />
          )}
          {hintPage && <PageHint page={hintPage} onDismiss={() => dismissHint(hintPage)} />}
          {renderPage(activePage)}
        </section>
      </main>

      {statement && <MonthlyReportPrint statement={statement} onDone={closeReport} />}

      {voiceOpen && canSpeak && (
        <VoiceTransaction
          accounts={activeAccounts}
          defaultAccountId={bootstrap?.settings?.default_account_id ?? ""}
          loans={loans.filter((loan) => !loan.isArchived)}
          cardEmis={cardEmis.filter((emi) => !emi.isArchived)}
          subscriptions={subscriptions}
          holdings={investments}
          vacations={vacations.filter((vacation) => !vacation.isArchived)}
          lentLoans={lentLoans}
          categoryTypes={categoryTypes}
          refresh={refresh}
          showNotice={showNotice}
          onClose={() => setVoiceOpen(false)}
          onByHand={() => {
            setVoiceOpen(false);
            requestRecord();
          }}
        />
      )}

      {moreOpen && navigationModel.more.length > 1 && (
        <MoreSheet
          pages={navigationModel.more}
          activePage={activePage}
          onNavigate={navigate}
          onClose={() => setMoreOpen(false)}
        />
      )}

      <MobileNav
        primary={navigationModel.primary}
        activePage={activePage}
        moreOpen={moreOpen}
        onRecord={requestRecord}
        onSpeak={canSpeak ? openVoice : undefined}
        onNavigate={(page) => {
          setMoreOpen(false);
          navigate(page);
        }}
      />

      {notice && (
        <div className="toast" role="status" aria-live="polite" ref={leaveOnUnmount}>
          <span>{notice.message}</span>
          {notice.action && (
            <button
              type="button"
              className="toast-action"
              onClick={() => {
                const action = notice.action;
                dismissNotice();
                action?.onClick();
              }}
            >
              {notice.action.label}
            </button>
          )}
        </div>
      )}
      {confirmRequest && (
        <ConfirmModal
          request={confirmRequest}
          onCancel={() => setConfirmRequest(null)}
          onDone={() => setConfirmRequest(null)}
        />
      )}
    </div>
    </BrandChoicesProvider>
  );
}

function SetupPage({
  categories,
  onCreated
}: {
  categories: Category[];
  onCreated: () => Promise<void>;
}) {
  return (
    <div className="setup-screen">
      <div className="setup-copy">
        <div className="brand setup-brand">
          <RupeeMark />
          <div>
            <strong>Financial Tracker</strong>
          </div>
        </div>
        <h1>Start with your first account.</h1>
        <p>
          Add one bank account, credit card, or food card. Balances will then come from the starting value plus
          transactions you enter.
        </p>
        <details className="category-cloud-disclosure">
          <summary>See the {categories.length} starter categories</summary>
          <div className="category-cloud">
            {categories.map((category) => (
              <CategoryBadge key={category.id} category={category} />
            ))}
          </div>
        </details>
      </div>
      <div className="panel setup-panel">
        <h2>Add account</h2>
        <AccountForm onCreated={onCreated} />
      </div>
    </div>
  );
}

function OverviewPage({
  selectedAccountId,
  selectedAccount,
  refreshKey,
  cardAlertPercent,
  onNavigate,
  canOpen,
  milestone,
  onMilestoneSeen
}: {
  selectedAccountId: string;
  selectedAccount?: Account;
  refreshKey: number;
  /** The one piece of good news not yet seen, or null. */
  milestone: Milestone | null;
  onMilestoneSeen: (key: string) => void;
  /** Where the owner asked to be warned about a card, drawn on each card's bar. */
  cardAlertPercent: number;
  onNavigate: Navigate;
  /* Whether a section can be opened at all. A page the mode keeps must not offer a door into one
     it hides: pressing it would bounce the reader straight back with an apology. */
  canOpen: (page: Page) => boolean;
}) {
  const phone = usePhoneWidth();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [budgetPlan, setBudgetPlan] = useState<BudgetPlan | null>(null);
  const [wealth, setWealth] = useState<WealthSummary | null>(null);
  const [wealthError, setWealthError] = useState("");
  const [budgetPlanError, setBudgetPlanError] = useState("");
  /* Bumped by Retry, so one panel can try again without reloading the page or disturbing the
     other two requests. */
  const [wealthRetry, setWealthRetry] = useState(0);
  const [planRetry, setPlanRetry] = useState(0);
  const goalsOpen = canOpen("goals");
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  useEffect(() => {
    if (!goalsOpen) return;
    let cancelled = false;
    Api.goals()
      .then((next) => {
        if (!cancelled) setGoals(next);
      })
      /* The glance is extra: without it the page is the page it was. */
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [goalsOpen, refreshKey]);

  useEffect(() => {
    setLoading(true);
    setLoadError("");
    Api.overview(selectedAccountId || undefined)
      .then(setOverview)
      .catch((err) => {
        setOverview(null);
        setLoadError(err instanceof Error ? err.message : "Could not load the overview.");
      })
      .finally(() => setLoading(false));
  }, [selectedAccountId, refreshKey]);

  /*
   * Three states, not two.
   *
   * These both discarded the error and set the data to null, which the render then read as
   * "nothing yet". A failed request became indistinguishable from a pending one, so Cashflow
   * and Net worth said "...is loading." for as long as the page stayed open -- and worse, the
   * two panels with a data-shaped empty state told a household with five accounts and eight
   * budget lines to go and add some. A panel that is wrong about WHY it is empty invites the
   * reader to repair data that was never broken, and this is an application whose whole claim
   * is that the figure on screen can be trusted.
   */
  useEffect(() => {
    let active = true;
    setBudgetPlanError("");
    Api.budgetPlan()
      .then((plan) => {
        if (active) setBudgetPlan(plan);
      })
      .catch((err) => {
        if (!active) return;
        setBudgetPlan(null);
        setBudgetPlanError(err instanceof Error ? err.message : "Could not load the budget plan.");
      });
    return () => {
      active = false;
    };
  }, [refreshKey, planRetry]);

  useEffect(() => {
    let active = true;
    setWealthError("");
    Api.wealth(selectedAccountId || undefined)
      .then((next) => {
        if (active) setWealth(next);
      })
      .catch((err) => {
        if (!active) return;
        setWealth(null);
        setWealthError(err instanceof Error ? err.message : "Could not load your wealth figures.");
      });
    return () => {
      active = false;
    };
  }, [refreshKey, wealthRetry, selectedAccountId]);

  if (loading) {
    return <PanelLoader label="Loading overview" />;
  }

  if (loadError || !overview) {
    return <EmptyState text={loadError || "Could not load the overview."} />;
  }

  /* Each kind of account says what can be spent from it: a credit card its limit left, a food
     card its own balance, which is never part of the cash. */
  const lead =
    selectedAccount?.type === "credit_card"
      ? { label: "Available card limit", paise: selectedAccount.availableLimitPaise ?? 0 }
      : selectedAccount?.type === "food_card"
        ? { label: "Food card balance", paise: overview.summary.foodCardCashPaise }
        : { label: "Available cash", paise: overview.summary.availableCashPaise };

  // Drill from a spending figure into the transactions that make it up, for this month.
  function showMonthTransactions(subcategoryId: string | undefined) {
    if (!overview || !subcategoryId) return;
    const line = overview.categoryReport.find((category) => category.subcategoryId === subcategoryId);
    onNavigate("transactions", {
      typeId: line?.typeId,
      subcategoryId,
      from: `${overview.month}-01`,
      to: monthEndForInput(overview.month)
    });
  }

  /*
   * The ring divides every slice by `spendingPaise`, which the server sums with each category
   * floored at zero -- so a category left negative by refunds has to be floored here too, or the
   * slices would come to less than the whole and the track would show through behind them.
   */
  const spendingSegments = consolidateDonutSegments(
    overview.categoryReport
      .filter((category) => category.amountPaise > 0)
      .map((category) => ({
        id: category.subcategoryId ?? category.name,
        name: category.name,
        color: category.color,
        amountPaise: category.amountPaise
      }))
  );
  const allocationTotal = wealth ? wealth.allocation.reduce((sum, segment) => sum + segment.valuePaise, 0) : 0;
  const cardAccounts = overview.accounts.filter((account) => account.type === "credit_card" && !account.isArchived);
  /* The card closest to its own limit, which is the fact someone about to pay actually needs --
     and which lived only in the attention popover and behind a chart toggle. */
  const worstCard = overview.accounts
    .filter((account) => account.type === "credit_card" && (account.creditLimitPaise ?? 0) > 0)
    .map((account) => ({ ...account, used: (account.outstandingPaise / (account.creditLimitPaise ?? 1)) * 100 }))
    .sort((a, b) => b.used - a.used)[0];
  const worstCardUtilisation = worstCard ? Math.round(worstCard.used) : null;
  const monthEnd = monthEndForInput(overview.month);
  const monthDays = {
    days: Number(monthEnd.slice(8, 10)),
    today: Number((todayISO().startsWith(overview.month) ? todayISO() : monthEnd).slice(8, 10))
  };
  /* Shown on the panels a filter cannot narrow, and only while one is set. */
  const filterNote = selectedAccount ? "All accounts" : undefined;
  return (
    <div className="page-grid overview-page">
      {overview.summary.uncategorizedCount > 0 && (
        <div className="attention-banner" role="status">
          <CircleAlert size={18} />
          <span>
            <strong>
              {overview.summary.uncategorizedCount} transaction{overview.summary.uncategorizedCount === 1 ? "" : "s"}
            </strong>{" "}
            {overview.summary.uncategorizedCount === 1 ? "needs" : "need"} a category, so reports and budgets can
            count {overview.summary.uncategorizedCount === 1 ? "it" : "them"} properly.
          </span>
          <button type="button" onClick={() => onNavigate("transactions", { status: "uncategorized" })}>
            Review
          </button>
        </div>
      )}

      {milestone && (
        <MilestoneCard
          milestone={milestone}
          onSee={milestone.page !== "overview" && canOpen(milestone.page) ? () => onNavigate(milestone.page) : undefined}
          onSeen={() => onMilestoneSeen(milestone.key)}
        />
      )}

      {/* The one raised surface on the page: what you can spend, then how the month is moving. */}
      <section className="overview-lead" aria-label="Headline figures">
        <MonthSeal days={monthDays.days} today={monthDays.today} />
        <div className="summary-grid overview-summary">
          <SummaryCard
            label={lead.label}
            value={formatINRWhole(lead.paise)}
            countPaise={lead.paise}
            icon={<WalletCards />}
            /* An overdrawn account states itself as flatly as a healthy one otherwise -- and a
               negative "Available cash" is either a real overdraft or an opening balance that
               needs correcting. Either way it is not a neutral fact. */
            tone={lead.paise < 0 ? "warning" : "neutral"}
            /* The food-card note is gone at the owner's request. It read "plus Rs2,200 on food
               cards, which only buy food" and was there so the figure above it did not overstate
               what can actually be spent. That money is still on Accounts, under the food card
               itself; what this tile answers now is one question with one number. */
            note={
              <small className="lead-days">
                {monthDays.today} of {monthDays.days} days gone
              </small>
            }
          />
          <SummaryCard
            label="Credit card outstanding"
            value={formatINRWhole(overview.summary.creditOutstandingPaise)}
            countPaise={overview.summary.creditOutstandingPaise}
            icon={<CreditCard />}
            /* Hardcoded to "warning", this tile warned at ₹100 and at ₹100,000 alike -- a
               signal that is always on carries nothing. It follows the worst card's share of
               its own limit now, which is the thing actually worth warning about. */
            tone={worstCardUtilisation !== null && worstCardUtilisation >= 80 ? "warning" : "neutral"}
            /* The utilisation note is gone at the owner's request. It read "AXIS NEO is at 93% of
               its limit" and said again, in a tile about what is owed, what the Cards panel a
               little further down this same page already says per card, with the limit and a bar.
               The amber tone stays: it is still driven by the worst card's share of its limit, so
               the tile still marks itself as worth a look and the detail is one glance below. */
          />
          {/* What the cards were actually used for this month, which the outstanding beside it
              cannot say: that figure carries EMIs and whatever was left unpaid from before. */}
          <SummaryCard
            label="Credit card spends"
            value={formatINRWhole(overview.summary.cardSpendingPaise)}
            countPaise={overview.summary.cardSpendingPaise}
            icon={<CreditCard />}
          />
          <SummaryCard
            label="Outflow"
            value={formatINRWhole(overview.summary.totalOutflowPaise)}
            countPaise={overview.summary.totalOutflowPaise}
            icon={<BarChart3 />}
            note={
              <ChangeVsLastMonth
                current={overview.summary.totalOutflowPaise}
                previous={overview.comparison.outflowPaise}
                comparison={overview.comparison}
                higherIsGood={false}
              />
            }
          />
          <SummaryCard
            label="Inflow"
            value={formatINRWhole(overview.summary.totalInflowPaise)}
            countPaise={overview.summary.totalInflowPaise}
            icon={<TrendingUp />}
            note={
              <ChangeVsLastMonth
                current={overview.summary.totalInflowPaise}
                previous={overview.comparison.inflowPaise}
                comparison={overview.comparison}
                higherIsGood
              />
            }
          />
        </div>
      </section>

      <OverviewBand title="This month">
        <div className="two-column overview-band-pair">
          {/*
            * The pie is on screen on a phone, not folded behind a button.
            *
            * It used to fold, for a reason that was real: open at its laptop size it was 743px
            * of a 2439px Overview, three screens of scrolling before the card balances you check
            * at a till. The owner's answer to that was not "give me the fold" but "show me the
            * chart" -- they asked for the expenses as a pie with each share and amount, as the
            * laptop has always shown it, and not to be sent to Reports to find it.
            *
            * So the fold goes and the reason behind it is answered instead: at phone widths the
            * chart and its legend are drawn compact (see theme.css), which costs a few hundred
            * pixels rather than a third of the page. "Open reports" leaves the header here too --
            * it existed to send you somewhere else for this answer, and the answer is now here.
            * The laptop keeps both the chart and the shortcut; nothing about it changes.
            */}
          <Panel
            title="Spending mix"
            action={phone ? undefined : <button onClick={() => onNavigate("reports")}>Open reports</button>}
          >
            {spendingSegments.length === 0 || overview.summary.spendingPaise <= 0 ? (
              <EmptyState text="No category spending yet this month." />
            ) : (
              <DonutChart
                segments={spendingSegments}
                totalPaise={overview.summary.spendingPaise}
                ariaLabel="Spending by category"
                centerLabel="Spent"
                centerValue={formatINRWhole(overview.summary.spendingPaise)}
                centerCountPaise={overview.summary.spendingPaise}
                className="overview-donut-chart"
                onSegmentClick={(segment) => showMonthTransactions(segment.id)}
              />
            )}
          </Panel>
{canOpen("budgets") && (
                    <Panel
                      title="Budget guardrails"
                      scopeNote={filterNote}
                      action={<button onClick={() => onNavigate("budgets")}>Plan</button>}
                    >
            <BudgetGuardrails
              plan={budgetPlan}
              loadError={budgetPlanError}
              onRetry={() => setPlanRetry((n) => n + 1)}
              uncategorizedCount={overview.summary.uncategorizedCount}
              onReviewUncategorized={() => onNavigate("transactions", { status: "uncategorized" })}
            />
          </Panel>
          )}
        </div>
        {/* Folded on a phone: the two figures it leads with, money in and money out for the
            month, are already two of the five cards at the top of this page. Open, it repeated
            them 1,500px further down. */}
        <Panel title="Cashflow" foldOnPhone>
          {wealth ? (
            <CashflowPanel
              wealth={wealth}
              investedPaise={overview.summary.investedPaise}
              overdrawn={Boolean(selectedAccount) && overview.summary.availableCashPaise <= 0}
              runwayApplies={!selectedAccount || selectedAccount.type === "bank"}
            />
          ) : wealthError ? (
            <PanelError title="Couldn't load your cashflow" reason={wealthError} onRetry={() => setWealthRetry((n) => n + 1)} />
          ) : (
            <PanelLoader label="Loading cashflow" />
          )}
        </Panel>
      </OverviewBand>

      {/* The Overview is the month's shape, not its ledger. Activity & upcoming went first, then
          Recent activity with it: five transactions were a sample of a page that is one click
          away in the navigation. */}

      <OverviewBand title="Wealth" deskWork>
        <div className="two-column overview-band-pair">
          <Panel title="Net worth" scopeNote={filterNote}>
            {wealth ? (
              <NetWorthPanel wealth={wealth} />
            ) : wealthError ? (
              <PanelError title="Couldn't load your net worth" reason={wealthError} onRetry={() => setWealthRetry((n) => n + 1)} />
            ) : (
              <PanelLoader label="Loading net worth" />
            )}
          </Panel>
          <Panel title="Asset allocation" scopeNote={filterNote}>
            {wealth && wealth.allocation.length > 0 ? (
              <DonutChart
                segments={wealth.allocation.map((segment) => ({
                  id: segment.key,
                  name: segment.label,
                  color: segment.color,
                  amountPaise: segment.valuePaise
                }))}
                totalPaise={allocationTotal}
                ariaLabel="Asset allocation"
                centerLabel="Assets"
                centerValue={formatINRWhole(allocationTotal)}
                centerCountPaise={allocationTotal}
                className="overview-donut-chart"
              />
            ) : wealthError ? (
              /* Never the empty state below when the request failed: it tells a household with
                 five accounts that they have none. */
              <PanelError title="Couldn't load your allocation" reason={wealthError} onRetry={() => setWealthRetry((n) => n + 1)} />
            ) : !wealth ? (
              <PanelLoader label="Loading asset allocation" />
            ) : (
              <EmptyState text="Add accounts or investments to see your allocation." />
            )}
          </Panel>
        </div>
      </OverviewBand>
      {goalsOpen && goals.length > 0 && (
        <OverviewBand title="Goals" detail={`${goals.filter((goal) => goal.reached).length} of ${goals.length} reached`}>
          <GoalsGlance goals={goals} onOpen={() => onNavigate("goals")} />
        </OverviewBand>
      )}
      {/*
        * A band of its own, because what a card is owing right now is a daily question and the
        * two panels above are a monthly one. Separating them is what lets the phone put this
        * first; on a wide screen it sits exactly where it did, immediately after Wealth.
        */}
      <OverviewBand title="Cards" detail="Right now">
        {cardAccounts.length === 0 ? (
          <EmptyState text={selectedAccount ? "No credit card in this filter" : "No credit cards yet"} />
        ) : (
          <div className="wallet">
            {cardAccounts.map((account, place) => (
              <button type="button" className="pay-account" key={account.id} onClick={() => onNavigate("accounts")}>
                <PayCard account={account} face={place} />
                <CardUsage account={account} alertPercent={cardAlertPercent} />
              </button>
            ))}
          </div>
        )}
      </OverviewBand>
    </div>
  );
}

/**
 * Good news, once: a loan past halfway, net worth past a round figure, every budget held, a goal
 * reached. One at a time and quiet -- a card that shouts every visit stops being read -- and put
 * away for good, on every device, by the person saying they have seen it.
 */
function MilestoneCard({ milestone, onSee, onSeen }: { milestone: Milestone; onSee?: () => void; onSeen: () => void }) {
  return (
    <section className="milestone-card" aria-label="Good news">
      <span className="milestone-mark" aria-hidden="true">
        <Flag size={16} />
      </span>
      <div className="milestone-text">
        <strong>{milestone.title}</strong>
        <span>{milestone.detail}</span>
      </div>
      <div className="milestone-actions">
        {onSee && (
          <button type="button" className="secondary-action" onClick={onSee}>
            See it
          </button>
        )}
        <button type="button" className="primary-action" onClick={onSeen}>
          Nice
        </button>
      </div>
    </section>
  );
}

/** Overview's look at the goals: the first three, which arrive by priority with reached ones last. */
function GoalsGlance({ goals, onOpen }: { goals: SavingsGoal[]; onOpen: () => void }) {
  const shown = goals.slice(0, 3);
  return (
    <div className="goals-glance">
      {shown.map((goal) => (
        <button type="button" key={goal.id} className="goals-glance-row" onClick={onOpen}>
          <span className="goals-glance-head">
            <strong>
              {goal.priority !== null && `${goal.priority}. `}
              {goal.name}
            </strong>
            <span>
              {formatINRWhole(goal.progressPaise)} of {formatINRWhole(goal.targetPaise)}
            </span>
          </span>
          <GoalProgress goal={goal} />
          <small className={goal.overdue ? "overdue" : undefined}>{goalPaceLabel(goal)}</small>
        </button>
      ))}
      {goals.length > shown.length && (
        <button type="button" className="link-button goals-glance-more" onClick={onOpen}>
          All {goals.length} goals
        </button>
      )}
    </div>
  );
}

/** A labelled band of the Overview: a quiet heading over the panels that answer one question. */
/**
 * Whether this is a hand-held screen, as the stylesheets define one.
 *
 * Read once and then watched, because a band that decides how to render itself has to re-decide
 * when the window changes, and a tablet turned on its side is the ordinary case rather than the
 * exotic one.
 */
function usePhoneWidth(query = "(max-width: 1120px)"): boolean {
  const [isPhone, setIsPhone] = useState(
    () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(query).matches
  );
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(query);
    const update = () => setIsPhone(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
    /* The query is a dependency now that it is an argument. Left at `[]`, a caller passing a
       different breakpoint would be watched at whichever one happened to mount first. */
  }, [query]);
  return isPhone;
}

/** The most of the screen the frozen top bar may take: about a seventh of a phone. */
const FROZEN_TOPBAR_MAX = 120;

/**
 * Tells the stylesheet how much of the top bar stays when the page scrolls.
 *
 * On a laptop it is one row and all of it stays. On a phone it wraps to as many as four, so the
 * first rows scroll away and only the last ones that fit stay: the page's own buttons and the
 * account filter, which are what somebody halfway down a list would go back up for. What sticks or
 * scrolls into view below the bar has to clear it, so the height left is published too.
 */
function measureTopbar(node: HTMLElement | null) {
  if (!node) return;
  const observer = new ResizeObserver(() => {
    const top = node.getBoundingClientRect().top + parseFloat(getComputedStyle(node).paddingTop);
    const rows = [...node.querySelectorAll(".topbar-title, .topbar-person, .topbar-page-actions > *, .account-filter")]
      .map((item) => item.getBoundingClientRect())
      .filter((box) => box.height > 0)
      .map((box) => Math.max(0, Math.round(box.top - top)))
      .sort((a, b) => a - b);
    const hidden = rows.find((row) => node.offsetHeight - row <= FROZEN_TOPBAR_MAX) ?? rows.at(-1) ?? 0;
    document.documentElement.style.setProperty("--topbar-top", `${-hidden}px`);
    document.documentElement.style.setProperty("--topbar-h", `${node.offsetHeight - hidden}px`);
  });
  for (const part of [node, ...node.children]) observer.observe(part);
  return () => observer.disconnect();
}

function OverviewBand({
  title,
  detail,
  children,
  deskWork = false
}: {
  title: string;
  detail?: string;
  children: React.ReactNode;
  /**
   * Content this product calls a sit-down job rather than a daily one.
   *
   * On a phone such a band folds shut. Net worth and asset allocation rendered in full at 375px
   * pushed the card facts -- a ten-second question asked at a till -- past four screens of
   * scrolling, which is the phone layout being the desktop layout stacked. Desktop is unchanged:
   * there is room for both there, and no reason to hide anything.
   */
  deskWork?: boolean;
}) {
  const headingId = `overview-band-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const folds = deskWork && usePhoneWidth();

  if (folds) {
    return (
      <section className="overview-band is-folded" aria-labelledby={headingId}>
        <details className="overview-band-fold">
          <summary>
            <h2 id={headingId}>{title}</h2>
            {detail && <span>{detail}</span>}
          </summary>
          <div className="overview-band-body">{children}</div>
        </details>
      </section>
    );
  }

  return (
    <section className="overview-band" aria-labelledby={headingId}>
      <header className="overview-band-head">
        <h2 id={headingId}>{title}</h2>
        {detail && <span>{detail}</span>}
      </header>
      <div className="overview-band-body">{children}</div>
    </section>
  );
}

function NetWorthPanel({ wealth }: { wealth: WealthSummary }) {
  const { netWorth, history } = wealth;
  const points = history.map((row) => ({ label: formatMonth(row.month).slice(0, 3), amountPaise: row.netWorthPaise }));
  return (
    <div className="net-worth-panel">
      <div className="net-worth-headline">
        <span>Total net worth</span>
        <strong className={netWorth.netWorthPaise >= 0 ? "amount-in" : "amount-out"}>
          {formatINRWhole(netWorth.netWorthPaise)}
        </strong>
      </div>
      <div className="net-worth-breakdown">
        <div>
          <span>Liquid cash</span>
          <strong>{formatINRWhole(netWorth.liquidPaise)}</strong>
        </div>
        {netWorth.restrictedPaise > 0 && (
          <div>
            {/* Counted in the total above -- it is the household's money -- but kept out of
                "liquid", which is what an emergency can actually be paid from. */}
            <span>On food cards</span>
            <strong>{formatINRWhole(netWorth.restrictedPaise)}</strong>
          </div>
        )}
        <div>
          <span>Investments</span>
          <strong>{formatINRWhole(netWorth.investmentsPaise)}</strong>
        </div>
        <div>
          <span>Liabilities</span>
          <strong className={netWorth.liabilitiesPaise > 0 ? "amount-out" : undefined}>
            {/* A sign only on something owed: "-₹0" says there is a debt of nothing. */}
            {netWorth.liabilitiesPaise > 0 ? "-" : ""}
            {formatINRWhole(netWorth.liabilitiesPaise)}
          </strong>
        </div>
      </div>
      {points.length >= 2 ? (
        <TrendChart points={points} />
      ) : (
        <p className="helper-text net-worth-hint">
          A month-by-month net-worth chart builds here as you keep using the app.
        </p>
      )}
    </div>
  );
}

function CashflowPanel({
  wealth,
  investedPaise,
  overdrawn = false,
  runwayApplies = true
}: {
  wealth: WealthSummary;
  investedPaise: number;
  /** Filtered to an account with no spendable balance, so there is no runway rather than no data. */
  overdrawn?: boolean;
  /** False when the filter is a credit or food card: a runway measures cash, and a card holds none. */
  runwayApplies?: boolean;
}) {
  const { cashflow, runwayMonths } = wealth;
  return (
    <div className="cashflow-panel">
      <div className="cashflow-metrics">
        <div>
          <span>Inflow</span>
          <strong className="amount-in">{formatINR(cashflow.incomePaise)}</strong>
        </div>
        <div>
          <span>Outflow</span>
          <strong className="amount-out">{formatINR(cashflow.expensePaise)}</strong>
        </div>
        <div>
          <span>Saved</span>
          <strong className={cashflow.savedPaise >= 0 ? "amount-in" : "amount-out"}>
            {signedImpact(cashflow.savedPaise)}
          </strong>
        </div>
        <div>
          <span>Savings rate</span>
          <strong
            className={
              cashflow.savingsRatePercent === null
                ? ""
                : cashflow.savingsRatePercent >= 0
                  ? "amount-in"
                  : "amount-out"
            }
          >
            {cashflow.savingsRatePercent === null ? "Not enough data yet" : `${cashflow.savingsRatePercent}%`}
          </strong>
        </div>
      </div>
      {investedPaise > 0 && (
        <p className="cashflow-invested">
          Outflow includes <strong>{formatINR(investedPaise)}</strong> you invested. That money is still yours,
          just not as cash.
        </p>
      )}
      {/* A credit card has no cash to run down, so the row is absent rather than explaining
          itself. A question that does not apply is better unasked than answered "none". */}
      {runwayApplies && (
      <div className="cashflow-runway">
        <span>Emergency-fund runway</span>
        {/* Withheld for two different reasons, which should not read as one. Filtered to an
            account with nothing spendable in it there is no runway to state, and saying "not
            enough data" there blames the records for what is really the balance. */}
        {/* Past a decade the figure stops being a forecast and starts being arithmetic: an
            account with cash and almost no spending through it reported 5541.4 months, which is
            462 years and tells the reader nothing except that the divisor was small. A ceiling
            says the true thing -- there is far more than enough -- without the false precision. */}
        <strong>
          {runwayMonths === null
            ? overdrawn
              ? "Nothing to draw on in this account"
              : "Not enough data yet"
            : runwayMonths > 120
              ? "Over 10 years"
              : `${runwayMonths} months`}
        </strong>
        <small>How long your liquid cash covers your recent average monthly spending.</small>
      </div>
      )}
    </div>
  );
}

function BudgetGuardrails({
  plan,
  loadError,
  onRetry,
  uncategorizedCount,
  onReviewUncategorized
}: {
  plan: BudgetPlan | null;
  /** Set when the request failed, which is not the same as the household having no budget. */
  loadError?: string;
  onRetry?: () => void;
  uncategorizedCount: number;
  onReviewUncategorized: () => void;
}) {
  if (!plan && loadError) {
    return <PanelError title="Couldn't load your budget" reason={loadError} onRetry={onRetry ?? (() => undefined)} />;
  }
  if (!plan) {
    return <PanelLoader label="Loading budget guardrails" />;
  }
  if (plan.lines.length === 0) {
    return <EmptyState text="Add budget lines to see month-to-date guardrails." art={budgetArt} />;
  }

  const usedPercent = boundedPercent(plan.totals.actualPaise, plan.totals.amountPaise);
  const paceDelta = Math.round(usedPercent - plan.elapsedPercent);
  const healthRows = [
    { label: "On track", value: plan.totals.safeCount, tone: "safe" },
    { label: "Watch", value: plan.totals.watchCount + plan.totals.criticalCount, tone: "watch" },
    { label: "Over", value: plan.totals.overCount, tone: "over" }
  ];

  return (
    <div className="budget-guardrails">
      <div className="budget-pace-meter">
        <div className="budget-pace-copy">
          <span>Budget used</span>
          <strong>{usedPercent}%</strong>
          <small>{paceDelta > 0 ? `${paceDelta}% ahead of today` : `${Math.abs(paceDelta)}% under today's pace`}</small>
        </div>
        <div className="budget-pace-track" aria-label="Budget used compared with month elapsed">
          <span className="expected" style={{ left: `${Math.min(plan.elapsedPercent, 100)}%` }} />
          <span className={usedPercent > 100 ? "over" : usedPercent >= 75 ? "watch" : "safe"} style={{ width: `${Math.min(usedPercent, 100)}%` }} />
        </div>
      </div>
      <div className="budget-health-grid">
        {healthRows.map((row) => (
          <div className={`budget-health ${row.tone}`} key={row.label}>
            <span>{row.label}</span>
            <strong>{row.value}</strong>
          </div>
        ))}
      </div>
      <div className="budget-signal-list">
        <Metric label="Unplanned spend" value={formatINR(plan.totals.unplannedActualPaise)} warning={plan.totals.unplannedActualPaise > 0} />
        {uncategorizedCount > 0 ? (
          <button type="button" className="metric-link" onClick={onReviewUncategorized}>
            <Metric label="Uncategorized" value={`${uncategorizedCount} item${uncategorizedCount === 1 ? "" : "s"} · Review`} warning />
          </button>
        ) : (
          <Metric label="Uncategorized" value="0 items" />
        )}
      </div>
    </div>
  );
}

/**
 * The one form that records a transaction, shown in a dialog from the Transactions page.
 *
 * It used to be the top half of a Weekly Entry page that also listed the week, totalled it, and
 * drew an account-impact panel beside it. The owner asked for that page gone and for recording
 * to happen from Transactions instead, so the form moved here whole -- every field, every
 * conditional branch, and the card-EMI settlement it carries -- and the page furniture around it
 * did not come with it. The Transactions page already lists and filters everything the week
 * panel used to show.
 *
 * `batchId` comes from the page rather than being fetched here: the import dialog needs the same
 * one, and two fetches of the same week's batch would be two round trips for one answer.
 */
/**
 * Which lent loan a repayment comes off. Only loans with something still owed are offered, plus
 * the one already chosen, so editing an old repayment still shows the loan it belongs to.
 */
function LentLoanPicker({
  lentLoans,
  value,
  onChange
}: {
  lentLoans: LentLoan[];
  value: string;
  onChange: (lentLoanId: string) => void;
}) {
  const offered = lentLoans.filter((loan) => loan.owedPaise > 0 || loan.id === value);
  return (
    <label>
      Repaid by
      <select value={value} onChange={(event) => onChange(event.target.value)} required>
        <option value="">{offered.length ? "Choose who repaid" : "No lent loans yet. Add one on Loans"}</option>
        {offered.map((loan) => (
          <option key={loan.id} value={loan.id}>
            {loan.name} · {formatINRWhole(loan.owedPaise)} owed
          </option>
        ))}
      </select>
    </label>
  );
}

/*
 * "+ Add new..." at the foot of every SubType list in the entry form.
 *
 * Choosing it opens a field beside the list; saving the transaction creates the SubType under
 * the chosen Type and files the transaction in it, so from then on it is in the list like any
 * other -- the way the Loans form adds a custom loan type. A name that is already there, in any
 * case, is used rather than made twice.
 */
const NEW_SUBTYPE = "__new_subtype__";

/*
 * "+ New holding" at the foot of an investment's holding list.
 *
 * Every payment into an investment lands in a holding, so the Investments page counts it: one
 * that is already there, or one named here and created with the transaction.
 */
const NEW_HOLDING = "__new_holding__";

/** What a new holding of each built-in kind might be called. */
const NEW_HOLDING_EXAMPLE: Partial<Record<string, string>> = {
  mutual_funds: "Parag Parikh Flexi Cap",
  stocks: "Reliance",
  gold: "SGB 2031",
  land: "Plot in Mysore",
  property: "Flat in Whitefield",
  pf: "EPF",
  fd: "SBI fixed deposit",
  bonds: "RBI floating rate bond",
  post_office: "NSC"
};

/** What a new SubType might be called, by what kind of Type it goes under. */
const NEW_SUBTYPE_EXAMPLE: Partial<Record<string, string>> = {
  expense: "Pets",
  income: "Freelance",
  loan: "Education",
  investment: "Silver",
  transfer: "Sister"
};

/**
 * Saying a transaction: the microphone, then what was understood, then Save.
 *
 * What an ordinary payment needs is on a short card. Anything that also needs a loan, a holding or
 * a second account goes to the entry form below, with the same fields already filled in.
 */
function VoiceTransaction({
  onClose,
  onByHand,
  ...entry
}: Omit<
  Parameters<typeof TransactionEntryForm>[0],
  "selectedAccountId" | "batchId" | "start" | "onDone" | "onCancel"
> & {
  onClose: () => void;
  onByHand: () => void;
}) {
  const { accounts, categoryTypes, defaultAccountId = "" } = entry;
  const [draft, setDraft] = useState<VoiceDraft | null>(null);
  const [start, setStart] = useState<EntryStart | null>(null);
  const [allFields, setAllFields] = useState(false);
  const [batchId, setBatchId] = useState("");
  useEffect(() => {
    const week = mondayWeekRange();
    /* Optional on the way in, as on the Transactions page: an entry without its week is still one. */
    Api.currentBatch(week.weekStart, week.weekEnd)
      .then((batch) => setBatchId(batch.id))
      .catch(() => undefined);
  }, []);

  const heard = (next: VoiceDraft) => {
    const fields = startFromDraft(next, accounts, categoryTypes, defaultAccountId);
    setStart(fields);
    setAllFields(!fitsTheCard(fields, categoryTypes));
    setDraft(next);
  };
  const again = () => setDraft(null);
  const example = accounts.find((account) => account.id === defaultAccountId) ?? accounts[0];

  return (
    <FormDialog title={draft ? "Check and save" : "Say a transaction"} wide={Boolean(draft) && allFields} onClose={onClose}>
      {!draft || !start ? (
        <VoiceRecorder exampleAccount={example?.name ?? "my bank"} onDraft={heard} onByHand={onByHand} />
      ) : allFields ? (
        <>
          <VoiceHeard draft={draft} onAgain={again} />
          <TransactionEntryForm
            {...entry}
            selectedAccountId=""
            batchId={batchId}
            start={start}
            onDone={onClose}
            onCancel={onClose}
          />
        </>
      ) : (
        <VoiceReview
          draft={draft}
          start={start}
          accounts={accounts}
          categoryTypes={categoryTypes}
          batchId={batchId}
          refresh={entry.refresh}
          showNotice={entry.showNotice}
          onDone={onClose}
          onAgain={again}
          onAllFields={(fields) => {
            setStart(fields);
            setAllFields(true);
          }}
        />
      )}
    </FormDialog>
  );
}

function TransactionEntryForm({
  selectedAccountId,
  defaultAccountId = "",
  accounts,
  loans,
  cardEmis,
  subscriptions,
  holdings,
  vacations,
  lentLoans,
  categoryTypes,
  batchId,
  start,
  refresh,
  showNotice,
  onDone,
  onCancel
}: {
  selectedAccountId: string;
  /** Opened on this account when the page is not filtered to one. Blank, or gone, means the first. */
  defaultAccountId?: string;
  accounts: Account[];
  loans: Loan[];
  cardEmis: Loan[];
  subscriptions: AutopaySubscription[];
  /** Every holding; a payment into one is offered the holdings of its own kind. */
  holdings: Investment[];
  vacations: Vacation[];
  lentLoans: LentLoan[];
  categoryTypes: CategoryType[];
  batchId: string;
  /** What was said, already worked out. Every field is still open to change. */
  start?: EntryStart;
  refresh: () => Promise<void>;
  showNotice: (message: string) => void;
  /** Closes the dialog once the entry has landed. */
  onDone: () => void;
  /** Closes it without recording anything. Separate from onDone so the two read apart. */
  onCancel: () => void;
}) {
  const visibleAccounts = selectedAccountId
    ? accounts.filter((account) => account.id === selectedAccountId)
    : accounts;
  /* An account filter on the page says which account this is about, so it wins. Otherwise the
     owner's default, as long as it is still one of the accounts on offer. */
  const firstAccount =
    visibleAccounts.find((account) => !selectedAccountId && account.id === defaultAccountId) ??
    visibleAccounts[0] ??
    accounts[0];
  const defaultType = preferredType(categoryTypes, "expense") ?? categoryTypes[0];
  const [saving, setSaving] = useState(false);
  /*
   * Which of the card's EMIs this payment covers.
   *
   * Just which ones. How much each settles is not a question the bill gets to answer: the bank
   * charges the month's instalment and that is the figure, so it is worked out from the EMI
   * rather than typed. This used to hold a typed amount per EMI, and the field invited an
   * answer that the card's own statement had already decided.
   */
  const [cardEmiPickedIds, setCardEmiPickedIds] = useState<string[]>([]);
  const [settleCardEmis, setSettleCardEmis] = useState(false);
  const [form, setForm] = useState({
    date: todayISO(),
    accountId: firstAccount?.id ?? "",
    method: firstAccount?.type === "credit_card" ? ("credit_card" as PaymentMethod) : ("upi" as PaymentMethod),
    merchant: "",
    note: "",
    typeId: defaultType?.id ?? "",
    subcategoryId: "",
    amount: "",
    transferAccountId: accounts.find((account) => account.type === "credit_card")?.id ?? "",
    loanId: "",
    loanPaymentType: "emi" as LoanPaymentType,
    subscriptionId: "",
    investmentId: "",
    vacationId: "",
    lentLoanId: "",
    newSubType: "",
    newHolding: "",
    /* What the payment bought, for gold (grams) and stocks (shares). */
    units: "",
    purity: "" as GoldPurity | "",
    ...start
  });
  const [split, setSplit] = useState<SplitDraft | null>(null);

  useEffect(() => {
    /* Said, but not clearly enough to tell which account: left to be chosen. Filling in the first
       one would put the payment on an account nobody named. */
    if (start && !form.accountId) return;
    if (firstAccount && !visibleAccounts.some((account) => account.id === form.accountId)) {
      setForm((current) => ({
        ...current,
        accountId: firstAccount.id,
        method: firstAccount.type === "credit_card" ? "credit_card" : "upi"
      }));
    }
  }, [firstAccount, form.accountId, start, visibleAccounts]);

  useEffect(() => {
    if (form.typeId && !categoryTypes.some((type) => type.id === form.typeId)) {
      setForm((current) => ({
        ...current,
        typeId: defaultType?.id ?? "",
        subcategoryId: ""
      }));
    }
  }, [categoryTypes, defaultType?.id, form.typeId]);

  // The tick describes one card's EMIs. Pointing the payment at another card, or at something
  // that is not a card payment at all, leaves it describing EMIs that are no longer on offer.
  useEffect(() => {
    setSettleCardEmis(false);
    setCardEmiPickedIds([]);
  }, [form.transferAccountId, form.typeId]);

  const selectedAccount = accounts.find((account) => account.id === form.accountId);
  const cardAccounts = accounts.filter((account) => account.type === "credit_card");
  const selectedType = categoryTypes.find((type) => type.id === form.typeId);
  const availableSubcategories = selectedType?.subcategories ?? [];
  const selectedBehavior = selectedType?.behavior ?? "expense";
  /*
   * Which EMIs this payment could be for. The EMI SubType offers everything still running --
   * a card's EMI and a loan's alike -- the way AutoPay offers every active subscription. The
   * five loan kinds beside it still offer only their own, because picking "Home" and being shown
   * a vehicle loan would be a worse list, not a longer one. Nothing paid off is offered: there
   * is nothing left to pay.
   */
  /*
   * Each EMI SubType offers its own section, and nothing else.
   *
   * The owner keeps two: Loans is money borrowed -- a home loan, a personal loan -- and EMI is a
   * thing bought on a credit card and paid off monthly. They behave identically; only where the
   * money came from differs, which is exactly the line the database draws.
   *
   * So Loan → EMI offers the loans and Expense → EMI offers the card EMIs. They used to differ:
   * the one under Loan offered everything running, both sections at once, which made two
   * controls of the same name show different lists for no reason a reader could name.
   *
   * The five loan kinds beside it -- Home, Vehicle, Gold -- still offer only their own, because
   * picking "Home" and being shown a vehicle loan would be a worse list, not a longer one.
   */
  const isEmiSelected = form.subcategoryId === EMI_SUBCATEGORY_ID;
  const isExpenseEmiSelected = form.subcategoryId === EXPENSE_EMI_SUBCATEGORY_ID;
  const availableLoans = (isExpenseEmiSelected ? cardEmis : loans).filter((loan) =>
    isEmiSelected || isExpenseEmiSelected
      ? !loan.isArchived && loan.outstandingPaise > 0
      : loan.subcategoryId === form.subcategoryId
  );
  const isAutopaySelected = form.subcategoryId === AUTOPAY_SUBCATEGORY_ID;
  /*
   * An investment goes into a holding of its own kind: the SubType says which kind, and the list
   * holds only those -- Stocks offers stocks, Silver offers the Silver holdings. A kind with none
   * yet goes straight to naming one, and so does a SubType being added this minute.
   */
  const isInvestmentSelected = selectedBehavior === "investment";
  const selectedSubcategory = availableSubcategories.find((subcategory) => subcategory.id === form.subcategoryId);
  const kindHoldings = selectedSubcategory
    ? holdings.filter((holding) => holdingIsOfKind(holding, selectedSubcategory))
    : [];
  const asksHolding =
    isInvestmentSelected && (Boolean(selectedSubcategory) || form.subcategoryId === NEW_SUBTYPE);
  const holdingChoice =
    form.subcategoryId === NEW_SUBTYPE || (!form.investmentId && kindHoldings.length === 0)
      ? NEW_HOLDING
      : form.investmentId;
  const makesHolding = asksHolding && holdingChoice === NEW_HOLDING;
  const typedKind = selectedSubcategory?.name ?? form.newSubType.trim();
  const kindName = typedKind || "the new SubType";
  const holdingExample =
    (selectedSubcategory && NEW_HOLDING_EXAMPLE[builtInInvestmentType(selectedSubcategory) ?? ""]) ??
    `${typedKind || "Silver"} coins`;
  /* Gold is bought by the gram and a stock by the share, so a payment into either says how many:
     that is what the holding is valued on. The holding decides when there is one; a new holding
     takes its kind from the SubType. */
  const chosenHolding =
    asksHolding && !makesHolding ? holdings.find((holding) => holding.id === holdingChoice) : undefined;
  const unitKind = chosenHolding
    ? chosenHolding.type
    : asksHolding
      ? builtInInvestmentType(selectedSubcategory ?? { id: "", name: form.newSubType })
      : undefined;
  const unitType: PricedType | null = unitKind === "gold" || unitKind === "stocks" ? unitKind : null;
  const asksPurity = makesHolding && unitType === "gold";
  const unitsBought = Number(form.units);
  /* A stock bought on or after its price's day sets that price: what one share cost here. */
  const pricePerShare =
    unitType === "stocks" && unitsBought > 0 && Number.isInteger(unitsBought) && parseAmountToPaise(form.amount) > 0
      ? Math.round(parseAmountToPaise(form.amount) / unitsBought)
      : 0;
  const setsStockPrice =
    pricePerShare > 0 && (!chosenHolding?.priceAsOf || form.date >= chosenHolding.priceAsOf);
  const isSelfTransferSelected = form.subcategoryId === SELF_TRANSFER_SUBCATEGORY_ID;
  const lending = lendingMovement(form.subcategoryId);
  const isExpenseSelected = selectedBehavior === "expense";
  /* An instalment is the owner's own debt, whoever the thing was bought for. */
  const canSplit = isExpenseSelected && !isExpenseEmiSelected;
  const selfTransferTargets = selfTransferTargetAccounts(accounts, form.accountId);
  // The EMIs running on the card this payment is for. A card EMI is never paid on its own: the
  // bank charges the month's installment to the card, so the bill settles it along with the
  // spending. One already paid off has nothing left to settle.
  const cardEmisForPayment =
    selectedBehavior === "card_payment" && form.transferAccountId
      ? cardEmis.filter((emi) => emi.accountId === form.transferAccountId && emi.outstandingPaise > 0)
      : [];
  const cardEmiAllocations = cardEmisForPayment
    .filter((emi) => cardEmiPickedIds.includes(emi.id))
    .map((emi) => ({ loanId: emi.id, amountPaise: cardEmiSettlementPaise(emi) }))
    .filter((allocation) => allocation.amountPaise > 0);
  const cardEmiTotalPaise = cardEmiAllocations.reduce((sum, allocation) => sum + allocation.amountPaise, 0);
  const paymentAmountPaise = parseAmountToPaise(form.amount);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    let createdSubType = false;

    try {
      const behavior = selectedType?.behavior ?? "expense";
      if (makesHolding && !form.newHolding.trim()) {
        throw new Error("Name the new holding, so the Investments page can show it.");
      }
      if (asksPurity && !form.purity) throw new Error("Choose whether this gold is 24K, 22K or 18K.");
      const shares = canSplit && split ? readSplit(split, paymentAmountPaise) : null;
      if (shares?.problem) throw new Error(shares.problem);
      const units = unitType ? readUnits(form.units, unitType) : undefined;
      let subcategoryId = form.subcategoryId;
      if (subcategoryId === NEW_SUBTYPE && selectedType) {
        const name = form.newSubType.trim();
        if (name.length < 2) throw new Error("Give the new SubType a name of at least 2 letters.");
        const existing = availableSubcategories.find(
          (subcategory) => subcategory.name.toLocaleLowerCase() === name.toLocaleLowerCase()
        );
        if (existing) {
          subcategoryId = existing.id;
        } else {
          const created = await Api.createSubcategory({
            typeId: selectedType.id,
            name,
            ...startingLogo(name, selectedType)
          });
          subcategoryId = created.id;
          createdSubType = true;
        }
        /* Held from here on, so a retry after a failed save does not try to make it again. */
        setForm((current) => ({ ...current, subcategoryId, newSubType: "" }));
      }
      /* An instalment filed under Expense is still an instalment: it carries the EMI kind, which
         is what lets the server link it to the EMI and take it off the outstanding. */
      const kind = lending?.kind ?? (isExpenseEmiSelected ? "emi" : savedKind(behavior));
      const payload: CreateTransactionPayload = {
        batchId: batchId || undefined,
        date: form.date,
        accountId: form.accountId,
        method: selectedAccount?.type === "credit_card" ? "credit_card" : form.method,
        merchant: form.merchant || undefined,
        note: form.note || undefined,
        typeId: form.typeId || undefined,
        subcategoryId: behavior === "card_payment" ? undefined : subcategoryId || undefined,
        amountPaise: parseAmountToPaise(form.amount),
        direction: lending?.direction ?? savedDirection(behavior),
        kind,
        transferAccountId:
          behavior === "card_payment" || isSelfTransferSelected ? form.transferAccountId : undefined,
        loanId: (behavior === "loan" && !lending) || isExpenseEmiSelected ? form.loanId || undefined : undefined,
        loanPaymentType:
          ((behavior === "loan" && !lending) || isExpenseEmiSelected) && form.loanId ? form.loanPaymentType : undefined,
        lentLoanId: form.subcategoryId === LOAN_REPAID_SUBCATEGORY_ID ? form.lentLoanId || undefined : undefined,
        subscriptionId:
          form.subcategoryId === AUTOPAY_SUBCATEGORY_ID ? form.subscriptionId || undefined : undefined,
        investmentId: asksHolding && !makesHolding ? holdingChoice || undefined : undefined,
        newInvestment: makesHolding
          ? { name: form.newHolding.trim(), purity: asksPurity && form.purity ? form.purity : undefined }
          : undefined,
        investmentQuantity: units,
        vacationId: behavior === "expense" ? form.vacationId || undefined : undefined,
        sharedWith: shares?.sharedWith,
        cardEmiPayments:
          behavior === "card_payment" && settleCardEmis && cardEmiAllocations.length
            ? cardEmiAllocations
            : undefined
      };

      const result = await Api.createTransaction(payload);
      await refresh();
      showNotice(
        result.duplicateCandidates.length
          ? "Transaction saved. Possible duplicate found."
          : shares
            ? `Transaction added. ${formatINR(shares.sharedWith.reduce((sum, share) => sum + share.amountPaise, 0))} is owed to you, in Loans.`
            : "Transaction added."
      );
      onDone();
    } catch (err) {
      /* The SubType was made even though the transaction was not: bring it into the list. */
      if (createdSubType) await refresh().catch(() => undefined);
      showNotice(err instanceof Error ? err.message : "Could not save transaction.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="entry-form" onSubmit={submit}>
      <label>
        Date
        <input
          type="date"
          value={form.date}
          onChange={(event) => setForm({ ...form, date: event.target.value })}
          min={EARLIEST_DATE}
          /* A transaction records what happened, so the picker stops at today. */
          max={todayISO()}
          required
        />
      </label>
      <label>
        Account
        <select
          value={form.accountId}
          onChange={(event) => {
            const account = accounts.find((item) => item.id === event.target.value);
            setForm({
              ...form,
              accountId: event.target.value,
              method: account?.type === "credit_card" ? "credit_card" : form.method,
              transferAccountId:
                isSelfTransferSelected && form.transferAccountId === event.target.value
                  ? ""
                  : form.transferAccountId
            });
          }}
          required
        >
          {!form.accountId && <option value="">Choose account</option>}
          {visibleAccounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Type
        <LogoSelect logo={selectedType}>
          <select
            value={form.typeId}
            onChange={(event) =>
              setForm({
                ...form,
                typeId: event.target.value,
                subcategoryId: "",
                transferAccountId: accounts.find((account) => account.type === "credit_card")?.id ?? "",
                loanId: "",
                loanPaymentType: "emi"
              })
            }
            required
          >
            {/* No Adjustment here: a correction needs a sign, and the account's own Adjust balance
                field asks for one. Picked here it could only ever be guessed. */}
            {categoryTypes
              .filter((type) => type.behavior !== "adjustment")
              .map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name}
                </option>
              ))}
          </select>
        </LogoSelect>
      </label>
      <label>
        Method
        <select
          value={selectedAccount?.type === "credit_card" ? "credit_card" : form.method}
          disabled={selectedAccount?.type === "credit_card"}
          onChange={(event) => setForm({ ...form, method: event.target.value as PaymentMethod })}
        >
          <option value="upi">UPI</option>
          <option value="credit_card">Credit card</option>
          <option value="bank_transfer">Bank transfer</option>
          <option value="cash">Cash</option>
          <option value="other">Other</option>
        </select>
      </label>
      <label className="wide">
        Merchant / note
        <MerchantField
          value={form.merchant}
          onChange={(merchant) => setForm((current) => ({ ...current, merchant }))}
          placeholder="DMart, PVR, unknown..."
          /* A merchant seen before brings back the SubType it was last recorded under -- only
             into an empty SubType, only within the Type already chosen, and only one that still
             exists. Anything the person picked themselves stays as they picked it. */
          onRecognised={(merchant) =>
            setForm((current) => {
              if (current.subcategoryId || !merchant.subcategoryId || merchant.typeId !== current.typeId) return current;
              const type = categoryTypes.find((item) => item.id === current.typeId);
              if (!type || (type.behavior !== "expense" && type.behavior !== "income")) return current;
              if (!type.subcategories.some((sub) => sub.id === merchant.subcategoryId)) return current;
              return { ...current, subcategoryId: merchant.subcategoryId };
            })
          }
        />
      </label>
      <label>
        SubType
        {selectedBehavior === "card_payment" ? (
          <select
            value={form.transferAccountId}
            onChange={(event) => setForm({ ...form, transferAccountId: event.target.value })}
            required
          >
            <option value="">Choose card</option>
            {cardAccounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </select>
        ) : (
          <LogoSelect logo={selectedSubcategory}>
            <select
              value={form.subcategoryId}
              onChange={(event) =>
                setForm({
                  ...form,
                  subcategoryId: event.target.value,
                  transferAccountId: "",
                  loanId: "",
                  subscriptionId: "",
                  investmentId: ""
                })
              }
              /* Money put into an investment has to land in a holding, and the SubType is what says
                 which kind of holding -- so for an investment it cannot be left for later. */
              required={isInvestmentSelected}
            >
              <option value="" disabled={isInvestmentSelected}>
                {isInvestmentSelected ? "Choose SubType" : "Decide later"}
              </option>
              {availableSubcategories.map((subcategory) => (
                <option key={subcategory.id} value={subcategory.id}>
                  {subcategory.name}
                </option>
              ))}
              {selectedType && <option value={NEW_SUBTYPE}>+ Add new…</option>}
            </select>
          </LogoSelect>
        )}
      </label>
      {form.subcategoryId === NEW_SUBTYPE && selectedBehavior !== "card_payment" && (
        <label>
          New SubType
          <input
            autoFocus
            value={form.newSubType}
            onChange={(event) => setForm({ ...form, newSubType: event.target.value })}
            placeholder={`Like ${NEW_SUBTYPE_EXAMPLE[selectedBehavior] ?? "Other"}`}
            maxLength={50}
            required
          />
          <small className="field-hint">Saved under {selectedType?.name}, and in this list from now on</small>
        </label>
      )}
      {isSelfTransferSelected && (
        <label>
          Account
          <select
            value={form.transferAccountId}
            onChange={(event) => setForm({ ...form, transferAccountId: event.target.value })}
            required
          >
            <option value="">Choose account</option>
            {selfTransferTargets.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {isAutopaySelected && (
        <label>
          Subscription
          <select
            value={form.subscriptionId}
            onChange={(event) => setForm({ ...form, subscriptionId: event.target.value })}
          >
            <option value="">Not linked yet</option>
            {subscriptions
              .filter((subscription) => subscription.status === "active")
              .map((subscription) => (
                <option key={subscription.id} value={subscription.id}>
                  {subscription.name} · {formatINR(subscription.amountPaise)}
                </option>
              ))}
          </select>
        </label>
      )}
      {asksHolding && form.subcategoryId !== NEW_SUBTYPE && (
        <label>
          Holding
          <select
            value={holdingChoice}
            onChange={(event) => setForm({ ...form, investmentId: event.target.value })}
            required
          >
            <option value="" disabled>
              Choose holding
            </option>
            {kindHoldings.map((holding) => (
              <option key={holding.id} value={holding.id}>
                {holding.name}
              </option>
            ))}
            <option value={NEW_HOLDING}>+ New holding</option>
          </select>
        </label>
      )}
      {makesHolding && (
        <label>
          New holding
          <input
            /* A new SubType has its own field to fill first, which keeps the focus. */
            autoFocus={form.subcategoryId !== NEW_SUBTYPE && kindHoldings.length > 0}
            value={form.newHolding}
            onChange={(event) => setForm({ ...form, newHolding: event.target.value })}
            placeholder={`Like ${holdingExample}`}
            maxLength={90}
            required
          />
          <small className="field-hint">On the Investments page under {kindName}</small>
        </label>
      )}
      {asksPurity && (
        <fieldset className="purity-field">
          <legend>Purity</legend>
          <div className="segmented-control" role="radiogroup" aria-label="Purity">
            {GOLD_PURITY_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={form.purity === option.id}
                className={form.purity === option.id ? "active" : ""}
                onClick={() => setForm({ ...form, purity: option.id })}
              >
                {option.label}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      {unitType && (
        <label>
          {unitType === "gold" ? "Grams" : "Shares"}
          <input
            value={form.units}
            onChange={(event) => setForm({ ...form, units: event.target.value })}
            placeholder={unitType === "gold" ? "0.000" : "0"}
            inputMode={unitType === "gold" ? "decimal" : "numeric"}
            required
          />
          <small className="field-hint">
            {unitType === "gold"
              ? `Added to the grams ${chosenHolding ? `in ${chosenHolding.name}` : "of the new holding"}`
              : setsStockPrice
                ? `${formatINR(pricePerShare)} a share, ${chosenHolding ? `the new price of ${chosenHolding.name}` : "its starting price"}`
                : `Added to the shares ${chosenHolding ? `in ${chosenHolding.name}` : "of the new holding"}`}
          </small>
        </label>
      )}
      {isExpenseSelected && vacations.length > 0 && (
        <label className="vacation-check">
          <input
            type="checkbox"
            checked={Boolean(form.vacationId)}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                vacationId: event.target.checked ? current.vacationId || vacations[0].id : ""
              }))
            }
          />
          <span>Part of a vacation?</span>
        </label>
      )}
      {isExpenseSelected && vacations.length > 0 && form.vacationId && (
        <label>
          Vacation
          <select
            value={form.vacationId}
            onChange={(event) => setForm({ ...form, vacationId: event.target.value })}
          >
            {vacations.map((vacation) => (
              <option key={vacation.id} value={vacation.id}>
                {vacation.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {form.subcategoryId === LOAN_REPAID_SUBCATEGORY_ID && (
        <LentLoanPicker
          lentLoans={lentLoans}
          value={form.lentLoanId}
          onChange={(lentLoanId) => setForm({ ...form, lentLoanId })}
        />
      )}
      {((selectedBehavior === "loan" && !lending) || isExpenseEmiSelected) && (
        <>
          <label>
            {isEmiSelected || isExpenseEmiSelected ? "Linked EMI" : "Linked loan"}
            <select
              value={form.loanId}
              onChange={(event) => setForm({ ...form, loanId: event.target.value })}
              disabled={!form.subcategoryId}
            >
              <option value="">Not linked yet</option>
              {availableLoans.map((loan) => (
                <option key={loan.id} value={loan.id}>
                  {loan.name} · {formatINR(loan.outstandingPaise)} outstanding
                </option>
              ))}
            </select>
          </label>
          <label>
            Payment type
            <select
              value={form.loanPaymentType}
              onChange={(event) =>
                setForm({ ...form, loanPaymentType: event.target.value as LoanPaymentType })
              }
              disabled={!form.loanId}
            >
              <option value="emi">EMI</option>
              <option value="prepayment">Prepayment</option>
            </select>
          </label>
        </>
      )}
      {/* A card EMI is part of the card's bill, not a payment of its own. So the bill asks
          which of the card's EMIs it covers, and each ticked one is then charged to the
          card and settled by this payment -- the card's outstanding and the EMI's balance
          both move, from the one entry. */}
      {selectedBehavior === "card_payment" && cardEmisForPayment.length > 0 && (
        <label className="vacation-check wide">
          <input
            type="checkbox"
            checked={settleCardEmis}
            onChange={(event) => {
              const on = event.target.checked;
              setSettleCardEmis(on);
              // Ticked, every EMI on the card is in, which is what a bill normally carries.
              // Any one of them can then be taken out.
              setCardEmiPickedIds(on ? cardEmisForPayment.map((emi) => emi.id) : []);
            }}
          />
          <span>EMIs on this card part of this payment?</span>
        </label>
      )}
      {selectedBehavior === "card_payment" && settleCardEmis && cardEmisForPayment.length > 0 && (
        <div className="card-emi-settle wide">
          {cardEmisForPayment.map((emi) => {
            const picked = cardEmiPickedIds.includes(emi.id);
            const partPaise = cardEmiSettlementPaise(emi);
            // The last instalment is the leftover rather than the monthly figure, and saying so
            // beside it is how a bill smaller than the usual one explains itself.
            const isFinal = partPaise < emi.monthlyEmiPaise;
            return (
              <div className="card-emi-settle-row" key={emi.id}>
                <label className="card-emi-settle-pick">
                  <input
                    type="checkbox"
                    checked={picked}
                    onChange={(event) =>
                      setCardEmiPickedIds((current) =>
                        event.target.checked
                          ? current.includes(emi.id)
                            ? current
                            : [...current, emi.id]
                          : current.filter((id) => id !== emi.id)
                      )
                    }
                  />
                  <span>
                    <strong>{emi.name}</strong>
                    <small>
                      {formatINR(emi.monthlyEmiPaise)} a month · {formatINR(emi.outstandingPaise)} left
                    </small>
                  </span>
                </label>
                {/* Unticked, this says so in words rather than by fading the figure out: the
                    caption is 0.68rem and the dimming that used to carry this state put it at
                    1.8:1 on the panel, measured. The amount is on the left of the row either
                    way, so nothing is lost by dropping it here. */}
                <p className={`card-emi-settle-part${picked ? "" : " is-out"}`}>
                  <strong aria-hidden={!picked}>{picked ? formatINR(partPaise) : "\u2014"}</strong>
                  <small>{picked ? (isFinal ? "last instalment" : "this month") : "not included"}</small>
                </p>
              </div>
            );
          })}
          {/* The payment, read as its two parts. Shown against the amount entered so that
              an EMI part larger than the payment is visible here rather than only as a
              refusal on saving. */}
          <p className="card-emi-settle-total">
            {formatINR(cardEmiTotalPaise)} of EMIs
            {paymentAmountPaise > 0 &&
              (paymentAmountPaise >= cardEmiTotalPaise
                ? ` · ${formatINR(paymentAmountPaise - cardEmiTotalPaise)} towards this cycle's spending`
                : " · more than the payment itself")}
          </p>
        </div>
      )}
      <label>
        Amount
        <input
          value={form.amount}
          onChange={(event) => setForm({ ...form, amount: event.target.value })}
          placeholder="₹0"
          inputMode="decimal"
          required
        />
      </label>
      {canSplit && <SplitWithPeople split={split} onChange={setSplit} amount={form.amount} lentLoans={lentLoans} />}
      <div className="entry-form-actions">
        <button type="button" className="secondary-action" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        <button className="primary-action add-button" disabled={saving}>
          <Plus size={18} />
          Add transaction
        </button>
      </div>
    </form>
  );
}

type TransactionEditDraft = {
  id: string;
  date: string;
  accountId: string;
  kind: TransactionKind;
  method: PaymentMethod;
  merchant: string;
  note: string;
  typeId: string;
  subcategoryId: string;
  amount: string;
  transferAccountId: string;
  loanId: string;
  loanPaymentType: LoanPaymentType;
  subscriptionId: string;
  investmentId: string;
  /** Grams or shares the payment bought, when it went into gold or a stock. */
  units: string;
  vacationId: string;
  lentLoanId: string;
  /** Who owes what of this bill. Null when it is not split. */
  split: SplitDraft | null;
  /** For a card payment: how much of it settled EMI installments running on that card. */
  cardEmiPaise: number;
};

function TransactionsPage({
  selectedAccountId,
  accounts,
  loans,
  cardEmis,
  subscriptions,
  holdings,
  vacations,
  lentLoans,
  categoryTypes,
  refresh,
  refreshKey,
  showNotice,
  requestConfirm,
  onAccountSelect,
  recordNonce,
  onRecordOpened,
  onSpeak,
  defaultAccountId
}: {
  selectedAccountId: string;
  accounts: Account[];
  loans: Loan[];
  cardEmis: Loan[];
  subscriptions: AutopaySubscription[];
  /** Every holding; a payment into one is offered the holdings of its own kind. */
  holdings: Investment[];
  vacations: Vacation[];
  lentLoans: LentLoan[];
  categoryTypes: CategoryType[];
  refresh: () => Promise<void>;
  refreshKey: number;
  showNotice: (message: string, options?: NoticeOptions) => void;
  requestConfirm: (request: ConfirmRequest) => void;
  onAccountSelect: (accountId: string) => void;
  /** Bumped by the Record button in the phone bar; each bump opens the form. */
  recordNonce: number;
  onRecordOpened: () => void;
  /** Opens the microphone. Absent where the site has no way to hear. */
  onSpeak?: () => void;
  /** The account the owner chose on the Accounts page for new transactions. Blank for none. */
  defaultAccountId: string;
}) {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  // Recording and importing both happen from here now, each in its own dialog.
  const [adding, setAdding] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  /* Entries are grouped into the week they were recorded in. Both dialogs write into the same
     batch, so the page fetches it once rather than each of them asking for the same answer. */
  const week = useMemo(() => mondayWeekRange(), []);
  const [batchId, setBatchId] = useState("");
  useEffect(() => {
    let cancelled = false;
    Api.currentBatch(week.weekStart, week.weekEnd)
      .then((batch) => {
        if (!cancelled) setBatchId(batch.id);
      })
      .catch(() => {
        /* A batch that cannot be fetched must not stop a transaction being recorded: the id is
           optional on the way in, and an entry without one is still an entry. */
      });
    return () => {
      cancelled = true;
    };
  }, [week.weekEnd, week.weekStart]);
  // A drill-down (e.g. clicking "Groceries" in Reports) opens this page pre-filtered via the URL.
  const [initialFilters] = useState(() => new URLSearchParams(window.location.search));
  /* Record, pressed in the phone bar, including while already on this page. Opening the form uses
     the press up: kept, it opened the form again on every later visit to this page. */
  useEffect(() => {
    if (recordNonce === 0) return;
    setAdding(true);
    onRecordOpened();
  }, [recordNonce, onRecordOpened]);
  const [search, setSearch] = useState(() => initialFilters.get("search") ?? "");
  const [typeId, setTypeId] = useState(() => initialFilters.get("typeId") ?? "");
  const [subcategoryId, setSubcategoryId] = useState(() => initialFilters.get("subcategoryId") ?? "");
  const [from, setFrom] = useState(() => initialFilters.get("from") ?? "");
  const [to, setTo] = useState(() => initialFilters.get("to") ?? "");
  /* List or Calendar, remembered on this device: someone who reads their month as a calendar
     should not have to switch to it every visit. */
  const [ledgerView, setLedgerViewState] = useState<"list" | "calendar">(() =>
    readStoredLedgerView() === "calendar" ? "calendar" : "list"
  );
  const inCalendar = ledgerView === "calendar";
  function setLedgerView(view: "list" | "calendar") {
    /* A form open in one view has nowhere to be in the other: the list's sits in its row, the
       calendar's in a dialog. */
    setEditDraft(null);
    setRefundDraft(null);
    setCalendarTarget(null);
    setLedgerViewState(view);
    try {
      window.localStorage.setItem(LEDGER_VIEW_KEY, view);
    } catch {
      /* Storage refused (private mode): the choice holds for this visit, which is enough. */
    }
  }
  /* The month the calendar shows. The tiles follow it, so the three figures above the calendar
     are always the month below them. */
  const [calendarMonth, setCalendarMonth] = useState(currentMonth);
  // Which rows are ticked for deleting together. Ids rather than indexes, so a reload or a filter
  // change cannot turn a tick into a different transaction.
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deletingSelection, setDeletingSelection] = useState(false);
  const [statusFilter, setStatusFilter] = useState(() =>
    initialFilters.get("status") === "uncategorized" ? "uncategorized" : ""
  );
  // On phones the filters fold away behind one button so transactions show on the first screen.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [refundDraft, setRefundDraft] = useState<{ id: string; amount: string; date: string } | null>(null);
  const [savingRefund, setSavingRefund] = useState(false);
  // Deletes wait a few seconds before reaching the server so they can be undone.
  const pendingDeletes = useRef(new Map<string, { transaction: Transaction; timer: number }>());
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[]>([]);
  const rangeIsValid = !from || !to || from <= to;
  const [hasMoreTransactions, setHasMoreTransactions] = useState(false);
  const [loadingTransactions, setLoadingTransactions] = useState(false);
  const [loadingMoreTransactions, setLoadingMoreTransactions] = useState(false);
  const [editDraft, setEditDraft] = useState<TransactionEditDraft | null>(null);
  /* The transaction the calendar's Edit or Refund was opened on. The list keeps only the rows it
     has loaded, and a day picked on the calendar can be one it never loaded, so the edit and the
     refund are handed the row itself. */
  const [calendarTarget, setCalendarTarget] = useState<Transaction | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const categories = flattenSubcategories(categoryTypes);
  const selectedFilterType = categoryTypes.find((type) => type.id === typeId);
  const selectedAccount = accounts.find((account) => account.id === selectedAccountId);

  const [transactionTotals, setTransactionTotals] = useState<{
    count: number;
    outflowPaise: number;
    inflowPaise: number;
  } | null>(null);
  /*
   * The Money out, Money in and Net tiles cover this month, not everything the list holds.
   *
   * The owner asked for it: a total over every transaction ever recorded is a number that only
   * grows, and the question this page gets asked is how this month is going. The other filters
   * still narrow it (an account, a search, a Type), and a From or To date the reader sets takes
   * over, because then they have asked for a period of their own. The line under the filters
   * still counts the whole list.
   */
  const [tileTotals, setTileTotals] = useState<typeof transactionTotals>(null);
  const tileMonth = inCalendar ? calendarMonth : currentMonth();
  const tileRange = transactionTileRange(
    tileMonth,
    !inCalendar && rangeIsValid ? from : "",
    !inCalendar && rangeIsValid ? to : ""
  );

  const loadPage = useCallback(async (offset = 0, append = false) => {
    const pageSize = offset === 0 ? INITIAL_TRANSACTION_LIMIT : TRANSACTION_PAGE_SIZE;
    if (offset === 0) {
      setLoadingTransactions(true);
    } else {
      setLoadingMoreTransactions(true);
    }

    try {
      const filters = {
        accountId: selectedAccountId || undefined,
        search: search || undefined,
        typeId: typeId || undefined,
        subcategoryId: subcategoryId || undefined,
        status: statusFilter || undefined,
        from: rangeIsValid ? from || undefined : undefined,
        to: rangeIsValid ? to || undefined : undefined
      };
      // Totals cover every match, not just the rows loaded so far, so "More" never changes them.
      const [rows, totals, tiles] = await Promise.all([
        Api.transactions({ ...filters, limit: pageSize + 1, offset }),
        offset === 0 ? Api.transactionTotals(filters) : Promise.resolve(null),
        offset === 0
          ? Api.transactionTotals({
              ...filters,
              ...(inCalendar ? transactionTileRange(tileMonth) : transactionTileRange(tileMonth, filters.from, filters.to))
            })
          : Promise.resolve(null)
      ]);
      if (totals) setTransactionTotals(totals);
      if (tiles) setTileTotals(tiles);
      setHasMoreTransactions(rows.length > pageSize);
      setTransactions((current) => (append ? [...current, ...rows.slice(0, pageSize)] : rows.slice(0, pageSize)));
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Could not load transactions.");
    } finally {
      setLoadingTransactions(false);
      setLoadingMoreTransactions(false);
    }
  }, [from, inCalendar, rangeIsValid, search, selectedAccountId, showNotice, statusFilter, subcategoryId, tileMonth, to, typeId]);

  useEffect(() => {
    setEditDraft(null);
    loadPage();
  }, [loadPage, refreshKey]);

  async function loadMore() {
    await loadPage(transactions.length, true);
  }

  const cardAccounts = accounts.filter((account) => account.type === "credit_card");

  // Keep the latest loader in a ref: a delete committed seconds later must reload the
  // filters the user is looking at *then*, not the ones active when they pressed Delete.
  const loadPageRef = useRef(loadPage);
  loadPageRef.current = loadPage;

  const commitDelete = useCallback(
    async (id: string) => {
      const pending = pendingDeletes.current.get(id);
      if (!pending) return;
      window.clearTimeout(pending.timer);
      pendingDeletes.current.delete(id);
      try {
        await Api.deleteTransaction(id);
        await loadPageRef.current();
        await refresh();
      } catch (err) {
        showNotice(err instanceof Error ? err.message : "Could not delete transaction.");
      } finally {
        setPendingDeleteIds((ids) => ids.filter((pendingId) => pendingId !== id));
      }
    },
    [refresh, showNotice]
  );

  // Leaving the page or closing the tab must still carry out deletes the user didn't undo.
  useEffect(() => {
    const flushOnExit = () => {
      for (const id of pendingDeletes.current.keys()) {
        void fetch(`/api/transactions/${id}`, { method: "DELETE", keepalive: true });
      }
      pendingDeletes.current.clear();
    };
    window.addEventListener("pagehide", flushOnExit);
    return () => {
      window.removeEventListener("pagehide", flushOnExit);
      const ids = [...pendingDeletes.current.keys()];
      for (const pending of pendingDeletes.current.values()) window.clearTimeout(pending.timer);
      pendingDeletes.current.clear();
      if (ids.length) {
        void Promise.all(ids.map((id) => Api.deleteTransaction(id).catch(() => undefined))).then(() => refresh());
      }
    };
  }, [refresh]);

  function undoDelete(id: string) {
    const pending = pendingDeletes.current.get(id);
    if (!pending) return;
    window.clearTimeout(pending.timer);
    pendingDeletes.current.delete(id);
    setPendingDeleteIds((ids) => ids.filter((pendingId) => pendingId !== id));
    showNotice("Transaction restored.");
  }

  const visibleSelectedIds = () =>
    selectedIds.filter((id) => visibleTransactions.some((transaction) => transaction.id === id));

  function toggleSelected(id: string) {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    );
  }

  function deleteSelected() {
    const ids = visibleSelectedIds();
    if (!ids.length) return;
    requestConfirm({
      message: `Delete ${ids.length} transaction${ids.length === 1 ? "" : "s"}?`,
      detail:
        "They are removed for good, and the balances they moved go back to what they would have been. This one cannot be undone.",
      confirmLabel: `Delete ${ids.length}`,
      tone: "danger",
      onConfirm: async () => {
        setDeletingSelection(true);
        try {
          const result = await Api.deleteTransactions(ids);
          setSelectedIds([]);
          await loadPage();
          await refresh();
          // A transaction that refused says why -- an installment settled by a card payment is
          // the usual one -- rather than disappearing from the count without explanation.
          showNotice(
            result.kept.length
              ? `Deleted ${result.deleted}. ${result.kept.length} left: ${result.kept[0].reason}`
              : `Deleted ${result.deleted} transaction${result.deleted === 1 ? "" : "s"}.`
          );
        } catch (err) {
          showNotice(err instanceof Error ? err.message : "Could not delete those transactions.");
        } finally {
          setDeletingSelection(false);
        }
      }
    });
  }

  function remove(transaction: Transaction) {
    setEditDraft(null);
    const timer = window.setTimeout(() => void commitDelete(transaction.id), UNDO_WINDOW_MS);
    pendingDeletes.current.set(transaction.id, { transaction, timer });
    setPendingDeleteIds((ids) => [...ids, transaction.id]);
    showNotice(`Deleted ${transaction.merchant || transaction.note || "transaction"}.`, {
      durationMs: UNDO_WINDOW_MS,
      action: { label: "Undo", onClick: () => undoDelete(transaction.id) }
    });
  }

  async function addAgain(transaction: Transaction) {
    try {
      const result = await Api.createTransaction({
        date: todayISO(),
        accountId: transaction.accountId,
        method: transaction.method,
        merchant: transaction.merchant ?? undefined,
        note: transaction.note ?? undefined,
        typeId: transaction.typeId ?? undefined,
        subcategoryId: transaction.subcategoryId ?? undefined,
        amountPaise: transaction.amountPaise,
        direction: transaction.direction,
        kind: transaction.kind,
        transferAccountId: transaction.transferAccountId ?? undefined,
        loanId: transaction.loanId ?? undefined,
        loanPaymentType: transaction.loanPaymentType ?? undefined,
        subscriptionId: transaction.subscriptionId ?? undefined,
        investmentId: transaction.investmentId ?? undefined,
        investmentQuantity: transaction.investmentQuantity ?? undefined,
        vacationId: transaction.vacationId ?? undefined,
        sharedWith: transaction.sharedWith.length ? transaction.sharedWith : undefined
      });
      await loadPage();
      await refresh();
      const newId = result.transaction.id;
      showNotice(
        `Added ${formatINR(transaction.amountPaise)} ${transaction.merchant || "transaction"} for today.`,
        {
          durationMs: UNDO_WINDOW_MS,
          action: {
            label: "Undo",
            onClick: () => {
              void Api.deleteTransaction(newId)
                .then(() => loadPageRef.current())
                .then(() => refresh())
                .then(() => showNotice("Removed the copy."))
                .catch((err) => showNotice(err instanceof Error ? err.message : "Could not undo."));
            }
          }
        }
      );
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Could not add it again.");
    }
  }

  const hasActiveFilters = Boolean(search || typeId || subcategoryId || from || to || statusFilter);
  const activeFilterCount = [typeId, subcategoryId, from, to, statusFilter].filter(Boolean).length;

  function clearFilters() {
    setStatusFilter("");
    setSearch("");
    setTypeId("");
    setSubcategoryId("");
    setFrom("");
    setTo("");
    if (window.location.search) window.history.replaceState({}, "", window.location.pathname);
  }

  // Rows waiting to be deleted are hidden immediately, and taken out of the totals too.
  const visibleTransactions = transactions.filter((transaction) => !pendingDeleteIds.includes(transaction.id));
  const hiddenRows = transactions.filter((transaction) => pendingDeleteIds.includes(transaction.id));
  const counted = countedInLedger(Boolean(typeId || subcategoryId));
  const shownTotals = transactionTotals
    ? {
        count: transactionTotals.count - hiddenRows.length,
        outflowPaise:
          transactionTotals.outflowPaise -
          hiddenRows.filter((row) => row.direction === "outflow").reduce((sum, row) => sum + counted(row), 0),
        inflowPaise:
          transactionTotals.inflowPaise -
          hiddenRows.filter((row) => row.direction === "inflow").reduce((sum, row) => sum + counted(row), 0)
      }
    : null;
  // The same for the tiles, counting only the hidden rows that fall inside the tiles' dates.
  const hiddenTileMoney = hiddenRows.filter(
    (row) => (!tileRange.from || row.date >= tileRange.from) && (!tileRange.to || row.date <= tileRange.to)
  );
  const shownTileTotals = tileTotals
    ? {
        outflowPaise:
          tileTotals.outflowPaise -
          hiddenTileMoney.filter((row) => row.direction === "outflow").reduce((sum, row) => sum + counted(row), 0),
        inflowPaise:
          tileTotals.inflowPaise -
          hiddenTileMoney.filter((row) => row.direction === "inflow").reduce((sum, row) => sum + counted(row), 0)
      }
    : null;
  const exportParams = new URLSearchParams(
    Object.entries({
      accountId: selectedAccountId,
      search,
      typeId,
      subcategoryId,
      status: statusFilter,
      from: rangeIsValid ? from : "",
      to: rangeIsValid ? to : ""
    }).filter(([, value]) => Boolean(value))
  ).toString();

  function startRefund(transaction: Transaction) {
    setEditDraft(null);
    setRefundDraft({
      id: transaction.id,
      amount: amountInputFromPaise(transaction.amountPaise - transaction.refundedPaise),
      date: todayISO()
    });
  }

  // A refund is tied to its purchase, so it nets out of that purchase's SubType (and lowers a
  // card's outstanding) instead of showing up as income.
  async function saveRefund(transaction: Transaction) {
    if (!refundDraft) return;
    const amountPaise = parseAmountToPaise(refundDraft.amount);
    if (amountPaise <= 0) {
      showNotice("Enter the amount you got back.");
      return;
    }
    setSavingRefund(true);
    try {
      await Api.createTransaction({
        date: refundDraft.date,
        accountId: transaction.accountId,
        method: transaction.method,
        merchant: `Refund: ${transaction.merchant || transaction.note || "purchase"}`.slice(0, 160),
        typeId: REFUND_TYPE_ID,
        amountPaise,
        direction: "inflow",
        kind: "refund",
        linkedTransactionId: transaction.id
      });
      setRefundDraft(null);
      await loadPage();
      await refresh();
      showNotice(
        `Recorded a ${formatINR(amountPaise)} refund. ${transaction.subcategoryName ?? "The purchase's category"} spending is reduced by the same amount.`
      );
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Could not record the refund.");
    } finally {
      setSavingRefund(false);
    }
  }

  async function saveEdit() {
    if (!editDraft) return;
    const account = accounts.find((item) => item.id === editDraft.accountId);
    const amountPaise = parseAmountToPaise(editDraft.amount);

    if (!account || amountPaise <= 0) {
      showNotice("Choose an account and enter an amount greater than zero.");
      return;
    }

    setSavingEdit(true);
    try {
      const selectedType = categoryTypes.find((type) => type.id === editDraft.typeId);
      const behavior = selectedType?.behavior ?? behaviorForKind(editDraft.kind);
      const lending = lendingMovement(editDraft.subcategoryId);
      const kind = lending?.kind ?? savedKind(behavior);
      /* A lending keeps the loan it was written for, and only that one: a repayment changed into
         Lent must not start claiming to be the loan's own lending. */
      const original =
        transactions.find((item) => item.id === editDraft.id) ??
        (calendarTarget?.id === editDraft.id ? calendarTarget : undefined);
      const lentLoanId =
        editDraft.subcategoryId === LOAN_REPAID_SUBCATEGORY_ID
          ? editDraft.lentLoanId
          : editDraft.subcategoryId === LENT_SUBCATEGORY_ID && original?.subcategoryId === LENT_SUBCATEGORY_ID
            ? editDraft.lentLoanId
            : "";
      /* Optional here: a payment from before grams and shares were asked may not know them. */
      const linked =
        behavior === "investment" ? holdings.find((holding) => holding.id === editDraft.investmentId) : undefined;
      const unitType = linked?.type === "gold" || linked?.type === "stocks" ? linked.type : null;
      const investmentQuantity = unitType
        ? editDraft.units.trim()
          ? readUnits(editDraft.units, unitType)
          : null
        : undefined;
      const shares =
        behavior === "expense" && editDraft.split && editDraft.subcategoryId !== EXPENSE_EMI_SUBCATEGORY_ID
          ? readSplit(editDraft.split, amountPaise)
          : null;
      if (shares?.problem) throw new Error(shares.problem);
      await Api.updateTransaction(editDraft.id, {
        date: editDraft.date,
        accountId: editDraft.accountId,
        method: account.type === "credit_card" ? "credit_card" : editDraft.method,
        merchant: editDraft.merchant,
        note: editDraft.note,
        typeId: editDraft.typeId,
        subcategoryId: behavior === "card_payment" ? "" : editDraft.subcategoryId,
        amountPaise,
        /* An adjustment keeps the way it already moved the balance; see savedDirection. */
        direction: lending?.direction ?? savedDirection(behavior, original?.direction),
        kind,
        transferAccountId:
          behavior === "card_payment" || editDraft.subcategoryId === SELF_TRANSFER_SUBCATEGORY_ID
            ? editDraft.transferAccountId
            : "",
        loanId: behavior === "loan" && !lending ? editDraft.loanId : "",
        loanPaymentType: behavior === "loan" && !lending && editDraft.loanId ? editDraft.loanPaymentType : undefined,
        lentLoanId,
        subscriptionId:
          editDraft.subcategoryId === AUTOPAY_SUBCATEGORY_ID ? editDraft.subscriptionId : "",
        investmentId: behavior === "investment" ? editDraft.investmentId : "",
        investmentQuantity,
        vacationId: behavior === "expense" ? editDraft.vacationId : "",
        sharedWith: shares?.sharedWith ?? []
      });
      setEditDraft(null);
      await loadPage();
      await refresh();
      showNotice("Transaction updated.");
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Could not update transaction.");
    } finally {
      setSavingEdit(false);
    }
  }

  /*
   * 720px, not the 1120px the sidebar uses.
   *
   * Those are two different questions. 1120px is where the sidebar steps in and the content
   * column narrows; 720px is where this page's own stylesheet already folds the filters behind
   * one button. Opening a sheet at a width where the stylesheet still expects an inline grid
   * would give a tablet both.
   */
  const filtersOnASheet = usePhoneWidth("(max-width: 720px)");

  function applyFilters() {
    if (!rangeIsValid) {
      showNotice("Choose a valid date range.");
      return;
    }
    loadPage();
    setFiltersOpen(false);
  }

  return (
    <div className="page-grid transactions-page">
      <PageHeader
        title="Transactions"
        actions={
          <>
            <button type="button" className="secondary-action page-import" onClick={() => setImportOpen(true)}>
              <FileSpreadsheet size={17} />
              <span>
                Import<span className="wide-only"> transactions</span>
              </span>
            </button>
            {/* A phone has this in its bar, under the thumb. */}
            {onSpeak && (
              <button type="button" className="secondary-action page-speak" onClick={onSpeak}>
                <Microphone size={17} />
                Speak
              </button>
            )}
            <button type="button" className="primary-action" data-tour="record-page" onClick={() => setAdding(true)}>
              <Plus size={17} />
              Add transaction
            </button>
          </>
        }
      />

      {adding && (
        <FormDialog title="Add transaction" wide onClose={() => setAdding(false)}>
          <TransactionEntryForm
            selectedAccountId={selectedAccountId}
            defaultAccountId={defaultAccountId}
            accounts={accounts}
            loans={loans}
            cardEmis={cardEmis}
            subscriptions={subscriptions}
            holdings={holdings}
            vacations={vacations}
            lentLoans={lentLoans}
            categoryTypes={categoryTypes}
            batchId={batchId}
            refresh={refresh}
            showNotice={showNotice}
            onDone={() => setAdding(false)}
            onCancel={() => setAdding(false)}
          />
        </FormDialog>
      )}

      {importOpen && (
        <ImportTransactionsModal
          batchId={batchId}
          onClose={() => setImportOpen(false)}
          onImported={async (count, details) => {
            setImportOpen(false);
            await refresh();
            const createdCount =
              (details?.createdAccounts?.length ?? 0) +
              (details?.createdTypes?.length ?? 0) +
              (details?.createdSubcategories?.length ?? 0);
            const limitWarning = details?.warnings?.some((warning) => warning.includes("credit limit"));
            const skippedDuplicateCount = details?.skippedDuplicateCount ?? 0;
            const affectedAccounts = details?.affectedAccounts ?? [];
            if (affectedAccounts.length === 1) {
              onAccountSelect(affectedAccounts[0].id);
            }
            showNotice(
              `Imported ${count} transaction${count === 1 ? "" : "s"}.` +
                (skippedDuplicateCount
                  ? ` Skipped ${skippedDuplicateCount} duplicate row${skippedDuplicateCount === 1 ? "" : "s"}.`
                  : "") +
                (createdCount ? ` Created ${createdCount} lookup item${createdCount === 1 ? "" : "s"}.` : "") +
                (limitWarning ? " Update new card limits in Accounts." : "")
            );
          }}
        />
      )}

      <div className="panel">
      <div className="panel-header toolbar-header">
        <div className="transactions-title">
          <h2>All transactions</h2>
        </div>
        <div className="toolbar filter-toolbar">
          <label className="search-box">
            <Search size={17} />
            <input
              /* A field with a magnifier in it does not need four words to say what it is, and
                 at 375px those four words were cut to "Search merchant or amou". What the field
                 will actually match -- merchant, note, SubType, amount -- stays in the label a
                 screen reader reads, which is where a sentence of guidance belongs. */
              placeholder="Search"
              aria-label="Search merchant, note, SubType or amount"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <button
            type="button"
            className="secondary-action filters-toggle"
            aria-expanded={filtersOpen}
            /* `aria-controls` must name something that is on the page. With the sheet it does
               not exist until the press, so the button says it opens a dialog instead. */
            aria-controls={filtersOnASheet ? undefined : "transaction-filters"}
            aria-haspopup={filtersOnASheet ? "dialog" : undefined}
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <SlidersHorizontal size={16} />
            Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
          </button>
          {/*
            * On a laptop the filters unfold along the toolbar, where there is room for six
            * tracks. On a phone they are a sheet, and this is not rendered at all -- an inline
            * panel and a sheet holding the same four fields would be two sources of the same
            * truth, and the one off screen would be the one a test found.
            */}
          {!filtersOnASheet && (
            <div id="transaction-filters" className={`filter-extra${filtersOpen ? " open" : ""}`}>
            <label className="control-field toolbar-control">
              <span className="control-label">Type</span>
              <select
                value={typeId}
                onChange={(event) => {
                  setTypeId(event.target.value);
                  setSubcategoryId("");
                }}
              >
                <option value="">All types</option>
                {categoryTypes.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="control-field toolbar-control">
              <span className="control-label">SubType</span>
              <select
                value={subcategoryId}
                onChange={(event) => setSubcategoryId(event.target.value)}
                disabled={!selectedFilterType}
              >
                <option value="">All SubTypes</option>
                {(selectedFilterType?.subcategories ?? categories).map((subcategory) => (
                  <option key={subcategory.id} value={subcategory.id}>
                    {subcategory.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="control-field toolbar-control">
              <span className="control-label">From</span>
              <input type="date" min={EARLIEST_DATE} max={LATEST_DATE} value={from} onChange={(event) => setFrom(event.target.value)} />
            </label>
            <label className="control-field toolbar-control">
              <span className="control-label">To</span>
              <input type="date" min={EARLIEST_DATE} max={LATEST_DATE} value={to} onChange={(event) => setTo(event.target.value)} />
            </label>
              <button onClick={applyFilters}>Apply</button>
            </div>
          )}
          {!filtersOnASheet && hasActiveFilters && (
            <button type="button" className="secondary-action" onClick={clearFilters}>
              <RotateCcw size={16} />
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/*
        * The phone's filters.
        *
        * Outside the toolbar, and outside the panel's flow entirely: it is portalled onto the
        * body by the dialog itself. What that buys, beyond not pushing the ledger down the
        * page, is everything the application already decided an overlay must do -- Escape, a
        * backdrop, a Tab trap, a scroll lock a phone browser honours, and focus handed back to
        * the button that opened it. None of that was true of the panel this replaces.
        */}
      {filtersOnASheet && filtersOpen && (
        <FormDialog
          title="Filter transactions"
          sheet
          onClose={() => setFiltersOpen(false)}
          footer={
            <>
              {/* Clear empties the fields and leaves the sheet open: you are usually not done
                  filtering, you are starting again. Apply is the one that closes. */}
              <button
                type="button"
                className="secondary-action"
                onClick={clearFilters}
                disabled={!hasActiveFilters}
              >
                <RotateCcw size={16} />
                Clear
              </button>
              <button type="button" className="primary-action" onClick={applyFilters}>
                Apply
              </button>
            </>
          }
        >
          <div className="filter-sheet-fields">
            <label className="control-field toolbar-control">
              <span className="control-label">Type</span>
              <select
                value={typeId}
                onChange={(event) => {
                  setTypeId(event.target.value);
                  setSubcategoryId("");
                }}
              >
                <option value="">All types</option>
                {categoryTypes.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="control-field toolbar-control">
              <span className="control-label">SubType</span>
              <select
                value={subcategoryId}
                onChange={(event) => setSubcategoryId(event.target.value)}
                disabled={!selectedFilterType}
              >
                <option value="">All SubTypes</option>
                {(selectedFilterType?.subcategories ?? categories).map((subcategory) => (
                  <option key={subcategory.id} value={subcategory.id}>
                    {subcategory.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="control-field toolbar-control">
              <span className="control-label">From</span>
              <input type="date" min={EARLIEST_DATE} max={LATEST_DATE} value={from} onChange={(event) => setFrom(event.target.value)} />
            </label>
            <label className="control-field toolbar-control">
              <span className="control-label">To</span>
              <input type="date" min={EARLIEST_DATE} max={LATEST_DATE} value={to} onChange={(event) => setTo(event.target.value)} />
            </label>
          </div>
        </FormDialog>
      )}

      {statusFilter === "uncategorized" && (
        <div className="filter-chips">
          <button
            type="button"
            className="filter-chip"
            onClick={() => setStatusFilter("")}
            aria-label="Stop showing only uncategorized transactions"
          >
            Only uncategorized
            <X size={14} />
          </button>
          <span className="helper-text">Edit a row to give it a Type and SubType.</span>
        </div>
      )}

      <div className="ledger-result-summary">
        <div className="mix-switch ledger-view-switch" role="group" aria-label="Show transactions as">
          {(["list", "calendar"] as const).map((view) => (
            <button key={view} type="button" aria-pressed={ledgerView === view} onClick={() => setLedgerView(view)}>
              {view === "list" ? "List" : "Calendar"}
            </button>
          ))}
        </div>
        {!inCalendar && (
          <span>
            Showing {visibleTransactions.length}
            {shownTotals && shownTotals.count > visibleTransactions.length ? ` of ${shownTotals.count}` : ""}{" "}
            transaction{(shownTotals?.count ?? visibleTransactions.length) === 1 ? "" : "s"}
            {selectedAccount ? ` for ${selectedAccount.name}` : ""}
          </span>
        )}
        {!inCalendar && hasMoreTransactions && <small>More history available</small>}
        {/*
          * Export sits with the line that says what is being shown, because that is exactly what
          * it writes out.
          */}
        <a
          className="secondary-action ledger-export"
          href={`/api/export/transactions.csv${exportParams ? `?${exportParams}` : ""}`}
          download
        >
          <Download size={16} />
          Export CSV
        </a>
      </div>

      {shownTileTotals && (inCalendar || (shownTotals && shownTotals.count > 0)) && (
        /*
         * The three figures are tiles, the same ones Budget Planner leads with.
         *
         * They used to be a label and three lines of running text with an Export CSV button
         * beside them, which read as a paragraph about the list rather than as the figures the
         * list adds up to. The owner asked for them to match the tiles at the top of Budget --
         * Budgeted, Spent, Left, Per day -- and they are the same kind of thing, so they are
         * now the same component.
         *
         * Export went with it. Exporting a spreadsheet is a thing done at a desk, which is the
         * reasoning already applied to Import on this page; it is still on a laptop, where it
         * sits in the page header rather than among the figures.
         */
        <section className="ledger-totals-tiles" aria-live="polite">
          <h3 className="ledger-totals-label">
            {(from || to) && !inCalendar
              ? search.trim()
                ? `Total for “${search.trim()}”`
                : "Total for these filters"
              : search.trim()
                ? `${formatMonth(tileMonth)} · “${search.trim()}”`
                : typeId || subcategoryId || selectedAccountId || statusFilter
                  ? `${formatMonth(tileMonth)} · these filters`
                  : formatMonth(tileMonth)}
          </h3>
          <div className="summary-grid ledger-total-tiles">
            {/*
              * Whole rupees, as every other headline tile in the app already shows.
              *
              * These three were the one set still printing paise, and at a third of a phone's
              * width that is three glyphs they cannot afford: on the owner's own screen "Money
              * out" read "₹12,82,056.1" with the last of it against the tile's edge. The paise
              * on a figure this size are not what the tile is for, and the row below still says
              * how many transactions it adds up.
              */}
            <SummaryCard
              label="Money out"
              value={formatINRWhole(shownTileTotals.outflowPaise)}
              countPaise={shownTileTotals.outflowPaise}
              icon={<ArrowUpRight />}
              valueClassName="amount-out"
            />
            {shownTileTotals.inflowPaise > 0 && (
              <SummaryCard
                label="Money in"
                value={formatINRWhole(shownTileTotals.inflowPaise)}
                countPaise={shownTileTotals.inflowPaise}
                icon={<ArrowDownRight />}
                valueClassName="amount-in"
              />
            )}
            {shownTileTotals.inflowPaise > 0 && shownTileTotals.outflowPaise > 0 && (
              <SummaryCard
                label="Net"
                value={signedImpactWhole(shownTileTotals.inflowPaise - shownTileTotals.outflowPaise)}
                icon={<Scale />}
                /* No caption under any of the three. The count is already on the line below
                   ("Showing 9 transactions"), and the sign and colour say which way Net runs --
                   captions here only wrapped to a second line and made the tiles ragged. */
                valueClassName={
                  shownTileTotals.inflowPaise - shownTileTotals.outflowPaise >= 0 ? "amount-in" : "amount-out"
                }
              />
            )}
          </div>
        </section>
      )}

      {/* Only once something is ticked: an empty bar would be a permanent invitation to delete. */}
      {visibleSelectedIds().length > 0 && (
        <div className="selection-bar" role="region" aria-label="Selected transactions">
          <label className="transaction-select">
            <input
              type="checkbox"
              checked={visibleSelectedIds().length === visibleTransactions.length}
              onChange={(event) =>
                setSelectedIds(event.target.checked ? visibleTransactions.map((item) => item.id) : [])
              }
              aria-label="Select every transaction shown"
            />
          </label>
          <strong>
            {visibleSelectedIds().length} selected
            {visibleSelectedIds().length === visibleTransactions.length ? " (all shown)" : ""}
          </strong>
          <button type="button" className="secondary-action" onClick={() => setSelectedIds([])}>
            Clear
          </button>
          <button
            type="button"
            className="secondary-action danger-action"
            onClick={deleteSelected}
            disabled={deletingSelection}
          >
            <Trash2 size={16} />
            {deletingSelection ? "Deleting…" : "Delete selected"}
          </button>
        </div>
      )}

      {inCalendar && (
        <TransactionsCalendar
          month={calendarMonth}
          onMonthChange={setCalendarMonth}
          filters={{
            accountId: selectedAccountId || undefined,
            search: search || undefined,
            typeId: typeId || undefined,
            subcategoryId: subcategoryId || undefined,
            status: statusFilter || undefined
          }}
          refreshKey={refreshKey}
          onShowInList={(date) => {
            setFrom(date);
            setTo(date);
            setLedgerView("list");
          }}
          hiddenIds={pendingDeleteIds}
          rowActions={(transaction) => (
            <RowActionMenu
              label={transaction.merchant || transaction.note || "this transaction"}
              actions={[
                {
                  key: "edit",
                  text: "Edit",
                  icon: <Pencil size={16} />,
                  onSelect: () => {
                    setRefundDraft(null);
                    setCalendarTarget(transaction);
                    setEditDraft(draftFromTransaction(transaction, categoryTypes, accounts));
                  }
                },
                ...(canRefund(transaction)
                  ? [
                      {
                        key: "refund",
                        text: "Refund",
                        icon: <RotateCcw size={16} />,
                        onSelect: () => {
                          setCalendarTarget(transaction);
                          startRefund(transaction);
                        }
                      }
                    ]
                  : [])
              ]}
            />
          )}
        />
      )}

      {/* The list's own forms, opened from the calendar. The list shows them in place of the row;
          the calendar's day panel is a column too narrow for them, so they come up in a dialog. */}
      {inCalendar && calendarTarget && editDraft?.id === calendarTarget.id && (
        <FormDialog title="Edit transaction" wide onClose={() => setEditDraft(null)}>
          <TransactionEditRow
            draft={editDraft}
            vacations={vacations}
            lentLoans={lentLoans}
            accounts={accounts}
            loans={loans}
            subscriptions={subscriptions}
            holdings={holdings}
            categoryTypes={categoryTypes}
            cardAccounts={cardAccounts}
            saving={savingEdit}
            onChange={setEditDraft}
            onCancel={() => setEditDraft(null)}
            onSave={saveEdit}
            onDelete={() => remove(calendarTarget)}
            onRefund={canRefund(calendarTarget) ? () => startRefund(calendarTarget) : undefined}
            onAddAgain={canAddAgain(calendarTarget) ? () => void addAgain(calendarTarget) : undefined}
          />
        </FormDialog>
      )}
      {inCalendar && calendarTarget && refundDraft?.id === calendarTarget.id && (
        <FormDialog
          title={`Refund for ${calendarTarget.merchant || "this purchase"}`}
          onClose={() => setRefundDraft(null)}
        >
          <RefundForm
            transaction={calendarTarget}
            draft={refundDraft}
            saving={savingRefund}
            onChange={setRefundDraft}
            onSave={() => void saveRefund(calendarTarget)}
            onCancel={() => setRefundDraft(null)}
            inDialog
          />
        </FormDialog>
      )}

      {!inCalendar && (
      <div className="ledger-list">
        {loadingTransactions && visibleTransactions.length === 0 ? (
          <PanelLoader label="Loading transactions" />
        ) : visibleTransactions.length === 0 ? (
          /* With nothing narrowing the list, there are simply none yet: the first-run picture, not
             "no matching", which would send the reader looking for a filter that is not set. */
          hasActiveFilters || selectedAccountId ? (
            <EmptyState text="No matching transactions." />
          ) : (
            <EmptyState text="No transactions yet. Add one, or import a statement." art={transactionsArt} />
          )
        ) : (
          groupTransactionsByDay(visibleTransactions, counted).map((day) => (
            <section className="ledger-day" key={day.date}>
              {/* One heading a day, carrying what the rows below it add up to. The rows no
                  longer each repeat the date. */}
              <h3 className="ledger-day-heading">
                <span className="ledger-day-date">{formatDayHeading(day.date)}</span>
                <span className="ledger-day-count">
                  {day.items.length} {day.items.length === 1 ? "transaction" : "transactions"}
                </span>
                <strong className={`ledger-day-net ${day.netPaise < 0 ? "amount-out" : "amount-in"}`}>
                  {day.netPaise ? signedAmount(Math.abs(day.netPaise), day.netPaise < 0 ? "outflow" : "inflow") : formatINR(0)}
                </strong>
              </h3>
              {day.items.map((transaction) => {
            const typeCategory = typeCategoryFromTransaction(transaction);
            const subTypeCategory = categoryFromTransaction(transaction);
            return (
              <div className="ledger-item" key={transaction.id}>
                {editDraft?.id === transaction.id ? (
                  <TransactionEditRow
                    draft={editDraft}
                    vacations={vacations}
                    lentLoans={lentLoans}
                    accounts={accounts}
                    loans={loans}
                    subscriptions={subscriptions}
                    holdings={holdings}
                    categoryTypes={categoryTypes}
                    cardAccounts={cardAccounts}
                    saving={savingEdit}
                    onChange={setEditDraft}
                    onCancel={() => setEditDraft(null)}
                    onSave={saveEdit}
                    onDelete={() => remove(transaction)}
                    onRefund={canRefund(transaction) ? () => startRefund(transaction) : undefined}
                    onAddAgain={canAddAgain(transaction) ? () => void addAgain(transaction) : undefined}
                  />
                ) : (
                  <LedgerRow
                    transaction={transaction}
                    subTypeCategory={subTypeCategory}
                    typeCategory={typeCategory}
                    selected={selectedIds.includes(transaction.id)}
                    onToggleSelected={() => toggleSelected(transaction.id)}
                    onRefund={canRefund(transaction) ? () => startRefund(transaction) : undefined}
                    onEdit={() => setEditDraft(draftFromTransaction(transaction, categoryTypes, accounts))}
                  />
                )}
                {refundDraft?.id === transaction.id && (
                  <RefundForm
                    transaction={transaction}
                    draft={refundDraft}
                    saving={savingRefund}
                    onChange={setRefundDraft}
                    onSave={() => void saveRefund(transaction)}
                    onCancel={() => setRefundDraft(null)}
                  />
                )}
              </div>
            );
              })}
            </section>
          ))
        )}
      </div>
      )}
      {!inCalendar && visibleTransactions.length > 0 && (
        <div className="ledger-pagination">
          <span>
            {hasMoreTransactions
              ? `Showing latest ${visibleTransactions.length}. Use More to load older transactions.`
              : visibleTransactions.length === 1
                ? "That's the only matching transaction."
                : `Showing all ${visibleTransactions.length} matching transactions.`}
          </span>
          {hasMoreTransactions && (
            <button className="secondary-action" onClick={loadMore} disabled={loadingMoreTransactions}>
              {loadingMoreTransactions ? "Loading..." : "More"}
            </button>
          )}
        </div>
      )}
      </div>
    </div>
  );
}

/* One line of the ledger. Its five parts -- the tick, the item, its tags, the amount and the
   actions -- each get a track of their own, so none of them is pushed onto a second row. */
/**
 * The actions a transaction row can take, behind one button.
 *
 * A row used to wear up to three round buttons -- refund, add again, edit -- on the line under
 * the merchant, sharing it with the tags. At 375px that line is 283px wide, and three 44px
 * targets plus their gaps took 145px of it, so the tags were trimmed to make room for furniture
 * that is only wanted on the one row in a hundred you have singled out. The owner asked for a
 * three-dot menu instead, and it buys the tags their line back.
 *
 * The menu is portalled to the body rather than rendered inside the row. The page's sections
 * carry transforms for their enter animation, and a transformed ancestor makes `position: fixed`
 * resolve against that ancestor instead of the viewport -- a menu rendered in place lands off
 * screen. This was learned the hard way once already in this codebase.
 *
 * It is positioned after it is measured, not from an estimate of its own height: the trigger's
 * rect is known before the menu exists, but how tall the menu is depends on how many actions the
 * row offers, so it is placed below the trigger, measured, and flipped above if it would hang off
 * the bottom.
 */
function RowActionMenu({
  label,
  actions
}: {
  label: string;
  actions: { key: string; text: string; icon: ReactNode; onSelect: () => void }[];
}) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuExitRef = useExitRef(menuRef);
  const menuId = useId();

  /* Closing has to put focus back where it came from, or a keyboard lands at the top of the
     document and has to walk the whole page again to get back to the row it was working on. */
  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    setAt(null);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  /*
   * Where the menu goes, recomputed from where the trigger actually is.
   *
   * Placement is not decided once at open time, because the thing it is placed against moves:
   * the page scrolls, the keyboard opens, the window turns. It is recomputed whenever any of
   * that happens, and the result is clamped into the viewport rather than reasoned about from
   * where it started -- measured at 320x700, a trigger sitting at y=731 flipped its menu to
   * y=623, which satisfies "the top is on screen" and left the bottom 33px below it.
   */
  const place = useCallback(() => {
    const trigger = triggerRef.current;
    const menu = menuRef.current;
    if (!trigger || !menu) return;
    const margin = 8;
    const t = trigger.getBoundingClientRect();
    const m = menu.getBoundingClientRect();
    let left = t.right - m.width;
    left = Math.min(Math.max(margin, left), window.innerWidth - m.width - margin);
    let top = t.bottom + 6;
    if (top + m.height > window.innerHeight - margin) top = t.top - m.height - 6;
    top = Math.min(Math.max(margin, top), Math.max(margin, window.innerHeight - m.height - margin));
    setAt({ top, left });
  }, []);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    /*
     * The first item takes focus, so the keyboard arrives inside the menu rather than behind it
     * -- without scrolling to do it.
     *
     * `focus()` scrolls whatever it has to in order to bring its target into view, and this
     * target was just placed against a trigger. The scroll it caused reached the handler below,
     * which closed the menu in the same tick it opened: measured, two of three rows driven at
     * 375px reported the menu never opening at all, because it had opened and shut again before
     * anything could look at it.
     */
    const first = menuRef.current?.querySelector<HTMLButtonElement>("[role='menuitem']");
    first?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        close(true);
        return;
      }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Home" && event.key !== "End") return;
      const items = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>("[role='menuitem']") ?? [])];
      if (!items.length) return;
      event.preventDefault();
      const here = items.indexOf(document.activeElement as HTMLButtonElement);
      const next =
        event.key === "Home" ? 0
        : event.key === "End" ? items.length - 1
        : event.key === "ArrowDown" ? (here + 1) % items.length
        : (here - 1 + items.length) % items.length;
      items[next]?.focus();
    };
    /* `pointerdown`, not `click`: a tap that opens another row's menu should close this one on
       the way down rather than leaving both open for a frame. */
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      close(false);
    };
    /*
     * Scrolling moves the trigger, so the menu follows it rather than being dismissed by it.
     * It only gives up when the row it belongs to has left the screen entirely, which is the
     * one case where staying would be a menu floating next to nothing.
     */
    const onViewportChange = () => {
      const t = triggerRef.current?.getBoundingClientRect();
      if (!t) return;
      if (t.bottom < 0 || t.top > window.innerHeight) close(false);
      else place();
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("scroll", onViewportChange, true);
    window.addEventListener("resize", onViewportChange);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("scroll", onViewportChange, true);
      window.removeEventListener("resize", onViewportChange);
    };
  }, [open, close, place]);

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        className="secondary-action row-icon-action row-menu-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`More actions for ${label}`}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((was) => !was);
        }}
      >
        <MoreVertical size={18} />
      </button>
      {open
        && portalled(
          <div
            className="row-menu"
            id={menuId}
            role="menu"
            ref={menuExitRef}
            aria-label={`Actions for ${label}`}
            /* Hidden until placed, so it is never painted at the top-left corner first. */
            style={at ? { top: at.top, left: at.left } : { top: 0, left: 0, visibility: "hidden" }}
          >
            {actions.map((action) => (
              <button
                key={action.key}
                type="button"
                role="menuitem"
                className="row-menu-item"
                onClick={(event) => {
                  event.stopPropagation();
                  close(false);
                  action.onSelect();
                }}
              >
                {action.icon}
                {action.text}
              </button>
            ))}
          </div>
        )}
    </>
  );
}

function LedgerRow({
  transaction,
  subTypeCategory,
  typeCategory,
  selected,
  onToggleSelected,
  onRefund,
  onEdit
}: {
  transaction: Transaction;
  subTypeCategory: Category;
  typeCategory: Category;
  selected: boolean;
  onToggleSelected: () => void;
  onRefund?: () => void;
  onEdit: () => void;
}) {
  const openLabel = `Open ${transaction.merchant || transaction.note || "this transaction"}`
    + ` for ${formatINR(transaction.amountPaise)} on ${formatShortDate(transaction.date)} for editing`;

  return (
    <div className={`ledger-row transaction-row-card${selected ? " selected" : ""}`}>
      {/*
        * Tapping the row opens it.
        *
        * This is a real button stretched across the row, not a click handler on the row's own
        * div and not `role="button"` on it. The row contains a checkbox and the amount's own
        * markup; giving the row a button role would make all of that presentational to a
        * screen reader, and a handler on a plain div is reachable by neither keyboard nor
        * assistive technology. A button that happens to be the size of the row is both.
        *
        * It sits behind the content and in front of nothing: the checkbox is a sibling drawn
        * above it, so a thumb on the checkbox still selects rather than opens, with no event
        * plumbing between them.
        *
        * It is rendered at every width and shown at none but this one: `display: none` by
        * default, turned on only for simple mode at phone width. A laptop keeps the Edit
        * button it already has, and a full-width invisible button over a grid row there would
        * swallow text selection for no gain.
        */}
      <button
        type="button"
        data-row-open
        className="row-open-hit"
        onClick={onEdit}
        aria-label={openLabel}
      />
      {/*
        * Two wrappers, head and foot, so a phone can lay this out as two plain flex lines and
        * leave the grid behind entirely. Both are `display: contents` at every other width, so
        * the laptop still sees the same five children and its grid is untouched.
        *
        * The amount moved up here beside the merchant, which it was always shown next to --
        * it simply used to sit after the tags in the markup. Reading order improves with it:
        * what was bought, then how much, then how it is filed.
        */}
      <div className="transaction-row-head">
      <label className="transaction-select">
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggleSelected}
          aria-label={`Select ${transaction.merchant || transaction.note || "transaction"} of ${formatINR(transaction.amountPaise)} on ${formatShortDate(transaction.date)}`}
        />
      </label>
      <div className="transaction-primary-cell">
        <strong>
          <MerchantMark transaction={transaction} />
          {transaction.merchant || transaction.note || "Untitled transaction"}
        </strong>
        {/* The date is on the day's heading above; repeating it on every row said the same
            thing a dozen times down a page. What is left is how the money moved. */}
        <span title={transaction.sharedWith.map((share) => `${share.name} ${formatINR(share.amountPaise)}`).join(", ") || undefined}>
          {methodLabel(transaction.method)}
          {transaction.sharedWith.length > 0 &&
            ` · split with ${transaction.sharedWith.length === 1 ? transaction.sharedWith[0].name : `${transaction.sharedWith.length} people`}`}
        </span>
      </div>
      <strong className={`transaction-amount-cell ${transaction.direction === "inflow" ? "amount-in" : "amount-out"}`}>
        {signedAmount(transaction.amountPaise, transaction.direction)}
        {transaction.refundedPaise > 0 && (
          <small className="refunded-note">
            {transaction.refundedPaise >= transaction.amountPaise
              ? "Fully refunded"
              : `${formatINR(transaction.refundedPaise)} refunded`}
          </small>
        )}
        {transaction.sharedWith.length > 0 && (
          <small className="refunded-note">Your share {formatINR(ownSharePaise(transaction))}</small>
        )}
      </strong>
      </div>
      <div className="transaction-row-foot">
      <div className="transaction-tag-strip" aria-label="Transaction tags">
        <TransactionTag
          tone="account"
          icon={
            <AccountMark
              accountId={transaction.accountId}
              name={transaction.accountName}
              size={14}
              fallback={accountIconForType(transaction.accountType, 13)}
            />
          }
          label={transaction.accountName}
        />
        <TransactionTag
          tone="subtype"
          icon={<CategoryLogo icon={subTypeCategory.icon} color={subTypeCategory.color} size={28} />}
          label={subTypeCategory.name}
          title={`${typeCategory.name}: ${subTypeCategory.name}`}
        />
        {cardEmiNote(transaction) && (
          <TransactionTag
            tone="subtype"
            icon={<CategoryLogo icon="emi" color="#7c3aed" size={28} />}
            label={cardEmiNote(transaction)!}
            title={`This payment settled ${cardEmiNote(transaction)} running on that card.`}
          />
        )}
      </div>
      {/*
        * One button, not three.
        *
        * Add again has left the row entirely at the owner's direction -- it keeps its place in
        * the edit form, where there is room for the words and where you have already singled
        * out the transaction you mean. Edit and Refund moved behind the menu.
        */}
      <div className="row-actions">
        <RowActionMenu
          label={transaction.merchant || transaction.note || "this transaction"}
          actions={[
            { key: "edit", text: "Edit", icon: <Pencil size={16} />, onSelect: onEdit },
            ...(onRefund
              ? [{ key: "refund", text: "Refund", icon: <RotateCcw size={16} />, onSelect: onRefund }]
              : [])
          ]}
        />
      </div>
      </div>
    </div>
  );
}

/**
 * Money back on a purchase: how much and when. Under its row in the list, and in a dialog when
 * opened from the calendar, where the dialog's title already names the purchase.
 */
function RefundForm({
  transaction,
  draft,
  saving,
  onChange,
  onSave,
  onCancel,
  inDialog = false
}: {
  transaction: Transaction;
  draft: { id: string; amount: string; date: string };
  saving: boolean;
  onChange: (draft: { id: string; amount: string; date: string }) => void;
  onSave: () => void;
  onCancel: () => void;
  inDialog?: boolean;
}) {
  return (
    <form
      className="refund-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      {!inDialog && <strong>Refund for {transaction.merchant || "this purchase"}</strong>}
      <label className="control-field">
        <span className="control-label">Amount back</span>
        <input
          inputMode="decimal"
          value={draft.amount}
          onChange={(event) => onChange({ ...draft, amount: event.target.value })}
          autoFocus
        />
      </label>
      <label className="control-field">
        <span className="control-label">Date</span>
        <input
          type="date"
          value={draft.date}
          onChange={(event) => onChange({ ...draft, date: event.target.value })}
          min={EARLIEST_DATE}
          max={todayISO()}
        />
      </label>
      <div className="refund-form-actions">
        <button type="submit" className="primary-action" disabled={saving}>
          {saving ? "Saving..." : "Save refund"}
        </button>
        <button type="button" className="secondary-action" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function TransactionEditRow({
  draft,
  lentLoans,
  accounts,
  loans,
  subscriptions,
  holdings,
  vacations,
  categoryTypes,
  cardAccounts,
  saving,
  onChange,
  onCancel,
  onSave,
  onDelete,
  onRefund,
  onAddAgain
}: {
  draft: TransactionEditDraft;
  lentLoans: LentLoan[];
  accounts: Account[];
  loans: Loan[];
  subscriptions: AutopaySubscription[];
  /** Every holding; a payment into one is offered the holdings of its own kind. */
  holdings: Investment[];
  vacations: Vacation[];
  categoryTypes: CategoryType[];
  cardAccounts: Account[];
  saving: boolean;
  onChange: (draft: TransactionEditDraft) => void;
  onCancel: () => void;
  onSave: () => void;
  onDelete: () => void;
  /* Both optional for the same reason they were optional on the row: not every transaction can
     be refunded, and not every one is worth repeating. An absent handler means an absent
     button, rather than a button that has to explain why it will not work. */
  onRefund?: () => void;
  onAddAgain?: () => void;
}) {
  const selectedAccount = accounts.find((account) => account.id === draft.accountId);
  const selectedType = categoryTypes.find((type) => type.id === draft.typeId);
  const behavior = selectedType?.behavior ?? behaviorForKind(draft.kind);
  const availableSubcategories = selectedType?.subcategories ?? [];
  const availableLoans = loans.filter((loan) => loan.subcategoryId === draft.subcategoryId);
  const isAutopaySelected = draft.subcategoryId === AUTOPAY_SUBCATEGORY_ID;
  /* The holding a payment went into, from that kind's holdings. Optional here, so an old payment
     that was never linked can still have its date or amount corrected. */
  const draftSubcategory = availableSubcategories.find((subcategory) => subcategory.id === draft.subcategoryId);
  const kindHoldings =
    behavior === "investment" && draftSubcategory
      ? holdings.filter((holding) => holdingIsOfKind(holding, draftSubcategory))
      : [];
  const linkedHolding = kindHoldings.find((holding) => holding.id === draft.investmentId);
  const linkedUnitType: PricedType | null =
    linkedHolding?.type === "gold" || linkedHolding?.type === "stocks" ? linkedHolding.type : null;
  const isExpenseSelected = behavior === "expense";
  const isSelfTransferSelected = draft.subcategoryId === SELF_TRANSFER_SUBCATEGORY_ID;
  const isLending = Boolean(lendingMovement(draft.subcategoryId));
  const selfTransferTargets = selfTransferTargetAccounts(accounts, draft.accountId);
  const availableSubscriptions = subscriptions.filter(
    (subscription) => subscription.status === "active" || subscription.id === draft.subscriptionId
  );

  return (
    <div className="transaction-edit-row">
      <div className="transaction-edit-grid">
        <label>
          Date
          <input
            type="date" min={EARLIEST_DATE} max={todayISO()}
            value={draft.date}
            onChange={(event) => onChange({ ...draft, date: event.target.value })}
          />
        </label>
        <label>
          Account
          <select
            value={draft.accountId}
            onChange={(event) => {
              const nextAccount = accounts.find((account) => account.id === event.target.value);
              onChange({
                ...draft,
                accountId: event.target.value,
                method: nextAccount?.type === "credit_card" ? "credit_card" : draft.method,
                transferAccountId:
                  isSelfTransferSelected && draft.transferAccountId === event.target.value
                    ? ""
                    : draft.transferAccountId
              });
            }}
          >
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Type
          <LogoSelect logo={selectedType}>
            <select
              value={draft.typeId}
              onChange={(event) => {
                onChange({
                  ...draft,
                  typeId: event.target.value,
                  subcategoryId: "",
                  transferAccountId: cardAccounts[0]?.id ?? "",
                  loanId: "",
                  loanPaymentType: "emi",
                  subscriptionId: "",
                  investmentId: "",
                  vacationId: ""
                });
              }}
            >
              <option value="">No Type</option>
              {categoryTypes.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name}
                </option>
              ))}
            </select>
          </LogoSelect>
        </label>
        <label>
          Method
          <select
            value={selectedAccount?.type === "credit_card" ? "credit_card" : draft.method}
            disabled={selectedAccount?.type === "credit_card"}
            onChange={(event) => onChange({ ...draft, method: event.target.value as PaymentMethod })}
          >
            <option value="upi">UPI</option>
            <option value="credit_card">Credit card</option>
            <option value="bank_transfer">Bank transfer</option>
            <option value="cash">Cash</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label>
          Merchant
          <MerchantField
            value={draft.merchant}
            onChange={(merchant) => onChange({ ...draft, merchant })}
            placeholder="Merchant"
          />
        </label>
        <label>
          Note
          <input
            value={draft.note}
            onChange={(event) => onChange({ ...draft, note: event.target.value })}
            placeholder="Optional note"
          />
        </label>
        <label>
          SubType
          {behavior === "card_payment" ? (
            <select
              value={draft.transferAccountId}
              onChange={(event) => onChange({ ...draft, transferAccountId: event.target.value })}
            >
              <option value="">Choose card</option>
              {cardAccounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </select>
          ) : (
            <LogoSelect logo={availableSubcategories.find((item) => item.id === draft.subcategoryId)}>
              <select
                value={draft.subcategoryId}
                onChange={(event) =>
                  onChange({
                    ...draft,
                    subcategoryId: event.target.value,
                    transferAccountId: "",
                    loanId: "",
                    subscriptionId: "",
                    investmentId: ""
                  })
                }
                disabled={!selectedType}
              >
                <option value="">Decide later</option>
                {availableSubcategories.map((subcategory) => (
                  <option key={subcategory.id} value={subcategory.id}>
                    {subcategory.name}
                  </option>
                ))}
              </select>
            </LogoSelect>
          )}
        </label>
        {behavior === "card_payment" && draft.cardEmiPaise > 0 && (
          /* An edit must not silently drop what this payment settled, so the installments under it
             are left alone and only stated here. Changing which EMIs a payment covered means
             recording the payment again -- the one case where that is simpler than an edit. */
          <p className="card-emi-settle-note">
            Settles {formatINR(draft.cardEmiPaise)} of EMIs on this card. Delete and re-add the payment to
            change which EMIs it covers.
          </p>
        )}
        {isSelfTransferSelected && (
          <label>
            Account
            <select
              value={draft.transferAccountId}
              onChange={(event) => onChange({ ...draft, transferAccountId: event.target.value })}
            >
              <option value="">Choose account</option>
              {selfTransferTargets.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {isAutopaySelected && (
          <label>
            Subscription
            <select
              value={draft.subscriptionId}
              onChange={(event) => onChange({ ...draft, subscriptionId: event.target.value })}
            >
              <option value="">Not linked yet</option>
              {availableSubscriptions.map((subscription) => (
                <option key={subscription.id} value={subscription.id}>
                  {subscription.name} · {formatINR(subscription.amountPaise)}
                </option>
              ))}
            </select>
          </label>
        )}
        {behavior === "investment" && draftSubcategory && (
          <label>
            Holding
            <select
              value={kindHoldings.some((holding) => holding.id === draft.investmentId) ? draft.investmentId : ""}
              onChange={(event) => onChange({ ...draft, investmentId: event.target.value })}
            >
              <option value="">Not linked yet</option>
              {kindHoldings.map((holding) => (
                <option key={holding.id} value={holding.id}>
                  {holding.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {linkedUnitType && (
          <label>
            {linkedUnitType === "gold" ? "Grams" : "Shares"}
            <input
              value={draft.units}
              onChange={(event) => onChange({ ...draft, units: event.target.value })}
              placeholder="Not recorded"
              inputMode={linkedUnitType === "gold" ? "decimal" : "numeric"}
            />
          </label>
        )}
        {isExpenseSelected && vacations.length > 0 && (
          <label className="vacation-check">
            <input
              type="checkbox"
              checked={Boolean(draft.vacationId)}
              onChange={(event) =>
                onChange({ ...draft, vacationId: event.target.checked ? draft.vacationId || vacations[0].id : "" })
              }
            />
            <span>Part of a vacation?</span>
          </label>
        )}
        {isExpenseSelected && vacations.length > 0 && draft.vacationId && (
          <label>
            Vacation
            <select
              value={draft.vacationId}
              onChange={(event) => onChange({ ...draft, vacationId: event.target.value })}
            >
              {vacations.map((vacation) => (
                <option key={vacation.id} value={vacation.id}>
                  {vacation.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {draft.subcategoryId === LOAN_REPAID_SUBCATEGORY_ID && (
          <LentLoanPicker
            lentLoans={lentLoans}
            value={draft.lentLoanId}
            onChange={(lentLoanId) => onChange({ ...draft, lentLoanId })}
          />
        )}
        {behavior === "loan" && !isLending && (
          <>
            <label>
              Linked loan
              <select
                value={draft.loanId}
                onChange={(event) => onChange({ ...draft, loanId: event.target.value })}
                disabled={!draft.subcategoryId}
              >
                <option value="">Not linked yet</option>
                {availableLoans.map((loan) => (
                  <option key={loan.id} value={loan.id}>
                    {loan.name} · {formatINR(loan.outstandingPaise)} outstanding
                  </option>
                ))}
              </select>
            </label>
            <label>
              Payment type
              <select
                value={draft.loanPaymentType}
                onChange={(event) => onChange({ ...draft, loanPaymentType: event.target.value as LoanPaymentType })}
                disabled={!draft.loanId}
              >
                <option value="emi">EMI</option>
                <option value="prepayment">Prepayment</option>
              </select>
            </label>
          </>
        )}
        <label>
          Amount
          <input
            value={draft.amount}
            onChange={(event) => onChange({ ...draft, amount: event.target.value })}
            inputMode="decimal"
            placeholder="₹0"
          />
        </label>
        {isExpenseSelected && draft.subcategoryId !== EXPENSE_EMI_SUBCATEGORY_ID && (
          <SplitWithPeople
            split={draft.split}
            onChange={(split) => onChange({ ...draft, split })}
            amount={draft.amount}
            lentLoans={lentLoans}
            transactionId={draft.id}
          />
        )}
      </div>
      <div className="transaction-edit-actions">
        <button className="secondary-action danger-action" onClick={onDelete}>
          <Trash2 size={16} />
          Delete
        </button>
        {/*
          * Refund and Add again live here now.
          *
          * On a phone they used to be two of three round icon buttons on every ledger row, and
          * those buttons were most of the reason a transaction needed two lines. They are not
          * row furniture: they are things you do to one transaction you have singled out,
          * which is exactly the state this form is. Carrying a word instead of a bare icon
          * costs nothing here, where there is room for words.
          */}
        {onRefund && (
          <button type="button" className="secondary-action" onClick={onRefund}>
            <RotateCcw size={16} />
            Refund
          </button>
        )}
        {onAddAgain && (
          <button type="button" className="secondary-action" onClick={onAddAgain}>
            <Plus size={16} />
            Add again
          </button>
        )}
        <span />
        <button className="secondary-action" onClick={onCancel}>
          Cancel
        </button>
        <button className="primary-action" onClick={onSave} disabled={saving}>
          <Check size={16} />
          {saving ? "Saving..." : "Save"}
        </button>
      </div>
    </div>
  );
}

function ImportTransactionsModal({
  batchId,
  onClose,
  onImported
}: {
  batchId: string;
  onClose: () => void;
  onImported: (
    count: number,
    details?: {
      createdAccounts?: string[];
      createdTypes?: string[];
      createdSubcategories?: string[];
      affectedAccounts?: Array<{ id: string; name: string }>;
      skippedDuplicateCount?: number;
      warnings?: string[];
    }
  ) => Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [working, setWorking] = useState(false);
  const [errors, setErrors] = useState<Array<{ row: number; message: string }>>([]);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!file) {
      setMessage("Choose an Excel .xlsx file first.");
      return;
    }

    setWorking(true);
    setErrors([]);
    setMessage("");
    try {
      const result = await Api.importTransactions(file, batchId);
      if (result.errors.length > 0) {
        setErrors(result.errors);
        setFile(null);
        setMessage("No transactions were imported. Fix the rows below, then choose the file again.");
        return;
      }
      await onImported(result.insertedCount, {
        createdAccounts: result.createdAccounts,
        createdTypes: result.createdTypes,
        createdSubcategories: result.createdSubcategories,
        affectedAccounts: result.affectedAccounts,
        skippedDuplicateCount: result.skippedDuplicateCount,
        warnings: result.warnings
      });
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not import transactions.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <FormDialog title="Import transactions" onClose={onClose}>
      <form className="import-form" onSubmit={submit}>
        <a className="secondary-action import-template-link" href={Api.importTemplateUrl()}>
          <Download size={17} />
          Download sample Excel template
        </a>

        <label className="file-upload">
          <Upload size={20} />
          <span>{file ? file.name : "Choose filled .xlsx file"}</span>
          <input
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            // Emptied first, or picking the same file again once it is corrected would not count as a change.
            onClick={(event) => {
              event.currentTarget.value = "";
            }}
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setErrors([]);
              setMessage("");
            }}
          />
        </label>

        {message && <p className="form-error">{message}</p>}
        {errors.length > 0 && (
          <div className="import-errors">
            {errors.slice(0, 8).map((error) => (
              <div key={`${error.row}-${error.message}`}>
                <strong>Row {error.row}</strong>
                <span>{error.message}</span>
              </div>
            ))}
            {errors.length > 8 && <p className="helper-text">{errors.length - 8} more row errors.</p>}
          </div>
        )}

        <div className="confirm-actions">
          <button type="button" className="secondary-action" onClick={onClose} disabled={working}>
            Cancel
          </button>
          <button className="primary-action" disabled={working}>
            <Upload size={16} />
            {working ? "Importing..." : "Import"}
          </button>
        </div>
      </form>
    </FormDialog>
  );
}

function ReportsPage({
  selectedAccountId,
  categoryTypes,
  refreshKey,
  onNavigate
}: {
  selectedAccountId: string;
  categoryTypes: CategoryType[];
  refreshKey: number;
  onNavigate: Navigate;
}) {
  const initialMonth = currentMonth();
  const [from, setFrom] = useState(`${initialMonth}-01`);
  const [to, setTo] = useState(monthEndForInput(initialMonth));
  const [report, setReport] = useState<MonthlyReport | null>(null);
  const [reportError, setReportError] = useState("");
  const [reportRetryKey, setReportRetryKey] = useState(0);
  const [selectedTypeId, setSelectedTypeId] = useState("");
  const rangeIsValid = from <= to;

  useEffect(() => {
    if (!rangeIsValid) {
      setReport(null);
      setReportError("");
      return;
    }

    let active = true;
    setReport(null);
    setReportError("");
    Api.monthlyReport(selectedAccountId || undefined, from.slice(0, 7), from, to)
      .then((nextReport) => {
        if (active) setReport(nextReport);
      })
      .catch((error: unknown) => {
        if (active) {
          setReportError(error instanceof Error ? error.message : "Could not load this report.");
        }
      });

    return () => {
      active = false;
    };
  }, [from, rangeIsValid, reportRetryKey, selectedAccountId, refreshKey, to]);

  useEffect(() => {
    if (!report?.types.length) {
      setSelectedTypeId("");
      return;
    }
    if (!selectedTypeId || !report.types.some((type) => type.typeId === selectedTypeId)) {
      setSelectedTypeId(report.types[0].typeId);
    }
  }, [report, selectedTypeId]);

  const selectedType = report?.types.find((type) => type.typeId === selectedTypeId) ?? report?.types[0];

  return (
    <div className="page-grid">
      <Panel
        title="By category"
      >
        {/*
          * One period, one place to set it.
          *
          * There were three: a pair of date inputs in the panel header, a month stepper, and
          * four preset pills -- all writing the same two values, stacked one above the other,
          * and together the reason the first figure on a phone sat 600px down the page. The
          * presets and the stepper cover what is actually asked for; the exact range is behind
          * the last pill, one tap away, for the fortnight nobody has a preset for.
          */}
        <ReportPeriodBar
          from={from}
          to={to}
          onChange={(nextFrom, nextTo) => {
            setFrom(nextFrom);
            setTo(nextTo);
          }}
        />
        {!rangeIsValid ? (
          <EmptyState text="Choose a valid date range." />
        ) : reportError ? (
          <div className="stacked-empty-state">
            <EmptyState text={reportError} />
            <button type="button" className="secondary-action" onClick={() => setReportRetryKey((key) => key + 1)}>
              <RotateCcw size={17} />
              Retry
            </button>
          </div>
        ) : !report ? (
          <PanelLoader label="Loading report" />
        ) : (
          <>
            <p className="helper-text report-range">
              {formatShortDate(report.start)} to {formatShortDate(report.end)}
            </p>
            <div className="report-chart-grid">
              <OutflowMixChart
                types={report.types}
                onTypeClick={(typeId) => onNavigate("transactions", { typeId, from: report.start, to: report.end })}
              />
              <ReportTypeAnalytics
                types={report.types}
                selectedTypeId={selectedType?.typeId ?? ""}
                onSelect={setSelectedTypeId}
                onSubTypeClick={(typeId, subcategoryId) =>
                  onNavigate("transactions", { typeId, subcategoryId, from: report.start, to: report.end })
                }
              />
            </div>
          </>
        )}
      </Panel>

      {/* Full width each, one over the other: twelve months of several lines need the room, and side
          by side each had half of it. */}
      <Panel title="Trends">
        <TrendsReport
          accountId={selectedAccountId}
          categoryTypes={categoryTypes}
          refreshKey={refreshKey}
          onOpen={(filters) => onNavigate("transactions", filters)}
        />
      </Panel>
      <Panel title="Budget vs actual">
        <BudgetReport
          accountId={selectedAccountId}
          categoryTypes={categoryTypes}
          refreshKey={refreshKey}
          onOpen={(filters) => onNavigate("transactions", filters)}
          onPlan={() => onNavigate("budgets")}
        />
      </Panel>
    </div>
  );
}

function boundedPercent(value: number, total: number) {
  if (total <= 0) return 0;
  return Math.round((value / total) * 100);
}

function TrendChart({ points }: { points: Array<{ label: string; amountPaise: number }> }) {
  const width = 760;
  const height = 360;
  const amounts = points.map((point) => point.amountPaise);
  const belowZero = amounts.some((amount) => amount < 0);
  /* A figure below zero is written under its point, so the lowest needs a line of room above the
     month names. */
  const pad = { top: 30, right: 14, bottom: belowZero ? 72 : 32, left: 14 };
  const innerWidth = width - pad.left - pad.right;
  const innerHeight = height - pad.top - pad.bottom;
  const scale = trendScale(amounts, innerHeight);
  const step = innerWidth / points.length;
  const baseline = pad.top + innerHeight;
  const zero = pad.top + scale(0);

  const centers = points.map((point, index) => ({
    ...point,
    x: pad.left + step * index + step / 2,
    y: pad.top + scale(point.amountPaise)
  }));

  return (
    <svg className="trend-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Trend chart">
      {/* Only the zero line once something is below it: a faint quarter line beside it reads as a second zero. */}
      {(belowZero ? [] : [0.25, 0.5, 0.75]).map((fraction) => (
        <line
          key={fraction}
          className="trend-gridline"
          x1={pad.left}
          x2={width - pad.right}
          y1={baseline - innerHeight * fraction}
          y2={baseline - innerHeight * fraction}
        />
      ))}
      <line className="trend-axis" x1={pad.left} x2={width - pad.right} y1={zero} y2={zero} />
      {belowZero && (
        <text className="trend-axis-zero" x={pad.left} y={zero - 6}>
          ₹0
        </text>
      )}

      <polyline
        className="trend-line"
        pathLength={1}
        stroke="var(--thread)"
        points={centers.map((point) => `${point.x},${point.y}`).join(" ")}
      />
      {centers.map((point, index) => (
        <g key={point.label} className="chart-mark" style={{ "--i": index } as React.CSSProperties}>
          <title>{`${point.label}: ${formatINR(point.amountPaise)}`}</title>
          <circle cx={point.x} cy={point.y} r={4.5} fill="var(--thread)" />
        </g>
      ))}

      {centers.map((point) => (
        <g key={`labels-${point.label}`}>
          {point.amountPaise !== 0 && (
            <text
              className={point.amountPaise < 0 ? "trend-value over" : "trend-value"}
              x={point.x}
              y={point.amountPaise < 0 ? point.y + 9 : point.y - 9}
              dy={point.amountPaise < 0 ? "0.8em" : undefined}
              textAnchor="middle"
            >
              {compactINR(point.amountPaise)}
            </text>
          )}
          <text className="trend-label" x={point.x} y={height - 10} textAnchor="middle">
            {point.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

const PAYMENT_HISTORY_MONTHS = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC"
];

/**
 * What went onto one credit card, month by month.
 *
 * The owner asked for a card's history and pointed at a screen of bars under month labels, the
 * newest picked out with its figure and a dashed average behind them. This is that, built from
 * the card's own spending: purchases, charges and EMIs booked to it, less anything refunded back.
 *
 * Two things are said on the panel rather than assumed. The months are **calendar** months,
 * because this application has no statement cycle and a reader whose bank bills on the 18th
 * would otherwise read these as their bills. And the average covers the **completed** months
 * only, because the current one is part-finished and would drag a line that exists to be
 * compared against -- the figure itself says so when you hover it.
 *
 * It fetches only once opened. A closed card costs nothing, which is the point of a disclosure
 * on a page that can hold several of them.
 */
function CardSpendChart({ accountId, accountName }: { accountId: string; accountName: string }) {
  const [history, setHistory] = useState<CardSpendHistory | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    let active = true;
    setState("loading");
    Api.cardSpendHistory(accountId)
      .then((data) => {
        if (!active) return;
        setHistory(data);
        setState("ready");
      })
      .catch(() => {
        if (active) setState("failed");
      });
    return () => {
      active = false;
    };
  }, [accountId]);

  if (state === "loading") return <PanelLoader label={`Loading ${accountName} history`} />;
  if (state === "failed" || !history) {
    return <p className="card-history-empty">That history could not be loaded just now.</p>;
  }

  const months = history.months;
  const peak = Math.max(...months.map((month) => month.spentPaise), history.averagePaise ?? 0);
  if (peak <= 0) {
    return (
      <p className="card-history-empty">
        Nothing has gone onto {accountName} in the last {months.length} months.
      </p>
    );
  }

  /* Bars are measured against the tallest thing on the plot, the average line included, so the
     line can never sit above the frame it is drawn in. */
  const height = (paise: number) => `${Math.max((paise / peak) * 100, paise > 0 ? 2 : 0)}%`;
  const latest = months.length - 1;
  /* Six long figures do not fit side by side on a narrow card; past that they shorten together. */
  const longest = Math.max(...months.map((month) => formatINRWhole(month.spentPaise).length));

  return (
    <div className="card-history">
      <div className="card-history-head">
        <span className="card-history-title">Spent on this card</span>
        <span className="card-history-note">
          {history.averagePaise !== null ? (
            <>
              <i aria-hidden="true" />
              Avg. {formatINRWhole(history.averagePaise)} a month
            </>
          ) : (
            "By calendar month"
          )}
        </span>
      </div>

      {/*
        * The bars have a box of their own, and the average line is drawn inside it, so a bar and
        * the line are measured against the same height. The figure above a bar hangs off that
        * bar: only the latest used to carry one, in a row at the top, which left every earlier
        * month as a shape with no amount -- and on a phone there is no hover to ask it.
        */}
      <div className={`card-history-plot${longest >= 10 ? " is-longer" : longest >= 9 ? " is-long" : ""}`}>
        <div className="card-history-row card-history-tracks">
          {history.averagePaise !== null && (
            <div
              className="card-history-average"
              style={{ bottom: height(history.averagePaise) }}
              title={`The average of the ${history.averagedMonths} completed months since you started using this card. This month is still running, so it is left out.`}
            />
          )}
          {months.map((month, index) => (
            <div className="card-history-track" key={month.month}>
              {month.spentPaise > 0 && (
                <span className="card-history-value" style={{ bottom: height(month.spentPaise) }} aria-hidden="true">
                  <span className="is-full">{formatINRWhole(month.spentPaise)}</span>
                  <span className="is-short">{compactINR(month.spentPaise)}</span>
                </span>
              )}
              <div
                className={`card-history-bar${index === latest ? " is-latest" : ""}`}
                style={{ height: height(month.spentPaise) }}
                role="img"
                aria-label={`${formatMonthShort(month.month)}: ${formatINRWhole(month.spentPaise)}`}
                title={`${formatMonthShort(month.month)}: ${formatINRWhole(month.spentPaise)}`}
              />
            </div>
          ))}
        </div>

        <div className="card-history-row card-history-labels">
          {months.map((month) => (
            <span key={month.month}>{formatMonthShort(month.month)}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

function PaymentHistoryGrid({
  source,
  id
}: {
  source: "loan" | "autopay" | "mutual_fund";
  id: string;
}) {
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [months, setMonths] = useState<boolean[]>(() => Array.from({ length: 12 }, () => false));
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Api.paymentHistory(source, id, year)
      .then((history: PaymentHistory) => {
        if (!active) return;
        const next = Array.from({ length: 12 }, (_, index) => Boolean(history.months?.[index]));
        setMonths(next);
      })
      .catch(() => {
        if (active) setMonths(Array.from({ length: 12 }, () => false));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [source, id, year]);

  return (
    <div className="payment-history">
      <div className="payment-history-header">
        <span className="payment-history-title">Payment history</span>
        <div className="payment-history-stepper">
          <button
            type="button"
            aria-label="Previous year"
            onClick={() => setYear((value) => value - 1)}
          >
            <ChevronLeft size={16} />
          </button>
          <span className="payment-history-year">{year}</span>
          <button
            type="button"
            aria-label="Next year"
            onClick={() => setYear((value) => value + 1)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div className="payment-history-grid" aria-busy={loading}>
        {PAYMENT_HISTORY_MONTHS.map((label, index) => {
          const paid = months[index];
          return (
            <div className="payment-history-cell" key={label}>
              <span
                className={`payment-history-circle${paid ? " is-paid" : ""}`}
                aria-label={`${label} ${paid ? "paid" : "not paid"}`}
              >
                {paid ? <Check size={18} strokeWidth={3} /> : null}
              </span>
              <span className="payment-history-month">{label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * What an amount looks like in a budget input: whole rupees when it is whole rupees, because
 * "25000" is what someone would have typed and "25000.00" is what a machine would have.
 */
export function budgetAmountInput(paise: number) {
  return paise % 100 === 0 ? String(Math.round(paise / 100)) : (paise / 100).toFixed(2);
}

/**
 * Last month, offered rather than recounted.
 *
 * Shown on any month still missing some of last month's lines, not only an empty one: the common
 * case is a month part-planned, where the rest of last month's plan is exactly what is missing.
 * The button states the count and the month so pressing it holds no surprise. Once this month
 * carries every line last month had, the row goes: there is nothing to do, so nothing to show.
 */
export function CopyLastMonthRow({
  previousPlan,
  busy,
  onCopy
}: {
  previousPlan: BudgetPlan["previousPlan"];
  busy: boolean;
  onCopy: () => void;
}) {
  // Last month had no plan, or this month already has all of it: nothing to offer.
  if (previousPlan.lineCount === 0 || previousPlan.missingCount === 0) {
    return null;
  }
  const { missingCount, lineCount, missingAmountPaise, month } = previousPlan;
  return (
    <div className="budget-copy-row">
      <div className="budget-copy-copy">
        <strong>Same as last month</strong>
        <span>
          {`${missingCount} of ${formatMonth(month)}'s ${lineCount} line${lineCount === 1 ? "" : "s"} ${
            missingCount === 1 ? "is" : "are"
          } not set here yet, worth ${formatINR(missingAmountPaise)}.`}
        </span>
      </div>
      <button type="button" className="secondary-action budget-copy-button" onClick={onCopy} disabled={busy}>
        <RotateCcw size={17} />
        {`Copy ${missingCount} line${missingCount === 1 ? "" : "s"}`}
      </button>
    </div>
  );
}

/**
 * The two figures that answer "how much?" without arithmetic: what this category was budgeted
 * last month, and what it actually cost. Each is a button that fills the amount in, so the
 * common answer -- the same as last time -- costs one press.
 */
export function PreviousMonthHints({
  month,
  budgetPaise,
  actualPaise,
  onUse
}: {
  month: string;
  budgetPaise: number;
  actualPaise: number;
  onUse: (paise: number) => void;
}) {
  const label = formatMonth(month);
  if (budgetPaise <= 0 && actualPaise <= 0) {
    return <p className="budget-last-month">Nothing budgeted or spent here in {label}.</p>;
  }
  return (
    <p className="budget-last-month">
      <span className="budget-last-month-label">{label}</span>
      {budgetPaise > 0 ? (
        <button
          type="button"
          className="budget-hint-chip"
          aria-label={`Use the ${formatINR(budgetPaise)} budgeted in ${label}`}
          onClick={() => onUse(budgetPaise)}
        >
          <span>Budgeted</span>
          <strong>{formatINR(budgetPaise)}</strong>
        </button>
      ) : (
        <span className="budget-hint-chip is-empty">
          <span>Budgeted</span>
          <strong>Nothing</strong>
        </span>
      )}
      {actualPaise > 0 ? (
        <button
          type="button"
          className="budget-hint-chip"
          aria-label={`Use the ${formatINR(actualPaise)} spent in ${label}`}
          onClick={() => onUse(actualPaise)}
        >
          <span>Spent</span>
          <strong>{formatINR(actualPaise)}</strong>
        </button>
      ) : (
        <span className="budget-hint-chip is-empty">
          <span>Spent</span>
          <strong>Nothing</strong>
        </span>
      )}
    </p>
  );
}

/**
 * Everything the planner shows once the plan has arrived.
 *
 * Split out from the page so it can be rendered against a plan rather than against a server: the
 * question "is the copy action offered on a month that already has lines" is answered by handing
 * this a plan that has lines, which is not a question the fetching page can be asked.
 */
/**
 * A page's own header: what it is, how it is going, and what can be done here.
 *
 * The shell prints the page's name in the top bar for every other page; a page that renders this
 * is named once, in its own body, the way the reference has it.
 */
/** Where a page's title and its actions land in the shell. */
const PAGE_TITLE_SLOT = "page-title-slot";
const PAGE_ACTIONS_SLOT = "page-actions-slot";

/** The Overview is titled with the month it is about, the year a step quieter. */
function MonthTitle({ month }: { month: string }) {
  const [name, year] = formatMonth(month).split(" ");
  return (
    <h1>
      {name} <span>{year}</span>
    </h1>
  );
}

export function PageHeader({
  title,
  actions
}: {
  title: string;
  actions?: ReactNode;
}) {
  /*
   * Title on the left, the way to add on the right, and nothing in between. There was a line of
   * prose under the title -- how far into the month, what was over, what nothing-yet looked like
   * -- and the owner asked for it gone: the tiles under it already carry those readings as
   * figures, so the sentence was saying a second time what the page was about to show.
   */
  const [slots, setSlots] = useState<{ title: HTMLElement; actions: HTMLElement } | null>(null);
  useLayoutEffect(() => {
    const titleSlot = document.getElementById(PAGE_TITLE_SLOT);
    const actionsSlot = document.getElementById(PAGE_ACTIONS_SLOT);
    setSlots(titleSlot && actionsSlot ? { title: titleSlot, actions: actionsSlot } : null);
  }, []);

  /* Every page's title and actions sit on the one line at the top of the shell, beside the
     controls that line already carries. Rendered off the browser, there is no shell to put them
     in, so they stay where they are. */
  if (slots) {
    return (
      <>
        {createPortal(<h1>{title}</h1>, slots.title)}
        {actions ? createPortal(actions, slots.actions) : null}
      </>
    );
  }
  return (
    <header className="page-header">
      <div className="page-header-copy">
        <h1>{title}</h1>
      </div>
      {actions ? <div className="page-header-actions">{actions}</div> : null}
    </header>
  );
}

/**
 * Days of the planned month still to spend in, counting today.
 *
 * `dayOfMonth` is 0 for a month that has not started and pins to the last day for one already
 * finished, so the month's own end date is what separates "the last day" from "long over".
 */
export function budgetDaysLeft(plan: BudgetPlan): number {
  if (plan.asOfDate > plan.end) {
    return 0;
  }
  if (plan.dayOfMonth === 0) {
    return plan.daysInMonth;
  }
  return plan.daysInMonth - plan.dayOfMonth + 1;
}

/** What is left, spread over the days left -- zero when there is nothing left or nowhere to put it. */
export function budgetPerDayPaise(plan: BudgetPlan): number {
  const days = budgetDaysLeft(plan);
  if (days <= 0 || plan.totals.remainingPaise <= 0) {
    return 0;
  }
  return Math.round(plan.totals.remainingPaise / days);
}


/** The note under each of the four tiles, worked out from the plan rather than written in. */
export function budgetTileNotes(plan: BudgetPlan) {
  const daysLeft = budgetDaysLeft(plan);
  const ofPlan =
    plan.totals.amountPaise > 0
      ? Math.round((plan.totals.actualPaise / plan.totals.amountPaise) * 100)
      : 0;
  return {
    budgeted: plan.lines.length === 1 ? "1 category" : `${plan.lines.length} categories`,
    spent:
      plan.totals.amountPaise > 0
        ? `${ofPlan}% of the plan, ${plan.elapsedPercent}% of the month`
        : `${plan.elapsedPercent}% of the month`,
    left: daysLeft === 0 ? "the month is done" : daysLeft === 1 ? "for 1 day" : `for ${daysLeft} days`,
    perDay:
      plan.totals.amountPaise === 0
        ? "no budget yet"
        : plan.totals.remainingPaise < 0
        ? "already past the plan"
        : plan.totals.remainingPaise === 0
        ? "nothing left to spend"
        : daysLeft === 0
          ? "the month is done"
          : "to land on plan"
  };
}

/**
 * The word on the pill. The application keeps four statuses and the reference's pill has three
 * colours, so the two middle ones share a word -- the longer label stays as the title, for
 * anyone who wants to know which of the two it is.
 */
export function budgetPillWord(status: BudgetLine["status"]): string {
  return status === "over" ? "Over" : status === "safe" ? "On track" : "Close";
}

/**
 * The name on a card's face: the SubType alone.
 *
 * A line's full name is "Expense / Groceries", and at a quarter of the page width the Type in
 * front of it wraps every card onto two lines for a word that is "Expense" on all of them. The
 * full name stays on the card's own label and on the dialog that edits it.
 */
export function budgetCardName(line: BudgetLine): string {
  if (line.scopeType !== "subcategory") {
    return line.name;
  }
  const cut = line.name.lastIndexOf(" / ");
  return cut === -1 ? line.name : line.name.slice(cut + 3);
}

/** What one line leaves to spend a day, or the plain fact that it leaves nothing. */
export function budgetCardRate(line: BudgetLine, daysLeft: number): string {
  if (line.remainingPaise <= 0) {
    return "Nothing left this month";
  }
  if (daysLeft <= 0) {
    return "The month is done";
  }
  /* Whole rupees. A rate is an answer to "roughly how much a day", and ₹1,947.37 answers a
     question nobody asked. */
  return `${formatINRWhole(Math.round(line.remainingPaise / daysLeft))} a day`;
}

export function BudgetPlanBody({
  plan,
  saving,
  subScopes,
  subKey,
  selectedScope,
  amount,
  adding,
  onSubKeyChange,
  onAmountChange,
  onAddingChange,
  onAdd,
  onCopyPreviousMonth,
  onStartEdit
}: {
  plan: BudgetPlan;
  saving: boolean;
  subScopes: BudgetScope[];
  subKey: string;
  selectedScope: BudgetScope | null;
  amount: string;
  adding: boolean;
  onSubKeyChange: (key: string) => void;
  onAmountChange: (amount: string) => void;
  onAddingChange: (open: boolean) => void;
  onAdd: (event: FormEvent) => void;
  onCopyPreviousMonth: () => void;
  onStartEdit: (line: BudgetLine) => void;
}) {
  const notes = budgetTileNotes(plan);
  const daysLeft = budgetDaysLeft(plan);
  return (
    <>
      <div className="summary-grid budget-tiles">
        <SummaryCard
          label="Budgeted"
          value={formatINRWhole(plan.totals.amountPaise)}
          countPaise={plan.totals.amountPaise}
          icon={<PiggyBank />}
          note={<small>{notes.budgeted}</small>}
        />
        <SummaryCard
          label="Spent"
          value={formatINRWhole(plan.totals.actualPaise)}
          countPaise={plan.totals.actualPaise}
          icon={<BarChart3 />}
          tone={budgetSummaryTone(plan)}
          note={<small>{notes.spent}</small>}
        />
        <SummaryCard
          label="Left"
          value={formatINRWhole(plan.totals.remainingPaise)}
          countPaise={plan.totals.remainingPaise}
          icon={<WalletCards />}
          tone={plan.totals.remainingPaise < 0 ? "warning" : "good"}
          note={<small>{notes.left}</small>}
        />
        <SummaryCard
          label="Per day"
          value={formatINRWhole(budgetPerDayPaise(plan))}
          countPaise={budgetPerDayPaise(plan)}
          icon={<TrendingUp />}
          note={<small>{notes.perDay}</small>}
        />
      </div>

      <CopyLastMonthRow previousPlan={plan.previousPlan} busy={saving} onCopy={onCopyPreviousMonth} />

      {/* The budgets, and the way to start another one, in one grid -- the reference puts its
          dashed card after the last budget rather than in a section of its own. */}
      <div className="budget-grid">
        {plan.lines.map((line) => (
          <BudgetLineCard
            key={line.id}
            line={line}
            elapsedPercent={plan.elapsedPercent}
            daysLeft={daysLeft}
            onStartEdit={() => onStartEdit(line)}
          />
        ))}
        <button type="button" className="budget-add-card" onClick={() => onAddingChange(true)}>
          <Plus size={20} />
          <strong>Add a budget</strong>
          <span>Groceries, rent, anything</span>
        </button>
      </div>

      {adding && (
        <FormDialog title="New budget" onClose={() => onAddingChange(false)}>
          {/* stack-form alone: budget-add-form is the three-column row this used to be laid out
              as inline, and inside a dialog it put the fields shoulder to shoulder. */}
          <form className="stack-form" onSubmit={onAdd}>
            <label>
              SubType
              <select
                autoFocus
                value={subKey}
                onChange={(event) => onSubKeyChange(event.target.value)}
                disabled={!subScopes.length}
              >
                {subScopes.length === 0 && <option value="">No SubTypes available</option>}
                {subScopes.map((scope) => (
                  <option key={budgetScopeKey(scope)} value={budgetScopeKey(scope)}>
                    {budgetSubLabel(scope)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Amount for {formatMonth(plan.month)}
              <input
                inputMode="decimal"
                value={amount}
                onChange={(event) => onAmountChange(event.target.value)}
                placeholder="25000"
              />
            </label>
            {selectedScope && (
              <PreviousMonthHints
                month={plan.previousMonth}
                budgetPaise={selectedScope.previousBudgetPaise}
                actualPaise={selectedScope.previousActualPaise}
                onUse={(paise) => onAmountChange(budgetAmountInput(paise))}
              />
            )}
            <div className="loan-form-actions">
              <button
                type="button"
                className="secondary-action"
                onClick={() => onAddingChange(false)}
                disabled={saving}
              >
                Cancel
              </button>
              <button className="primary-action" type="submit" disabled={saving || !subScopes.length}>
                <Plus size={17} />
                Add budget
              </button>
            </div>
          </form>
        </FormDialog>
      )}
    </>
  );
}

function BudgetPlannerPage({
  refreshKey,
  refresh,
  showNotice,
  requestConfirm
}: {
  refreshKey: number;
  /** Reads the whole app again, this plan with it: the bell warns about budgets too. */
  refresh: () => Promise<void>;
  showNotice: (message: string) => void;
  requestConfirm: (request: ConfirmRequest) => void;
}) {
  const [month, setMonth] = useState(currentMonth());
  const [plan, setPlan] = useState<BudgetPlan | null>(null);
  const [error, setError] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const [subKey, setSubKey] = useState("");
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [adding, setAdding] = useState(false);
  const [editAmount, setEditAmount] = useState("");

  // Budgets are planned per Expense SubType only (no whole-Type budgets).
  const selectedScope = useMemo(
    () => (plan?.availableScopes ?? []).find((scope) => budgetScopeKey(scope) === subKey) ?? null,
    [plan, subKey]
  );
  const subScopes = useMemo(
    () =>
      (plan?.availableScopes ?? []).filter(
        (scope) => scope.scopeType === "subcategory" && scope.behavior === "expense"
      ),
    [plan]
  );

  const loadPlan = useCallback(async () => {
    setPlan(null);
    setError("");
    try {
      setPlan(await Api.budgetPlan(month));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load budget plan.");
    }
  }, [month]);

  useEffect(() => {
    void loadPlan();
  }, [loadPlan, retryKey, refreshKey]);

  useEffect(() => {
    if (!subScopes.length) {
      setSubKey("");
      return;
    }
    if (!subScopes.some((scope) => budgetScopeKey(scope) === subKey)) {
      setSubKey(budgetScopeKey(subScopes[0]));
    }
  }, [subScopes, subKey]);

  async function addBudget(event: FormEvent) {
    event.preventDefault();
    const scope = subScopes.find((item) => budgetScopeKey(item) === subKey);
    if (!scope) {
      showNotice("Choose a budget line.");
      return;
    }
    const amountPaise = parseAmountToPaise(amount);
    if (amountPaise <= 0) {
      showNotice("Enter a budget amount.");
      return;
    }
    setSaving(true);
    try {
      await Api.createBudgetLine({ month, scopeType: scope.scopeType, scopeId: scope.scopeId, amountPaise });
      setAmount("");
      setAdding(false);
      await refresh();
      showNotice("Budget added.");
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Could not add budget.");
    } finally {
      setSaving(false);
    }
  }

  /* Takes whatever of last month's plan this month does not have. Additive and line-by-line
     reversible, so it asks nothing first; the button already said what it would do, and the
     notice says what it did. */
  async function copyPreviousMonth() {
    setSaving(true);
    try {
      const result = await Api.copyPreviousBudget(month);
      await refresh();
      showNotice(
        result.copiedCount === 0
          ? `${formatMonth(result.fromMonth)} has nothing left to copy.`
          : `Copied ${result.copiedCount} budget line${result.copiedCount === 1 ? "" : "s"} from ${formatMonth(result.fromMonth)}. Adjust any amounts below.`
      );
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Could not copy last month's budget.");
    } finally {
      setSaving(false);
    }
  }

  async function saveEdit(line: BudgetLine) {
    const amountPaise = parseAmountToPaise(editAmount);
    if (amountPaise <= 0) {
      showNotice("Enter a budget amount.");
      return;
    }
    setSaving(true);
    try {
      await Api.updateBudgetLine(line.id, { amountPaise });
      setEditingId("");
      setEditAmount("");
      await refresh();
      showNotice("Budget updated.");
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Could not update budget.");
    } finally {
      setSaving(false);
    }
  }

  function cancelEdit() {
    setEditingId("");
    setEditAmount("");
  }

  /* The line being edited, read back out of the freshly loaded plan so the dialog shows what the
     server has rather than what was on screen when Edit was pressed. */
  const editingLine = plan?.lines.find((line) => line.id === editingId) ?? null;

  function remove(line: BudgetLine) {
    requestConfirm({
      message: "Remove this budget line?",
      detail: `${line.name} will be removed from ${formatMonth(line.month)}. Transactions and reports stay unchanged.`,
      confirmLabel: "Remove",
      tone: "danger",
      onConfirm: async () => {
        try {
          await Api.deleteBudgetLine(line.id);
          await refresh();
          showNotice("Budget removed.");
        } catch (err) {
          showNotice(err instanceof Error ? err.message : "Could not remove budget.");
        }
      }
    });
  }

  return (
    <div className="page-grid budget-page">
      <PageHeader
        title="Budget Planner"
        actions={
          <>
            <div className="budget-month-picker">
              <label className="control-field budget-month-control">
                <span className="control-label">Month</span>
                <select
                  value={splitMonth(month).month}
                  onChange={(event) => setMonth(monthValue(splitMonth(month).year, Number(event.target.value)))}
                >
                  {MONTH_CHOICES.map((choice) => (
                    <option key={choice.value} value={choice.value}>
                      {choice.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="control-field budget-year-control">
                <span className="control-label">Year</span>
                <select
                  value={splitMonth(month).year}
                  onChange={(event) => setMonth(monthValue(Number(event.target.value), splitMonth(month).month))}
                >
                  {yearChoices(splitMonth(month).year).map((year) => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <button
              type="button"
              className="primary-action"
              onClick={() => setAdding(true)}
              disabled={!plan || !subScopes.length}
            >
              <Plus size={17} />
              New budget
            </button>
          </>
        }
      />

      {error ? (
        <div className="stacked-empty-state">
          <EmptyState text={error} />
          <button type="button" className="secondary-action" onClick={() => setRetryKey((key) => key + 1)}>
            <RotateCcw size={17} />
            Retry
          </button>
        </div>
      ) : !plan ? (
        <PanelLoader label="Loading budget" />
      ) : (
        <BudgetPlanBody
          plan={plan}
          saving={saving}
          subScopes={subScopes}
          subKey={subKey}
          selectedScope={selectedScope}
          amount={amount}
          adding={adding}
          onSubKeyChange={setSubKey}
          onAmountChange={setAmount}
          onAddingChange={setAdding}
          onAdd={addBudget}
          onCopyPreviousMonth={() => void copyPreviousMonth()}
          onStartEdit={(line) => {
            setEditingId(line.id);
            setEditAmount(budgetAmountInput(line.amountPaise));
          }}
        />
      )}

      {editingLine && (
        <BudgetEditDialog
          line={editingLine}
          amount={editAmount}
          saving={saving}
          onAmountChange={setEditAmount}
          onSave={() => void saveEdit(editingLine)}
          /* The editor closes before the question is asked. Stacked on top of the dialog the
             confirmation could be seen but not pressed -- its button took a mousedown, the
             dialog's focus trap pulled focus back, and no click ever landed. Driving it is what
             found that; one modal at a time is the fix and the better thing besides. */
          onDelete={() => {
            const target = editingLine;
            cancelEdit();
            remove(target);
          }}
          onClose={cancelEdit}
        />
      )}
    </div>
  );
}

/**
 * One budget, as the reference draws it: everything on the face, nothing behind a disclosure.
 *
 * The bar carries two things -- how much of the budget has gone, and how much of the month has.
 * A fill short of the marker is a line running under; a fill past it is one running ahead.
 */
export function BudgetLineCard({
  line,
  elapsedPercent,
  daysLeft,
  onStartEdit
}: {
  line: BudgetLine;
  elapsedPercent: number;
  daysLeft: number;
  onStartEdit: () => void;
}) {
  const filled = Math.min(Math.max(line.usedPercent, 0), 100);
  const over = line.remainingPaise < 0;
  return (
    <article className={`budget-card ${line.status}`}>
      <div className="budget-card-head">
        <span className="budget-card-icon">
          <CategoryLogo icon={line.icon} color={line.color} size={36} />
        </span>
        <div className="budget-card-name">
          <strong title={line.name}>{budgetCardName(line)}</strong>
          <span>{formatINR(line.amountPaise)} a month</span>
        </div>
        <span className={`status-pill ${line.status}`} title={line.statusLabel}>
          <i aria-hidden="true" />
          {budgetPillWord(line.status)}
        </span>
      </div>

      <p className="budget-card-figure">
        <strong>{formatINRWhole(Math.abs(line.remainingPaise))}</strong>
        <span>{over ? "over" : "left"}</span>
      </p>

      <div
        className="budget-bar"
        role="img"
        aria-label={`${line.name}: ${formatINR(line.actualPaise)} of ${formatINR(line.amountPaise)} spent, ${elapsedPercent}% of the month gone`}
      >
        <span className={`budget-bar-fill ${line.status}`} style={{ width: `${filled}%` }} />
        {/* Where the month has got to. A month that has not started has nothing to mark. */}
        {elapsedPercent > 0 && (
          <span className="budget-bar-marker" style={{ left: `${Math.min(elapsedPercent, 100)}%` }} />
        )}
      </div>

      <div className="budget-card-foot">
        <span>{formatINR(line.actualPaise)} spent</span>
        <span>{budgetCardRate(line, daysLeft)}</span>
      </div>

      {/* The word is wrapped so a phone can hide it and keep the button square -- eight
          identical pencils down a page do not each need telling what they are. It stays in the
          accessible name either way. */}
      <button type="button" className="budget-card-edit" onClick={onStartEdit} aria-label="Edit">
        <Pencil size={15} />
        <span className="budget-card-edit-text">Edit</span>
      </button>
    </article>
  );
}

/**
 * Editing one budget, and the only place it can be removed from.
 *
 * Remove used to sit on the card beside Edit. The reference's card carries one action, so it
 * moved in here -- where the amount it would throw away is on screen, which is a better place to
 * ask the question from than a row of cards.
 */
export function BudgetEditDialog({
  line,
  amount,
  saving,
  onAmountChange,
  onSave,
  onDelete,
  onClose
}: {
  line: BudgetLine;
  amount: string;
  saving: boolean;
  onAmountChange: (value: string) => void;
  onSave: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  return (
    <FormDialog title={`Edit ${line.name} budget`} onClose={onClose}>
      <form
        className="stack-form"
        onSubmit={(event) => {
          event.preventDefault();
          onSave();
        }}
      >
        <label>
          Budget for {formatMonth(line.month)}
          <input
            autoFocus
            aria-label={`Budget amount for ${line.name}`}
            inputMode="decimal"
            value={amount}
            onChange={(event) => onAmountChange(event.target.value)}
          />
        </label>
        <PreviousMonthHints
          month={previousMonthOf(line.month)}
          budgetPaise={line.previousBudgetPaise}
          actualPaise={line.previousActualPaise}
          onUse={(paise) => onAmountChange(budgetAmountInput(paise))}
        />
        <div className="budget-dialog-actions">
          <button type="button" className="secondary-action danger-action" onClick={onDelete} disabled={saving}>
            <Trash2 size={16} />
            Remove
          </button>
          <div className="budget-dialog-close">
            <button type="button" className="secondary-action" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="primary-action" disabled={saving}>
              <Check size={16} />
              {saving ? "Saving..." : "Save"}
            </button>
          </div>
        </div>
      </form>
    </FormDialog>
  );
}

function budgetScopeKey(scope: BudgetScope) {
  return `${scope.scopeType}:${scope.scopeId}`;
}


function budgetSubLabel(scope: BudgetScope) {
  // The Budget Planner only offers Expense SubType scopes, so the label is just the
  // SubType name (its "Expense / " prefix stripped).
  const prefix = `${scope.typeName} / `;
  return scope.name.startsWith(prefix) ? scope.name.slice(prefix.length) : scope.name;
}

function budgetSummaryTone(plan: BudgetPlan): "neutral" | "warning" | "good" {
  if (plan.totals.overCount > 0 || plan.totals.criticalCount > 0 || plan.totals.watchCount > 0) {
    return "warning";
  }
  return plan.lines.length > 0 ? "good" : "neutral";
}

/**
 * One account, on the budget card's pattern: everything on the face, nothing behind a disclosure.
 *
 * The bar belongs to a credit card alone. Its utilisation has a natural nought-to-a-hundred and
 * the owner's own alert to mark on it, the way a budget's bar marks how far through the month it
 * is. A bank balance has no such scale, and drawing one would be a picture rather than a reading.
 */
/** The card itself, drawn: what it is called, when its bill falls due, what is owed on it. */
function PayCard({
  account,
  face,
  isDefault = false,
  onEdit
}: {
  account: Account;
  face: number;
  isDefault?: boolean;
  onEdit?: () => void;
}) {
  const due = account.paymentDueDay ? `due on the ${ordinalDay(account.paymentDueDay)}` : "";
  return (
    <div className="pay-card" data-face={CARD_FACES[face % CARD_FACES.length]}>
      <CardEngraving seed={(face % 5) + 1} />
      <div className="pay-card-top">
        <BrandMark brand={resolveBrand(account.logo, account.name)} size={28} />
        <strong title={account.name}>{account.name}</strong>
        {(isDefault || due) && <span>{[isDefault ? "Default" : "", due].filter(Boolean).join(" · ")}</span>}
      </div>
      <span className="pay-card-chip" aria-hidden="true" />
      <div className="pay-card-foot">
        <p>
          <span>Outstanding</span>
          <strong>{formatINRWhole(Math.max(account.outstandingPaise, 0))}</strong>
        </p>
        {onEdit && (
          <button type="button" className="pay-card-edit" onClick={onEdit} aria-label={`Edit ${account.name}`}>
            <Pencil size={16} />
            <span>Edit</span>
          </button>
        )}
      </div>
    </div>
  );
}

/** How much of its limit a card is using: the bar, then in words what the bar just said. */
function CardUsage({ account, alertPercent }: { account: Account; alertPercent: number }) {
  const standing = accountStanding(account, alertPercent);
  const limit = account.creditLimitPaise ?? 0;
  const usage = cardUsagePercent(account);
  const available = account.availableLimitPaise ?? Math.max(limit - account.outstandingPaise, 0);
  return (
    <>
      {limit > 0 && (
        <div
          className="budget-bar"
          role="img"
          aria-label={`${account.name}: ${usage}% of its ${formatINR(limit)} limit used, your alert is at ${alertPercent}%`}
        >
          {usage > 0 && (
            <span className={`budget-bar-fill ${standing?.tone ?? "safe"}`} style={{ width: `${Math.min(usage, 100)}%` }} />
          )}
          {/* Where the owner asked to be warned, not a figure chosen here. */}
          <span className="budget-bar-marker" style={{ left: `${Math.min(alertPercent, 100)}%` }} />
        </div>
      )}
      <div className="budget-card-foot">
        <span className={standing?.tone} title={standing?.detail}>
          {limit > 0 ? `${usage}% of ${formatINRWhole(limit)}` : "No limit set"}
        </span>
        <span>{limit > 0 ? cardRoomLabel(account.outstandingPaise, limit, available) : "Set one to see utilisation"}</span>
      </div>
    </>
  );
}

export function AccountCard({
  account,
  alertPercent,
  face = 0,
  isDefault = false,
  onStartEdit
}: {
  account: Account;
  alertPercent: number;
  /** The account Add transaction opens on. Said quietly, beside what kind of account it is. */
  isDefault?: boolean;
  /** Which note the card is printed like: its place among the cards listed. */
  face?: number;
  onStartEdit: () => void;
}) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const standing = accountStanding(account, alertPercent);
  /* The fields the owner added: folded away like the spending history, and only there at all
     when the account has some. An IFSC code is looked up, not glanced at. */
  const details =
    account.customFields.length > 0 ? (
      <div className="card-history-fold">
        <button
          type="button"
          className="card-history-toggle"
          aria-expanded={detailsOpen}
          onClick={() => setDetailsOpen((open) => !open)}
        >
          {detailsOpen ? "Hide details" : `Details · ${account.customFields.length}`}
          <ChevronDown size={16} className={detailsOpen ? "is-open" : undefined} />
        </button>
        {detailsOpen && <CustomFieldsView fields={account.customFields} formatDate={formatDateWithYear} />}
      </div>
    ) : null;

  if (account.type !== "credit_card") {
    const balance = balanceHeadline(account.balancePaise);
    const minimum = account.minimumBalancePaise ?? 0;
    return (
      <article className="bank-account">
        <div className="bank-account-head">
          <span className="account-icon brand-slot">
            <BrandMark brand={resolveBrand(account.logo, account.name)} size={32} fallback={accountIconForType(account.type, 18)} />
          </span>
          <div className="bank-account-name">
            <strong title={account.name}>{account.name}</strong>
            <span>
              {accountTypeLabel(account.type)}
              {isDefault && <span className="account-default"> · Default</span>}
            </span>
          </div>
          {standing && standing.tone !== "safe" && (
            <span className={`status-pill ${standing.tone}`} title={standing.detail}>
              {standing.word}
            </span>
          )}
          <button type="button" className="icon-button" onClick={onStartEdit} aria-label={`Edit ${account.name}`}>
            <Pencil size={16} />
          </button>
        </div>
        <p className="bank-account-figure">
          <strong>{formatINRWhole(balance.paise)}</strong>
          <span>{balance.word}</span>
        </p>
        <p className="bank-account-note">{minimum > 0 ? `${formatINRWhole(minimum)} minimum` : "No minimum set"}</p>
        {details}
      </article>
    );
  }

  const split = outstandingSplit(account.spendOutstandingPaise, account.emiOutstandingPaise);

  return (
    <article className="pay-account">
      <PayCard account={account} face={face} isDefault={isDefault} onEdit={onStartEdit} />

      <CardUsage account={account} alertPercent={alertPercent} />

      {/* What is owed, cut into this cycle's own spending and the EMIs still running. */}
      {split.show && (
        <>
          <div
            className="budget-bar outstanding-bar"
            role="img"
            aria-label={`${account.name}: of ${formatINR(split.totalPaise)} owed, ${split.spendPercent}% is this cycle's spending and ${split.emiPercent}% is EMIs`}
          >
            <span className="outstanding-bar-spend" style={{ width: `${split.spendPercent}%` }} />
            <span className="outstanding-bar-emi" style={{ width: `${split.emiPercent}%` }} />
          </div>
          <p className="outstanding-split-legend">
            <span className="spend">
              <i aria-hidden="true" />
              {outstandingSpendLabel(split)}
            </span>
            <span className="emi">
              <i aria-hidden="true" />
              EMIs {split.emiPercent}% · {formatINRWhole(split.emiPaise)}
            </span>
          </p>
        </>
      )}

      {/* A credit card opens to show what has gone onto it. Closed by default, and nothing is
          fetched until it is opened. */}
      <div className="card-history-fold">
        <button
          type="button"
          className="card-history-toggle"
          aria-expanded={historyOpen}
          onClick={() => setHistoryOpen((open) => !open)}
        >
          {historyOpen ? "Hide spending history" : "Spending history"}
          <ChevronDown size={16} className={historyOpen ? "is-open" : undefined} />
        </button>
        {historyOpen && <CardSpendChart accountId={account.id} accountName={account.name} />}
      </div>
      {details}
    </article>
  );
}

/**
 * The accounts, in the two groups the owner asked for.
 *
 * A heading with nothing under it is a heading about nothing, so a group with no accounts is not
 * returned at all. Every live account belongs to exactly one of the two: a credit card is a card,
 * and everything else -- a bank, a food card -- is held rather than borrowed.
 */
export function accountGroups(accounts: Account[]): Array<{ key: "bank" | "card"; title: string; accounts: Account[] }> {
  const live = liveAccounts(accounts);
  const groups: Array<{ key: "bank" | "card"; title: string; accounts: Account[] }> = [
    { key: "bank", title: "Bank accounts", accounts: live.filter((account) => account.type !== "credit_card") },
    { key: "card", title: "Cards", accounts: live.filter((account) => account.type === "credit_card") }
  ];
  return groups.filter((group) => group.accounts.length > 0);
}

/** The accounts that count: archived ones are out of the tracker and out of every figure here. */
export function liveAccounts(accounts: Account[]): Account[] {
  return accounts.filter((account) => !account.isArchived);
}

/**
 * The four figures the page opens with.
 *
 * `cardDebtPaise` takes `max(outstanding, 0)` for each card: a card carrying a credit balance
 * owes nothing, and counting it as a negative debt would quietly add that credit to what you are
 * worth. That is the rule fixes-23 established against the real database.
 */
export function accountTotals(accounts: Account[]) {
  const live = liveAccounts(accounts);
  const cards = live.filter((account) => account.type === "credit_card");
  const cashPaise = live
    .filter((account) => account.type === "bank" || account.type === "food_card")
    .reduce((sum, account) => sum + account.balancePaise, 0);
  const cardDebtPaise = cards.reduce((sum, account) => sum + Math.max(account.outstandingPaise, 0), 0);
  const limitPaise = cards.reduce((sum, account) => sum + (account.creditLimitPaise ?? 0), 0);
  const availableCreditPaise = cards.reduce(
    (sum, account) => sum + (account.availableLimitPaise ?? Math.max((account.creditLimitPaise ?? 0) - account.outstandingPaise, 0)),
    0
  );
  return {
    cashPaise,
    cardDebtPaise,
    limitPaise,
    availableCreditPaise,
    netPaise: cashPaise - cardDebtPaise,
    cashCount: live.filter((account) => account.type === "bank" || account.type === "food_card").length,
    cardCount: cards.length
  };
}

/** How much of its limit a card is using, as a whole percent. A card with no limit uses none. */



/**
 * Where an account stands, or null when it stands against nothing.
 *
 * A card is measured against the alert the owner set in Profile; a bank against the minimum
 * balance they set on it. An account with neither has no status, and gets no pill -- a badge
 * that reads "Healthy" whatever the figures is decoration.
 */
export function accountStanding(
  account: Account,
  alertPercent: number
): { tone: "safe" | "watch" | "over"; word: string; detail: string } | null {
  if (account.type === "credit_card") {
    const limit = account.creditLimitPaise ?? 0;
    if (limit <= 0) {
      return null;
    }
    const usage = cardUsagePercent(account);
    if (usage > alertPercent) {
      return { tone: "over", word: "Over alert", detail: `${usage}% of the limit, past your ${alertPercent}%` };
    }
    if (usage >= alertPercent - 10) {
      return { tone: "watch", word: "Close", detail: `${usage}% of the limit, near your ${alertPercent}%` };
    }
    return { tone: "safe", word: "Healthy", detail: `${usage}% of the limit` };
  }
  const minimum = account.minimumBalancePaise ?? 0;
  if (minimum <= 0) {
    return null;
  }
  if (account.balancePaise < minimum) {
    return { tone: "over", word: "Below minimum", detail: `under the ${formatINR(minimum)} you set` };
  }
  if (account.balancePaise < Math.round(minimum * 1.1)) {
    return { tone: "watch", word: "Close", detail: `near the ${formatINR(minimum)} you set` };
  }
  return { tone: "safe", word: "Healthy", detail: `above the ${formatINR(minimum)} you set` };
}

/** The note under each of the four tiles, worked out from the accounts rather than written in. */
export function accountTileNotes(accounts: Account[], alertPercent: number) {
  const totals = accountTotals(accounts);
  const usedPercent = totals.limitPaise > 0 ? Math.round((totals.cardDebtPaise / totals.limitPaise) * 100) : 0;
  const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
  return {
    cash: totals.cashCount === 0 ? "no accounts yet" : `across ${plural(totals.cashCount, "account", "accounts")}`,
    cardDebt:
      totals.cardCount === 0
        ? "no cards yet"
        : totals.limitPaise > 0
          ? `${usedPercent}% of your ${formatINRWhole(totals.limitPaise)} limit`
          : `on ${plural(totals.cardCount, "card", "cards")}, no limit set`,
    availableCredit:
      totals.cardCount === 0 ? "no cards yet" : `left of ${formatINRWhole(totals.limitPaise)}`,
    net: totals.cardDebtPaise === 0 ? "nothing owed on cards" : "cash less what the cards owe"
  };
}


function AccountsPage({
  accounts,
  defaultAccountId = "",
  cardAlertPercent,
  refresh,
  showNotice,
  requestConfirm
}: {
  accounts: Account[];
  /** The account Add transaction opens on. Blank for none. */
  defaultAccountId?: string;
  cardAlertPercent: number;
  refresh: () => Promise<void>;
  showNotice: (message: string) => void;
  requestConfirm: (request: ConfirmRequest) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState("");
  const activeAccounts = liveAccounts(accounts);
  const editingAccount = activeAccounts.find((account) => account.id === editingId) ?? null;
  const cardSegments = cardUtilisationSegments(activeAccounts);
  const cardOutstandingPaise = cardSegments.reduce((sum, segment) => sum + segment.amountPaise, 0);
  const groups = accountGroups(accounts);
  const addCard = (
    <button type="button" className="budget-add-card" onClick={() => setAdding(true)}>
      <Plus size={20} />
      <strong>Add an account</strong>
      <span>A bank, a card, a food card</span>
    </button>
  );
  const notes = accountTileNotes(accounts, cardAlertPercent);
  const totals = accountTotals(accounts);

  function remove(account: Account) {
    requestConfirm({
      message: `Delete ${account.name}?`,
      /*
       * Say the one thing somebody deleting an account is actually worried about.
       *
       * This used to hedge -- "history is preserved when history is linked to this account" --
       * which reads as a condition the reader has to work out for themselves. It is not a
       * condition: every transaction that ever touched this account stays, because the database
       * will not let them go, and that is the whole reason deleting here is safe.
       */
      detail: `${account.name} will disappear from your accounts, your filters and every figure. Every transaction on it stays in your ledger, still showing this account's name. This cannot be undone.`,
      confirmLabel: "Delete",
      tone: "danger",
      onConfirm: async () => {
        try {
          const result = await Api.deleteAccount(account.id);
          await refresh();
          showNotice(
            result.mode === "hidden"
              ? `${account.name} deleted. Its transactions are still in your ledger.`
              : `${account.name} deleted.`
          );
        } catch (err) {
          showNotice(err instanceof Error ? err.message : "Could not remove account.");
        }
      }
    });
  }

  return (
    <div className="page-grid accounts-page">
      <PageHeader
        title="Accounts"
        actions={
          <button type="button" className="primary-action" onClick={() => setAdding(true)}>
            <Plus size={17} />
            New account
          </button>
        }
      />

      <div className="summary-grid budget-tiles">
        <SummaryCard
          label="Cash"
          value={formatINRWhole(totals.cashPaise)}
          countPaise={totals.cashPaise}
          icon={<Landmark />}
          note={<small>{notes.cash}</small>}
        />
        <SummaryCard
          label="Card debt"
          value={formatINRWhole(totals.cardDebtPaise)}
          countPaise={totals.cardDebtPaise}
          icon={<CreditCard />}
          tone={totals.cardDebtPaise > 0 ? "warning" : "neutral"}
          note={<small>{notes.cardDebt}</small>}
        />
        <SummaryCard
          label="Available credit"
          value={formatINRWhole(totals.availableCreditPaise)}
          countPaise={totals.availableCreditPaise}
          icon={<WalletCards />}
          note={<small>{notes.availableCredit}</small>}
        />
        <SummaryCard
          label="Net"
          value={formatINRWhole(totals.netPaise)}
          countPaise={totals.netPaise}
          icon={<TrendingUp />}
          tone={totals.netPaise < 0 ? "warning" : "neutral"}
          note={<small>{notes.net}</small>}
        />
      </div>




      <div className="accounts-split">
        <div className="accounts-split-main">
        {/* Grouped, and three across rather than the budget page's four -- an account's card
            carries two bars and a legend where a budget's carries one bar. */}
        {groups.map((group, index) => (
          <section className={`account-group is-${group.key}`} key={group.key}>
            <h2 className="account-group-title">{group.title}</h2>
            <div className="budget-grid accounts-grid">
              {group.accounts.map((account, place) => (
                <AccountCard
                  key={account.id}
                  face={place}
                  account={account}
                  isDefault={account.id === defaultAccountId}
                  alertPercent={cardAlertPercent}
                  onStartEdit={() => setEditingId(account.id)}
                />
              ))}
              {/* The way to add goes in the last group's own grid. On its own it took a whole row
                  for one cell and pushed everything under it -- the card utilisation among them --
                  off the first screen. */}
              {index === 0 && addCard}
            </div>
          </section>
        ))}

          {groups.length === 0 && <div className="budget-grid accounts-grid">{addCard}</div>}
        </div>

        <aside className="accounts-split-side">
        {/* Beside the accounts rather than over them, which is what the owner asked for: full
            width this was a very wide panel holding one small ring, and it pushed the cards down
            the page. In a column of its own it stands next to what it describes. */}
        {cardOutstandingPaise > 0 && (
          <Panel title="Card utilisation">
            <MixChart
              segments={cardSegments}
              totalPaise={cardOutstandingPaise}
              alertPercent={cardAlertPercent}
              ariaLabel="Credit card utilisation"
              centerLabel="Outstanding"
              centerValue={formatINRWhole(cardOutstandingPaise)}
              className="overview-donut-chart"
              emptyText="No credit card owes anything right now."
            />
          </Panel>
        )}
        </aside>
      </div>

      {adding && (
        <FormDialog title="New account" onClose={() => setAdding(false)}>
          <AccountForm
            otherFields={accounts.map((record) => record.customFields)}
            onCancel={() => setAdding(false)}
            onCreated={async () => {
              setAdding(false);
              await refresh();
              showNotice("Account added.");
            }}
          />
        </FormDialog>
      )}

      {editingAccount && (
        <AccountEditDialog
          account={editingAccount}
          isDefault={editingAccount.id === defaultAccountId}
          otherFields={accounts.filter((record) => record.id !== editingAccount.id).map((record) => record.customFields)}
          onClose={() => setEditingId("")}
          onSaved={async (message) => {
            setEditingId("");
            await refresh();
            showNotice(message);
          }}
          onError={showNotice}
          /* The editor closes before the question is asked. Stacked on the dialog a confirmation
             can be seen and not pressed -- the dialog's focus trap eats the click, which
             budgets-29 found by driving it. One modal at a time. */
          onDelete={() => {
            const target = editingAccount;
            setEditingId("");
            remove(target);
          }}
        />
      )}
    </div>
  );
}

/** Cards kept out of the way until asked for: the heading says how many, and opens them. */
function FoldedGroup({ title, detail, children }: { title: string; detail: string; children: React.ReactNode }) {
  return (
    <details className="overview-band-fold">
      <summary>
        <h2>{title}</h2>
        <span>{detail}</span>
      </summary>
      <div className="budget-grid accounts-grid">{children}</div>
    </details>
  );
}

function LoansPage({
  loans,
  lentLoans = [],
  bankAccounts = [],
  categoryTypes,
  cards,
  refresh,
  showNotice,
  requestConfirm
}: {
  loans: Loan[];
  /** Money lent out. The Loans page has it; the EMI page does not. */
  lentLoans?: LentLoan[];
  bankAccounts?: Account[];
  categoryTypes: CategoryType[];
  /** Present on the EMI page only. Its presence is what makes this the EMI page. */
  cards?: Account[];
  refresh: () => Promise<void>;
  showNotice: (message: string) => void;
  requestConfirm: (request: ConfirmRequest) => void;
}) {
  const isCardEmi = Array.isArray(cards);
  const noun = isCardEmi ? "EMI" : "loan";
  const [editingLoan, setEditingLoan] = useState<Loan | null>(null);
  const [adding, setAdding] = useState(false);
  const [lending, setLending] = useState(false);
  const [editingLent, setEditingLent] = useState<LentLoan | null>(null);
  const [repaying, setRepaying] = useState<LentLoan | null>(null);
  /* A missed instalment picked on the calendar, being recorded. */
  const [recordingEmi, setRecordingEmi] = useState<{ loan: Loan; date: string } | null>(null);
  /*
   * Still owing, and finished with. The owner asked for the two to stand apart.
   *
   * It used to be archived against not-archived, which is a filing decision rather than anything
   * about the money: a loan paid off last month sat among the ones still wanting an instalment
   * until somebody remembered to archive it.
   */
  const { active: activeLoans, closed: closedLoans } = splitLoansByStanding(loans);
  /* Lent and Loan repaid hang under Loan, but they are money moving rather than a kind of loan a
     person borrows, so the borrowed-loan form does not offer them. */
  const loanTypeRow = categoryTypes.find((type) => type.behavior === "loan");
  const loanType = loanTypeRow && {
    ...loanTypeRow,
    subcategories: loanTypeRow.subcategories.filter((sub) => !LENDING_SUBCATEGORY_IDS.has(sub.id))
  };
  const owedToYou = lentLoans.reduce((sum, loan) => sum + loan.owedPaise, 0);

  function removeLent(loan: LentLoan) {
    requestConfirm({
      message: `Delete ${loan.name}?`,
      detail: loan.entries.some((entry) => entry.kind === "bill")
        ? `Every bill and repayment stays in your ledger, and your spending stays your own share. Only this record of what ${loan.name} owes goes. This cannot be undone.`
        : `The lending and every repayment stay in your ledger as they are. Only this record of what ${loan.name} owes goes. This cannot be undone.`,
      confirmLabel: "Delete",
      tone: "danger",
      onConfirm: async () => {
        try {
          await Api.deleteLentLoan(loan.id);
          if (editingLent?.id === loan.id) setEditingLent(null);
          await refresh();
          showNotice(`${loan.name} deleted. Its transactions are still in your ledger.`);
        } catch (err) {
          showNotice(err instanceof Error ? err.message : "Could not delete the lent loan.");
        }
      }
    });
  }

  /* UPI no longer lets one person send another a request for money, so what goes is a message: the
     phone's own share sheet where there is one, and a copy to paste where there is not. */
  async function askFor(loan: LentLoan) {
    const text = askMessage(loan);
    try {
      if (navigator.share) {
        await navigator.share({ text });
      } else {
        await navigator.clipboard.writeText(text);
        showNotice(`Message copied. Paste it to ${loan.name}.`);
      }
    } catch (err) {
      /* Closing the share sheet without choosing anybody is not a failure. */
      if (!(err instanceof DOMException && err.name === "AbortError")) showNotice("Could not open or copy the message.");
    }
  }

  const activeOutstanding = activeLoans.reduce((sum, loan) => sum + loan.outstandingPaise, 0);
  const monthlyEmiTotal = activeLoans.reduce((sum, loan) => sum + loan.monthlyEmiPaise, 0);
  /* Interest paid is history, so it counts what every loan cost, closed ones included. The two
     figures above look forward and count only what still wants paying. */
  const paidInterest = loans.reduce((sum, loan) => sum + loanInterestPaidValue(loan), 0);

  /*
   * One Delete, and it does not take the money with it.
   *
   * This was Archive, which hid the loan and left the row. Delete removes it. What stays is every
   * transaction that ever paid it -- those are rows of their own, in their own accounts, and
   * nothing about removing a loan should reach them. What goes with it is the per-payment
   * record of principal against interest, which only ever described this loan.
   */
  function remove(loan: Loan) {
    requestConfirm({
      message: `Delete ${loan.name}?`,
      detail:
        loan.outstandingPaise > 0
          ? `Every transaction that paid it stays in your ledger. The ${formatINR(loan.outstandingPaise)} still outstanding stops counting in your net worth, and the record of how each instalment split into principal and interest goes with the ${noun}. This cannot be undone.`
          : `Every transaction that paid it stays in your ledger. The record of how each instalment split into principal and interest goes with the ${noun}. This cannot be undone.`,
      confirmLabel: "Delete",
      tone: "danger",
      onConfirm: async () => {
        try {
          await Api.deleteLoan(loan.id);
          if (editingLoan?.id === loan.id) setEditingLoan(null);
          await refresh();
          showNotice(`${loan.name} deleted. Its transactions are still in your ledger.`);
        } catch (err) {
          showNotice(err instanceof Error ? err.message : `Could not delete ${noun}.`);
        }
      }
    });
  }

  // Biggest first, so the ring and the bars read in the same order.
  const loanSegments = activeLoans
    .filter((loan) => loan.outstandingPaise > 0)
    .map((loan) => ({
      id: loan.id,
      name: loan.name,
      color: loan.subcategoryColor,
      amountPaise: loan.outstandingPaise
    }))
    .sort((a, b) => b.amountPaise - a.amountPaise);

  const loanCards = (group: Loan[]) =>
    group.map((loan) => <LoanCard key={loan.id} loan={loan} onEdit={setEditingLoan} onDelete={remove} />);

  return (
    <div className="page-grid loans-page">
      <PageHeader
        title={isCardEmi ? "EMI" : "Loans"}
        actions={
          <>
            {!isCardEmi && (
              <button type="button" className="secondary-action" onClick={() => setLending(true)}>
                <Plus size={17} />
                Money lent
              </button>
            )}
            <button type="button" className="primary-action" onClick={() => setAdding(true)}>
              <Plus size={17} />
              Add {noun}
            </button>
          </>
        }
      />
      <section className="summary-grid mini loan-summary-grid">
        <SummaryCard label="Active outstanding" value={formatINRWhole(activeOutstanding)} countPaise={activeOutstanding} icon={<Landmark />} />
        <SummaryCard label="Monthly EMI total" value={formatINRWhole(monthlyEmiTotal)} countPaise={monthlyEmiTotal} icon={<CalendarDays />} />
        <SummaryCard
          label="Interest paid"
          value={formatINRWhole(paidInterest)} countPaise={paidInterest}
          icon={<BarChart3 />}
          note={
            activeLoans.some((loan) => loan.estimatedHistoricalInterestPaidPaise > 0) ? (
              <span className="summary-hint">Includes an estimate for months before you started tracking</span>
            ) : undefined
          }
        />
      </section>

      {/* When each instalment falls this month, and whether it has been paid. */}
      {activeLoans.length > 0 && (
        <LoanCalendar
          loans={loans}
          kind={isCardEmi ? "card-emi" : "loan"}
          onRecord={isCardEmi ? undefined : (loan, date) => setRecordingEmi({ loan, date })}
        />
      )}

      {/* The Accounts page's shape, which the owner asked every list page to wear: the cards are
          the page rather than the contents of a panel on it, grouped under named headings, with
          the chart in a column beside them. A loan and an EMI differ only in where the thing was
          bought, so the two readings of this page look identical. */}
      <div className="accounts-split">
        <div className="accounts-split-main">
          {/* Each heading is present only where something sits under it, as on the accounts page. */}
          {activeLoans.length > 0 && (
            <section className="account-group">
              <h2 className="account-group-title">Active {noun}s</h2>
              <div className="budget-grid accounts-grid">{loanCards(activeLoans)}</div>
            </section>
          )}
          {loans.length === 0 && (
            <EmptyState text={`No ${noun}s yet. Add one to start tracking.`} art={isCardEmi ? cardEmisArt : loansArt} />
          )}

          {!isCardEmi && lentLoans.length > 0 && (
            <FoldedGroup
              title="Lent out"
              detail={`${lentLoans.length}${owedToYou > 0 ? ` · ${formatINRWhole(owedToYou)} owed to you` : ""}`}
            >
              {lentLoans.map((loan) => (
                <LentLoanCard
                  key={loan.id}
                  loan={loan}
                  onEdit={setEditingLent}
                  onDelete={removeLent}
                  onRepaid={setRepaying}
                  onAsk={(person) => void askFor(person)}
                />
              ))}
            </FoldedGroup>
          )}
          {closedLoans.length > 0 && (
            <FoldedGroup title={`Closed ${noun}s`} detail={String(closedLoans.length)}>
              {loanCards(closedLoans)}
            </FoldedGroup>
          )}
        </div>

        <aside className="accounts-split-side">
          <Panel title={`Outstanding by ${noun}`}>
            <MixChart
              segments={loanSegments}
              totalPaise={activeOutstanding}
              ariaLabel={`Outstanding by ${noun}`}
              centerLabel="Outstanding"
              centerValue={formatINRWhole(activeOutstanding)}
              centerCountPaise={activeOutstanding}
              className="overview-donut-chart"
              emptyText={`Nothing outstanding yet. Add ${isCardEmi ? "an EMI" : "a loan"} to see the split.`}
            />
          </Panel>
        </aside>
      </div>

      {adding && (
        <FormDialog title={`Add ${noun}`} onClose={() => setAdding(false)}>
        {loanType ? (
          <LoanForm
            loan={null}
            loanType={loanType}
            cards={cards}
            otherFields={loans.map((record) => record.customFields)}
            onCancel={() => setAdding(false)}
            onSaved={async (message) => {
              setAdding(false);
              await refresh();
              showNotice(message);
            }}
          />
        ) : (
          <EmptyState text={`${isCardEmi ? "EMI" : "Loan"} needs a Type with Loan behavior. Add one in Categories first.`} />
        )}
      </FormDialog>
      )}

      {recordingEmi && (
        <FormDialog title={`Record ${recordingEmi.loan.name} EMI`} onClose={() => setRecordingEmi(null)}>
          <RecordEmiForm
            loan={recordingEmi.loan}
            dueDate={recordingEmi.date}
            bankAccounts={bankAccounts}
            onCancel={() => setRecordingEmi(null)}
            onSaved={async (message) => {
              setRecordingEmi(null);
              await refresh();
              showNotice(message);
            }}
          />
        </FormDialog>
      )}

      {lending && (
        <FormDialog title="Money lent" onClose={() => setLending(false)}>
          <LentLoanForm
            loan={null}
            bankAccounts={bankAccounts}
            onCancel={() => setLending(false)}
            onSaved={async (message) => {
              setLending(false);
              await refresh();
              showNotice(message);
            }}
          />
        </FormDialog>
      )}

      {repaying && (
        <FormDialog title={`Repayment from ${repaying.name}`} onClose={() => setRepaying(null)}>
          <RecordRepaymentForm
            loan={repaying}
            bankAccounts={bankAccounts}
            onCancel={() => setRepaying(null)}
            onSaved={async (message) => {
              setRepaying(null);
              await refresh();
              showNotice(message);
            }}
          />
        </FormDialog>
      )}

      {editingLent && (
        <FormDialog title="Edit money lent" onClose={() => setEditingLent(null)}>
          <LentLoanForm
            key={editingLent.id}
            loan={editingLent}
            bankAccounts={bankAccounts}
            onCancel={() => setEditingLent(null)}
            onSaved={async (message) => {
              setEditingLent(null);
              await refresh();
              showNotice(message);
            }}
          />
        </FormDialog>
      )}

      {editingLoan && (
        <FormDialog title={`Edit ${noun}`} onClose={() => setEditingLoan(null)}>
          {loanType ? (
            <LoanForm
              key={editingLoan.id}
              loan={editingLoan}
              loanType={loanType}
              cards={cards}
              otherFields={loans.filter((record) => record.id !== editingLoan.id).map((record) => record.customFields)}
              onCancel={() => setEditingLoan(null)}
              onSaved={async (message) => {
                setEditingLoan(null);
                await refresh();
                showNotice(message);
              }}
            />
          ) : (
            <EmptyState text={`${isCardEmi ? "EMI" : "Loan"} needs a Type with Loan behavior. Add one in Categories first.`} />
          )}
        </FormDialog>
      )}


    </div>
  );
}

function LoanForm({
  loan,
  loanType,
  cards,
  otherFields,
  onSaved,
  onCancel
}: {
  loan: Loan | null;
  loanType: CategoryType;
  /** Present on the EMI page: the credit cards an EMI may sit on. Absent on the Loans page. */
  cards?: Account[];
  otherFields: CustomField[][];
  onSaved: (message: string) => Promise<void>;
  onCancel?: () => void;
}) {
  const isCardEmi = Array.isArray(cards);
  const [accountId, setAccountId] = useState(loan?.accountId ?? cards?.[0]?.id ?? "");
  const defaultSubcategoryId = loan?.subcategoryId ?? loanType.subcategories[0]?.id ?? "__custom__";
  const [subcategoryChoice, setSubcategoryChoice] = useState(defaultSubcategoryId);
  const [customSubType, setCustomSubType] = useState("");
  const [name, setName] = useState(loan?.name ?? "");
  const [principal, setPrincipal] = useState(loan ? amountInputFromPaise(loan.principalAmountPaise) : "");
  const [outstanding, setOutstanding] = useState(loan ? amountInputFromPaise(loan.startingOutstandingPaise) : "");
  const [startMonth, setStartMonth] = useState(loan?.startMonth ?? currentMonth());
  const [interestRate, setInterestRate] = useState(loan ? rateInputFromBps(loan.annualInterestRateBps) : "");
  const [tenureMonths, setTenureMonths] = useState(loan ? String(loan.tenureMonths) : "");
  const [monthlyEmi, setMonthlyEmi] = useState(loan ? amountInputFromPaise(loan.monthlyEmiPaise) : "");
  const [emiDueDay, setEmiDueDay] = useState(loan?.emiDueDay ? String(loan.emiDueDay) : "");
  const [fields, setFields] = useState<DraftField[]>(() => toDraftFields(loan?.customFields));

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // Your bank's EMI is the source of truth; this is the textbook figure for the terms entered.
  const suggestedEmiPaise = (() => {
    try {
      return calculateEmiPaise(
        parseAmountToPaise(principal || "0"),
        interestRate.trim() ? parseRateToBps(interestRate) : -1,
        Number.parseInt(tenureMonths, 10)
      );
    } catch {
      return 0;
    }
  })();

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");

    try {
      // Read first: a field that cannot be saved should stop the form before a new loan type is made.
      const customFields = fromDraftFields(fields);
      let subcategoryId = subcategoryChoice;
      if (subcategoryChoice === "__custom__") {
        if (!customSubType.trim()) {
          throw new Error("Enter the custom loan type name.");
        }
        const created = await Api.createSubcategory({
          typeId: loanType.id,
          name: customSubType.trim(),
          icon: "calendar-clock",
          color: "#be123c"
        });
        subcategoryId = created.id;
      }

      const payload = {
        name,
        subcategoryId,
        principalAmountPaise: parseAmountToPaise(principal),
        startingOutstandingPaise: strictAmountToPaise(outstanding, "Opening outstanding"),
        startMonth,
        annualInterestRateBps: parseRateToBps(interestRate),
        tenureMonths: Number.parseInt(tenureMonths, 10),
        monthlyEmiPaise: parseAmountToPaise(monthlyEmi),
        // Left blank means no reminder; clearing it on an existing loan turns the reminder off.
        emiDueDay: emiDueDay.trim() ? Number.parseInt(emiDueDay, 10) : null,
        // Only the EMI form sends a card. The Loans form omits it entirely, which is what keeps
        // an ordinary loan out of the EMI list.
        // An EMI's card: sent as null when the dropdown is empty, which detaches it.
        ...(isCardEmi ? { accountId: accountId || (loan ? null : undefined) } : {}),
        customFields
      };

      if (loan) {
        await Api.updateLoan(loan.id, payload);
        await onSaved(isCardEmi ? "EMI updated." : "Loan updated.");
      } else {
        await Api.createLoan(payload);
        setSubcategoryChoice(loanType.subcategories[0]?.id ?? "__custom__");
        setCustomSubType("");
        setName("");
        setPrincipal("");
        setOutstanding("");
        setStartMonth(currentMonth());
        setInterestRate("");
        setTenureMonths("");
        setMonthlyEmi("");
        setEmiDueDay("");
        setFields([]);
        await onSaved(isCardEmi ? "EMI added." : "Loan added.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save loan.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="stack-form loan-form" onSubmit={submit}>
      <div className="form-pair form-pair-tight">
      <label>
        {isCardEmi ? "EMI name" : "Loan name"}
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder={isCardEmi ? "Phone on HDFC card" : "HDFC home loan"} required />
      </label>
      <label>
        Type of loan
        <select value={subcategoryChoice} onChange={(event) => setSubcategoryChoice(event.target.value)} required>
          {loanType.subcategories.map((subcategory) => (
            <option key={subcategory.id} value={subcategory.id}>
              {subcategory.name}
            </option>
          ))}
          <option value="__custom__">Add custom loan type</option>
        </select>
      </label>
      </div>
      {subcategoryChoice === "__custom__" && (
        <label>
          Custom loan type
          <input
            value={customSubType}
            onChange={(event) => setCustomSubType(event.target.value)}
            placeholder="Education, Business..."
            required
          />
        </label>
      )}
      {/* Paired so the whole form fits on one screen: the due day used to sit far below the fold. */}
      <div className="form-pair form-pair-tight">
        <label>
          Principal amount
          <input value={principal} onChange={(event) => setPrincipal(event.target.value)} placeholder="₹0" inputMode="decimal" required />
        </label>
        <label>
          {/*
            * "Opening outstanding", not "Current outstanding".
            *
            * This field is bound to `startingOutstandingPaise` -- the balance before the
            * earliest EMI recorded here -- while the loan card has a row called "Current
            * outstanding" bound to `outstandingPaise`, which is that balance less every
            * payment since. Both were called the same thing.
            *
            * They are equal on a loan with no payments yet, which is every loan at the moment
            * it is entered, so the collision stays invisible until the loan has been used.
            * Measured on a loan with three EMIs recorded: the card said Rs 4,54,548.50 and
            * this field said Rs 5,00,000. Typing the card's figure in here -- which is what
            * the old label invited -- moved the outstanding to Rs 4,07,719.78, added
            * Rs 46,828.72 to principal paid and Rs 13,141.31 to interest paid, and took three
            * months off the remaining term. All of it silent, on a record of real money.
            */}
          Opening outstanding
          <input value={outstanding} onChange={(event) => setOutstanding(event.target.value)} placeholder="₹0" inputMode="decimal" required />
        </label>
      </div>
      <small className="field-hint">
        The balance this loan started at, before the earliest EMI recorded here — not the
        balance today, which the card works out for you and shows as Current outstanding.
      </small>
      <div className="form-pair form-pair-tight">
        <label>
          Month and year taken
          <input type="month" value={startMonth} onChange={(event) => setStartMonth(event.target.value)} required />
        </label>
        <label>
          Interest rate
          <input value={interestRate} onChange={(event) => setInterestRate(event.target.value)} placeholder="8.5%" inputMode="decimal" required />
        </label>
      </div>
      <div className="form-pair form-pair-tight">
        <label>
          Tenure in months
          <input value={tenureMonths} onChange={(event) => setTenureMonths(event.target.value)} placeholder="240" inputMode="numeric" required />
        </label>
        <label>
          EMI due day
          <input
            value={emiDueDay}
            onChange={(event) => setEmiDueDay(event.target.value)}
            placeholder="5"
            inputMode="numeric"
            min={1}
            max={31}
            type="number"
          />
        </label>
      </div>
      {isCardEmi && (
        <>
          <label>
            Credit card
            <select value={accountId} onChange={(event) => setAccountId(event.target.value)} required>
              {(cards ?? []).length === 0 && <option value="">No credit cards yet</option>}
              {(cards ?? []).map((card) => (
                <option key={card.id} value={card.id}>
                  {card.name}
                </option>
              ))}
            </select>
          </label>
          <small className="field-hint">
            This EMI's unpaid balance is added to that card's outstanding. Do not also enter the
            original purchase as a transaction on the card, or it will be counted twice.
          </small>
        </>
      )}
      <small className="field-hint">
        The EMI due day is the day of the month it leaves your account. Set it and the Overview reminds you before it is due.
      </small>
      <label>
        Monthly EMI
        <input value={monthlyEmi} onChange={(event) => setMonthlyEmi(event.target.value)} placeholder="₹0" inputMode="decimal" required />
        {suggestedEmiPaise > 0 && (
          <span className="field-suggestion">
            <span>
              A {tenureMonths}-month loan of {formatINR(parseAmountToPaise(principal))} at {interestRate.replace("%", "")}% works out
              to <strong>{formatINR(suggestedEmiPaise)}</strong> a month.
            </span>
            {parseAmountToPaise(monthlyEmi || "0") !== suggestedEmiPaise && (
              <button type="button" className="text-action" onClick={() => setMonthlyEmi(amountInputFromPaise(suggestedEmiPaise))}>
                Use this
              </button>
            )}
          </span>
        )}
      </label>
      <CustomFieldsEditor kind={isCardEmi ? "emi" : "loan"} value={fields} onChange={setFields} otherRecords={otherFields} />
      {error && <p className="form-error">{error}</p>}
      <div className="loan-form-actions">
        {onCancel && (
          <button type="button" className="secondary-action" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
        )}
        <button className="primary-action" disabled={saving}>
          <Plus size={18} />
          {saving ? "Saving..." : `${loan ? "Save" : "Add"} ${isCardEmi ? "EMI" : "loan"}`}
        </button>
      </div>
    </form>
  );
}

/** How many lines a person's card shows before the rest are asked for. */
const LENT_LINES_SHOWN = 4;

/** What someone owes: how much has come back, and the lending and shared bills it is made of. */
function LentLoanCard({
  loan,
  onEdit,
  onDelete,
  onRepaid,
  onAsk
}: {
  loan: LentLoan;
  onEdit: (loan: LentLoan) => void;
  onDelete: (loan: LentLoan) => void;
  onRepaid: (loan: LentLoan) => void;
  onAsk: (loan: LentLoan) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const repaid = loan.owedPaise <= 0;
  const percent = loan.amountPaise > 0 ? Math.min((loan.repaidPaise / loan.amountPaise) * 100, 100) : 0;
  const bills = loan.entries.filter((entry) => entry.kind === "bill").length;
  const lines = showAll ? loan.entries : loan.entries.slice(0, LENT_LINES_SHOWN);
  return (
    <article className="loan-card">
      <div className="loan-card-header">
        <div className="loan-title">
          <span className="loan-icon">
            <CategoryLogo icon="lent" color="#ea580c" size={32} />
          </span>
          <div>
            <strong>{loan.name}</strong>
            <span>
              {[
                loan.directPaise > 0 || !bills ? `Lent ${formatDateWithYear(loan.lentOn)}` : "",
                bills ? `${bills} split ${bills === 1 ? "bill" : "bills"}` : ""
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
        </div>
        <div className="loan-header-actions">
          <span className={`loan-status ${repaid ? "closed" : ""}`}>{repaid ? "Repaid" : "Owed"}</span>
        </div>
      </div>

      <div className="loan-card-quick">
        <span>Still owed</span>
        <strong>{formatINRWhole(loan.owedPaise)}</strong>
        <small>
          {formatINRWhole(loan.repaidPaise)} of {formatINRWhole(loan.amountPaise)} repaid
        </small>
      </div>

      <div className="loan-progress">
        <div className="loan-progress-bar" role="img" aria-label={`${Math.round(percent)}% repaid`}>
          <span style={{ width: `${percent}%` }} />
        </div>
      </div>

      {/* A single lending says all of this above already. */}
      {loan.entries.length > 1 || bills > 0 ? (
        <div className="lent-lines">
          <ul>
            {lines.map((entry, index) => (
              <li key={`${entry.kind}-${entry.transactionId ?? index}`}>
                <div>
                  <strong>{entry.kind === "repaid" ? "Paid you back" : entry.kind === "lent" ? "Money lent" : entry.title ?? "Bill"}</strong>
                  <small>
                    {formatDateWithYear(entry.date)}
                    {entry.kind === "bill" && ` · ${formatINR(entry.billPaise ?? 0)} between ${entry.people}`}
                  </small>
                </div>
                <div>
                  <strong className={entry.kind === "repaid" ? "amount-in" : undefined}>
                    {entry.kind === "repaid" ? "+" : ""}
                    {formatINR(entry.amountPaise)}
                  </strong>
                  {entry.kind !== "repaid" && (
                    <small>
                      {entry.leftPaise === 0
                        ? "Settled"
                        : entry.leftPaise < entry.amountPaise
                          ? `${formatINR(entry.leftPaise)} left`
                          : "Owed"}
                    </small>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {loan.entries.length > LENT_LINES_SHOWN && (
            <button type="button" className="text-action" onClick={() => setShowAll(!showAll)}>
              {showAll ? "Show fewer" : `Show all ${loan.entries.length}`}
            </button>
          )}
        </div>
      ) : null}

      <div className="loan-actions lent-actions">
        {!repaid && (
          <>
            <button className="secondary-action" onClick={() => onRepaid(loan)}>
              <Plus size={16} />
              Repayment
            </button>
            <button className="secondary-action" onClick={() => onAsk(loan)} aria-label={`Ask ${loan.name} for it`}>
              <Send size={16} />
              Ask
            </button>
          </>
        )}
        <button className="secondary-action" onClick={() => onEdit(loan)}>
          <Pencil size={16} />
          Edit
        </button>
        <button className="secondary-action danger-action" onClick={() => onDelete(loan)}>
          <Trash2 size={16} />
          Delete
        </button>
      </div>
    </article>
  );
}

/**
 * Money lent. Adding one takes the money out of the account chosen, unless it was lent before
 * the app knew about it and is already in the ledger. Repayments are recorded in Record, under
 * Loan, Loan repaid.
 */
function LentLoanForm({
  loan,
  bankAccounts,
  onSaved,
  onCancel
}: {
  loan: LentLoan | null;
  bankAccounts: Account[];
  onSaved: (message: string) => Promise<void>;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(loan?.name ?? "");
  const [amount, setAmount] = useState(loan ? amountInputFromPaise(loan.directPaise) : "");
  const [lentOn, setLentOn] = useState(loan?.lentOn ?? todayISO());
  const [accountId, setAccountId] = useState(bankAccounts[0]?.id ?? "");
  const [alreadyRecorded, setAlreadyRecorded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  /* Somebody who only owes shares of bills has no lending to correct: each bill holds its own. */
  const onlyBills = loan?.directPaise === 0;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payload = { name, amountPaise: parseAmountToPaise(amount), lentOn };
      if (loan) {
        await Api.updateLentLoan(loan.id, onlyBills ? { name } : payload);
        await onSaved("Lent loan updated.");
      } else {
        await Api.createLentLoan({ ...payload, accountId, alreadyRecorded });
        await onSaved(alreadyRecorded ? "Lent loan added." : `Lent loan added, and ${formatINRWhole(payload.amountPaise)} taken out of the account.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the lent loan.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="stack-form loan-form" onSubmit={submit}>
      <label>
        Lent to
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Ravi" required />
      </label>
      {!onlyBills && (
        <>
          <label>
            Amount
            <input value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="₹0" inputMode="decimal" required />
          </label>
          <label>
            Lent on
            <input type="date" min={EARLIEST_DATE} max={todayISO()} value={lentOn} onChange={(event) => setLentOn(event.target.value)} required />
          </label>
        </>
      )}
      {!loan && (
        <>
          <label>
            From account
            <select value={accountId} onChange={(event) => setAccountId(event.target.value)} required disabled={alreadyRecorded}>
              {bankAccounts.length === 0 && <option value="">Add a bank account first</option>}
              {bankAccounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </select>
          </label>
          <label className="vacation-check wide">
            <input type="checkbox" checked={alreadyRecorded} onChange={(event) => setAlreadyRecorded(event.target.checked)} />
            <span>Already recorded</span>
          </label>
          <small className="field-hint">
            {alreadyRecorded
              ? "Nothing is taken out again. Repayments you filed as Other income can be edited to Loan, Loan repaid."
              : "The amount leaves this account as Loan, Lent. It does not count as spending."}
          </small>
        </>
      )}
      {loan?.entries.some((entry) => entry.kind === "bill") && (
        <small className="field-hint">To change a share, edit its bill in Transactions. Searching {loan.name} there finds every one.</small>
      )}
      {error && <p className="form-error">{error}</p>}
      <div className="entry-form-actions">
        <button type="submit" className="primary-action" disabled={saving}>
          {saving ? "Saving..." : loan ? "Save" : "Add"}
        </button>
        {onCancel && (
          <button type="button" className="secondary-action" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

/**
 * Money somebody gave back, from their card on Loans. The same row Record would make under Loan,
 * Loan repaid, with who it is from already known.
 */
function RecordRepaymentForm({
  loan,
  bankAccounts,
  onSaved,
  onCancel
}: {
  loan: LentLoan;
  bankAccounts: Account[];
  onSaved: (message: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [amount, setAmount] = useState(amountInputFromPaise(loan.owedPaise));
  const [paidOn, setPaidOn] = useState(todayISO());
  const [accountId, setAccountId] = useState(bankAccounts[0]?.id ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const amountPaise = parseAmountToPaise(amount);
      await Api.createTransaction({
        date: paidOn,
        accountId,
        method: "upi",
        merchant: loan.name,
        typeId: "type_loan",
        subcategoryId: LOAN_REPAID_SUBCATEGORY_ID,
        amountPaise,
        direction: "inflow",
        kind: "transfer",
        lentLoanId: loan.id
      });
      const left = loan.owedPaise - amountPaise;
      await onSaved(left > 0 ? `${formatINR(amountPaise)} recorded. ${loan.name} owes ${formatINR(left)} more.` : `${loan.name} is all settled up.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record the repayment.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="stack-form loan-form" onSubmit={submit}>
      <label>
        Amount
        <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" required />
      </label>
      <label>
        Paid back on
        <input type="date" min={EARLIEST_DATE} max={todayISO()} value={paidOn} onChange={(event) => setPaidOn(event.target.value)} required />
      </label>
      <label>
        Into account
        <select value={accountId} onChange={(event) => setAccountId(event.target.value)} required>
          {bankAccounts.length === 0 && <option value="">Add a bank account first</option>}
          {bankAccounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </select>
      </label>
      <small className="field-hint">Saved as Loan, Loan repaid. It does not count as income.</small>
      {error && <p className="form-error">{error}</p>}
      <div className="entry-form-actions">
        <button type="submit" className="primary-action" disabled={saving || !accountId}>
          {saving ? "Saving..." : "Record"}
        </button>
        <button type="button" className="secondary-action" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/**
 * Records one missed loan instalment, from the Loans calendar.
 *
 * The same row Record would make under Loan, EMI, linked to the loan so its balance and interest
 * move; asked for here only because a loan, unlike a card EMI, does not say which bank it is
 * paid from.
 */
function RecordEmiForm({
  loan,
  dueDate,
  bankAccounts,
  onSaved,
  onCancel
}: {
  loan: Loan;
  dueDate: string;
  bankAccounts: Account[];
  onSaved: (message: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [amount, setAmount] = useState(amountInputFromPaise(loan.monthlyEmiPaise));
  const [paidOn, setPaidOn] = useState(dueDate > todayISO() ? todayISO() : dueDate);
  const [accountId, setAccountId] = useState(bankAccounts[0]?.id ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const amountPaise = parseAmountToPaise(amount);
      await Api.createTransaction({
        date: paidOn,
        accountId,
        method: "bank_transfer",
        merchant: loan.name,
        typeId: "type_loan",
        subcategoryId: EMI_SUBCATEGORY_ID,
        amountPaise,
        direction: "outflow",
        kind: "emi",
        loanId: loan.id,
        loanPaymentType: "emi"
      });
      await onSaved(`${formatINRWhole(amountPaise)} EMI recorded for ${loan.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record the EMI.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="stack-form loan-form" onSubmit={submit}>
      <label>
        Amount
        <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" required />
      </label>
      <label>
        Paid on
        <input type="date" min={EARLIEST_DATE} max={todayISO()} value={paidOn} onChange={(event) => setPaidOn(event.target.value)} required />
      </label>
      <label>
        From account
        <select value={accountId} onChange={(event) => setAccountId(event.target.value)} required>
          {bankAccounts.length === 0 && <option value="">Add a bank account first</option>}
          {bankAccounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </select>
      </label>
      <small className="field-hint">Saved as Loan, EMI, and taken off what is left on the loan.</small>
      {error && <p className="form-error">{error}</p>}
      <div className="entry-form-actions">
        <button type="submit" className="primary-action" disabled={saving || !accountId}>
          {saving ? "Saving..." : "Record"}
        </button>
        <button type="button" className="secondary-action" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function LoanCard({
  loan,
  onEdit,
  onDelete
}: {
  loan: Loan;
  onEdit: (loan: Loan) => void;
  onDelete: (loan: Loan) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const progress = loanProgressPercent(loan);
  const closed = loan.outstandingPaise <= 0;
  const monthsLeftLabel =
    closed ? "Paid off" : loan.monthsLeft === null ? "Not enough EMI data" : `${loan.monthsLeft} month${loan.monthsLeft === 1 ? "" : "s"} left`;

  return (
    <article className={`loan-card ${loan.isArchived ? "archived" : ""}`}>
      <div className="loan-card-header">
        <div className="loan-title">
          <span className="loan-icon brand-slot">
            <LoanMark loan={loan} size={32} fallback={<CategoryLogo icon={loan.subcategoryIcon} color={loan.subcategoryColor} size={32} />} />
          </span>
          <div>
            <strong>{loan.name}</strong>
            <span>{loan.subcategoryName}</span>
          </div>
        </div>
        <div className="loan-header-actions">
          {/* The card an EMI runs on, as a chip beside the status and in its shape: that is the
              one thing telling two EMIs of the same kind apart, and it reads as a fact about the
              EMI rather than as part of its type. An ordinary loan has no card and shows none. */}
          {loan.accountName && <span className="loan-bank">{loan.accountName}</span>}
          {/*
            * The pill agrees with the section the card is sitting in.
            *
            * It said "Archived" for a loan carrying the old flag, while the heading above it had
            * already called that loan Closed -- two words for one state, on one card, since the
            * Archive button was removed. A loan with nothing outstanding is paid off; one that
            * was filed away with a balance is closed; everything else is active.
            */}
          <span className={`loan-status ${closed || loan.isArchived ? "closed" : ""}`}>
            {closed ? "Paid off" : loan.isArchived ? "Closed" : "Active"}
          </span>
          <button
            type="button"
            className={`icon-button disclosure-toggle ${expanded ? "expanded" : ""}`}
            aria-label={expanded ? `Collapse ${loan.name}` : `Expand ${loan.name}`}
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
          >
            <ChevronDown size={18} />
          </button>
        </div>
      </div>

      <div className="loan-card-quick">
        <span>Current outstanding</span>
        <strong>{formatINR(loanOutstandingValue(loan))}</strong>
        <small>{monthsLeftLabel}</small>
      </div>

      <div className="loan-progress">
        <div>
          <span>Principal repaid</span>
          <strong>{Math.round(progress)}%</strong>
        </div>
        <div className="loan-progress-bar">
          <span style={{ width: `${progress}%` }} />
        </div>
      </div>

      {expanded && <>
      <div className="loan-metrics">
        <Metric label="Principal amount paid" value={formatINR(loanPrincipalPaidValue(loan))} />
        <Metric
          label={loan.estimatedHistoricalInterestPaidPaise > 0 ? "Interest paid (incl. estimate)" : "Interest paid"}
          value={formatINR(loanInterestPaidValue(loan))}
        />
        <Metric label="Months left" value={monthsLeftLabel} warning={!closed && loan.monthsLeft !== null && loan.monthsLeft <= 6} />
      </div>

      <div className="loan-detail-grid">
        <div>
          <span>Principal</span>
          <strong>{formatINR(loan.principalAmountPaise)}</strong>
        </div>
        <div>
          <span>EMI</span>
          <strong>{formatINR(loan.monthlyEmiPaise)}</strong>
        </div>
        <div>
          <span>Interest</span>
          <strong>{formatRateFromBps(loan.annualInterestRateBps)}</strong>
        </div>
        <div>
          <span>Started</span>
          <strong>{formatMonth(loan.startMonth)}</strong>
        </div>
        <div>
          <span>Tenure</span>
          <strong>{loan.tenureMonths} months</strong>
        </div>
        <div>
          <span>Est. closure</span>
          <strong>{closed ? "Paid off" : loan.closureMonth ? formatMonth(loan.closureMonth) : "Review EMI"}</strong>
        </div>
      </div>

      <CustomFieldsView fields={loan.customFields} formatDate={formatDateWithYear} />

      <div className="loan-actions">
        <button className="secondary-action" onClick={() => onEdit(loan)}>
          <Pencil size={16} />
          Edit
        </button>
        {/*
          * One action, on every card, whatever the loan's standing.
          *
          * This was a pair: Archive while it ran, Restore once archived. Both are gone. A loan
          * you are finished with is Closed because it is paid off, not because you filed it, and
          * a loan you want rid of is deleted -- which leaves every transaction that paid it
          * exactly where it was.
          */}
        <button className="secondary-action danger-action" onClick={() => onDelete(loan)}>
          <Trash2 size={16} />
          Delete
        </button>
      </div>

      <PaymentHistoryGrid source="loan" id={loan.id} />
      </>}
    </article>
  );
}

function InvestmentsPage({
  investments,
  goldPrices,
  categoryTypes,
  accounts,
  grouping,
  refresh,
  showNotice,
  requestConfirm
}: {
  investments: Investment[];
  /** The household's price for a gram of 24K, 22K and 18K gold. */
  goldPrices: GoldPrices;
  /** Where the kinds of investment come from: the SubTypes under the Investment Type. */
  categoryTypes: CategoryType[];
  accounts: Account[];
  grouping: HoldingGrouping;
  refresh: () => Promise<void>;
  showNotice: (message: string) => void;
  requestConfirm: (request: ConfirmRequest) => void;
}) {
  const bankAccounts = accounts.filter((account) => account.type === "bank");
  /* The Investment Type a new kind is added under, and the kinds the owner has named themselves:
     every SubType under it that is not one of the built-in kinds. */
  const investmentTypes = categoryTypes.filter((type) => type.behavior === "investment");
  const kindParent = investmentTypes.find((type) => type.id === "type_investment") ?? investmentTypes[0] ?? null;
  const ownKinds = investmentTypes
    .flatMap((type) => type.subcategories)
    .filter((subcategory) => !builtInInvestmentType(subcategory));
  const [editing, setEditing] = useState<Investment | null>(null);
  const [adding, setAdding] = useState(false);
  const [pausing, setPausing] = useState<Investment | null>(null);
  /* Which prices are being updated, and the row to start on when a card asked for it. */
  const [pricing, setPricing] = useState<{ type: PricedType; focus?: string } | null>(null);
  const [chartTypeId, setChartTypeId] = useState<string>("all");
  const totalInvested = investments.reduce((sum, item) => sum + item.investedPaise, 0);
  const totalCurrent = investments.reduce((sum, item) => sum + item.currentValuePaise, 0);
  const totalGain = totalCurrent - totalInvested;
  const returnPercent = totalInvested > 0 ? Math.round((totalGain / totalInvested) * 100) : 0;
  const kinds = investmentKinds(investments);
  const groups = kinds
    .map((type) => ({ type, items: investments.filter((item) => investmentKindId(item) === type.id) }))
    .filter((group) => group.items.length > 0);

  // Grouped by kind by default; picking one kind opens up its own holdings.
  const chartType = kinds.find((type) => type.id === chartTypeId) ?? null;
  const chartSegments = chartType ? holdingSegments(investments, chartType.id) : investmentTypeSegments(investments);
  const chartTotalPaise = chartSegments.reduce((sum, segment) => sum + segment.amountPaise, 0);

  function remove(investment: Investment) {
    requestConfirm({
      message: "Remove this investment?",
      /* Said out loud because it used to be otherwise: removing a holding once took the interest
         it had paid in with it. */
      detail:
        investment.payoutCreditCount > 0
          ? `${investment.name} will be removed from your portfolio. The ${investment.payoutCreditCount === 1 ? "interest credit" : `${investment.payoutCreditCount} interest credits`} it paid into ${investment.payoutAccountName ?? "your bank"} stay in Transactions.`
          : `${investment.name} will be removed from your portfolio.`,
      confirmLabel: "Remove",
      tone: "danger",
      onConfirm: async () => {
        try {
          await Api.deleteInvestment(investment.id);
          if (editing?.id === investment.id) setEditing(null);
          await refresh();
          showNotice("Investment removed.");
        } catch (err) {
          showNotice(err instanceof Error ? err.message : "Could not remove investment.");
        }
      }
    });
  }

  async function resumeSip(investment: Investment) {
    try {
      await Api.updateInvestment(investment.id, { pause: null });
      await refresh();
      showNotice(`SIP in ${investment.name} resumed.`);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Could not resume the SIP.");
    }
  }

  /* Disti runs each time the page opens. */
  return (
    <div className="page-grid loans-page">
      <Disti />
      <PageHeader
        title="Investments"
        actions={
          <button type="button" className="primary-action" onClick={() => setAdding(true)}>
            <Plus size={17} />
            Add investment
          </button>
        }
      />
      <section className="summary-grid report-summary">
        <SummaryCard label="Invested" value={formatINRWhole(totalInvested)} countPaise={totalInvested} icon={<WalletCards />} />
        <SummaryCard label="Current value" value={formatINRWhole(totalCurrent)} countPaise={totalCurrent} icon={<BarChart3 />} />
        <SummaryCard
          label="Total gain"
          value={signedImpactWhole(totalGain)}
          icon={<TrendingUp />}
          valueClassName={gainToneClass(totalGain)}
        />
        <SummaryCard
          label="Return"
          value={`${returnPercent > 0 ? "+" : ""}${returnPercent}%`}
          icon={<ArrowDownUp />}
          valueClassName={gainToneClass(totalGain)}
        />
      </section>

      {/* The Accounts page's shape: holdings grouped under their own headings, the chart in a
          column beside them, no panel around the cards. */}
      <div className="accounts-split">
        <div className="accounts-split-main">
          {groups.length === 0 ? (
            <EmptyState text="No investments yet. Add your first holding to start tracking." art={investmentsArt} />
          ) : (
            <div className="investment-groups">
              {groups.map((group) => (
                <InvestmentGroup
                  key={group.type.id}
                  type={group.type}
                  items={group.items}
                  grouping={grouping}
                  goldPrices={goldPrices}
                  onEdit={setEditing}
                  onPauseSip={setPausing}
                  onResumeSip={resumeSip}
                  onDelete={remove}
                  onUpdatePrices={setPricing}
                />
              ))}
            </div>
          )}
        </div>

        <aside className="accounts-split-side">
        <Panel
          title={chartType ? `${chartType.label} holdings` : "Current value by type"}
          action={
            <label className="chart-scope">
              <span className="visually-hidden">Show</span>
              <select value={chartTypeId} onChange={(event) => setChartTypeId(event.target.value)}>
                <option value="all">All types</option>
                {kinds.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.label}
                  </option>
                ))}
              </select>
            </label>
          }
        >
          <MixChart
            segments={chartSegments}
            totalPaise={chartTotalPaise}
            ariaLabel={chartType ? `${chartType.label} holdings` : "Current value by type"}
            centerLabel={chartType ? chartType.label : "Portfolio"}
            centerValue={formatINRWhole(chartTotalPaise)}
            centerCountPaise={chartTotalPaise}
            className="overview-donut-chart"
            emptyText={chartType ? `Nothing held in ${chartType.label} yet.` : "Add a holding to see how your portfolio is split."}
            onSegmentClick={chartType ? undefined : (segment) => setChartTypeId(segment.id)}
          />
        </Panel>
        </aside>
      </div>

      {pausing && (
        <FormDialog title={`Pause SIP in ${pausing.name}`} onClose={() => setPausing(null)}>
          <PauseForm
            stopAt="your fund app or bank"
            onCancel={() => setPausing(null)}
            onPause={async (until) => {
              await Api.updateInvestment(pausing.id, { pause: { until } });
              setPausing(null);
              await refresh();
              showNotice(`SIP in ${pausing.name} paused.`);
            }}
          />
        </FormDialog>
      )}

      {adding && (
        <FormDialog title="Add investment" onClose={() => setAdding(false)}>
        <InvestmentForm
          investment={null}
          goldPrices={goldPrices}
          bankAccounts={bankAccounts}
          ownKinds={ownKinds}
          kindParent={kindParent}
          refresh={refresh}
          otherFields={investments.map((record) => record.customFields)}
          onCancel={() => setAdding(false)}
          onSaved={async (message) => {
            setAdding(false);
            await refresh();
            showNotice(message);
          }}
        />
      </FormDialog>
      )}

      {editing && (
        <FormDialog title="Edit investment" onClose={() => setEditing(null)}>
          <InvestmentForm
            key={editing.id}
            investment={editing}
            goldPrices={goldPrices}
            bankAccounts={bankAccounts}
            ownKinds={ownKinds}
            kindParent={kindParent}
            otherFields={investments.filter((record) => record.id !== editing.id).map((record) => record.customFields)}
            refresh={refresh}
            onCancel={() => setEditing(null)}
            onSaved={async (message) => {
              setEditing(null);
              await refresh();
              showNotice(message);
            }}
          />
        </FormDialog>
      )}

      {pricing && (
        <FormDialog title={pricing.type === "gold" ? "Gold prices" : "Stock prices"} onClose={() => setPricing(null)}>
          <UpdatePricesForm
            type={pricing.type}
            focus={pricing.focus}
            goldPrices={goldPrices}
            investments={investments}
            onCancel={() => setPricing(null)}
            onSaved={async (message) => {
              setPricing(null);
              await refresh();
              showNotice(message);
            }}
          />
        </FormDialog>
      )}
    </div>
  );
}

/*
 * The prices gold and stocks are valued at. Gold has three for the household, a gram of 24K, 22K
 * and 18K; each stock has its own. Every row shows what the holdings it values come to at the price
 * typed, so the owner sees the change before saving it.
 */
function UpdatePricesForm({
  type,
  focus,
  goldPrices,
  investments,
  onCancel,
  onSaved
}: {
  type: PricedType;
  /** A purity or a stock holding's id: the row to put the cursor in. */
  focus?: string;
  goldPrices: GoldPrices;
  investments: Investment[];
  onCancel: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const stocks = investments
    .filter((item) => item.type === "stocks")
    .sort((a, b) => a.name.localeCompare(b.name));
  const rows: { id: string; label: string; meta: string; held: Investment[]; pricePaise: number | null; asOf: string | null }[] =
    type === "gold"
      ? GOLD_PURITY_OPTIONS.map((option) => {
          const held = investments.filter((item) => item.type === "gold" && item.purity === option.id && item.valuedAtPrice);
          const grams = held.reduce((sum, item) => sum + (item.quantity ?? 0), 0);
          return {
            id: option.id,
            label: `${option.label}, a gram`,
            meta: held.length
              ? `${formatUnits(Math.round(grams * 1000) / 1000, "g")} in ${held.length} holding${held.length === 1 ? "" : "s"}`
              : `No ${option.label} gold yet`,
            held,
            pricePaise: goldPrices[option.id]?.pricePaise ?? null,
            asOf: goldPrices[option.id]?.asOf ?? null
          };
        })
      : stocks.map((item) => ({
          id: item.id,
          label: item.name,
          meta: item.quantity != null ? formatUnits(item.quantity, "shares") : "Shares not recorded",
          held: item.quantity != null ? [item] : [],
          pricePaise: item.unitPricePaise,
          asOf: item.priceAsOf
        }));
  const [inputs, setInputs] = useState<Record<string, string>>(() =>
    Object.fromEntries(rows.map((row) => [row.id, row.pricePaise ? priceInputFromPaise(row.pricePaise) : ""]))
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  /* A card asked for one price: start there. A tick late, because the dialog takes the focus
     itself when it opens, and keeps the opener so the focus goes back to it on closing. */
  useEffect(() => {
    if (!focus) return;
    const timer = window.setTimeout(() => inputRefs.current[focus]?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [focus]);

  function typedPaise(id: string) {
    const normalized = (inputs[id] ?? "").replace(/[₹,\s]/g, "");
    const value = Number(normalized);
    return normalized && Number.isFinite(value) && value > 0 ? Math.round(value * 100) : null;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      const changed: { id: string; label: string; pricePaise: number }[] = [];
      for (const row of rows) {
        const text = (inputs[row.id] ?? "").trim();
        if (!text) {
          if (row.pricePaise) throw new Error(`Enter a price for ${type === "gold" ? row.label.split(",")[0] : row.label}.`);
          continue;
        }
        const pricePaise = strictAmountToPaise(text, type === "gold" ? `${row.label.split(",")[0]} price` : row.label);
        if (pricePaise <= 0) throw new Error(`Enter a price above zero for ${row.label.split(",")[0]}.`);
        if (pricePaise !== row.pricePaise) changed.push({ id: row.id, label: row.label.split(",")[0], pricePaise });
      }
      if (changed.length === 0) {
        onCancel();
        return;
      }
      setSaving(true);
      await Api.updateInvestmentPrices(
        type === "gold"
          ? { gold: Object.fromEntries(changed.map((row) => [row.id, row.pricePaise])) }
          : { stocks: changed.map((row) => ({ investmentId: row.id, pricePaise: row.pricePaise })) }
      );
      await onSaved(
        changed.length === 1
          ? `${changed[0].label} is now ${formatINR(changed[0].pricePaise)} ${type === "gold" ? "a gram" : "a share"}.`
          : type === "gold"
            ? "Gold prices updated."
            : `Prices updated for ${changed.length} companies.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the prices.");
      setSaving(false);
    }
  }

  return (
    <form className="stack-form loan-form" onSubmit={submit}>
      {rows.length === 0 && <p className="field-hint">No stocks yet.</p>}
      <div className="price-rows">
        {rows.map((row) => {
          const typed = typedPaise(row.id);
          const now = row.held.reduce((sum, item) => sum + item.currentValuePaise, 0);
          const next = typed
            ? row.held.reduce((sum, item) => sum + Math.round((item.quantity ?? 0) * typed), 0)
            : now;
          const moved = row.held.length > 0 && typed !== null && typed !== row.pricePaise;
          return (
            <div className="price-row" key={row.id}>
              <div className="price-row-name">
                <strong>{row.label}</strong>
                <span>
                  {row.meta}
                  {row.asOf ? ` · set ${formatShortDate(row.asOf)}` : ""}
                </span>
              </div>
              <label className="price-row-input">
                <span className="visually-hidden">
                  {type === "gold" ? `Price of ${row.label}` : `Price per share of ${row.label}`}
                </span>
                <input
                  value={inputs[row.id] ?? ""}
                  onChange={(event) => setInputs({ ...inputs, [row.id]: event.target.value })}
                  placeholder="₹0"
                  inputMode="decimal"
                  ref={(input) => {
                    inputRefs.current[row.id] = input;
                  }}
                />
              </label>
              <div className={`price-row-value${moved ? " moved" : ""}`} aria-live="polite">
                {row.held.length === 0 ? (
                  <span>—</span>
                ) : moved ? (
                  <>
                    <span className="price-row-was">was {formatINR(now)}</span>
                    <strong>{formatINR(next)}</strong>
                  </>
                ) : (
                  <strong>{formatINR(now)}</strong>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <p className="field-hint">
        {type === "gold"
          ? "Each price values every holding of that purity. Purchases never change it."
          : "A purchase with a share count also sets its stock's price."}
      </p>
      {error && <p className="form-error">{error}</p>}
      <div className="loan-form-actions">
        <button type="button" className="secondary-action" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        <button className="primary-action" disabled={saving || rows.length === 0}>
          <Check size={18} />
          {saving ? "Saving..." : "Save prices"}
        </button>
      </div>
    </form>
  );
}

/** The prices a group is valued at, under its heading: gold's two, or how fresh the stock prices are. */
function PriceStrip({
  type,
  items,
  goldPrices,
  onUpdate
}: {
  type: PricedType;
  items: Investment[];
  goldPrices: GoldPrices;
  onUpdate: () => void;
}) {
  let parts: React.ReactNode[];
  if (type === "gold") {
    const set = GOLD_PURITY_OPTIONS.filter((option) => goldPrices[option.id]);
    const days = [...new Set(set.map((option) => goldPrices[option.id]!.asOf))];
    parts = set.map((option) => (
      <span key={option.id}>
        {option.label} <strong>{formatINR(goldPrices[option.id]!.pricePaise)}</strong> a gram
        {days.length > 1 ? ` (${formatShortDate(goldPrices[option.id]!.asOf)})` : ""}
      </span>
    ));
    if (set.length === 0) parts = [<span key="none">No gold prices yet</span>];
    else if (days.length === 1) parts.push(<span key="day">Set {formatShortDate(days[0])}</span>);
  } else {
    const days = items.map((item) => item.priceAsOf).filter((day): day is string => Boolean(day)).sort();
    parts = [
      <span key="days">
        {days.length === 0
          ? "No prices yet"
          : days[0] === days[days.length - 1]
            ? `Prices set ${formatShortDate(days[0])}`
            : `Prices set ${formatShortDate(days[0])} to ${formatShortDate(days[days.length - 1])}`}
      </span>
    ];
  }
  return (
    <div className="price-strip">
      <p>
        {parts.map((part, index) => (
          <Fragment key={index}>
            {index > 0 && <span className="price-strip-dot" aria-hidden="true">·</span>}
            {part}
          </Fragment>
        ))}
      </p>
      <button type="button" className="text-action" onClick={onUpdate}>
        Update prices
      </button>
    </div>
  );
}

function InvestmentCard({
  investment,
  onEdit,
  onPauseSip,
  onResumeSip,
  onDelete,
  onUpdatePrice
}: {
  investment: Investment;
  onEdit: (investment: Investment) => void;
  onPauseSip: (investment: Investment) => void;
  onResumeSip: (investment: Investment) => void;
  onDelete: (investment: Investment) => void;
  onUpdatePrice: (pricing: { type: PricedType; focus?: string }) => void;
}) {
  const tone = gainToneClass(investment.gainPaise);
  const positive = investment.gainPaise > 0;
  const pays = isPayoutInvestmentType(investment.type);
  const unitType: PricedType | null =
    investment.type === "gold" || investment.type === "stocks" ? investment.type : null;
  const sipPaused = pausedOn(todayISO(), { pausedFrom: investment.sipPausedFrom, pausedUntil: investment.sipPausedUntil });
  return (
    <article className="loan-card investment-card">
      <div className="loan-card-header">
        <div className="loan-title">
          <span className="loan-icon">
            <CategoryLogo icon={investment.icon} color={investment.color} size={32} />
          </span>
          <div>
            <strong>{investment.name}</strong>
            <span>
              {investment.typeLabel}
              {investment.type === "gold" && investment.purity ? ` · ${investment.purity.toUpperCase()}` : ""}
            </span>
          </div>
        </div>
        {/* A scheme that pays its interest out has no gain to show: the money invested is still
            the money invested. What it has paid is reported below, as interest earned. */}
        {!pays && (
          <span className={`investment-gain-badge ${tone}`}>
            {positive ? "+" : ""}
            {investment.gainPercent}%
          </span>
        )}
      </div>

      <div className="investment-values">
        <div>
          <span>Invested</span>
          <strong>{formatINR(investment.investedPaise)}</strong>
        </div>
        <div>
          <span>Current</span>
          <strong>{formatINR(investment.currentValuePaise)}</strong>
        </div>
        <div>
          <span>{pays ? "Interest earned" : "Gain / loss"}</span>
          <strong className={pays ? gainToneClass(investment.payoutCreditedPaise) : tone}>
            {pays ? formatINR(investment.payoutCreditedPaise) : signedImpact(investment.gainPaise)}
          </strong>
        </div>
      </div>

      {unitType &&
        (investment.valuedAtPrice && investment.quantity != null && investment.unitPricePaise != null ? (
          /* What the value is made of, and the way to change the part that moves. */
          <p className="investment-price-line">
            <span>
              {formatUnits(investment.quantity, investment.quantityUnit ?? (unitType === "gold" ? "g" : "shares"))} at{" "}
              {formatINR(investment.unitPricePaise)} {unitType === "gold" ? "a gram" : "a share"}
              {unitType === "stocks" && investment.priceAsOf ? ` · ${formatShortDate(investment.priceAsOf)}` : ""}
            </span>
            <button
              type="button"
              className="text-action"
              onClick={() => onUpdatePrice({ type: unitType, focus: unitType === "gold" ? investment.purity ?? undefined : investment.id })}
            >
              Update price
            </button>
          </p>
        ) : (
          /* From before grams and shares were asked: it keeps the value typed for it until it has them. */
          <p className="investment-price-line">
            <span>
              {unitType === "gold"
                ? "Add its grams to value this at the gold price"
                : "Add its shares to value this at its price"}
            </span>
            <button type="button" className="text-action" onClick={() => onEdit(investment)}>
              {unitType === "gold" ? "Add grams" : "Add shares"}
            </button>
          </p>
        ))}

      {investment.payoutCreditCount > 0 &&
        (pays ? (
          /* What this holding has actually paid back, and where it went. The gain above is exactly
             this figure, so the two read as one statement rather than two. */
          <p className="investment-sip-note">
            Credited {formatINR(investment.payoutCreditedPaise)} to {investment.payoutAccountName ?? "your bank"} over{" "}
            {investment.payoutCreditCount} payment{investment.payoutCreditCount === 1 ? "" : "s"}.
          </p>
        ) : (
          /* Rent or dividends sit beside the value rather than inside it: the flat is worth what
             it is worth whatever it has paid. Counted even after the income is switched off. */
          <p className="investment-sip-note">
            Income received: {formatINR(investment.payoutCreditedPaise)} over {investment.payoutCreditCount} payment
            {investment.payoutCreditCount === 1 ? "" : "s"}.
          </p>
        ))}

      {investment.payoutAmountPaise != null && investment.nextPayoutDate && (
        <p className="investment-note">
          Next {formatINR(investment.payoutAmountPaise)} on {formatDateWithYear(investment.nextPayoutDate)}
          {pays
            ? investment.payoutDay
              ? ` · ${ordinalDay(investment.payoutDay)} of the month`
              : ""
            : ` · ${(PAYOUT_FREQUENCIES.find((option) => option.id === investment.payoutFrequency)?.label ?? "").toLowerCase()}`}
          {!pays && investment.payoutAccountName ? ` into ${investment.payoutAccountName}` : ""}
        </p>
      )}

      {investment.sipAmountPaise != null && (
        <p className="investment-note">
          SIP of {formatINR(investment.sipAmountPaise)} from {investment.sipAccountName ?? "your bank"}
          {investment.sipDay ? ` · ${ordinalDay(investment.sipDay)} of the month` : ""}
          {sipPaused
            ? ` · ${pausedUntilLabel(investment.sipPausedUntil).replace("Paused", "paused")}`
            : investment.nextSipDate
              ? ` · next ${formatDateWithYear(investment.nextSipDate)}`
              : ""}
        </p>
      )}

      {investment.payoutEndDate && (pays || investment.payoutFrequency) && (
        <p className="investment-note">
          {investment.nextPayoutDate ? "Pays until" : "Stopped paying on"}{" "}
          {formatDateWithYear(investment.payoutEndDate)}
        </p>
      )}

      {investment.sipsSinceCount > 0 && (
        <p className="investment-sip-note">
          {/* A purchase of gold or shares is a payment, not a SIP: only a fund runs SIPs. */}
          Includes {formatINR(investment.sipsSincePaise)} from {investment.sipsSinceCount}{" "}
          {investment.type === "mutual_funds" ? "SIP" : "payment"}
          {investment.sipsSinceCount === 1 ? "" : "s"} logged since {formatDateWithYear(investment.investedAsOf)}.
        </p>
      )}

      {investment.purchaseDate && (
        <p className="investment-note">Invested on {formatDateWithYear(investment.purchaseDate)}</p>
      )}

      {investment.note && <p className="investment-note">{investment.note}</p>}

      <CustomFieldsView fields={investment.customFields} formatDate={formatDateWithYear} />

      <div className="loan-actions">
        <button type="button" className="secondary-action" onClick={() => onEdit(investment)}>
          <Pencil size={16} />
          Edit
        </button>
        {investment.sipAmountPaise != null && (
          <button type="button" className="secondary-action" onClick={() => (sipPaused ? onResumeSip : onPauseSip)(investment)}>
            {sipPaused ? <Play size={16} /> : <Pause size={16} />}
            {sipPaused ? "Resume SIP" : "Pause SIP"}
          </button>
        )}
        <button type="button" className="secondary-action danger-action" onClick={() => onDelete(investment)}>
          <Trash2 size={16} />
          Remove
        </button>
      </div>

      {investment.type === "mutual_funds" && <PaymentHistoryGrid source="mutual_fund" id={investment.id} />}
    </article>
  );
}

function InvestmentGroup({
  type,
  items,
  grouping,
  goldPrices,
  onEdit,
  onPauseSip,
  onResumeSip,
  onDelete,
  onUpdatePrices
}: {
  type: { id: string; label: string; icon: string; color: string };
  items: Investment[];
  grouping: HoldingGrouping;
  goldPrices: GoldPrices;
  onEdit: (investment: Investment) => void;
  onPauseSip: (investment: Investment) => void;
  onResumeSip: (investment: Investment) => void;
  onDelete: (investment: Investment) => void;
  onUpdatePrices: (pricing: { type: PricedType; focus?: string }) => void;
}) {
  const priced: PricedType | null = type.id === "gold" || type.id === "stocks" ? type.id : null;
  const [expanded, setExpanded] = useState(false);
  const invested = items.reduce((sum, item) => sum + item.investedPaise, 0);
  const current = items.reduce((sum, item) => sum + item.currentValuePaise, 0);
  const gain = current - invested;
  const gainPercent = invested > 0 ? Math.round((gain / invested) * 100) : 0;
  const tone = gainToneClass(gain);
  // These never gain: they are worth what went into them and pay the interest out instead. A
  // "Net gain 0%" beside them would be true and useless; what has been earned is the figure.
  const pays = isPayoutInvestmentType(type.id);
  const interestEarned = items.reduce((sum, item) => sum + item.payoutCreditedPaise, 0);

  return (
    <div className={`investment-group ${expanded ? "expanded" : ""}`}>
      <button
        type="button"
        className="investment-group-head"
        aria-expanded={expanded}
        onClick={() => setExpanded((value) => !value)}
      >
        <span className="investment-group-name">
          <CategoryLogo icon={type.icon} color={type.color} size={28} />
          {type.label}
          <span className="investment-group-count">{items.length}</span>
        </span>
        <div className="investment-group-metrics">
          <div>
            <span>Invested</span>
            <strong>{formatINR(invested)}</strong>
          </div>
          <div>
            <span>Current</span>
            <strong>{formatINR(current)}</strong>
          </div>
          <div>
            <span>{pays ? "Interest earned" : `Net ${gain < 0 ? "loss" : "gain"}`}</span>
            <strong className={pays ? gainToneClass(interestEarned) : tone}>
              {pays ? formatINR(interestEarned) : `${signedImpact(gain)} (${gainPercent > 0 ? "+" : ""}${gainPercent}%)`}
            </strong>
          </div>
        </div>
        <ChevronDown className={`investment-group-chevron ${expanded ? "expanded" : ""}`} size={20} />
      </button>
      {/* Outside the heading's button, so updating a price does not also open the group. */}
      {priced && (
        <PriceStrip type={priced} items={items} goldPrices={goldPrices} onUpdate={() => onUpdatePrices({ type: priced })} />
      )}

      {expanded &&
        groupHoldingsByPeriod(items, grouping).map((period) => (
          <div className="investment-period" key={period.key}>
            {period.label && (
              <h4 className="investment-period-head">
                {period.label}
                <span className="investment-group-count">{period.items.length}</span>
              </h4>
            )}
            {/* The same grid the accounts use, so a holding sits in a row of the same width as
                an account, a loan or a trip. */}
            <div className="budget-grid accounts-grid">
              {period.items.map((investment) => (
                <InvestmentCard
                  key={investment.id}
                  investment={investment}
                  onEdit={onEdit}
                  onPauseSip={onPauseSip}
                  onResumeSip={onResumeSip}
                  onDelete={onDelete}
                  onUpdatePrice={onUpdatePrices}
                />
              ))}
            </div>
          </div>
        ))}
    </div>
  );
}

/*
 * The kind a holding is, as the Type list in the investment form holds it: a built-in type's id,
 * "kind:" and the SubType of a kind the owner named, or "+ Add new…" to name one now. "Other" is
 * not offered for a new holding -- a kind with a name says more -- and stays only for an older
 * holding already filed under it.
 */
const NEW_KIND = "__new_kind__";
const OWN_KIND = "kind:";

/** What the income switch says for the kinds whose income has a name of its own. */
const INCOME_SWITCH_LABEL: Partial<Record<InvestmentType, string>> = {
  stocks: "Pays a dividend",
  mutual_funds: "Pays out income (IDCW)",
  property: "Earns rent",
  land: "Earns rent or lease"
};

function InvestmentForm({
  investment,
  goldPrices,
  bankAccounts,
  ownKinds,
  kindParent,
  refresh,
  otherFields,
  onSaved,
  onCancel
}: {
  investment: Investment | null;
  otherFields: CustomField[][];
  goldPrices: GoldPrices;
  bankAccounts: Account[];
  /** The kinds the owner has named: SubTypes under Investment that are not a built-in kind. */
  ownKinds: Subcategory[];
  /** The Type a new kind is added under. */
  kindParent: CategoryType | null;
  /** Brings a kind made by a save that then failed into the list. */
  refresh: () => Promise<void>;
  onSaved: (message: string) => Promise<void>;
  onCancel?: () => void;
}) {
  const [kind, setKind] = useState(
    investment
      ? investment.subcategoryId
        ? `${OWN_KIND}${investment.subcategoryId}`
        : investment.type
      : "stocks"
  );
  const [newKind, setNewKind] = useState("");
  /* Everything below asks about the type: a kind of the owner's own is stored as "other". */
  const type: InvestmentType =
    kind === NEW_KIND || kind.startsWith(OWN_KIND) ? "other" : (kind as InvestmentType);
  const [name, setName] = useState(investment?.name ?? "");
  const [invested, setInvested] = useState(investment ? amountInputFromPaise(investment.investedPaise) : "");
  const [currentValue, setCurrentValue] = useState(
    investment ? amountInputFromPaise(investment.currentValuePaise) : ""
  );
  /* Grams for gold, shares for a stock: the count held now, payments since included, the way the
     money is shown. An old holding never asked for it starts empty and is asked now. */
  const heldUnits = investment?.quantity ?? investment?.shares ?? null;
  const [sharesInput, setSharesInput] = useState(heldUnits != null ? String(heldUnits) : "");
  /* Gold has no purity until it is chosen: it is always asked, never assumed. */
  const [purity, setPurity] = useState<GoldPurity | null>(investment?.purity ?? null);
  const startingPrice =
    investment?.type === "stocks"
      ? investment.unitPricePaise
      : investment?.purity
        ? goldPrices[investment.purity]?.pricePaise ?? null
        : null;
  const [priceInput, setPriceInput] = useState(startingPrice != null ? priceInputFromPaise(startingPrice) : "");
  const [purchaseDate, setPurchaseDate] = useState(investment?.purchaseDate ?? todayISO());
  const [payoutFrequency, setPayoutFrequency] = useState<PayoutFrequency>(
    investment?.payoutFrequency ?? "monthly"
  );
  const [payoutAmount, setPayoutAmount] = useState(
    investment?.payoutAmountPaise != null ? amountInputFromPaise(investment.payoutAmountPaise) : ""
  );
  const [payoutDay, setPayoutDay] = useState(String(investment?.payoutDay ?? 1));
  const [payoutAccountId, setPayoutAccountId] = useState(
    investment?.payoutAccountId ?? bankAccounts[0]?.id ?? ""
  );
  const [payoutEndDate, setPayoutEndDate] = useState(investment?.payoutEndDate ?? "");
  /* Rent, a dividend, a fund's IDCW: an income on a holding that is not a deposit, switched on
     here. A deposit always pays, so it has no switch. */
  const hadIncome = investment != null && investment.payoutFrequency != null && !isPayoutInvestmentType(investment.type);
  const [incomeOn, setIncomeOn] = useState(hadIncome);
  /* Its next pay day, which fixes the months it lands in. An income already running shows the
     one still to come rather than the day it was first given. */
  const startingNextCredit = hadIncome ? investment?.nextPayoutDate ?? investment?.payoutFrom ?? "" : "";
  const [nextCredit, setNextCredit] = useState(startingNextCredit);
  const [sipMode, setSipMode] = useState(investment?.sipAmountPaise != null ? "sip" : "lumpsum");
  const [sipAmount, setSipAmount] = useState(
    investment?.sipAmountPaise != null ? amountInputFromPaise(investment.sipAmountPaise) : ""
  );
  const [sipDay, setSipDay] = useState(String(investment?.sipDay ?? 1));
  const [sipAccountId, setSipAccountId] = useState(investment?.sipAccountId ?? bankAccounts[0]?.id ?? "");
  const [fields, setFields] = useState<DraftField[]>(() => toDraftFields(investment?.customFields));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // A post office scheme, a fixed deposit and a bond all keep the money where it is and pay the
  // interest into a bank, so each is described by a schedule rather than by a current value
  // anyone has to keep up to date.
  const pays = isPayoutInvestmentType(type);
  const income = !pays && incomeOn;
  // A fund can be bought in one go or a little each month. Only the second needs a schedule.
  const isSip = type === "mutual_funds" && sipMode === "sip";
  // Gold by the gram and a stock by the share, each worth its units at a price.
  const priced = type === "gold" || type === "stocks";
  const units = Number(sharesInput);
  const unitPricePaise = parseAmountToPaise(priceInput);
  const householdGoldPrice = type === "gold" && purity ? goldPrices[purity]?.pricePaise ?? null : null;

  /* Each purity has its own price, so choosing one brings that price in. */
  function choosePurity(next: GoldPurity) {
    setPurity(next);
    const price = goldPrices[next]?.pricePaise;
    setPriceInput(price != null ? priceInputFromPaise(price) : "");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      setError("Enter a name for this investment.");
      return;
    }
    if (kind === NEW_KIND && newKind.trim().length < 2) {
      setError("Give the new kind a name of at least 2 letters.");
      return;
    }
    setSaving(true);
    setError("");
    let madeKind = false;
    try {
      // Read first: a field that cannot be saved should stop the form before a new kind is made.
      const customFields = fromDraftFields(fields);
      /* A new kind is a SubType under Investment, so payments into it can be filed under it too.
         A name already there, in any case, is that kind rather than a second one. */
      let subcategoryId = kind.startsWith(OWN_KIND) ? kind.slice(OWN_KIND.length) : undefined;
      if (kind === NEW_KIND) {
        const typed = newKind.trim();
        const existing = (kindParent?.subcategories ?? []).find(
          (subcategory) => subcategory.name.toLocaleLowerCase() === typed.toLocaleLowerCase()
        );
        if (existing) {
          subcategoryId = existing.id;
        } else {
          if (!kindParent) throw new Error("There is no Investment Type to add the kind under.");
          const created = await Api.createSubcategory({
            typeId: kindParent.id,
            name: typed,
            ...startingLogo(typed, kindParent)
          });
          subcategoryId = created.id;
          madeKind = true;
        }
        /* Held from here on, so a retry after a failed save does not make it again. */
        setKind(`${OWN_KIND}${subcategoryId}`);
        setNewKind("");
      }
      /* Gold and stocks are counted, always: grams to a milligram, whole shares, and a price for
         one of them. Nothing else carries a count. */
      let shares: number | undefined;
      if (priced) {
        const what = type === "gold" ? "grams" : "shares";
        if (type === "gold" && !purity) throw new Error("Choose whether this gold is 24K, 22K or 18K.");
        if (!sharesInput.trim() || !Number.isFinite(units) || units <= 0) {
          throw new Error(`Enter how many ${what} this holding has.`);
        }
        if (type === "stocks" && !Number.isInteger(units)) throw new Error("Enter a whole number of shares.");
        if (type === "gold" && Math.abs(units * 1000 - Math.round(units * 1000)) > 1e-6) {
          throw new Error("Enter the grams with at most three decimals.");
        }
        if (strictAmountToPaise(priceInput, type === "gold" ? "Price per gram" : "Price per share") <= 0) {
          throw new Error(type === "gold" ? "Enter today's price for a gram." : "Enter the price of one share.");
        }
        shares = units;
      }
      if ((pays || income) && !payoutAccountId) {
        setError("Choose the bank this is credited to.");
        setSaving(false);
        return;
      }
      if (income) {
        if (!payoutAmount.trim()) throw new Error("Enter how much it pays each time.");
        if (!nextCredit) throw new Error("Enter the day it next pays.");
        /* Credits run from now on and never back: a day already gone cannot be the next one.
           Only asked of a day just chosen, so an income that has since ended still saves. */
        if ((!hadIncome || nextCredit !== startingNextCredit) && nextCredit <= todayISO()) {
          throw new Error("The next credit has to be after today. Log one that has already come in yourself.");
        }
        if (payoutEndDate && payoutEndDate < nextCredit) {
          throw new Error("It has to stop paying on or after its next credit.");
        }
      }
      if (pays && !payoutEndDate) {
        setError("Enter the last day this pays interest.");
        setSaving(false);
        return;
      }
      if (isSip && !sipAccountId) {
        setError("Choose the bank the SIP comes from.");
        setSaving(false);
        return;
      }
      /* On an edit, a section that is switched off is sent as null rather than left out: a
         field the request does not carry cannot be told apart from a field nobody touched, and
         that is why a fund moved back from SIP to lump sum used to keep its schedule. On a new
         holding there is nothing to clear, so the keys are simply omitted. */
      // Null is this section being switched off; a create drops those keys instead.
      const off = null;
      const payload = {
        type,
        name: name.trim(),
        investedPaise: strictAmountToPaise(invested, "Invested"),
        // A paying holding's current value is its principal plus what it has credited, which the
        // server works out from the credits themselves; sending a figure would only fight it.
        currentValuePaise: pays || priced ? undefined : strictAmountToPaise(currentValue, "Current value"),
        shares: shares ?? off,
        purity: type === "gold" ? purity ?? undefined : undefined,
        // A stock's own price; for gold, the price of a gram of this purity for every holding of it.
        unitPricePaise: priced ? unitPricePaise : undefined,
        purchaseDate: purchaseDate || off,
        payoutFrequency: pays || income ? payoutFrequency : off,
        payoutAmountPaise: pays ? parseAmountToPaise(payoutAmount) : income ? strictAmountToPaise(payoutAmount, "Amount each time") : off,
        // An income's day is the day of its next credit; a deposit's is chosen on its own.
        payoutDay: pays ? Number(payoutDay) : income ? Number(nextCredit.slice(8, 10)) : off,
        payoutAccountId: pays || income ? payoutAccountId : off,
        payoutEndDate: pays ? payoutEndDate : income ? payoutEndDate || off : off,
        payoutFrom: income ? nextCredit : off,
        sipAmountPaise: isSip ? parseAmountToPaise(sipAmount) : off,
        sipDay: isSip ? Number(sipDay) : off,
        sipAccountId: isSip ? sipAccountId : off,
        // Never null: a built-in type on its own is what tells the server the kind is gone.
        subcategoryId,
        customFields
      };
      if (investment) {
        // A note saved before this field was removed is left as it is.
        await Api.updateInvestment(investment.id, payload);
        await onSaved("Investment updated.");
      } else {
        await Api.createInvestment(withoutCleared(payload));
        setName("");
        setInvested("");
        setCurrentValue("");
        setSharesInput("");
        setPurchaseDate(todayISO());
        setPayoutAmount("");
        setIncomeOn(false);
        setNextCredit("");
        setPayoutEndDate("");
        setFields([]);
        await onSaved("Investment added.");
      }
    } catch (err) {
      /* The kind was made even though the holding was not: bring it into the list. */
      if (madeKind) await refresh().catch(() => undefined);
      setError(err instanceof Error ? err.message : "Could not save investment.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="stack-form loan-form" onSubmit={submit}>
      <label>
        Type
        <LogoSelect logo={INVESTMENT_TYPES.find((option) => option.id === kind) ?? ownKinds.find((option) => `${OWN_KIND}${option.id}` === kind)}>
          <select value={kind} onChange={(event) => setKind(event.target.value)}>
            {INVESTMENT_TYPES.filter((option) => option.id !== "other").map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
            {ownKinds.map((option) => (
              <option key={option.id} value={`${OWN_KIND}${option.id}`}>
                {option.name}
              </option>
            ))}
            {kind === "other" && <option value="other">Other</option>}
            <option value={NEW_KIND}>+ Add new…</option>
          </select>
        </LogoSelect>
      </label>
      {kind === NEW_KIND && (
        <label>
          New kind
          <input
            autoFocus
            value={newKind}
            onChange={(event) => setNewKind(event.target.value)}
            placeholder="Like Silver"
            maxLength={50}
            required
          />
          <small className="field-hint">A group of its own here, and a SubType under Investment for payments into it</small>
        </label>
      )}
      {type === "gold" && (
        <fieldset className="purity-field">
          <legend>Purity</legend>
          <div className="segmented-control" role="radiogroup" aria-label="Purity">
            {GOLD_PURITY_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={purity === option.id}
                className={purity === option.id ? "active" : ""}
                onClick={() => choosePurity(option.id)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      <label>
        Name
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={
            type === "gold"
              ? "Coin, necklace, bangles..."
              : type === "stocks"
                ? "The company, like Infosys"
                : "Reliance, HDFC Flexicap, Plot in Mysore..."
          }
          required
        />
      </label>
      <label>
        Amount invested
        <input value={invested} onChange={(event) => setInvested(event.target.value)} placeholder="₹0" inputMode="decimal" required />
      </label>
      {priced && (
        <>
          <div className="form-pair">
            <label>
              {type === "gold" ? "Grams" : "Shares"}
              <input
                value={sharesInput}
                onChange={(event) => setSharesInput(event.target.value)}
                placeholder={type === "gold" ? "0.000" : "0"}
                inputMode={type === "gold" ? "decimal" : "numeric"}
                required
              />
            </label>
            <label>
              {type === "gold" ? `Price per gram${purity ? ` (${purity.toUpperCase()})` : ""}` : "Price per share"}
              <input
                value={priceInput}
                onChange={(event) => setPriceInput(event.target.value)}
                placeholder="₹0"
                inputMode="decimal"
                // Not marked required: with no purity chosen it is empty, and the browser's own
                // "fill out this field" would point at the price instead of the choice that fills it.
                aria-required="true"
              />
            </label>
          </div>
          <UnitValue
            units={units}
            unit={type === "gold" ? "g" : "shares"}
            unitPricePaise={unitPricePaise}
            note={
              type === "gold" && purity && householdGoldPrice !== null && unitPricePaise > 0 && unitPricePaise !== householdGoldPrice
                ? `Saving makes this the ${purity.toUpperCase()} price, and revalues all your ${purity.toUpperCase()} gold.`
                : type === "gold" && purity && householdGoldPrice === null
                  ? `This becomes the ${purity.toUpperCase()} price for all your ${purity.toUpperCase()} gold.`
                  : null
            }
          />
        </>
      )}
      {!pays && !priced && (
        <label>
          Current value
          <input value={currentValue} onChange={(event) => setCurrentValue(event.target.value)} placeholder="₹0" inputMode="decimal" required />
        </label>
      )}
      {pays && (
        <>
          <label>
            Money credited
            <select
              value={payoutFrequency}
              onChange={(event) => setPayoutFrequency(event.target.value as PayoutFrequency)}
            >
              {PAYOUT_FREQUENCIES.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Interest amount
            <input
              value={payoutAmount}
              onChange={(event) => setPayoutAmount(event.target.value)}
              placeholder="₹0"
              inputMode="decimal"
              required
            />
          </label>
          <label>
            Day it is credited
            <select value={payoutDay} onChange={(event) => setPayoutDay(event.target.value)}>
              {Array.from({ length: 31 }, (_, index) => index + 1).map((day) => (
                <option key={day} value={String(day)}>
                  {ordinalDay(day)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Credited to
            <select value={payoutAccountId} onChange={(event) => setPayoutAccountId(event.target.value)} required>
              <option value="">Choose bank</option>
              {bankAccounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </select>
          </label>
          {/* The two ends of the holding's life, in the order they happen. */}
          <label>
            Date invested
            <input
              type="date"
              value={purchaseDate}
              onChange={(event) => setPurchaseDate(event.target.value)}
              min={EARLIEST_DATE}
              max={LATEST_DATE}
            />
          </label>
          <label>
            Last day it pays
            <input
              type="date"
              value={payoutEndDate}
              onChange={(event) => setPayoutEndDate(event.target.value)}
              min={EARLIEST_DATE}
              max={LATEST_DATE}
              required
            />
          </label>
          <p className="field-hint investment-form-hint">
            Each credit is added to that bank on its day, from the date invested until the day it
            stops paying. The holding stays worth what you put in; what it pays is interest earned.
          </p>
        </>
      )}
      {type === "mutual_funds" && (
        <>
          <label>
            How do you invest?
            <select value={sipMode} onChange={(event) => setSipMode(event.target.value)}>
              <option value="lumpsum">Lump sum</option>
              <option value="sip">SIP</option>
            </select>
          </label>
          {isSip && (
            <>
              <label>
                Monthly investment
                <input
                  value={sipAmount}
                  onChange={(event) => setSipAmount(event.target.value)}
                  placeholder="₹0"
                  inputMode="decimal"
                  required
                />
              </label>
              <label>
                SIP date
                <select value={sipDay} onChange={(event) => setSipDay(event.target.value)}>
                  {Array.from({ length: 31 }, (_, index) => index + 1).map((day) => (
                    <option key={day} value={String(day)}>
                      {ordinalDay(day)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Paid from
                <select value={sipAccountId} onChange={(event) => setSipAccountId(event.target.value)} required>
                  <option value="">Choose bank</option>
                  {bankAccounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          <p className="field-hint investment-form-hint">
            {isSip
              ? "Each instalment is taken from that account on its day, from today onwards, but only when the balance covers it — and it raises what this fund has invested."
              : investment
                ? "These include SIPs you've logged. Change a figure only to match your statement; SIPs logged after today are added on top."
                : "SIPs you log against this fund after today are added to both figures automatically."}
          </p>
        </>
      )}
      {!pays && (
        <label>
          Date invested
          <input
            type="date"
            value={purchaseDate}
            onChange={(event) => setPurchaseDate(event.target.value)}
            min={EARLIEST_DATE}
            max={LATEST_DATE}
          />
        </label>
      )}
      {!pays && (
        <label className="vacation-check">
          <input type="checkbox" checked={incomeOn} onChange={(event) => setIncomeOn(event.target.checked)} />
          {INCOME_SWITCH_LABEL[type] ?? "Pays an income"}
        </label>
      )}
      {income && (
        <>
          <label>
            How often
            <select value={payoutFrequency} onChange={(event) => setPayoutFrequency(event.target.value as PayoutFrequency)}>
              {PAYOUT_FREQUENCIES.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Amount each time
            <input value={payoutAmount} onChange={(event) => setPayoutAmount(event.target.value)} placeholder="₹0" inputMode="decimal" required />
          </label>
          <label>
            Next credit on
            <input
              type="date"
              value={nextCredit}
              onChange={(event) => setNextCredit(event.target.value)}
              min={EARLIEST_DATE}
              max={LATEST_DATE}
              required
            />
          </label>
          <label>
            Credited to
            <select value={payoutAccountId} onChange={(event) => setPayoutAccountId(event.target.value)} required>
              <option value="">Choose bank</option>
              {bankAccounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Stops paying (optional)
            <input
              type="date"
              value={payoutEndDate}
              onChange={(event) => setPayoutEndDate(event.target.value)}
              min={EARLIEST_DATE}
              max={LATEST_DATE}
            />
          </label>
          <p className="field-hint investment-form-hint">
            Added to that bank as income on each pay day from the next credit on, never for days
            already gone. It leaves what the holding is worth as it is.
          </p>
        </>
      )}
      <CustomFieldsEditor kind="investment" value={fields} onChange={setFields} otherRecords={otherFields} />
      {error && <p className="form-error">{error}</p>}
      <div className="loan-form-actions">
        {onCancel && (
          <button type="button" className="secondary-action" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
        )}
        <button className="primary-action" disabled={saving}>
          <Plus size={18} />
          {saving ? "Saving..." : investment ? "Save investment" : "Add investment"}
        </button>
      </div>
    </form>
  );
}

type PricedType = "gold" | "stocks";

/** Grams or shares as typed, checked the way the server will: positive, whole shares, grams to a milligram. */
function readUnits(text: string, type: PricedType) {
  const units = Number(text.trim());
  if (!text.trim() || !Number.isFinite(units) || units <= 0) {
    throw new Error(type === "gold" ? "Enter how many grams this bought." : "Enter how many shares this bought.");
  }
  if (type === "stocks" && !Number.isInteger(units)) throw new Error("Enter a whole number of shares.");
  if (type === "gold" && Math.abs(units * 1000 - Math.round(units * 1000)) > 1e-6) {
    throw new Error("Enter the grams with at most three decimals.");
  }
  return units;
}

const GOLD_PURITY_OPTIONS: { id: GoldPurity; label: string }[] = [
  { id: "24k", label: "24K" },
  { id: "22k", label: "22K" },
  { id: "18k", label: "18K" }
];

/** A price for a field: whole rupees without a trailing .00, paise when there are any. */
function priceInputFromPaise(paise: number) {
  return paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);
}

/** A count of units as the app writes it: grams to three places at most, shares as typed. */
function formatUnits(units: number, unit: "g" | "shares") {
  const figure = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 }).format(units);
  return unit === "g" ? `${figure} g` : `${figure} ${units === 1 ? "share" : "shares"}`;
}

/**
 * What a gold or stock holding is worth, worked out as the owner types: the units at the price.
 * Read-only, because it is not a figure anyone keeps up to date any more.
 */
function UnitValue({
  units,
  unit,
  unitPricePaise,
  note
}: {
  units: number;
  unit: "g" | "shares";
  unitPricePaise: number;
  note: string | null;
}) {
  const known = Number.isFinite(units) && units > 0 && unitPricePaise > 0;
  return (
    <div className="unit-value" aria-live="polite">
      <div className="unit-value-row">
        <span>Current value</span>
        <strong>{known ? formatINR(Math.round(units * unitPricePaise)) : "—"}</strong>
      </div>
      <p className="field-hint">
        {known
          ? `${formatUnits(units, unit)} at ${formatINR(unitPricePaise)} ${unit === "g" ? "a gram" : "a share"}`
          : `Worked out from the ${unit === "g" ? "grams" : "shares"} and the price`}
      </p>
      {note && <p className="field-hint unit-value-note">{note}</p>}
    </div>
  );
}

function formatDateWithYear(dateLike: string) {
  const date = new Date(`${dateLike}T00:00:00`);
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function VacationsPage({
  vacations,
  refresh,
  showNotice,
  requestConfirm
}: {
  vacations: Vacation[];
  refresh: () => Promise<void>;
  showNotice: (message: string) => void;
  requestConfirm: (request: ConfirmRequest) => void;
}) {
  const [editing, setEditing] = useState<Vacation | null>(null);
  const [adding, setAdding] = useState(false);
  const totalSpent = vacations.reduce((sum, item) => sum + item.totalSpentPaise, 0);
  const totalBudget = vacations.reduce((sum, item) => sum + (item.budgetPaise ?? 0), 0);

  function remove(vacation: Vacation) {
    requestConfirm({
      message: "Remove this vacation?",
      detail: `${vacation.name} will be removed. The tagged expenses stay in your normal expenses. Only the trip grouping is deleted.`,
      confirmLabel: "Remove",
      tone: "danger",
      onConfirm: async () => {
        try {
          await Api.deleteVacation(vacation.id);
          if (editing?.id === vacation.id) setEditing(null);
          await refresh();
          showNotice("Vacation removed.");
        } catch (err) {
          showNotice(err instanceof Error ? err.message : "Could not remove vacation.");
        }
      }
    });
  }

  return (
    <div className="page-grid loans-page">
      <PageHeader
        title="Vacations"
        actions={
          <button type="button" className="primary-action" onClick={() => setAdding(true)}>
            <Plus size={17} />
            Add vacation
          </button>
        }
      />
      <section className="summary-grid report-summary">
        <SummaryCard label="Trips" value={String(vacations.length)} icon={<Plane />} />
        <SummaryCard label="Total spent" value={formatINRWhole(totalSpent)} countPaise={totalSpent} icon={<WalletCards />} />
        {totalBudget > 0 && <SummaryCard label="Total budget" value={formatINRWhole(totalBudget)} countPaise={totalBudget} icon={<Target />} />}
        {totalBudget > 0 && (
          <SummaryCard
            label="Left in budget"
            value={formatINRWhole(totalBudget - totalSpent)} countPaise={totalBudget - totalSpent}
            icon={<PiggyBank />}
            tone={totalBudget - totalSpent >= 0 ? "good" : "warning"}
          />
        )}
      </section>

      <p className="helper-text investments-asof">
        <Info size={14} />
        Tag any expense to a trip when you add it. It still counts in your normal expenses, and also rolls up here.
      </p>

      {/* The Accounts page's shape. No column beside it: a trip has no chart of its own, and an
          empty side would be a hole rather than a space. */}
      {vacations.length === 0 ? (
        <EmptyState text="No vacations yet. Add your first trip, then tag expenses to it." art={vacationsArt} />
      ) : (
        <section className="account-group">
          <h2 className="account-group-title">Your trips</h2>
          <div className="budget-grid accounts-grid">
            {vacations.map((vacation) => (
              <VacationCard key={vacation.id} vacation={vacation} onEdit={setEditing} onDelete={remove} />
            ))}
          </div>
        </section>
      )}

      {adding && (
        <FormDialog title="Add vacation" onClose={() => setAdding(false)}>
        <VacationForm
          vacation={null}
          otherFields={vacations.map((record) => record.customFields)}
          onCancel={() => setAdding(false)}
          onSaved={async (message) => {
            setAdding(false);
            await refresh();
            showNotice(message);
          }}
        />
      </FormDialog>
      )}

      {editing && (
        <FormDialog title="Edit vacation" onClose={() => setEditing(null)}>
          <VacationForm
            key={editing.id}
            vacation={editing}
            otherFields={vacations.filter((record) => record.id !== editing.id).map((record) => record.customFields)}
            onCancel={() => setEditing(null)}
            onSaved={async (message) => {
              setEditing(null);
              await refresh();
              showNotice(message);
            }}
          />
        </FormDialog>
      )}
    </div>
  );
}

function VacationCard({
  vacation,
  onEdit,
  onDelete
}: {
  vacation: Vacation;
  onEdit: (vacation: Vacation) => void;
  onDelete: (vacation: Vacation) => void;
}) {
  const overBudget = vacation.budgetPaise !== null && vacation.totalSpentPaise > vacation.budgetPaise;
  const usedPercent =
    vacation.budgetPaise && vacation.budgetPaise > 0
      ? Math.min(100, Math.round((vacation.totalSpentPaise / vacation.budgetPaise) * 100))
      : 0;
  const dateLabel =
    vacation.startDate && vacation.endDate
      ? `${formatDateWithYear(vacation.startDate)} to ${formatDateWithYear(vacation.endDate)}`
      : vacation.startDate
        ? `From ${formatDateWithYear(vacation.startDate)}`
        : "";

  return (
    <article className="loan-card vacation-card">
      <div className="loan-card-header">
        <div className="loan-title">
          <span className="loan-icon">
            <Plane size={18} />
          </span>
          <div>
            <strong>{vacation.name}</strong>
            <span>
              {vacation.transactionCount} expense{vacation.transactionCount === 1 ? "" : "s"}
              {dateLabel ? ` · ${dateLabel}` : ""}
            </span>
          </div>
        </div>
        <strong className="vacation-total">{formatINR(vacation.totalSpentPaise)}</strong>
      </div>

      {vacation.budgetPaise !== null && (
        <div className="vacation-budget">
          <div className="vacation-budget-head">
            <span>Budget</span>
            <strong className={overBudget ? "amount-out" : "amount-in"}>
              {formatINR(vacation.totalSpentPaise)} / {formatINR(vacation.budgetPaise)}
            </strong>
          </div>
          <div className="vacation-budget-bar">
            <span style={{ width: `${usedPercent}%`, background: overBudget ? "var(--negative)" : "var(--bar-quiet)" }} />
          </div>
          <small>
            {overBudget
              ? `Over by ${formatINR(vacation.totalSpentPaise - vacation.budgetPaise)}`
              : `${formatINR(vacation.budgetPaise - vacation.totalSpentPaise)} left`}
          </small>
        </div>
      )}

      {vacation.breakdown.length > 0 ? (
        <div className="vacation-breakdown">
          {vacation.breakdown.map((item) => {
            const share =
              vacation.totalSpentPaise > 0 ? Math.round((item.amountPaise / vacation.totalSpentPaise) * 100) : 0;
            return (
              <div className="vacation-breakdown-row" key={item.subcategoryId}>
                <span className="vacation-breakdown-name">
                  <CategoryLogo icon={item.icon} color={item.color} size={24} />
                  <span>{item.name}</span>
                </span>
                <div className="vacation-breakdown-bar">
                  <span style={{ width: `${share}%` }} />
                </div>
                <strong>{formatINR(item.amountPaise)}</strong>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="investment-note">No expenses tagged to this trip yet.</p>
      )}

      {vacation.note && <p className="investment-note">{vacation.note}</p>}

      <CustomFieldsView fields={vacation.customFields} formatDate={formatDateWithYear} />

      <div className="loan-actions">
        <button type="button" className="secondary-action" onClick={() => onEdit(vacation)}>
          <Pencil size={16} />
          Edit
        </button>
        <button type="button" className="secondary-action danger-action" onClick={() => onDelete(vacation)}>
          <Trash2 size={16} />
          Remove
        </button>
      </div>
    </article>
  );
}

function VacationForm({
  vacation,
  otherFields,
  onSaved,
  onCancel
}: {
  vacation: Vacation | null;
  otherFields: CustomField[][];
  onSaved: (message: string) => Promise<void>;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(vacation?.name ?? "");
  const [startDate, setStartDate] = useState(vacation?.startDate ?? "");
  const [endDate, setEndDate] = useState(vacation?.endDate ?? "");
  const [budget, setBudget] = useState(vacation?.budgetPaise != null ? amountInputFromPaise(vacation.budgetPaise) : "");
  const [note, setNote] = useState(vacation?.note ?? "");
  const [fields, setFields] = useState<DraftField[]>(() => toDraftFields(vacation?.customFields));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      setError("Enter a trip name.");
      return;
    }
    if (startDate && endDate && startDate > endDate) {
      setError("Trip start date must be on or before the end date.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const budgetPaise = budget.trim() ? parseAmountToPaise(budget) : 0;
      const customFields = fromDraftFields(fields);
      if (vacation) {
        await Api.updateVacation(vacation.id, {
          name: name.trim(),
          startDate: startDate || "",
          endDate: endDate || "",
          budgetPaise,
          note: note.trim(),
          customFields
        });
        await onSaved("Vacation updated.");
      } else {
        await Api.createVacation({
          name: name.trim(),
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          budgetPaise: budgetPaise > 0 ? budgetPaise : undefined,
          note: note.trim() || undefined,
          customFields
        });
        setName("");
        setStartDate("");
        setEndDate("");
        setBudget("");
        setNote("");
        setFields([]);
        await onSaved("Vacation created.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save vacation.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="stack-form loan-form" onSubmit={submit}>
      <label>
        Trip name
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Goa trip, Europe 2026..." required />
      </label>
      <div className="form-pair">
        <label>
          Start date (optional)
          <input type="date" min={EARLIEST_DATE} max={LATEST_DATE} value={startDate} onChange={(event) => setStartDate(event.target.value)} />
        </label>
        <label>
          End date (optional)
          <input type="date" min={EARLIEST_DATE} max={LATEST_DATE} value={endDate} onChange={(event) => setEndDate(event.target.value)} />
        </label>
      </div>
      <label>
        Trip budget (optional)
        <input value={budget} onChange={(event) => setBudget(event.target.value)} placeholder="₹0" inputMode="decimal" />
      </label>
      <label>
        Note (optional)
        <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="e.g. family trip, 5 nights" />
      </label>
      <CustomFieldsEditor kind="vacation" value={fields} onChange={setFields} otherRecords={otherFields} />
      {error && <p className="form-error">{error}</p>}
      <div className="loan-form-actions">
        {onCancel && (
          <button type="button" className="secondary-action" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
        )}
        <button className="primary-action" disabled={saving}>
          <Plus size={18} />
          {saving ? "Saving..." : vacation ? "Save vacation" : "Add vacation"}
        </button>
      </div>
    </form>
  );
}

/* ---------- Goals ----------
 *
 * Something being saved for, with a target and, if the person gives one, a date. What fills it is
 * one of three things: a bank account's balance (a savings account kept for the purpose), an
 * investment's value (a fund put aside for a house), or a figure the person types in and updates.
 * The first two move by themselves as money is recorded, which is the point: a goal nobody has to
 * keep up is one that stays true.
 */
function goalSourceLabel(goal: SavingsGoal) {
  if (goal.source === "account") return `Follows ${goal.accountName ?? "a bank account"}`;
  if (goal.source === "investment") return `Follows ${goal.investmentName ?? "an investment"}`;
  return "The amount you update";
}

function goalPaceLabel(goal: SavingsGoal) {
  if (goal.reached) return "Reached";
  const left = goal.targetPaise - goal.progressPaise;
  if (!goal.targetDate) return `${formatINRWhole(left)} to go`;
  if (goal.overdue) return `${formatINRWhole(left)} to go, and ${formatDateWithYear(goal.targetDate)} has passed`;
  return goal.monthlyNeededPaise
    ? `${formatINRWhole(goal.monthlyNeededPaise)} a month gets you there by ${formatDateWithYear(goal.targetDate)}`
    : `${formatINRWhole(left)} to go by ${formatDateWithYear(goal.targetDate)}`;
}

function GoalsPage({
  accounts,
  investments,
  refreshKey,
  refresh,
  showNotice,
  requestConfirm
}: {
  accounts: Account[];
  investments: Investment[];
  refreshKey: number;
  refresh: () => Promise<void>;
  showNotice: (message: string) => void;
  requestConfirm: (request: ConfirmRequest) => void;
}) {
  const [goals, setGoals] = useState<SavingsGoal[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [editing, setEditing] = useState<SavingsGoal | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    try {
      setGoals(await Api.goals());
      setLoadError("");
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load your goals.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const list = goals ?? [];
  const open = list.filter((goal) => !goal.reached);
  const reached = list.filter((goal) => goal.reached);
  const savedPaise = list.reduce((sum, goal) => sum + Math.min(goal.progressPaise, goal.targetPaise), 0);
  const toGoPaise = open.reduce((sum, goal) => sum + Math.max(goal.targetPaise - goal.progressPaise, 0), 0);
  const monthlyPaise = open.reduce((sum, goal) => sum + (goal.overdue ? 0 : goal.monthlyNeededPaise ?? 0), 0);

  async function saved(message: string) {
    setAdding(false);
    setEditing(null);
    await load();
    /* The milestone for a goal reached comes from the server's nudges, which the shell reads on
       the refresh key. */
    await refresh();
    showNotice(message);
  }

  function remove(goal: SavingsGoal) {
    requestConfirm({
      message: "Remove this goal?",
      detail: `${goal.name} will be removed. No money moves: the account or investment it follows is left as it is.`,
      confirmLabel: "Remove",
      tone: "danger",
      onConfirm: async () => {
        try {
          await Api.deleteGoal(goal.id);
          await saved("Goal removed.");
        } catch (err) {
          showNotice(err instanceof Error ? err.message : "Could not remove the goal.");
        }
      }
    });
  }

  return (
    <div className="page-grid loans-page goals-page">
      <PageHeader
        title="Goals"
        actions={
          <button type="button" className="primary-action" onClick={() => setAdding(true)}>
            <Plus size={17} />
            Add goal
          </button>
        }
      />
      {list.length > 0 && (
        <section className="summary-grid report-summary">
          <SummaryCard label="Saved towards goals" value={formatINRWhole(savedPaise)} countPaise={savedPaise} icon={<PiggyBank />} />
          <SummaryCard label="Still to go" value={formatINRWhole(toGoPaise)} countPaise={toGoPaise} icon={<Target />} />
          {monthlyPaise > 0 && (
            <SummaryCard
              label="A month, to stay on track"
              value={formatINRWhole(monthlyPaise)}
              countPaise={monthlyPaise}
              icon={<CalendarClock />}
            />
          )}
        </section>
      )}

      {loadError && <p className="form-error">{loadError}</p>}

      {goals === null && !loadError ? (
        <div className="budget-grid accounts-grid" aria-busy="true">
          <div className="loan-card goal-card skeleton-card" />
          <div className="loan-card goal-card skeleton-card" />
        </div>
      ) : list.length === 0 && !loadError ? (
        <EmptyState
          text="No goals yet. Name something you are saving for, like an emergency fund or a trip, and link the account it sits in."
          art={investmentsArt}
        />
      ) : (
        <>
          {open.length > 0 && (
            <section className="account-group">
              <h2 className="account-group-title">Saving for</h2>
              <div className="budget-grid accounts-grid">
                {open.map((goal) => (
                  <GoalCard key={goal.id} goal={goal} onEdit={setEditing} onDelete={remove} />
                ))}
              </div>
            </section>
          )}
          {reached.length > 0 && (
            <section className="account-group">
              <h2 className="account-group-title">Reached</h2>
              <div className="budget-grid accounts-grid">
                {reached.map((goal) => (
                  <GoalCard key={goal.id} goal={goal} onEdit={setEditing} onDelete={remove} />
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {adding && (
        <FormDialog title="Add goal" onClose={() => setAdding(false)}>
          <GoalForm goal={null} places={open.length + 1} accounts={accounts} investments={investments} onCancel={() => setAdding(false)} onSaved={saved} />
        </FormDialog>
      )}
      {editing && (
        <FormDialog title="Edit goal" onClose={() => setEditing(null)}>
          <GoalForm
            key={editing.id}
            goal={editing}
            places={open.length}
            accounts={accounts}
            investments={investments}
            onCancel={() => setEditing(null)}
            onSaved={saved}
          />
        </FormDialog>
      )}
    </div>
  );
}

function GoalProgress({ goal }: { goal: SavingsGoal }) {
  return (
    <div
      className={`goal-bar${goal.reached ? " reached" : ""}`}
      role="progressbar"
      aria-label={`${goal.name}: ${goal.percent}% of the target`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={goal.percent}
    >
      <span style={{ width: `${Math.min(goal.percent, 100)}%` }} />
    </div>
  );
}

function GoalCard({
  goal,
  onEdit,
  onDelete
}: {
  goal: SavingsGoal;
  onEdit: (goal: SavingsGoal) => void;
  onDelete: (goal: SavingsGoal) => void;
}) {
  return (
    <article className="loan-card goal-card">
      <div className="loan-card-header">
        <div className="loan-title">
          <span className="loan-icon goal-rank">
            {goal.priority === null ? <PiggyBank size={18} /> : <b aria-label={`Priority ${goal.priority}`}>{goal.priority}</b>}
          </span>
          <div>
            <strong>{goal.name}</strong>
            <span>{goalSourceLabel(goal)}</span>
          </div>
        </div>
        <strong className="goal-percent">{goal.percent}%</strong>
      </div>
      <div className="goal-figures">
        <strong>{formatINRWhole(goal.progressPaise)}</strong>
        <span>of {formatINRWhole(goal.targetPaise)}</span>
      </div>
      <GoalProgress goal={goal} />
      <p className={`goal-pace${goal.overdue ? " overdue" : ""}`}>{goalPaceLabel(goal)}</p>
      <div className="loan-actions">
        <button type="button" className="secondary-action" onClick={() => onEdit(goal)}>
          <Pencil size={16} />
          {goal.source === "manual" && !goal.reached ? "Update" : "Edit"}
        </button>
        <button type="button" className="secondary-action danger-action" onClick={() => onDelete(goal)}>
          <Trash2 size={16} />
          Remove
        </button>
      </div>
    </article>
  );
}

function GoalForm({
  goal,
  places,
  accounts,
  investments,
  onSaved,
  onCancel
}: {
  goal: SavingsGoal | null;
  /** How many places there are to choose from, this goal's own included. */
  places: number;
  accounts: Account[];
  investments: Investment[];
  onSaved: (message: string) => Promise<void>;
  onCancel: () => void;
}) {
  const banks = accounts.filter((account) => account.type === "bank" && !account.isArchived);
  const holdings = investments;
  const [name, setName] = useState(goal?.name ?? "");
  const [target, setTarget] = useState(goal ? amountInputFromPaise(goal.targetPaise) : "");
  const [targetDate, setTargetDate] = useState(goal?.targetDate ?? "");
  const [priority, setPriority] = useState(goal ? goal.priority : places);
  /* "account:<id>", "investment:<id>" or "manual". */
  const [source, setSource] = useState(
    goal?.accountId ? `account:${goal.accountId}` : goal?.investmentId ? `investment:${goal.investmentId}` : "manual"
  );
  const [savedAmount, setSavedAmount] = useState(goal && goal.source === "manual" ? amountInputFromPaise(goal.savedPaise) : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    let targetPaise = 0;
    let savedPaise = 0;
    try {
      targetPaise = strictAmountToPaise(target, "Target");
      savedPaise = source === "manual" ? strictAmountToPaise(savedAmount, "Saved so far") : 0;
    } catch (err) {
      setError((err as Error).message);
      return;
    }
    if (name.trim().length < 2) {
      setError("Give the goal a name.");
      return;
    }
    if (targetPaise <= 0) {
      setError("Enter the amount you are saving towards.");
      return;
    }
    const [kind, id] = source.split(":");
    const links = {
      accountId: kind === "account" ? id : null,
      investmentId: kind === "investment" ? id : null
    };
    setSaving(true);
    try {
      if (goal) {
        await Api.updateGoal(goal.id, {
          name: name.trim(),
          targetPaise,
          targetDate: targetDate || null,
          ...(priority === null ? {} : { priority }),
          ...links,
          ...(kind === "manual" ? { savedPaise } : {})
        });
        await onSaved("Goal saved.");
      } else {
        await Api.createGoal({
          name: name.trim(),
          targetPaise,
          targetDate: targetDate || null,
          ...(priority === null ? {} : { priority }),
          ...links,
          ...(kind === "manual" ? { savedPaise } : {})
        });
        await onSaved("Goal added.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the goal.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="stack-form loan-form" onSubmit={submit}>
      <label>
        What it is for
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Emergency fund, Goa trip, new bike" maxLength={60} required />
      </label>
      <div className="form-pair">
        <label>
          Target
          <input value={target} onChange={(event) => setTarget(event.target.value)} placeholder="₹0" inputMode="decimal" required />
        </label>
        <label>
          By (optional)
          <input type="date" min={todayISO()} max={LATEST_DATE} value={targetDate} onChange={(event) => setTargetDate(event.target.value)} />
        </label>
      </div>
      {/* A goal already reached has no place to choose, and the only goal is first whatever is picked. */}
      {priority !== null && places > 1 && (
        <label>
          Priority
          <select value={priority} onChange={(event) => setPriority(Number(event.target.value))}>
            {Array.from({ length: places }, (_, index) => index + 1).map((place) => (
              <option key={place} value={place}>
                {place === 1 ? "1, matters most" : place}
              </option>
            ))}
          </select>
          <small className="field-hint">The other goals keep their order and move to make room.</small>
        </label>
      )}
      <label>
        What fills it
        <select value={source} onChange={(event) => setSource(event.target.value)}>
          <option value="manual">An amount I update myself</option>
          {banks.length > 0 && (
            <optgroup label="A bank account's balance">
              {banks.map((account) => (
                <option key={account.id} value={`account:${account.id}`}>
                  {account.name}
                </option>
              ))}
            </optgroup>
          )}
          {holdings.length > 0 && (
            <optgroup label="An investment's value">
              {holdings.map((investment) => (
                <option key={investment.id} value={`investment:${investment.id}`}>
                  {investment.name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </label>
      {source === "manual" ? (
        <label>
          Saved so far
          <input value={savedAmount} onChange={(event) => setSavedAmount(event.target.value)} placeholder="₹0" inputMode="decimal" />
        </label>
      ) : (
        <p className="helper-text">
          <Info size={14} />
          {source.startsWith("account")
            ? "The goal shows this account's balance and moves as you record money in and out of it."
            : "The goal shows this investment's current value, so updating its value or a SIP moves it."}
        </p>
      )}
      {error && <p className="form-error">{error}</p>}
      <div className="loan-form-actions">
        <button type="button" className="secondary-action" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        <button className="primary-action" disabled={saving}>
          <Plus size={18} />
          {saving ? "Saving..." : goal ? "Save goal" : "Add goal"}
        </button>
      </div>
    </form>
  );
}

/* ---------- Insurance ----------
 *
 * Laid out as AutoPay is, because it is the same shape of thing: a list of cards, grouped by
 * whether they are still running, each one a commitment that takes money out by itself. What a
 * policy says that a subscription does not is what it covers, whose number it is, and the day
 * cover stops -- and that last one is the figure on the card, because a policy you think is
 * live and is not is the expensive kind of wrong.
 */
function InsurancePage({
  policies,
  accounts,
  reminderDays,
  refresh,
  showNotice,
  requestConfirm
}: {
  policies: InsurancePolicy[];
  accounts: Account[];
  /** How many days before cover ends a policy starts saying so. */
  reminderDays: number;
  refresh: () => Promise<void>;
  showNotice: (message: string) => void;
  requestConfirm: (request: ConfirmRequest) => void;
}) {
  const [editing, setEditing] = useState<InsurancePolicy | null>(null);
  const [adding, setAdding] = useState(false);
  const debitAccounts = accounts.filter(
    (account) => !account.isArchived && (account.type === "bank" || account.type === "credit_card")
  );

  const inForce = policies.filter((policy) => policy.status === "active");
  /* Spread over the months each cadence covers, so a yearly policy does not read as its whole
     premium every month. The same arithmetic the AutoPay tile does, for the same reason. */
  const monthlyTotal = inForce.reduce((sum, policy) => {
    const months = cadenceMonths(policy.cadence);
    return sum + (months > 0 ? Math.round(policy.premiumPaise / months) : 0);
  }, 0);

  const groups = [
    { key: "in-force", title: "In force", policies: inForce },
    { key: "expired", title: "Expired", policies: policies.filter((policy) => policy.status !== "active") }
  ].filter((group) => group.policies.length > 0);

  function remove(policy: InsurancePolicy) {
    requestConfirm({
      message: `Delete ${policy.name}?`,
      detail:
        "The policy goes and stops being counted. Every premium it has already paid stays on your transactions, and your balances do not change.",
      confirmLabel: "Delete",
      tone: "danger",
      onConfirm: async () => {
        try {
          await Api.deleteInsurancePolicy(policy.id);
          if (editing?.id === policy.id) setEditing(null);
          await refresh();
          showNotice("Policy deleted. Its premiums are still on your transactions.");
        } catch (err) {
          showNotice(err instanceof Error ? err.message : "Could not delete policy.");
        }
      }
    });
  }

  return (
    <div className="page-grid loans-page">
      <PageHeader
        title="Insurance"
        actions={
          <button type="button" className="primary-action" onClick={() => setAdding(true)}>
            <Plus size={17} />
            Add policy
          </button>
        }
      />
      <section className="summary-grid mini loan-summary-grid">
        <SummaryCard label="Policies in force" value={String(inForce.length)} icon={<ShieldCheck />} />
        <SummaryCard
          label="Monthly total"
          value={formatINRWhole(monthlyTotal)}
          countPaise={monthlyTotal}
          icon={<ArrowDownUp />}
        />
      </section>

      {groups.map((group) => (
        <section className="account-group" key={group.key}>
          <h2 className="account-group-title">{group.title}</h2>
          <div className="budget-grid accounts-grid">
            {group.policies.map((policy) => (
              <InsuranceCard key={policy.id} policy={policy} reminderDays={reminderDays} onEdit={setEditing} onDelete={remove} />
            ))}
          </div>
        </section>
      ))}

      {groups.length === 0 && (
        <EmptyState text="No policies yet. Add one to keep its dates and premiums in view." art={insuranceArt} />
      )}

      {adding && (
        <FormDialog title="Add policy" onClose={() => setAdding(false)}>
          <InsuranceForm
            policy={null}
            debitAccounts={debitAccounts}
            otherFields={policies.map((record) => record.customFields)}
            onCancel={() => setAdding(false)}
            onSaved={async (message) => {
              setAdding(false);
              await refresh();
              showNotice(message);
            }}
          />
        </FormDialog>
      )}

      {editing && (
        <FormDialog title={`Edit ${editing.name}`} onClose={() => setEditing(null)}>
          <InsuranceForm
            policy={editing}
            debitAccounts={debitAccounts}
            otherFields={policies.filter((record) => record.id !== editing.id).map((record) => record.customFields)}
            onCancel={() => setEditing(null)}
            onSaved={async (message) => {
              setEditing(null);
              await refresh();
              showNotice(message);
            }}
          />
        </FormDialog>
      )}
    </div>
  );
}

function InsuranceCard({
  policy,
  reminderDays,
  onEdit,
  onDelete
}: {
  policy: InsurancePolicy;
  reminderDays: number;
  onEdit: (policy: InsurancePolicy) => void;
  onDelete: (policy: InsurancePolicy) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const expired = policy.status !== "active";
  const expiry = policyExpiry(policy.endDate, todayISO(), reminderDays);
  return (
    /*
     * The same bones as a subscription card, class for class.
     *
     * The first draft invented its own -- loan-card-head, loan-card-title, loan-card-sub -- and
     * none of them exist in the stylesheet, so the card laid itself out as unstyled blocks and
     * pushed the page 90px wider than the phone. Reusing the real structure is not only less
     * code; it is the only way this page stays in step with that one when either is changed.
     */
    <article className="loan-card">
      <div className="loan-card-header">
        <div className="loan-title">
          <span className="loan-icon brand-slot">
            {/* The insurer, read from the policy's name: "Star Health family floater" is Star Health. */}
            <BrandMark brand={guessBrand(policy.name)} size={32} fallback={<CategoryLogo {...insuranceKindLogo(policy.kind)} size={32} />} />
          </span>
          <div>
            <strong>{policy.name}</strong>
            <span>{insuranceKindLabel(policy.kind)} · {formatINR(policy.premiumPaise)} {cadenceLabel(policy.cadence).toLowerCase()}</span>
          </div>
        </div>
        <div className="loan-header-actions">
          {policy.accountName && <span className="loan-bank">{policy.accountName}</span>}
          <span className={`subscription-status ${expired ? "expired" : "active"}`}>
            {expired ? "Expired" : "In force"}
          </span>
          <button
            type="button"
            className={`icon-button disclosure-toggle ${expanded ? "expanded" : ""}`}
            aria-label={expanded ? `Collapse ${policy.name}` : `Expand ${policy.name}`}
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
          >
            <ChevronDown size={18} />
          </button>
        </div>
      </div>

      {/*
        * The reminder, on the card and not only in the bell.
        *
        * It replaces nothing: the date below stays, because "expires in 12 days" and "28 Nov
        * 2027" answer different questions and a card that gives only the countdown leaves you
        * working out the date to put in a calendar. `role="status"` rather than `alert`, since
        * it is there when the page opens rather than arriving while you read.
        */}
      {expiry.state !== "fine" && (
        <p className={`policy-expiry-note ${expiry.state === "lapsed" ? "is-lapsed" : "is-soon"}`} role="status">
          <CircleAlert size={15} />
          {expiry.state === "lapsed"
            ? `${policyExpiryLabel(expiry)} — renew it, or change the end date if you already have`
            : `${policyExpiryLabel(expiry)} — time to renew`}
        </p>
      )}

      {/* Cover ending is the figure on the front of the card. Everything else about a policy
          can wait for the fold; the day it stops cannot. */}
      <div className="loan-card-quick">
        <span>Cover ends</span>
        <strong>{formatDateWithYear(policy.endDate)}</strong>
        <small>{policy.paymentCount} premium{policy.paymentCount === 1 ? "" : "s"} paid</small>
      </div>

      {expanded && <>
      <div className="subscription-meta">
        <div>
          <span>Policy number</span>
          <strong>{policy.policyNumber}</strong>
        </div>
        <div>
          <span>Started</span>
          <strong>{formatDateWithYear(policy.startDate)}</strong>
        </div>
        <div>
          <span>Comes out</span>
          <strong>{cadenceLabel(policy.cadence)}</strong>
        </div>
        <div>
          <span>Premiums paid</span>
          <strong>{policy.paymentCount}</strong>
        </div>
      </div>

      <CustomFieldsView fields={policy.customFields} formatDate={formatDateWithYear} />

      <div className="loan-actions">
        <button type="button" className="secondary-action" onClick={() => onEdit(policy)}>
          <Pencil size={16} />
          Edit
        </button>
        <button type="button" className="secondary-action danger" onClick={() => onDelete(policy)}>
          <Trash2 size={16} />
          Delete
        </button>
      </div>
      </>}
    </article>
  );
}

function InsuranceForm({
  policy,
  debitAccounts,
  otherFields,
  onSaved,
  onCancel
}: {
  policy: InsurancePolicy | null;
  debitAccounts: Account[];
  otherFields: CustomField[][];
  onSaved: (message: string) => Promise<void>;
  onCancel?: () => void;
}) {
  const [kind, setKind] = useState(policy?.kind ?? "health");
  const [name, setName] = useState(policy?.name ?? "");
  const [policyNumber, setPolicyNumber] = useState(policy?.policyNumber ?? "");
  const [startDate, setStartDate] = useState(policy?.startDate ?? todayISO());
  const [endDate, setEndDate] = useState(policy?.endDate ?? addYearsToISO(todayISO(), 1));
  /* Yearly by default: most policies in this country are, and a default that is usually right
     is worth more than a neutral one nobody can leave alone. */
  const [cadence, setCadence] = useState(policy?.cadence ?? "yearly");
  const [premium, setPremium] = useState(policy ? amountInputFromPaise(policy.premiumPaise) : "");
  const [accountId, setAccountId] = useState(policy?.accountId ?? "");
  const [fields, setFields] = useState<DraftField[]>(() => toDraftFields(policy?.customFields));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payload = {
        kind,
        name,
        policyNumber,
        startDate,
        endDate,
        cadence,
        premiumPaise: parseAmountToPaise(premium),
        customFields: fromDraftFields(fields)
      };
      if (policy) {
        await Api.updateInsurancePolicy(policy.id, { ...payload, accountId: accountId || null });
        await onSaved("Policy updated.");
      } else {
        await Api.createInsurancePolicy({ ...payload, ...(accountId ? { accountId } : {}) });
        setName("");
        setPolicyNumber("");
        setPremium("");
        setStartDate(todayISO());
        setEndDate(addYearsToISO(todayISO(), 1));
        setFields([]);
        await onSaved("Policy added.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save policy.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="stack-form loan-form" onSubmit={submit}>
      <label>
        Cover
        <select value={kind} onChange={(event) => setKind(event.target.value)} required>
          {INSURANCE_KINDS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Name
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder="HDFC Ergo Optima" required />
      </label>
      <label>
        Policy number
        <input value={policyNumber} onChange={(event) => setPolicyNumber(event.target.value)} placeholder="As printed on the policy" required />
      </label>
      <label>
        Premium
        <input value={premium} onChange={(event) => setPremium(event.target.value)} placeholder="₹0" inputMode="decimal" required />
      </label>
      <label>
        Comes out
        <select value={cadence} onChange={(event) => setCadence(event.target.value)} required>
          {PAYMENT_CADENCES.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Start date
        <input type="date" min={EARLIEST_DATE} max={LATEST_DATE} value={startDate} onChange={(event) => setStartDate(event.target.value)} required />
      </label>
      <label>
        Cover ends
        <input type="date" min={EARLIEST_DATE} max={LATEST_DATE} value={endDate} onChange={(event) => setEndDate(event.target.value)} required />
      </label>
      <label>
        Paid from
        <select value={accountId} onChange={(event) => setAccountId(event.target.value)}>
          <option value="">Just remind me</option>
          {debitAccounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name} · {accountTypeLabel(account.type)}
            </option>
          ))}
        </select>
      </label>
      <CustomFieldsEditor kind="policy" value={fields} onChange={setFields} otherRecords={otherFields} />
      {error && <p className="form-error">{error}</p>}
      <div className="entry-form-actions">
        <button type="submit" className="primary-action" disabled={saving}>
          {saving ? "Saving..." : policy ? "Save policy" : "Add policy"}
        </button>
        {onCancel && (
          <button type="button" className="secondary-action" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

function SubscriptionsPage({
  subscriptions,
  accounts,
  repeating,
  onDismissRepeating,
  refresh,
  showNotice,
  requestConfirm
}: {
  subscriptions: AutopaySubscription[];
  accounts: Account[];
  /** Payments that went out every month and could be tracked as an AutoPay. */
  repeating: RepeatingPayment[];
  onDismissRepeating: (key: string) => void;
  refresh: () => Promise<void>;
  showNotice: (message: string) => void;
  requestConfirm: (request: ConfirmRequest) => void;
}) {
  const [editing, setEditing] = useState<AutopaySubscription | null>(null);
  const [adding, setAdding] = useState(false);
  /* The repeating payment the add form was opened from, so it starts filled in. */
  const [tracking, setTracking] = useState<RepeatingPayment | null>(null);
  /* A subscription charged to a card is the ordinary case, not an exception, and this list
     showing banks alone is how the owner came to open the form and find their cards missing. */
  const debitAccounts = accounts.filter(
    (account) => !account.isArchived && (account.type === "bank" || account.type === "credit_card")
  );
  const [pausing, setPausing] = useState<AutopaySubscription | null>(null);
  const active = subscriptions.filter((subscription) => !subscription.isArchived);
  /* A paused one costs nothing this month, so it is in neither tile. */
  const isPaused = (subscription: AutopaySubscription) =>
    subscription.status === "active" && pausedOn(todayISO(), subscription);
  const running = active.filter((subscription) => subscription.status === "active" && !isPaused(subscription));
  /*
   * What it costs a month, which is no longer the same as adding the amounts up.
   *
   * Before cadences existed every subscription came out monthly and the sum of the amounts was
   * the monthly figure. A yearly subscription of twelve thousand added to that sum would read
   * as twelve thousand a month. Each amount is therefore spread over the months its cadence
   * covers, which is what the tile has always claimed to show.
   */
  const monthlyTotal = running.reduce((sum, subscription) => {
    const months = cadenceMonths(subscription.cadence);
    return sum + (months > 0 ? Math.round(subscription.amountPaise / months) : 0);
  }, 0);

  /* Running, paused and finished, the way the accounts page groups banks and cards: a heading only
     where something sits under it. "Expired" is the subscription's own word for a term that has
     run its course -- it is not archived, and it is not gone. */
  const subscriptionGroups = [
    {
      key: "running",
      title: "Running",
      subscriptions: running
    },
    {
      key: "paused",
      title: "Paused",
      subscriptions: active.filter(isPaused)
    },
    {
      key: "finished",
      title: "Finished",
      subscriptions: active.filter((subscription) => subscription.status !== "active")
    }
  ].filter((group) => group.subscriptions.length > 0);

  async function resume(subscription: AutopaySubscription) {
    try {
      await Api.updateSubscription(subscription.id, { pause: null });
      await refresh();
      showNotice(`${subscription.name} resumed.`);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Could not resume the subscription.");
    }
  }

  function remove(subscription: AutopaySubscription) {
    requestConfirm({
      message: `Delete ${subscription.name}?`,
      /* The thing worth saying plainly, because it is the thing that makes deleting safe: the
         payments it already made are money that actually moved, and they stay. */
      detail:
        "The subscription goes and stops being counted. Every payment it has already made stays on your transactions, and your balances do not change.",
      confirmLabel: "Delete",
      tone: "danger",
      onConfirm: async () => {
        try {
          await Api.deleteSubscription(subscription.id);
          if (editing?.id === subscription.id) setEditing(null);
          await refresh();
          showNotice("Subscription deleted. Its payments are still on your transactions.");
        } catch (err) {
          showNotice(err instanceof Error ? err.message : "Could not delete subscription.");
        }
      }
    });
  }

  return (
    <div className="page-grid loans-page">
      <PageHeader
        title="AutoPay"
        actions={
          <button type="button" className="primary-action" onClick={() => setAdding(true)}>
            <Plus size={17} />
            Add subscription
          </button>
        }
      />
      <section className="summary-grid mini loan-summary-grid">
        <SummaryCard label="Active subscriptions" value={String(running.length)} icon={<CalendarClock />} />
        <SummaryCard label="Monthly total" value={formatINRWhole(monthlyTotal)} countPaise={monthlyTotal} icon={<ArrowDownUp />} />
      </section>

      {repeating.length > 0 && (
        <section className="account-group repeating-offers" aria-label="Payments that look like AutoPay">
          <h2 className="account-group-title">Looks like AutoPay</h2>
          <ul className="repeating-list">
            {repeating.map((payment) => (
              <li key={payment.key} className="repeating-row">
                <div className="repeating-text">
                  <strong>{payment.merchant}</strong>
                  <span>
                    {formatINRWhole(payment.amountPaise)} around the {ordinalDay(payment.dayOfMonth)}, {payment.months} months running
                    {payment.accountName ? `, from ${payment.accountName}` : ""}. Tracked, it is recorded for you each month
                    from {formatDateWithYear(payment.nextDate)}.
                  </span>
                </div>
                <div className="repeating-actions">
                  <button type="button" className="secondary-action" onClick={() => onDismissRepeating(payment.key)}>
                    Not a subscription
                  </button>
                  <button type="button" className="primary-action" onClick={() => setTracking(payment)}>
                    Track as AutoPay
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Which day each debit leaves the bank: taken, still to come, or missed. */}
      {subscriptions.some((subscription) => !subscription.isArchived) && <AutopayCalendar subscriptions={subscriptions} />}

      {/*
        * Laid out like the Accounts page, which is what the owner asked for: the cards are the
        * page rather than the contents of a panel on it, grouped by whether they are still
        * running, three across. There is no archived group any more -- archive became delete,
        * so a subscription is either here or gone.
        */}
      {subscriptionGroups.map((group) => (
        <section className="account-group" key={group.key}>
          <h2 className="account-group-title">{group.title}</h2>
          <div className="budget-grid accounts-grid">
            {group.subscriptions.map((subscription) => (
              <SubscriptionCard
                key={subscription.id}
                subscription={subscription}
                onEdit={setEditing}
                onPause={setPausing}
                onResume={resume}
                onDelete={remove}
              />
            ))}
          </div>
        </section>
      ))}

      {subscriptionGroups.length === 0 && (
        <EmptyState text="No subscriptions yet. Add one to start tracking." art={autopayArt} />
      )}

      {pausing && (
        <FormDialog title={`Pause ${pausing.name}`} onClose={() => setPausing(null)}>
          <PauseForm
            stopAt="your UPI app or bank"
            onCancel={() => setPausing(null)}
            onPause={async (until) => {
              await Api.updateSubscription(pausing.id, { pause: { until } });
              setPausing(null);
              await refresh();
              showNotice(`${pausing.name} paused.`);
            }}
          />
        </FormDialog>
      )}

      {tracking && (
        <FormDialog title="Track as AutoPay" onClose={() => setTracking(null)}>
          <SubscriptionForm
            subscription={null}
            prefill={{
              name: tracking.merchant,
              amountPaise: tracking.amountPaise,
              startDate: tracking.nextDate,
              accountId: tracking.accountId
            }}
            debitAccounts={debitAccounts}
            onCancel={() => setTracking(null)}
            onSaved={async (message) => {
              setTracking(null);
              await refresh();
              showNotice(message);
            }}
          />
        </FormDialog>
      )}

      {adding && (
        <FormDialog title="Add subscription" onClose={() => setAdding(false)}>
        <SubscriptionForm
          subscription={null}
          debitAccounts={debitAccounts}
          onCancel={() => setAdding(false)}
          onSaved={async (message) => {
            setAdding(false);
            await refresh();
            showNotice(message);
          }}
        />
      </FormDialog>
      )}

      {editing && (
        <FormDialog title="Edit subscription" onClose={() => setEditing(null)}>
          <SubscriptionForm
            key={editing.id}
            subscription={editing}
            debitAccounts={debitAccounts}
            onCancel={() => setEditing(null)}
            onSaved={async (message) => {
              setEditing(null);
              await refresh();
              showNotice(message);
            }}
          />
        </FormDialog>
      )}
    </div>
  );
}

/** When a paused AutoPay or SIP starts again. */
function pausedUntilLabel(until: string | null) {
  return until ? `Paused until ${formatDateWithYear(until)}` : "Paused until you resume it";
}

/** Pauses an AutoPay or a fund's SIP from today, until a day or until it is resumed. */
function PauseForm({
  stopAt,
  onPause,
  onCancel
}: {
  /** Where the real payment is paused, since this only stops it being recorded. */
  stopAt: string;
  onPause: (until: string | null) => Promise<void>;
  onCancel: () => void;
}) {
  const [until, setUntil] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onPause(until || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not pause it.");
      setSaving(false);
    }
  }

  return (
    <form className="stack-form loan-form" onSubmit={submit}>
      <label>
        Start again on (optional)
        <input type="date" min={addDays(todayISO(), 1)} max={LATEST_DATE} value={until} onChange={(event) => setUntil(event.target.value)} />
      </label>
      <p className="helper-text">
        Payments due from today are skipped while it is paused, and not made up later. One that was already due is still
        recorded once the bank can cover it. Leave the date empty to wait until you resume it. To stop the money itself,
        pause it in {stopAt} too.
      </p>
      {error && <p className="form-error">{error}</p>}
      <div className="loan-form-actions">
        <button type="button" className="secondary-action" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        <button className="primary-action" disabled={saving}>
          <Pause size={18} />
          {saving ? "Pausing..." : "Pause"}
        </button>
      </div>
    </form>
  );
}

function SubscriptionCard({
  subscription,
  onEdit,
  onPause,
  onResume,
  onDelete
}: {
  subscription: AutopaySubscription;
  onEdit: (subscription: AutopaySubscription) => void;
  onPause: (subscription: AutopaySubscription) => void;
  onResume: (subscription: AutopaySubscription) => void;
  /* Archive and Restore were a pair; the owner asked for delete instead, and there is nothing
     to restore from. The payments a deleted subscription made stay on the transactions. */
  onDelete?: (subscription: AutopaySubscription) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const expired = subscription.status === "expired";
  const paused = !expired && pausedOn(todayISO(), subscription);
  return (
    <article className="loan-card">
      <div className="loan-card-header">
        <div className="loan-title">
          <span className="loan-icon brand-slot">
            <BrandMark
              brand={resolveBrand(subscription.logo, subscription.name)}
              size={32}
              fallback={<CategoryLogo icon="calendar-clock" color="#4f46e5" size={32} />}
            />
          </span>
          <div>
            <strong>{subscription.name}</strong>
            <span>{formatINR(subscription.amountPaise)} {cadenceLabel(subscription.cadence).toLowerCase()}</span>
          </div>
        </div>
        <div className="loan-header-actions">
          {/* The bank the payment is taken from, in the same chip the EMI tracker uses: two
              subscriptions of the same amount are told apart by where the money leaves from.
              One with no bank set only reminds, and wears no chip. */}
          {subscription.accountName && <span className="loan-bank">{subscription.accountName}</span>}
          <span className={`subscription-status ${expired ? "expired" : "active"}`}>
            {expired ? "Expired" : paused ? "Paused" : "Active"}
          </span>
          <button
            type="button"
            className={`icon-button disclosure-toggle ${expanded ? "expanded" : ""}`}
            aria-label={expanded ? `Collapse ${subscription.name}` : `Expand ${subscription.name}`}
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
          >
            <ChevronDown size={18} />
          </button>
        </div>
      </div>

      <div className="loan-card-quick">
        <span>Payments made</span>
        <strong>{subscription.paymentCount}</strong>
        <small>
          {paused
            ? pausedUntilLabel(subscription.pausedUntil)
            : `${cadenceLabel(subscription.cadence)} until ${formatDateWithYear(subscription.endDate)}`}
        </small>
      </div>

      {expanded && <>
      <div className="subscription-meta">
        <div>
          <span>Started</span>
          <strong>{formatDateWithYear(subscription.startDate)}</strong>
        </div>
        <div>
          <span>Ends</span>
          <strong>{formatDateWithYear(subscription.endDate)}</strong>
        </div>
        <div>
          {/* The cadence, where the month count used to be. The count answered "how long"
              twice -- the end date already says it -- and never answered "how often", which
              is the thing you cannot work out from the other three figures. */}
          <span>Comes out</span>
          <strong>{cadenceLabel(subscription.cadence)}</strong>
        </div>
        <div>
          <span>Payments made</span>
          <strong>{subscription.paymentCount}</strong>
        </div>
      </div>

      <div className="loan-actions">
        <button type="button" className="secondary-action" onClick={() => onEdit(subscription)}>
          <Pencil size={16} />
          Edit
        </button>
        {!expired && (
          <button type="button" className="secondary-action" onClick={() => (paused ? onResume : onPause)(subscription)}>
            {paused ? <Play size={16} /> : <Pause size={16} />}
            {paused ? "Resume" : "Pause"}
          </button>
        )}
        {onDelete && (
          <button type="button" className="secondary-action danger-action" onClick={() => onDelete(subscription)}>
            <Trash2 size={16} />
            Delete
          </button>
        )}
      </div>

      <PaymentHistoryGrid source="autopay" id={subscription.id} />
      </>}
    </article>
  );
}

function SubscriptionForm({
  subscription,
  prefill,
  debitAccounts,
  onSaved,
  onCancel
}: {
  subscription: AutopaySubscription | null;
  /** A new one's starting values, when it comes from a payment seen repeating. */
  prefill?: { name: string; amountPaise: number; startDate: string; accountId: string | null };
  /** Every account an AutoPay can come out of: a bank or a card. */
  debitAccounts: Account[];
  onSaved: (message: string) => Promise<void>;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(subscription?.name ?? prefill?.name ?? "");
  const [amount, setAmount] = useState(
    subscription ? amountInputFromPaise(subscription.amountPaise) : prefill ? amountInputFromPaise(prefill.amountPaise) : ""
  );
  const [startDate, setStartDate] = useState(subscription?.startDate ?? prefill?.startDate ?? todayISO());
  const [endDate, setEndDate] = useState(subscription?.endDate ?? addYearsToISO(prefill?.startDate ?? todayISO(), 1));
  const [cadence, setCadence] = useState(subscription?.cadence ?? "monthly");
  const [accountId, setAccountId] = useState(subscription?.accountId ?? prefill?.accountId ?? "");
  const [logo, setLogo] = useState<string | null>(subscription?.logo ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");

    try {
      const payload = {
        name,
        amountPaise: parseAmountToPaise(amount),
        startDate,
        endDate,
        cadence,
        logo
      };

      if (subscription) {
        // Empty means "no bank", which detaches it and stops it paying itself. A new
        // subscription has nothing to detach, so the key is left out below.
        await Api.updateSubscription(subscription.id, { ...payload, accountId: accountId || null });
        await onSaved("Subscription updated.");
      } else {
        await Api.createSubscription({ ...payload, ...(accountId ? { accountId } : {}) });
        setName("");
        setAmount("");
        setStartDate(todayISO());
        setEndDate(addYearsToISO(todayISO(), 1));
        setCadence("monthly");
        setLogo(null);
        await onSaved("Subscription added.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save subscription.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="stack-form loan-form" onSubmit={submit}>
      <label>
        Name
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Netflix, Spotify..." required />
      </label>
      <BrandPicker value={logo} name={name} kinds={["service", "bills", "insurance"]} onChange={setLogo} />
      <label>
        Amount
        <input value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="₹0" inputMode="decimal" required />
      </label>
      <label>
        Start date
        <input type="date" min={EARLIEST_DATE} max={LATEST_DATE} value={startDate} onChange={(event) => setStartDate(event.target.value)} required />
      </label>
      <label>
        {/* The day it stops, not a count of months. With a quarterly or yearly cadence a count
            no longer tells you when, and a date does not have to be read twice. */}
        End date
        <input type="date" min={EARLIEST_DATE} max={LATEST_DATE} value={endDate} onChange={(event) => setEndDate(event.target.value)} required />
      </label>
      <label>
        Comes out
        <select value={cadence} onChange={(event) => setCadence(event.target.value)} required>
          {PAYMENT_CADENCES.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Paid from
        <select value={accountId} onChange={(event) => setAccountId(event.target.value)}>
          <option value="">Just remind me</option>
          {debitAccounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name} · {accountTypeLabel(account.type)}
            </option>
          ))}
        </select>
      </label>
      {/* Named rather than implied: this is the one thing in the app that spends money without
          being asked each time, so it says plainly what it will and will not do. */}
      <p className="field-hint investment-form-hint">
        {accountId
          ? "Each payment is taken from that account on its day, from today onwards, but only when there is room for it -- the balance on a bank, what is left of the limit on a card. A month it cannot cover stays listed in Upcoming payments until it can."
          : "Left as a reminder, this is listed in Upcoming payments and you record each payment yourself."}
      </p>
      {error && <p className="form-error">{error}</p>}
      <div className="loan-form-actions">
        {onCancel && (
          <button type="button" className="secondary-action" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
        )}
        <button className="primary-action" disabled={saving}>
          <Plus size={18} />
          {saving ? "Saving..." : subscription ? "Save subscription" : "Add subscription"}
        </button>
      </div>
    </form>
  );
}

function CategoriesPage({
  categoryTypes,
  refresh,
  showNotice,
  requestConfirm
}: {
  categoryTypes: CategoryType[];
  refresh: () => Promise<void>;
  showNotice: (message: string) => void;
  requestConfirm: (request: ConfirmRequest) => void;
}) {
  const [mode, setMode] = useState<"subtype" | "type">("subtype");
  const [name, setName] = useState("");
  const [typeId, setTypeId] = useState(categoryTypes.find((type) => type.behavior !== "card_payment")?.id ?? "");
  const [behavior, setBehavior] = useState<TaxonomyBehavior>("expense");
  /* Null until somebody picks: until then the logo follows the name as it is typed. */
  const [picked, setPicked] = useState<{ icon: string; color: string } | null>(null);
  const [editing, setEditing] = useState<LogoEdit | null>(null);
  const [openTypeIds, setOpenTypeIds] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const parentTypes = useMemo(
    () => categoryTypes.filter((type) => type.behavior !== "card_payment"),
    [categoryTypes]
  );

  const logo = picked ?? startingLogo(name, mode === "subtype" ? parentTypes.find((type) => type.id === typeId) : undefined);

  useEffect(() => {
    if (typeId && parentTypes.some((type) => type.id === typeId)) return;
    setTypeId(parentTypes[0]?.id ?? "");
  }, [parentTypes, typeId]);

  useEffect(() => {
    setOpenTypeIds((current) => {
      const available = new Set(categoryTypes.map((type) => type.id));
      const retained = current.filter((id) => available.has(id));
      return retained.length === current.length ? current : retained;
    });
  }, [categoryTypes]);

  function toggleTypeOpen(id: string) {
    setOpenTypeIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      if (mode === "type") {
        await Api.createCategoryType({ name, behavior, ...logo });
      } else {
        await Api.createSubcategory({ typeId, name, ...logo });
      }
      setName("");
      setPicked(null);
      setAdding(false);
      await refresh();
      showNotice(mode === "type" ? "Type created." : "SubType created.");
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Could not create item.");
    }
  }

  async function removeType(categoryType: CategoryType) {
    requestConfirm({
      message: "Are you sure you want to delete this?",
      detail: `${categoryType.name} and its SubTypes will be removed. Existing transactions will move to uncategorized.`,
      confirmLabel: "Delete",
      tone: "danger",
      onConfirm: async () => {
        try {
          await Api.deleteCategoryType(categoryType.id);
          await refresh();
          showNotice("Type deleted. Existing usage moved to uncategorized.");
        } catch (err) {
          showNotice(err instanceof Error ? err.message : "Could not delete Type.");
        }
      }
    });
  }

  async function removeSubcategory(subcategory: Subcategory) {
    requestConfirm({
      message: "Are you sure you want to delete this?",
      detail: `${subcategory.name} will be removed. Existing transactions will move to uncategorized.`,
      confirmLabel: "Delete",
      tone: "danger",
      onConfirm: async () => {
        try {
          await Api.deleteSubcategory(subcategory.id);
          await refresh();
          showNotice("SubType deleted. Existing usage moved to uncategorized.");
        } catch (err) {
          showNotice(err instanceof Error ? err.message : "Could not delete SubType.");
        }
      }
    });
  }

  return (
    <div className="page-grid">
      <PageHeader
        title="Categories"
        actions={
          <button type="button" className="primary-action" onClick={() => setAdding(true)}>
            <Plus size={17} />
            Create Type or SubType
          </button>
        }
      />
      <Panel title="Type library">
        <div className="taxonomy-tree">
          {categoryTypes.map((categoryType) => {
            const isOpen = openTypeIds.includes(categoryType.id);
            return (
            <div className={`taxonomy-group ${isOpen ? "open" : ""}`} key={categoryType.id}>
              <div className="taxonomy-type-row">
                <button
                  className="taxonomy-toggle"
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => toggleTypeOpen(categoryType.id)}
                >
                  <ChevronDown size={16} />
                  <CategoryBadge category={typeToCategory(categoryType)} size={40} />
                </button>
                <span className="category-flags">
                  {categoryType.isLocked ? "Locked" : categoryType.isSystem ? "Default" : "Custom"}
                </span>
                <button
                  className="icon-button"
                  onClick={() => setEditing({ kind: "type", item: categoryType })}
                  aria-label={`Change the logo of ${categoryType.name}`}
                  title="Change logo"
                >
                  <Pencil size={16} />
                </button>
                <button
                  className="icon-button danger"
                  onClick={() => removeType(categoryType)}
                  disabled={categoryType.isLocked}
                  aria-label={`Delete ${categoryType.name}`}
                  title={categoryType.isLocked ? "This Type is locked" : "Delete Type"}
                >
                  <Trash2 size={16} />
                </button>
              </div>
              {isOpen && categoryType.behavior === "card_payment" ? (
                <p className="helper-text dynamic-subtype-note">SubTypes come from active credit-card accounts.</p>
              ) : isOpen ? (
                <div className="taxonomy-subtypes">
                  {categoryType.subcategories.map((subcategory) => (
                    <div className="taxonomy-subtype-row" key={subcategory.id}>
                      <CategoryBadge category={subcategoryToCategory(subcategory)} size={36} />
                      <button
                        className="icon-button"
                        onClick={() => setEditing({ kind: "subtype", item: subcategory })}
                        aria-label={`Change the logo of ${subcategory.name}`}
                        title="Change logo"
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        className="icon-button danger"
                        onClick={() => removeSubcategory(subcategory)}
                        disabled={subcategory.isLocked}
                        aria-label={`Delete ${subcategory.name}`}
                        title={subcategory.isLocked ? "This SubType is locked" : "Delete SubType"}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          );
          })}
        </div>
      </Panel>

      {adding && (
        <FormDialog title="Create Type or SubType" onClose={() => setAdding(false)}>
        <form className="stack-form" onSubmit={submit}>
          <div className="segmented-control">
            <button type="button" className={mode === "subtype" ? "active" : ""} onClick={() => setMode("subtype")}>
              Add SubType
            </button>
            <button type="button" className={mode === "type" ? "active" : ""} onClick={() => setMode("type")}>
              Add Type
            </button>
          </div>
          {mode === "subtype" ? (
            <label>
              Parent Type
              <select value={typeId} onChange={(event) => setTypeId(event.target.value)} required>
                {parentTypes.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label>
              Money behavior
              <select value={behavior} onChange={(event) => setBehavior(event.target.value as TaxonomyBehavior)}>
                <option value="expense">Expense</option>
                <option value="income">Income</option>
                <option value="loan">Loan</option>
                <option value="investment">Investment</option>
                <option value="transfer">Transfer</option>
                <option value="refund">Refund</option>
              </select>
            </label>
          )}
          <label>
            Name
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={mode === "type" ? "Education, Business..." : "Fuel, Pharmacy, Rent..."}
              required
            />
          </label>
          <LogoPicker {...logo} onChange={setPicked} />
          <div className="dialog-form-actions">
            <button type="button" className="secondary-action" onClick={() => setAdding(false)}>
              Cancel
            </button>
            <button className="primary-action">
              <Plus size={18} />
              {mode === "type" ? "Add Type" : "Add SubType"}
            </button>
          </div>
        </form>
      </FormDialog>
      )}

      {editing && (
        <LogoDialog
          edit={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await refresh();
            showNotice("Logo changed.");
          }}
        />
      )}
    </div>
  );
}

type LogoEdit = { kind: "type"; item: CategoryType } | { kind: "subtype"; item: Subcategory };

function LogoDialog({ edit, onClose, onSaved }: { edit: LogoEdit; onClose: () => void; onSaved: () => Promise<void> }) {
  const [logo, setLogo] = useState({ icon: edit.item.icon, color: edit.item.color });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await (edit.kind === "type"
        ? Api.updateCategoryTypeLogo(edit.item.id, logo)
        : Api.updateSubcategoryLogo(edit.item.id, logo));
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not change the logo.");
      setSaving(false);
    }
  }

  return (
    <FormDialog title="Change logo" onClose={onClose}>
      <form className="stack-form" onSubmit={submit}>
        <CategoryBadge category={{ ...(edit.kind === "type" ? typeToCategory(edit.item) : subcategoryToCategory(edit.item)), ...logo }} size={56} />
        <LogoPicker {...logo} onChange={setLogo} />
        {error && <p className="form-error">{error}</p>}
        <div className="dialog-form-actions">
          <button type="button" className="secondary-action" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button className="primary-action" disabled={saving}>
            {saving ? "Saving..." : "Save logo"}
          </button>
        </div>
      </form>
    </FormDialog>
  );
}

function AccountForm({
  onCreated,
  onCancel,
  otherFields = []
}: {
  onCreated: () => Promise<void>;
  onCancel?: () => void;
  /** The fields on the person's other accounts, offered as suggestions. */
  otherFields?: CustomField[][];
}) {
  const [type, setType] = useState<Account["type"]>("bank");
  const [name, setName] = useState("");
  const [starting, setStarting] = useState("");
  const [limit, setLimit] = useState("");
  const [dueDay, setDueDay] = useState("");
  // Blank and zero both mean no alert for this account, which is the default.
  const [minimumBalance, setMinimumBalance] = useState("");
  const [logo, setLogo] = useState<string | null>(null);
  const [fields, setFields] = useState<DraftField[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");

    try {
      await Api.createAccount({
        customFields: fromDraftFields(fields),
        name,
        type,
        logo,
        startingBalancePaise: strictAmountToPaise(starting, "Starting balance"),
        creditLimitPaise: type === "credit_card" ? strictAmountToPaise(limit, "Credit limit") : undefined,
        paymentDueDay: type === "credit_card" && dueDay.trim() ? Number.parseInt(dueDay, 10) : null,
        // A card has an outstanding rather than a balance, so it never carries a minimum.
        minimumBalancePaise:
          type === "credit_card" || !minimumBalance.trim() ? undefined : strictAmountToPaise(minimumBalance, "Minimum balance")
      });
      setName("");
      setStarting("");
      setLimit("");
      setDueDay("");
      setMinimumBalance("");
      setLogo(null);
      setFields([]);
      await onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add account.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="stack-form" onSubmit={submit}>
      <label>
        Account type
        <select value={type} onChange={(event) => setType(event.target.value as Account["type"])}>
          <option value="bank">Bank account</option>
          <option value="credit_card">Credit card</option>
          <option value="food_card">Food card</option>
        </select>
      </label>
      <label>
        Name
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder="HDFC Bank, ICICI Card..." required />
      </label>
      <BrandPicker value={logo} name={name} kinds={type === "bank" ? ["bank"] : ["card", "bank"]} onChange={setLogo} />
      <label>
        {type === "credit_card" ? "Starting outstanding" : "Starting balance"}
        <input value={starting} onChange={(event) => setStarting(event.target.value)} placeholder="₹0" inputMode="decimal" />
      </label>
      {type !== "credit_card" && (
        <label>
          Minimum balance
          <input
            value={minimumBalance}
            onChange={(event) => setMinimumBalance(event.target.value)}
            placeholder="₹0"
            inputMode="decimal"
          />
          <small className="field-hint">
            This balance turns red below this figure. Leave blank for no alert.
          </small>
        </label>
      )}
      {type === "credit_card" && (
        <>
          <label>
            Credit limit
            <input value={limit} onChange={(event) => setLimit(event.target.value)} placeholder="₹1,50,000" inputMode="decimal" required />
          </label>
          <label>
            Payment due day
            <input
              value={dueDay}
              onChange={(event) => setDueDay(event.target.value)}
              placeholder="18"
              inputMode="numeric"
              min={1}
              max={31}
              type="number"
            />
            <small className="field-hint">
              The day the bill is due each month. Set it and the Overview reminds you while the card still owes money.
            </small>
          </label>
        </>
      )}
      <CustomFieldsEditor kind="account" value={fields} onChange={setFields} otherRecords={otherFields} />
      {error && <p className="form-error">{error}</p>}
      <div className="dialog-form-actions">
        {onCancel && (
          <button type="button" className="secondary-action" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
        )}
        <button className="primary-action" disabled={saving}>
          <Plus size={18} />
          {saving ? "Adding..." : "Add account"}
        </button>
      </div>
    </form>
  );
}

function TransactionTable({
  transactions,
  empty,
  compact = false
}: {
  transactions: Transaction[];
  empty: string;
  compact?: boolean;
}) {
  if (transactions.length === 0) {
    return <EmptyState text={empty} />;
  }

  if (compact) {
    // Narrow panels (Overview): date and account sit under the merchant so the amount, the
    // figure people scan for, always has room.
    return (
      <div className="transaction-table compact">
        <div className="table-head">
          <span>Transaction</span>
          <span>Type / SubType</span>
          <span className="table-amount">Amount</span>
        </div>
        {transactions.map((transaction) => (
          <div className="table-row" key={transaction.id}>
            <span className="table-primary">
              <strong>{transaction.merchant || transaction.note || "Unknown"}</strong>
              <small>
                {formatShortDate(transaction.date)} · {transaction.accountName}
              </small>
            </span>
            <span>
              <TransactionTaxonomyBadge transaction={transaction} />
            </span>
            <strong className={`table-amount ${transaction.direction === "inflow" ? "amount-in" : "amount-out"}`}>
              {signedAmount(transaction.amountPaise, transaction.direction)}
            </strong>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="transaction-table">
      <div className="table-head">
        <span>Date</span>
        <span>Account</span>
        <span>Merchant</span>
        <span>Type / SubType</span>
        <span>Amount</span>
      </div>
      {transactions.map((transaction) => (
        <div className="table-row" key={transaction.id}>
          <span>{formatShortDate(transaction.date)}</span>
          <span>{transaction.accountName}</span>
          <strong>{transaction.merchant || transaction.note || "Unknown"}</strong>
          <span>
            <TransactionTaxonomyBadge transaction={transaction} />
          </span>
          <strong className={transaction.direction === "inflow" ? "amount-in" : "amount-out"}>
            {signedAmount(transaction.amountPaise, transaction.direction)}
          </strong>
        </div>
      ))}
    </div>
  );
}

type BarCategory = {
  name: string;
  icon: string;
  color: string;
  amountPaise: number;
  share: number;
  subcategoryId?: string;
  typeId?: string;
};

// Report buckets for "Other", uncategorised, or card lines don't map to one real filter.
function isDrillableId(id: string | undefined) {
  return Boolean(id) && !id!.includes(":") && id !== "uncategorized" && id !== "other-chart-segments";
}

function OutflowMixChart({
  types,
  onTypeClick
}: {
  types: MonthlyReport["types"];
  onTypeClick?: (typeId: string) => void;
}) {
  const outflowTypes = cashflowPartsFromTypes(types, "out");
  const outflowPaise = outflowTypes.reduce((sum, type) => sum + type.amountPaise, 0);
  const outflowSegments = consolidateDonutSegments(outflowTypes);

  return (
    <div className="report-analytics outflow-mix-analytics">
      {/* The total stays in the header as well as in the ring. Dropping it as a duplicate
          left the outflow heading alone above the chart while SubType mix beside it kept its
          figure, and the pair stopped matching -- which on this page is worse than printing a
          number twice. */}
      <div className="report-chart-header">
        <div>
          <span>Outflow mix</span>
          <strong>{formatINR(outflowPaise)}</strong>
        </div>
      </div>
      <div className="pie-panel">
        <div className="pie-chart">
          {outflowSegments.length === 0 || outflowPaise <= 0 ? (
            <EmptyState text="No outflow yet for this period." />
          ) : (
            <DonutChart
              segments={outflowSegments}
              totalPaise={outflowPaise}
              ariaLabel="Outflow mix by Type"
              onSegmentClick={onTypeClick ? (segment) => onTypeClick(segment.id) : undefined}
              centerLabel="Outflow"
              centerValue={formatINRWhole(outflowPaise)}
              centerCountPaise={outflowPaise}
              className="report-donut-chart"
            />
          )}
        </div>
      </div>
    </div>
  );
}

function ReportTypeAnalytics({
  types,
  selectedTypeId,
  onSelect,
  onSubTypeClick
}: {
  types: MonthlyReport["types"];
  selectedTypeId: string;
  onSelect: (typeId: string) => void;
  onSubTypeClick?: (typeId: string, subcategoryId: string) => void;
}) {
  if (types.length === 0) {
    return <EmptyState text="No Type breakdown for this period." />;
  }

  const selected = types.find((type) => type.typeId === selectedTypeId) ?? types[0];
  const segments = selected.subcategories
    .filter((item) => item.amountPaise > 0)
    .map((item) => ({
      id: item.subcategoryId,
      name: item.name,
      color: item.color,
      amountPaise: item.amountPaise
    }));
  const chartSegments = consolidateDonutSegments(segments);

  return (
    <div className="report-analytics">
      <div className="report-chart-header">
        <div>
          <span>SubType mix</span>
          {/* The chosen filter is already lit in the ribbon beside this, so repeating its
              name here said nothing. Its total does. */}
          <strong>{formatINR(selected.amountPaise)}</strong>
        </div>
        <div className="type-filter-chips">
          {types.map((type) => (
            <button
              key={type.typeId}
              className={selected.typeId === type.typeId ? "active" : ""}
              onClick={() => onSelect(type.typeId)}
              type="button"
              aria-pressed={selected.typeId === type.typeId}
            >
              <CategoryBadge category={typeToCategory(type)} />
            </button>
          ))}
        </div>
      </div>
      {/*
        * A ring, like the outflow beside it.
        *
        * This was briefly a ranked list, on the argument that two rings of identical size
        * answer the same kind of question twice and so neither leads. The owner looked at it
        * and said no: on this page the two mixes are read together, and a list beside a ring
        * reads as two different kinds of thing rather than as one comparison. The symmetry is
        * the point here, and that is theirs to decide.
        */}
      <div className="pie-panel">
        <div className="pie-chart">
          <DonutChart
            segments={chartSegments}
            totalPaise={selected.amountPaise}
            ariaLabel={`${selected.name} SubType percentage chart`}
            onSegmentClick={
              onSubTypeClick && isDrillableId(selected.typeId)
                ? (segment) => onSubTypeClick(selected.typeId, segment.id)
                : undefined
            }
            centerLabel="Total"
            centerValue={formatINRWhole(selected.amountPaise)}
            centerCountPaise={selected.amountPaise}
            className="report-donut-chart"
          />
        </div>
      </div>
    </div>
  );
}

function DonutChart({
  segments,
  totalPaise,
  ariaLabel,
  centerLabel,
  centerValue,
  centerCountPaise,
  className = "",
  onSegmentClick
}: {
  segments: DonutSegment[];
  totalPaise: number;
  ariaLabel: string;
  centerLabel: string;
  centerValue: string;
  /** Given, the figure in the middle counts up to it instead of simply appearing. */
  centerCountPaise?: number;
  className?: string;
  onSegmentClick?: (segment: DonutSegment) => void;
}) {
  // A ring with a legend beside it: names and figures read as text, not as labels on leader lines.
  const size = 220;
  const center = size / 2;
  const radius = 84;
  /* A crore is wider than the hole at the size a lakh is set, so the figure takes the size it fits. */
  const centerSize = { fontSize: Math.min(23, 124 / (Math.max(centerValue.length, 1) * 0.56)) };
  const circumference = 2 * Math.PI * radius;
  const [activeId, setActiveId] = useState<string | null>(null);

  if (segments.length === 0 || totalPaise <= 0) {
    return (
      <div className={`donut-figure ${className}`.trim()}>
        <svg className="donut-chart" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="No chart data">
          <circle className="donut-empty" cx={center} cy={center} r={radius} />
        </svg>
      </div>
    );
  }

  // A hairline gap between slices keeps neighbours with similar colours apart.
  const gap = segments.length > 1 ? 2 : 0;
  let cursor = 0;
  const slices = segments.map((segment, index) => {
    const share = (segment.amountPaise / totalPaise) * 100;
    const length = (share / 100) * circumference;
    const dash = Math.max(length - gap, 0.5);
    const slice = {
      ...segment,
      color: noteColor(index),
      share,
      labelShare: segment.labelShare ?? share,
      dash,
      dashOffset: -(cursor / 100) * circumference,
      drillable: Boolean(onSegmentClick && isDrillableId(segment.id))
    };
    cursor += share;
    return slice;
  });
  const sliceState = (id: string) => (activeId === null ? "" : activeId === id ? " is-active" : " is-dim");

  return (
    <div className={`donut-figure ${className}`.trim()} data-active={activeId ?? undefined}>
      <svg className="donut-chart" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={ariaLabel}>
        <circle className="donut-track" cx={center} cy={center} r={radius} />
        {slices.map((segment, index) => (
          <circle
            key={segment.id}
            className={`donut-segment${segment.drillable ? " donut-segment-link" : ""}${sliceState(segment.id)}`}
            style={{ "--i": index } as React.CSSProperties}
            cx={center}
            cy={center}
            r={radius}
            stroke={segment.color}
            strokeDasharray={`${segment.dash} ${circumference - segment.dash}`}
            strokeDashoffset={segment.dashOffset}
            onMouseEnter={() => setActiveId(segment.id)}
            onMouseLeave={() => setActiveId(null)}
            onClick={segment.drillable ? () => onSegmentClick?.(segment) : undefined}
          >
            <title>{`${segment.name}: ${formatShare(segment.labelShare)} (${formatINR(segment.amountPaise)})`}</title>
          </circle>
        ))}
        <text className="donut-center-label" x={center} y={center - 8} textAnchor="middle">
          {centerLabel}
        </text>
        {centerCountPaise === undefined ? (
          <text className="donut-center-value" style={centerSize} x={center} y={center + 16} textAnchor="middle">
            {centerValue}
          </text>
        ) : (
          <CountUpText
            className="donut-center-value"
            style={centerSize}
            x={center}
            y={center + 16}
            textAnchor="middle"
            paise={centerCountPaise}
            formatValue={formatINRWhole}
          />
        )}
      </svg>
      <ul className="donut-legend" aria-label={`${ariaLabel} legend`}>
        {slices.map((segment) => {
          const body = (
            <>
              <i className="donut-swatch" style={{ background: segment.color }} aria-hidden="true" />
              <span className="donut-legend-name">{segment.name}</span>
              <span className="donut-legend-share">{formatShare(segment.labelShare)}</span>
              <strong className="donut-legend-amount">{formatINR(segment.amountPaise)}</strong>
            </>
          );
          const hover = {
            onMouseEnter: () => setActiveId(segment.id),
            onMouseLeave: () => setActiveId(null),
            onFocus: () => setActiveId(segment.id),
            onBlur: () => setActiveId(null)
          };
          return (
            <li key={segment.id} className={`donut-legend-row${sliceState(segment.id)}`}>
              {segment.drillable ? (
                <button
                  type="button"
                  className="donut-legend-item"
                  aria-label={`Show ${segment.name} transactions`}
                  onClick={() => onSegmentClick?.(segment)}
                  {...hover}
                >
                  {body}
                </button>
              ) : (
                <div className="donut-legend-item" {...hover}>
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * One chart, two readings of the same figures: a ring for the split and bars for side-by-side
 * comparison. A segment may carry its own `maxPaise` (a credit card's limit), and the bar view then
 * draws it against that instead of against the biggest segment.
 */
function MixChart({
  segments,
  totalPaise,
  ariaLabel,
  centerLabel,
  centerValue,
  centerCountPaise,
  alertPercent,
  className = "",
  emptyText,
  onSegmentClick
}: {
  segments: DonutSegment[];
  /** Where a limited bar turns, so it says what the card's own bar says. */
  alertPercent?: number;
  totalPaise: number;
  ariaLabel: string;
  centerLabel: string;
  centerValue: string;
  /** Passed through to the ring: the figure in its middle counts up to this. */
  centerCountPaise?: number;
  className?: string;
  emptyText: string;
  onSegmentClick?: (segment: DonutSegment) => void;
}) {
  /*
   * A chart whose segments carry a limit opens on the bar.
   *
   * The pie answers "how is this total divided", which for cards is share of total debt: two
   * cards at 64% and 36% of what is owed. Under a panel titled "Card utilisation" that reads as
   * utilisation and is not -- the card showing 64% was at 91% of its limit, and the number that
   * would have said so was behind a toggle nobody presses. Where a limit exists, the bar view
   * is the one the title promises.
   */
  const hasLimits = segments.some((segment) => segment.maxPaise !== undefined && segment.maxPaise > 0);
  const [mode, setMode] = useState<"pie" | "bar">(hasLimits ? "bar" : "pie");

  if (segments.length === 0 || totalPaise <= 0) {
    return <EmptyState text={emptyText} />;
  }

  const largest = segments.reduce((max, segment) => Math.max(max, segment.amountPaise), 0);
  return (
    <div className="mix-chart">
      <div className="mix-switch" role="group" aria-label={`${ariaLabel} view`}>
        {(["pie", "bar"] as const).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={mode === option}
            onClick={() => setMode(option)}
          >
            {option === "pie" ? "Pie" : "Bar"}
          </button>
        ))}
      </div>
      {mode === "pie" ? (
        <DonutChart
          segments={segments}
          totalPaise={totalPaise}
          ariaLabel={ariaLabel}
          centerLabel={centerLabel}
          centerValue={centerValue}
          centerCountPaise={centerCountPaise}
          className={className}
          onSegmentClick={onSegmentClick}
        />
      ) : (
        <ul className="mix-bars" aria-label={ariaLabel}>
          {segments.map((segment) => {
            const ceiling = segment.maxPaise ?? largest;
            const share = ceiling > 0 ? Math.min((segment.amountPaise / ceiling) * 100, 100) : 0;
            const drillable = Boolean(onSegmentClick) && isDrillableId(segment.id);
            const head = (
              <>
                <span>{segment.name}</span>
                <strong>{formatINR(segment.amountPaise)}</strong>
              </>
            );
            return (
              <li className="mix-bar-row" key={segment.id}>
                {drillable ? (
                  <button
                    type="button"
                    className="mix-bar-head"
                    aria-label={`Show ${segment.name}`}
                    onClick={() => onSegmentClick?.(segment)}
                  >
                    {head}
                  </button>
                ) : (
                  <div className="mix-bar-head">{head}</div>
                )}
                <div className="mix-bar-track">
                  {/* A bar measured against a real limit is coloured by how close it is to that
                      limit, not by its index in a palette. A card at 91% and one at 39% rendered
                      in the same flat blue, so the one fact worth noticing looked like the one
                      beside it. Without a limit the bar is a share of the largest, where
                      nearness means nothing and the segment's own colour is right. */}
                  <span
                    className={`mix-bar-fill${
                      segment.maxPaise ? ` is-${share > (alertPercent ?? 90) ? "critical" : share >= (alertPercent ?? 90) - 10 ? "high" : "easy"}` : ""
                    }`}
                    style={{ width: `${share}%`, ...(segment.maxPaise ? {} : { background: segment.color }) }}
                  />
                </div>
                <small className="mix-bar-note">
                  {segment.maxPaise
                    ? `${limitShareLabel(segment.amountPaise, segment.maxPaise)} of ${formatINR(segment.maxPaise)}`
                    : formatShare((segment.amountPaise / totalPaise) * 100)}
                </small>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function consolidateDonutSegments(segments: DonutSegment[], maxSegments = 8): DonutSegment[] {
  const sorted = [...segments].sort((a, b) => b.amountPaise - a.amountPaise);
  if (sorted.length <= maxSegments) return sorted;

  const visible = sorted.slice(0, maxSegments - 1);
  const remainder = sorted.slice(maxSegments - 1);
  const amountPaise = remainder.reduce((sum, segment) => sum + segment.amountPaise, 0);
  const labelShare = remainder.reduce((sum, segment) => sum + (segment.labelShare ?? 0), 0);
  return [
    ...visible,
    {
      id: "other-chart-segments",
      name: "Other",
      color: "#64748b",
      amountPaise,
      ...(remainder.some((segment) => segment.labelShare !== undefined) ? { labelShare } : {})
    }
  ];
}

function CategoryBadge({ category, size = 24 }: { category: Category; size?: number }) {
  return (
    <span className="category-badge">
      <CategoryLogo icon={category.icon} color={category.color} size={size} />
      <span className="category-badge-label">{category.name}</span>
    </span>
  );
}

function TransactionTag({
  icon,
  label,
  tone = "neutral",
  title
}: {
  icon?: React.ReactNode;
  label: string;
  title?: string;
  tone?: "neutral" | "account" | "method" | "type" | "subtype";
}) {
  return (
    <span className={`transaction-tag ${tone}`} title={title}>
      {icon}
      <span>{label}</span>
    </span>
  );
}

function TransactionTaxonomyBadge({ transaction }: { transaction: Transaction }) {
  const typeCategory = typeCategoryFromTransaction(transaction);
  const category = categoryFromTransaction(transaction);
  const emiNote = cardEmiNote(transaction);
  return (
    <span className="taxonomy-badges">
      <CategoryBadge category={typeCategory} />
      <CategoryBadge category={category} />
      {/* The same note the ledger row carries, so a bill that settled an EMI says so wherever
          it is listed rather than only in one of the two views. */}
      {emiNote && (
        <CategoryBadge
          category={{
            id: "card-emi-note",
            name: emiNote,
            icon: "emi",
            color: "#7c3aed",
            isSystem: true,
            isLocked: false,
            sortOrder: 0
          }}
        />
      )}
    </span>
  );
}

function typeCategoryFromTransaction(transaction: Transaction): Category {
  return {
    id: transaction.typeId ?? "uncategorized",
    name: transaction.typeName ?? "Uncategorized",
    icon: transaction.typeIcon ?? "circle-question",
    color: transaction.typeColor ?? "#ea580c",
    isSystem: true,
    isLocked: false,
    sortOrder: 0
  };
}

/**
 * What a card payment settled in instalments, worded once.
 *
 * The ledger does not list the instalment charge a payment created -- one payment is one row --
 * so this line is the only thing in the ledger that says a bill carried an EMI. It is short on
 * purpose: it has to survive a 375px row without being cut off.
 */
function cardEmiNote(transaction: Transaction): string | null {
  if (transaction.kind !== "card_payment" || transaction.cardEmiPaise <= 0) {
    return null;
  }
  return `${formatINR(transaction.cardEmiPaise)} of EMIs`;
}

function categoryFromTransaction(transaction: Transaction): Category {
  // Say what the row actually is instead of repeating the Type name.
  if (transaction.status === "split") {
    return { id: "split", name: "Split", icon: "arrow-left-right", color: transaction.typeColor ?? "#64748b", isSystem: true, isLocked: false, sortOrder: 0 };
  }
  if ((transaction.kind === "refund" || transaction.kind === "reversal") && !transaction.subcategoryId) {
    return {
      id: "refund",
      name: transaction.linkedTransactionId ? "Linked to purchase" : "Refund",
      icon: "rotate-ccw",
      color: transaction.typeColor ?? "#0891b2",
      isSystem: true,
      isLocked: false,
      sortOrder: 0
    };
  }
  if (transaction.kind === "card_payment" && transaction.transferAccountName) {
    return {
      id: transaction.transferAccountId ?? "",
      // Just the card. What the bill settled in EMIs is a tag of its own beside this one --
      // packed into this label it made a chip too long for a phone, and a phone truncated it
      // at exactly the figure: "AXIS NEO · ₹9,5...". See cardEmiNote below.
      name: transaction.transferAccountName,
      icon: "credit-card",
      color: transaction.typeColor ?? "#ea580c",
      isSystem: true,
      isLocked: false,
      sortOrder: 0
    };
  }

  return {
    id: transaction.subcategoryId ?? transaction.typeId ?? "",
    name:
      transaction.subcategoryName ??
      transaction.typeName ??
      transaction.categoryName ??
      "Uncategorized",
    icon:
      transaction.subcategoryIcon ??
      transaction.typeIcon ??
      transaction.categoryIcon ??
      "circle-question",
    color:
      transaction.subcategoryColor ??
      transaction.typeColor ??
      transaction.categoryColor ??
      "#ea580c",
    isSystem: true,
    isLocked: false,
    sortOrder: 0
  };
}

const FAQ_ITEMS: Array<{ question: string; answer: string }> = [
  {
    question: "Where is my data stored, and who else can see it?",
    answer:
      "This copy runs on the web, so your accounts, transactions, budgets and settings live in a hosted Postgres database rather than on your phone or laptop. Getting in needs your email and password. Anyone with the link can make an account, and it starts empty and holds only what they record in it. Every row carries whose it is, and every question the app asks the database names the person asking — there is a test that reads every one of those questions and fails if a single one forgets, which is what stops two people on the same copy ever seeing each other's money. The tables also refuse to let one person's row point at another's. You can also run the app on your own machine instead, which keeps the database in a file under the project and sends nothing out of it unless you set up email or voice there. If you use Speak, that recording goes to OpenAI to be read; the next answer says what goes with it."
  },
  {
    question: "How do I add a transaction by voice?",
    answer:
      "Tap Speak and say one payment in a sentence: the amount, the bank or card, and what it was for, such as 300 rupees from HDFC on groceries. Say yesterday, or the date, if it was not today. It stops listening shortly after you stop talking, or when you tap Done. The card that comes back shows what was heard and what was made of it. If more than one of your accounts fits, it asks which. Correct anything that is wrong and tap Save; nothing is added until you do. A transfer, a card bill or an investment opens the full form instead, with what you said already in it. The recording goes to OpenAI to be read, and this app does not keep it. With it go the names of your accounts, Types and SubTypes, and anything you have put in Merchant / note more than once, so a shop you use often is spelled right. Your balances and past transactions are not sent. You can add up to 40 a day this way, unless everyone here together has reached the most this site takes in a day. If you see no Speak button, this copy has not been set up for it."
  },
  {
    question: "How do I split a bill with other people?",
    answer:
      "When you add an expense, tick Split with people?, say how many it is between and whether you are one of them, and name the rest. Everyone gets an equal share; type an amount beside anybody who owes more or less and the others adjust. The whole bill leaves your account, but only your share counts as spending, in Reports, budgets and trips alike. What each person owes goes on a card with their name under Lent out on Loans, with the bills it comes from, and the next bill with the same name is added to the same card. When they pay, use Repayment on that card: it comes off their oldest bill first and is not counted as income. Ask writes them a message with what is left, for you to send. To change a split, edit the bill in Transactions, where searching a name finds every bill they are on."
  },
  {
    question: "How is 'Available cash' calculated?",
    answer:
      "It's the money across your bank accounts only: each account's starting balance, plus every income you recorded into it, minus every expense, transfer and card payment made from it. A food card's balance is not in this figure, because it cannot pay rent, a card bill or an EMI; it is on Accounts, under the card itself, and it still counts toward your net worth."
  },
  {
    question: "How is a credit card's 'Outstanding' and 'Available limit' calculated?",
    answer:
      "Outstanding is what you currently owe: the card's starting balance plus everything charged to it, minus the payments you've made toward it. Available limit is the card's total limit minus the outstanding."
  },
  {
    question: "How is 'This month spending' calculated?",
    answer:
      "It adds up every expense dated in the current calendar month, and only your own share of a bill you split with people. Income, transfers between your own accounts, and credit-card payments are not counted as spending."
  },
  {
    question: "What do the budget labels mean: On track, Watch, Likely to exceed, Over budget?",
    answer:
      "On track means spending is comfortably within budget. Watch means you're getting close. Likely to exceed means the month-end projection lands over the budget. Over budget means you've already spent more than the budgeted amount. The projection is what you've spent so far plus what that line usually adds in the rest of the month (from recent months that used it), so rent paid early isn't doubled. Without two months of history it follows your pace, and in the first days of a month it just shows what you've spent."
  },
  {
    question: "How does the calculator in the top bar work?",
    answer:
      "Type a sum into it or use its keys, and the answer appears in rupees as you go. Multiplying and dividing come before adding and subtracting, and brackets come first. Per cent works as on a pocket calculator: 28000 + 10% adds ten per cent of 28000, and 2500 × 18% is eighteen per cent of 2500. Copy puts the plain number, like 30800, on the clipboard to paste into any amount field. The sum stays while the app is open, so you can close the calculator, look something up and come back to it; nothing is saved."
  },
  {
    question: "How do fields of my own work?",
    answer:
      "Policies, accounts, loans, EMIs, investments and vacations each have Add a field at the end of their form. It offers fields that suit that kind of record, like Nominee on a policy or Folio number on an investment, plus any field you have made on another record of the same kind. Create your own field lets you choose its type: Text, Date, Amount, Number, Notes or Sensitive. A field left empty isn't saved. The fields show on the record's card, under Details on an account, and each value except a note has a copy button. Tick Remind me on a date and the bell shows it from 30 days before until the day passes. A Sensitive value is hidden until you tap the eye and is left out of exports, but it is stored like everything else rather than encrypted, so don't keep passwords or PINs in it."
  },
  {
    question: "Are my investment values updated automatically?",
    answer:
      "Market prices aren't fetched: stocks, mutual funds, gold, land, property and PF values are entered by you. Two things do move on their own. A fund bought as a SIP takes its monthly instalment from the bank you chose and adds it to that fund. And every investment payment you record is filed against a holding of its kind (or a new one made from the form), and added to it if it's dated after you last typed that holding's figures — earlier ones are assumed to be included already, so nothing is counted twice. When you enter a new value from your statement, that becomes the new starting point. Each investment kind, including any you add yourself like Silver, is a dropdown showing its total invested, current value and net gain; open it to see every holding, grouped by the year or month you invested if you've chosen that in Profile."
  },
  {
    question: "How do vacations work, and do trip expenses still count as normal expenses?",
    answer:
      "A vacation is a label you put on expenses, not a new category. First create a trip on the Vacations page (optionally with dates and a budget). Then, when you add an Expense from the Transactions page, tick 'Part of a vacation?' and choose the trip. That expense keeps its normal SubType (Food, Travel, Hotel…) and still counts in all your normal expense totals, reports and budgets, and it also rolls up under the trip. The Vacations page shows each trip's total spend, budget-vs-spent, and a breakdown by SubType. Deleting a trip only removes the grouping; the expenses themselves stay untouched."
  },
  {
    question: "How are Inflow, Outflow and Savings in Reports calculated?",
    answer:
      "Inflow adds up everything that brought money in for the period (income, plus any refund that isn't tied to a purchase). A refund recorded with the Refund button on a purchase isn't inflow: it reduces that purchase's SubType instead, so it never makes a month look like you earned more. Outflow adds up what you spent, loan EMIs and what you invested. Paying a credit card bill isn't outflow, because what you bought on the card already counted on the day you bought it; only the EMI instalments in a bill count. Money you lend or get back, balance corrections and other people's shares of a split bill are left out too. Savings is simply Inflow minus Outflow. Positive means you kept money, negative means you spent more than came in. Self transfers are left out of both sides, because moving money between your own accounts is not income or spending. The Outflow figure on the Overview uses this exact same calculation, and so do Money out and Money in on Transactions, except that a refund shows there as Money in. To add up the card bills themselves, choose Credit Card Payment as the Type on Transactions."
  },
  {
    question: "How do I see last year month by month?",
    answer:
      "Open Reports and go to Trends. Leave Compare on Months and choose the year beside it: all twelve months are drawn, and the table under the chart has every month's figure. Under Show, choose a Type such as Expense to see each of its SubTypes. Budget vs actual has the same choice of year. For one total for the whole year, press Last year at the top of Reports."
  },
  {
    question: "How do I move money between my own bank accounts?",
    answer:
      "Add a transaction on the account the money leaves, choose Type = Transfer and SubType = Self transfer, then pick the receiving bank account in the 'Account' dropdown that appears. Saving it lowers the source account's balance and raises the receiving account's balance by the same amount. Because the money never left you, a self transfer is not counted as Outflow or spending anywhere in Reports or the Overview."
  },
  {
    question: "How are loan interest, months left and the closure month worked out?",
    answer:
      "Each EMI you link to a loan is split the way banks do on a reducing balance: this month's interest is the outstanding × annual rate ÷ 12, and the rest of the EMI repays principal, which lowers next month's interest. Prepayments go fully to principal. 'Months left' is how many EMIs it takes to clear today's outstanding at your EMI and rate, and the closure month counts those forward from this month (or next month, if this month's EMI is already recorded), or from the loan's start month if it hasn't started yet. For the time before you started recording EMIs here, the gap between the loan's original principal and the outstanding you entered says how much had already been repaid; the app walks the loan's own schedule until it has repaid that much, and the interest those instalments carried is the interest paid. So a loan you enter with nothing yet repaid shows no interest paid, and one you enter years in shows the interest those years really cost. 'Principal paid' is simply the original principal less what is still outstanding. Your final EMI can be a normal EMI even if it's a little more than the payoff shown; it closes the loan. Archiving a loan hides it from the tracker, but anything still owed keeps counting in your net worth."
  },
  {
    question: "How are backups made?",
    answer:
      "It depends where the database is. When you run the app on your own machine it copies the database file every 30 minutes and once more when you close it normally, into a local 'backups' folder: the newest 5, plus the newest from each of the last 7 days. When the app is running on the web the database is not a file this app can copy, so it takes no backups of its own — the database host keeps those. You can always take your own copy of everything from the export on the Transactions page."
  },
  {
    question: "How do Post Office schemes, fixed deposits and bonds pay out?",
    answer:
      "These are the holdings that pay you back while you hold them, so they are entered differently from a fund. Alongside the amount invested you give how often it pays (monthly, quarterly, every six months or yearly), the interest amount, the day it lands, the bank it lands in, and the last day it pays. From then on each payment writes itself into that bank as income on its due day — never for a date before you entered the holding, and never twice for the same period. Because the money has already arrived in the bank, the holding's own value stays at what you put in: the page shows Interest earned rather than a net gain, and net worth counts the principal once and the credits once, not the credits twice."
  },
  {
    question: "How do I track rent, dividends or other income from an investment?",
    answer:
      "Open the holding in Investments, tick the income switch (Earns rent, Pays a dividend, Pays out income (IDCW), or Pays an income for other kinds), and give how often it pays, the amount each time, the day it next pays, and the bank it goes to. You can also give a day it stops paying; leave that empty for rent that simply carries on. Each payment is then added to that bank as income on its pay day, starting from the next one. Nothing is added for days already gone, so if a payment arrived today, add it yourself. Dividends go under Income › Stocks, fund payouts under Income › Mutual Funds, and rent and anything else under Other income. The holding keeps the value you give it, and its card shows the income received so far and when the next payment is due. Switch the income off and nothing more is added, but what already came in stays. Change the amount and only future payments change."
  },
  {
    question: "Can AutoPay and SIPs pay themselves?",
    answer:
      "Yes, once you tell them which bank to use. An AutoPay with a bank attached takes its payment on its own day: if the balance covers it, the payment is written and the balance drops; if it doesn't, nothing happens at all and the payment stays listed under Upcoming payments against the bank that fell short. A mutual fund bought as a SIP works the same way — you give the monthly amount, the day and the bank, and each instalment is taken when the bank can cover it and added to the fund. Neither ever pays twice for the same month, and neither back-dates: nothing is written for a day before you set it up."
  },
  {
    question: "How do I pause an AutoPay or a SIP?",
    answer:
      "Open the AutoPay, or the fund in Investments, and press Pause. Give the day it should start again, or leave the date empty and press Resume when you are ready. Nothing that falls due while it is paused is recorded, it is left out of the monthly total and Upcoming payments, and the bell stays quiet about it. What it skips is never made up later: the first payment after the pause is the next one due. A payment that was already due before you paused, and that the bank could not cover, is still owed: it stays listed and is recorded once the money is there. What a fund already holds does not change. This app only records the payment, so pause it in your UPI app, fund app or bank too, or the money will still leave your account."
  },
  {
    question: "My credit card EMIs are part of the card bill. How do I record that?",
    answer:
      "When you record a payment to a credit card, the form lists the EMIs running on that card and asks which of them this payment settled. Tick them and the single bill payment does both jobs: the card's outstanding comes down by the whole amount, and each ticked EMI is recorded against its own loan with its interest and principal split out. Those settled instalments belong to the bill, so they move and disappear with it — editing or deleting one on its own is refused, and deleting the card payment takes them with it."
  },
  {
    question: "What does 'Credit card spends' on the Overview count?",
    answer:
      "What you charged to your cards this calendar month, less anything refunded back onto them. EMI instalments are left out, because an EMI is an older purchase being paid off rather than new spending this month."
  },
  {
    question: "How do I tidy up a lot of transactions at once?",
    answer:
      "Tick the rows on the Transactions page and a bar appears saying how many are selected, with a Delete that asks once before it acts. An EMI instalment that was settled as part of a card payment is refused on its own — it belongs to that payment — and the refusal is per row, so the rest of the batch still goes."
  }
];

const NEWS_SEEN_KEY = "finance-whats-new-seen";

function storedNewsSeen(): string | null {
  try {
    return window.localStorage.getItem(NEWS_SEEN_KEY);
  } catch {
    // A browser with site data blocked still gets the page; it just keeps showing the mark.
    return null;
  }
}

/* Two groups and no others: what you can now do, and what is no longer wrong. */
function WhatsNewPage({ entries, onRead }: { entries: NewsEntry[]; onRead: () => void }) {
  useEffect(() => {
    onRead();
  }, [onRead]);

  return (
    <div className="page-grid">
      <Panel title="What's new">
        <p className="helper-text faq-intro">
          New features and fixes, newest first.
        </p>
        {entries.length === 0 ? <EmptyState text="Nothing new yet." /> : <NewsList entries={entries} />}
      </Panel>
    </div>
  );
}

function FaqPage({ onTour }: { onTour: () => void }) {
  return (
    <div className="page-grid">
      <Panel title="Frequently asked questions">
        <p className="helper-text faq-intro">
          Plain-language answers about how the numbers in this app are worked out.
        </p>
        {/* The tour points at the app itself, so this is the place to ask for it again: the
            page people open when they are not sure where something is. */}
        <div className="faq-tour">
          <div>
            <strong>New here, or lost your way?</strong>
            <span>A six-stop walk round the screen: where to record, and where everything else lives.</span>
          </div>
          <button type="button" className="secondary-action" onClick={onTour}>
            Take the tour again
          </button>
        </div>
        <div className="faq-list">
          {FAQ_ITEMS.map((item) => (
            <FaqItem key={item.question} question={item.question} answer={item.answer} />
          ))}
        </div>
      </Panel>
    </div>
  );
}

function FaqItem({ question, answer }: { question: string; answer: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`faq-item ${open ? "open" : ""}`}>
      <button
        type="button"
        className="faq-question"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span>{question}</span>
        <ChevronDown size={18} className={`faq-chevron ${open ? "expanded" : ""}`} />
      </button>
      {open && <p className="faq-answer">{answer}</p>}
    </div>
  );
}


/**
 * Changing your own password, from inside the application.
 *
 * Until this existed the only way to set one was a command line with the database credential, so
 * an account made for somebody else kept whatever password the person who made it had chosen --
 * and they knew it. Everything else here is about money; this is the one screen that is about
 * whose money it is.
 */
/**
 * One settings row, the same shape every time: what it is on the left, the control that changes
 * it on the right, and a line underneath when the setting needs explaining.
 *
 * The page used to mix three shapes -- a row that was itself a button, a row with a button inside
 * it, and a row that was only a readout -- so nothing on it taught you how the next row behaved.
 * Every row here is a region with a real, separately named control in it.
 */
function SettingsRow({
  label,
  hint,
  tone,
  children
}: {
  label: string;
  hint?: string;
  tone?: "danger";
  children: ReactNode;
}) {
  return (
    <div className={`settings-row ${tone ? `settings-row-${tone}` : ""}`}>
      <span className="settings-row-label">{label}</span>
      <div className="settings-row-control">{children}</div>
      {hint ? <small>{hint}</small> : null}
    </div>
  );
}

/** A group of rows under a heading, so a reader can scan for the kind of thing they want. */
function ProfileSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="profile-section">
      <h3>{title}</h3>
      <div className="profile-section-rows">{children}</div>
    </section>
  );
}

function PasswordRow() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const close = () => {
    setOpen(false);
    setCurrent("");
    setNext("");
    setAgain("");
    setError(null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (next !== again) {
      setError("The two new passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await Api.changePassword(current, next);
      setDone(true);
      close();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "That did not work.");
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <SettingsRow label="Password" hint={done ? "Changed. Every other browser was signed out." : undefined}>
        <button
          type="button"
          className="secondary-action"
          onClick={() => {
            setDone(false);
            setOpen(true);
          }}
        >
          Change
        </button>
      </SettingsRow>
    );
  }

  return (
    <form className="settings-row password-row" onSubmit={submit}>
      <span className="settings-row-label">Password</span>
      <label>
        Current password
        <input
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
          required
        />
      </label>
      <label>
        New password
        <input
          type="password"
          autoComplete="new-password"
          value={next}
          onChange={(event) => setNext(event.target.value)}
          required
        />
      </label>
      <label>
        New password again
        <input
          type="password"
          autoComplete="new-password"
          value={again}
          onChange={(event) => setAgain(event.target.value)}
          required
        />
      </label>
      {error ? <small className="password-error">{error}</small> : null}
      <small>Changing it signs out every other browser.</small>
      <div className="password-actions">
        <button type="button" className="secondary-action" onClick={close} disabled={busy}>
          Cancel
        </button>
        <button type="submit" className="primary-action" disabled={busy || !current || !next || !again}>
          {busy ? "Changing…" : "Change password"}
        </button>
      </div>
    </form>
  );
}

/**
 * Deleting your own account, everything in it, for good. Asked twice over: once by opening the
 * row, which says what goes, and once by the password, which a session left open does not have.
 */
function DeleteAccountRow({ onDeleted }: { onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setOpen(false);
    setPassword("");
    setError(null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      await Api.deleteMyAccount(password);
      onDeleted();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "The account could not be deleted.");
      setPassword("");
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <SettingsRow label="Delete account" tone="danger" hint="Removes your account and everything you have recorded.">
        <button type="button" className="secondary-action is-danger" onClick={() => setOpen(true)}>
          Delete…
        </button>
      </SettingsRow>
    );
  }

  return (
    <form className="settings-row password-row delete-account-row" onSubmit={submit}>
      <span className="settings-row-label">Delete account</span>
      <p className="delete-account-warning">
        This deletes your account and every account, transaction, budget, AutoPay, loan and plan in it, straight away.
        It cannot be undone. To keep a record of your transactions, press Export CSV on Transactions first.
      </p>
      <label>
        Your password, to confirm
        <input
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
          autoFocus
        />
      </label>
      {error ? <small className="password-error">{error}</small> : null}
      <div className="password-actions">
        <button type="button" className="secondary-action" onClick={close} disabled={busy}>
          Cancel
        </button>
        <button type="submit" className="primary-action danger-confirm" disabled={busy || !password}>
          {busy ? "Deleting…" : "Delete my account"}
        </button>
      </div>
    </form>
  );
}

/** The sections simple mode keeps, named the way the navigation names them. */
function simpleModeSectionNames() {
  const names = SIMPLE_MODE_PAGES.map(
    (page) => navItems.find((item) => item.page === page)?.label ?? page
  );
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** What is wrong with each identity field, field by field, so the page can say it where it is. */
export function profileFieldProblems(profile: UserProfile) {
  const name = profile.name.trim();
  const email = profile.email.trim();
  const age = profile.age.trim();
  const ageNumber = Number.parseInt(age, 10);
  return {
    name: name.length === 0 ? "Add your name." : null,
    email:
      email.length === 0
        ? "Add your email address."
        : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
          ? null
          : "That is not an email address.",
    age:
      age.length === 0
        ? null
        : /^\d+$/.test(age) && Number.isInteger(ageNumber) && ageNumber >= 1 && ageNumber <= 120
          ? null
          : "Age is a whole number between 1 and 120, or blank."
  };
}

export function ProfilePage({
  onPlayIntro,
  introOnLaunch,
  onToggleIntroOnLaunch,
  profile,
  savedProfile,
  settings,
  backupStatus,
  isOwner,
  theme,
  saving,
  cardAlertPercent,
  holdingGrouping,
  simpleMode,
  onProfileChange,
  onSaveProfile,
  onSaveCardAlert,
  insuranceReminderDays,
  onSaveInsuranceReminder,
  onSaveHoldingGrouping,
  onSaveSimpleMode,
  onSaveEmailSetting,
  reportMonth,
  onReportMonthChange,
  reportAppendix,
  onReportAppendixChange,
  onDownloadReport,
  preparingReport,
  onThemeToggle,
  onSignOut,
  onAccountDeleted
}: {
  onPlayIntro: () => void;
  introOnLaunch: boolean;
  onToggleIntroOnLaunch: () => void;
  profile: UserProfile;
  savedProfile: UserProfile;
  settings: Record<string, string>;
  backupStatus: BackupStatus | null;
  isOwner: boolean | null;
  theme: Theme;
  saving: boolean;
  cardAlertPercent: number;
  holdingGrouping: HoldingGrouping;
  simpleMode: boolean;
  onProfileChange: (profile: UserProfile) => void;
  /** Resolves true once saved; false keeps the editor open with what was typed. */
  onSaveProfile: (currentPassword?: string) => Promise<boolean>;
  onSaveCardAlert: (percent: number) => Promise<void> | void;
  insuranceReminderDays: number;
  onSaveInsuranceReminder: (days: number) => Promise<void> | void;
  onSaveHoldingGrouping: (grouping: HoldingGrouping) => Promise<void> | void;
  onSaveSimpleMode: (next: boolean) => Promise<void> | void;
  onSaveEmailSetting: (change: { emailMonthly?: boolean; emailBills?: boolean }) => Promise<void> | void;
  reportMonth: string;
  onReportMonthChange: (month: string) => void;
  reportAppendix: boolean;
  onReportAppendixChange: (include: boolean) => void;
  onDownloadReport: () => void;
  preparingReport: boolean;
  onThemeToggle: () => void;
  onSignOut: () => void;
  /** After the account is gone: back to the signed-out page, with nothing of it left in memory. */
  onAccountDeleted: () => void;
}) {
  const [editing, setEditing] = useState(false);
  /* A field complains once it has been touched, not the moment the editor opens. An empty
     profile would otherwise greet you with three red lines about things you have not done yet. */
  const [touched, setTouched] = useState<Record<"name" | "email" | "age", boolean>>({
    name: false,
    email: false,
    age: false
  });
  const [cardAlertDraft, setCardAlertDraft] = useState(String(cardAlertPercent));
  /* Whether this site can send email at all: the same switch as the password reset. Null until
     asked, so neither the switches nor the note about them flash up and change. */
  const [canEmail, setCanEmail] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    Api.authOptions()
      .then((options) => {
        if (live) setCanEmail(options.passwordReset);
      })
      .catch(() => {
        if (live) setCanEmail(false);
      });
    return () => {
      live = false;
    };
  }, []);
  /* On unless switched off: "0" is the only value that means off. */
  const emailMonthly = settings.email_monthly !== "0";
  const emailBills = settings.email_bills !== "0";
  const [reminderDraft, setReminderDraft] = useState(String(insuranceReminderDays));
  /* The profile's email is also the one used to sign in, so a new one asks for the password. */
  const [emailPassword, setEmailPassword] = useState("");

  useEffect(() => {
    setCardAlertDraft(String(cardAlertPercent));
  }, [cardAlertPercent]);

  useEffect(() => {
    setReminderDraft(String(insuranceReminderDays));
  }, [insuranceReminderDays]);

  const displayName = profile.name.trim() || "Your profile";
  const displayEmail = profile.email.trim() || "No email yet";
  // Only a real difference counts as unsaved: opening the editor changes nothing by itself.
  const profileDirty =
    profile.name !== savedProfile.name ||
    profile.email !== savedProfile.email ||
    profile.age !== savedProfile.age;
  const problems = profileFieldProblems(profile);
  const profileCanSave = !problems.name && !problems.email && !problems.age;
  const shownProblem = (field: "name" | "email" | "age") => (touched[field] ? problems[field] : null);

  const changesSignInEmail =
    profile.email.trim() !== "" && profile.email.trim().toLowerCase() !== savedProfile.email.trim().toLowerCase();

  function startEditing() {
    setTouched({ name: false, email: false, age: false });
    setEmailPassword("");
    setEditing(true);
  }

  const draftValue = Number.parseInt(cardAlertDraft, 10);
  const draftIsValid = Number.isInteger(draftValue) && draftValue >= 1 && draftValue <= 100;
  const cardAlertProblem =
    cardAlertDraft.trim().length === 0 || draftIsValid ? null : "A whole number between 1 and 100.";
  const reminderValue = Number.parseInt(reminderDraft, 10);
  /* A year is the ceiling: a reminder with more notice than the policy has life is a reminder
     that is always on, which is the same as not having one. */
  const reminderIsValid = Number.isInteger(reminderValue) && reminderValue >= 1 && reminderValue <= 365;
  const reminderProblem =
    reminderDraft.trim().length === 0 || reminderIsValid ? null : "A whole number of days between 1 and 365.";

  return (
    <div className="profile-page">
      <div className="profile-menu profile-page-card">
        <div className="profile-card-header">
          <div className="profile-avatar" aria-hidden="true">
            {profile.name.trim().charAt(0).toUpperCase() || "₹"}
          </div>
          <div className="profile-identity">
            <h2>{displayName}</h2>
            <p>{displayEmail}</p>
          </div>
          {!editing && (
            <button type="button" className="secondary-action profile-edit-button" onClick={startEditing}>
              <Pencil size={16} />
              Edit
            </button>
          )}
        </div>

        {editing ? (
          <form
            className="profile-fields"
            onSubmit={async (event) => {
              event.preventDefault();
              /* Pressing Save is what asks every field to speak. A Save that is simply dead
                 while something is wrong tells you nothing about which something. */
              setTouched({ name: true, email: true, age: true });
              if (!profileCanSave) {
                return;
              }
              if (await onSaveProfile(changesSignInEmail ? emailPassword : undefined)) {
                setEmailPassword("");
                setEditing(false);
              }
            }}
          >
            <label>
              Name
              <input
                autoFocus
                value={profile.name}
                aria-invalid={shownProblem("name") ? true : undefined}
                onChange={(event) => {
                  setTouched((was) => ({ ...was, name: true }));
                  onProfileChange({ ...profile, name: event.target.value });
                }}
                placeholder="Add your name"
              />
              {shownProblem("name") ? <small className="field-problem">{shownProblem("name")}</small> : null}
            </label>
            <label>
              Email
              {/* inputMode, not type="email": the browser's own validation bubble fires on submit
                  before this form's does, and it speaks about one field while the page has its
                  own message for each of the three. */}
              <input
                inputMode="email"
                autoComplete="email"
                value={profile.email}
                aria-invalid={shownProblem("email") ? true : undefined}
                onChange={(event) => {
                  setTouched((was) => ({ ...was, email: true }));
                  onProfileChange({ ...profile, email: event.target.value });
                }}
                placeholder="name@example.com"
              />
              {shownProblem("email") ? <small className="field-problem">{shownProblem("email")}</small> : null}
            </label>
            <label>
              Age
              <input
                value={profile.age}
                inputMode="numeric"
                aria-invalid={shownProblem("age") ? true : undefined}
                onChange={(event) => {
                  setTouched((was) => ({ ...was, age: true }));
                  onProfileChange({ ...profile, age: event.target.value });
                }}
                placeholder="Optional"
              />
              {shownProblem("age") ? <small className="field-problem">{shownProblem("age")}</small> : null}
            </label>
            {changesSignInEmail ? (
              <label>
                Current password
                <input
                  type="password"
                  autoComplete="current-password"
                  value={emailPassword}
                  onChange={(event) => setEmailPassword(event.target.value)}
                />
                <small className="field-hint">You sign in with this email, so changing it needs your password.</small>
              </label>
            ) : null}
            <div className="profile-edit-actions">
              <button
                type="button"
                className="secondary-action"
                onClick={() => {
                  onProfileChange(savedProfile);
                  setEmailPassword("");
                  setEditing(false);
                }}
                disabled={saving}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`profile-save-button ${profileDirty ? "is-dirty" : ""}`}
                disabled={saving || !profileDirty}
              >
                <Check size={16} />
                {saving ? "Saving..." : profileDirty ? "Save changes" : "Nothing to save"}
              </button>
            </div>
          </form>
        ) : (
          /* Read state as values, not as inputs. Fields that cannot be typed in should not look
             like fields that can: the page used to show three read-only boxes. */
          <dl className="profile-facts">
            <div>
              <dt>Name</dt>
              <dd>{profile.name.trim() || "Not set"}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{profile.email.trim() || "Not set"}</dd>
            </div>
            <div>
              <dt>Age</dt>
              <dd>{profile.age.trim() || "Not set"}</dd>
            </div>
          </dl>
        )}

        <ProfileSection title="Preferences">
          <SettingsRow
            label="Simple mode"
            hint={
              simpleMode
                ? `Showing ${SIMPLE_MODE_PAGES.length} sections. Turn this off to get the rest back.`
                : `Cuts the app down to ${SIMPLE_MODE_PAGES.length} sections — ${simpleModeSectionNames()} — on every screen.`
            }
          >
            <button
              type="button"
              role="switch"
              aria-checked={simpleMode}
              aria-label="Simple mode"
              className="switch-control"
              onClick={() => void onSaveSimpleMode(!simpleMode)}
            >
              <span className="switch-track" aria-hidden="true">
                <span className="switch-thumb" />
              </span>
              {simpleMode ? "On" : "Off"}
            </button>
          </SettingsRow>
          <SettingsRow label="Dark theme" hint="Follows your system setting until you choose here.">
            <button
              type="button"
              role="switch"
              aria-checked={theme === "dark"}
              aria-label="Dark theme"
              className="switch-control"
              onClick={onThemeToggle}
            >
              <span className="switch-track" aria-hidden="true">
                <span className="switch-thumb" />
              </span>
              {theme === "dark" ? "On" : "Off"}
            </button>
          </SettingsRow>
          <SettingsRow label="Currency" hint="Every figure in this app is in rupees.">
            <strong>{settings.currency ?? "INR"}</strong>
          </SettingsRow>
          <SettingsRow
            label="Holdings in a type"
            hint="How a type's holdings are listed when you open it on the Investments page."
          >
            <select
              className="settings-select"
              aria-label="How holdings are listed inside an investment type"
              value={holdingGrouping}
              onChange={(event) => void onSaveHoldingGrouping(event.target.value as HoldingGrouping)}
            >
              {HOLDING_GROUPINGS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </SettingsRow>
          <SettingsRow
            label="Card utilization alert"
            hint={cardAlertProblem ?? "Credit cards turn red when utilization crosses this value."}
          >
            <div className="card-alert-controls">
              <input
                aria-label="Card utilization alert percentage"
                aria-invalid={cardAlertProblem ? true : undefined}
                inputMode="numeric"
                value={cardAlertDraft}
                onChange={(event) => setCardAlertDraft(event.target.value)}
              />
              <span className="card-alert-suffix" aria-hidden="true">
                %
              </span>
              <button
                type="button"
                className="secondary-action"
                disabled={!draftIsValid || draftValue === cardAlertPercent}
                onClick={() => void onSaveCardAlert(draftValue)}
              >
                Save
              </button>
            </div>
          </SettingsRow>
          <SettingsRow
            label="Policy reminder"
            hint={reminderProblem ?? "How long before cover ends a policy starts warning you, on its card and in the alerts."}
          >
            <div className="card-alert-controls">
              <input
                aria-label="Days before a policy expires to start reminding"
                aria-invalid={reminderProblem ? true : undefined}
                inputMode="numeric"
                value={reminderDraft}
                onChange={(event) => setReminderDraft(event.target.value)}
              />
              <span className="card-alert-suffix" aria-hidden="true">
                days
              </span>
              <button
                type="button"
                className="secondary-action"
                disabled={!reminderIsValid || reminderValue === insuranceReminderDays}
                onClick={() => void onSaveInsuranceReminder(reminderValue)}
              >
                Save
              </button>
            </div>
          </SettingsRow>
          <SettingsRow label="Intro film" hint="A short film about what this app does.">
            <div className="intro-row-controls">
              <button
                type="button"
                role="switch"
                aria-checked={introOnLaunch}
                aria-label="Play the intro on launch"
                className="switch-control"
                onClick={onToggleIntroOnLaunch}
              >
                <span className="switch-track" aria-hidden="true">
                  <span className="switch-thumb" />
                </span>
                On launch
              </button>
              <button type="button" className="secondary-action" onClick={onPlayIntro}>
                Watch
              </button>
            </div>
          </SettingsRow>
        </ProfileSection>

        <ProfileSection title="Email">
          {canEmail === false && (
            <p className="helper-text settings-note">
              <Info size={14} />
              This site is not set up to send email yet, so nothing is sent. Your choices here are kept for when it is.
            </p>
          )}
          <SettingsRow
            label="Monthly summary"
            hint={`On the 1st: what came in and went out last month, what stood out, and how the budgets held${savedProfile.email ? `, to ${savedProfile.email}` : ""}.`}
          >
            <button
              type="button"
              role="switch"
              aria-checked={emailMonthly}
              aria-label="Email a monthly summary"
              className="switch-control"
              onClick={() => void onSaveEmailSetting({ emailMonthly: !emailMonthly })}
            >
              <span className="switch-track" aria-hidden="true">
                <span className="switch-thumb" />
              </span>
              {emailMonthly ? "On" : "Off"}
            </button>
          </SettingsRow>
          <SettingsRow label="Bill reminders" hint="Three days before a card bill, an EMI, an AutoPay or a SIP is due, once for each.">
            <button
              type="button"
              role="switch"
              aria-checked={emailBills}
              aria-label="Email bill reminders"
              className="switch-control"
              onClick={() => void onSaveEmailSetting({ emailBills: !emailBills })}
            >
              <span className="switch-track" aria-hidden="true">
                <span className="switch-thumb" />
              </span>
              {emailBills ? "On" : "Off"}
            </button>
          </SettingsRow>
        </ProfileSection>

        <ProfileSection title="Your data">
          <SettingsRow
            label="Monthly report"
            hint='Three pages: how the month went, where the money went, and what you owe, own and have due next. Choose "Save as PDF" in the print dialog.'
          >
            <div className="intro-row-controls report-row-controls">
              <select
                className="settings-select"
                aria-label="Month to report on"
                value={reportMonth}
                onChange={(event) => onReportMonthChange(event.target.value)}
              >
                {reportMonthOptions(todayISO()).map((month, index) => (
                  <option key={month} value={month}>
                    {monthLabel(month)}
                    {index === 0 ? " (so far)" : ""}
                  </option>
                ))}
              </select>
              <button
                type="button"
                role="switch"
                aria-checked={reportAppendix}
                className="switch-control"
                onClick={() => onReportAppendixChange(!reportAppendix)}
              >
                <span className="switch-track" aria-hidden="true">
                  <span className="switch-thumb" />
                </span>
                Include every transaction
              </button>
              <button type="button" className="secondary-action" onClick={onDownloadReport} disabled={preparingReport}>
                <Download size={16} />
                {preparingReport ? "Preparing…" : "Download"}
              </button>
            </div>
          </SettingsRow>
          {isOwner === true ? (
            <SettingsRow label="Backups" hint={formatBackupDetail(backupStatus)}>
              <strong>{formatBackupStatus(backupStatus)}</strong>
            </SettingsRow>
          ) : null}
        </ProfileSection>

        <ProfileSection title="Your account">
          <PasswordRow />
          <SettingsRow
            label="Signed in"
            tone="danger"
            hint={profile.email.trim() ? `As ${profile.email.trim()} in this browser.` : "In this browser."}
          >
            <button type="button" className="secondary-action is-danger" onClick={onSignOut}>
              Sign out
            </button>
          </SettingsRow>
          {/* Not for the owner: their account runs the site, and the server refuses it anyway. */}
          {isOwner === false ? <DeleteAccountRow onDeleted={onAccountDeleted} /> : null}
        </ProfileSection>
      </div>
    </div>
  );
}

/**
 * Editing one account, and the only place it can be deleted from.
 *
 * Delete used to sit on the card beside Edit, behind a disclosure. The budget card carries one
 * action, so it moved in here -- where the name and the figures it would take away are already
 * on screen, which is a better place to ask the question from than a row of cards.
 */
export function AccountEditDialog({
  account,
  isDefault = false,
  otherFields = [],
  onClose,
  onSaved,
  onError,
  onDelete
}: {
  account: Account;
  /** Whether Add transaction opens on this account now. */
  isDefault?: boolean;
  /** The fields on the person's other accounts, offered as suggestions. */
  otherFields?: CustomField[][];
  onClose: () => void;
  onSaved: (message: string) => Promise<void> | void;
  onError: (message: string) => void;
  onDelete: () => void;
}) {
  const isCard = account.type === "credit_card";
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState(() => ({
    name: account.name,
    opening: amountInputFromPaise(account.startingBalancePaise),
    limit: account.creditLimitPaise === null ? "" : amountInputFromPaise(account.creditLimitPaise),
    dueDay: account.paymentDueDay ? String(account.paymentDueDay) : "",
    // Blank and zero both mean no alert, which is what an account starts with.
    minimum: account.minimumBalancePaise ? amountInputFromPaise(account.minimumBalancePaise) : "",
    isDefault,
    logo: account.logo
  }));
  /* Kept apart from the draft above on purpose. Everything else in this dialog describes the
     account; this writes a transaction, and it applies when it is pressed rather than riding
     along with Save -- so saving the name twice cannot correct the balance twice. */
  const [fields, setFields] = useState<DraftField[]>(() => toDraftFields(account.customFields));
  const adjustHintId = useId();
  const [adjustment, setAdjustment] = useState("");
  const [adjusting, setAdjusting] = useState(false);

  async function applyAdjustment() {
    const parsed = parseSignedAmount(adjustment);
    if (!parsed) {
      onError(`Type how much to adjust by, as +500 or -500.`);
      return;
    }
    setAdjusting(true);
    try {
      /* The sign means "make the figure on screen move this way", and the figure on screen is
         not the same thing on the two kinds of account. A bank shows what you have, so +500 is
         money arriving. A card shows what you owe, so +500 is 500 more owed -- which in the
         ledger is an outflow on the card, the same shape a purchase has. Writing it the other
         way round would make the hint under the field a lie. */
      const direction = adjustmentDirection(isCard, parsed.direction);
      await Api.createTransaction({
        date: todayISO(),
        accountId: account.id,
        method: isCard ? "credit_card" : "bank_transfer",
        merchant: isCard ? "Outstanding adjustment" : "Balance adjustment",
        typeId: ADJUSTMENT_TYPE_ID,
        subcategoryId: ADJUSTMENT_SUBCATEGORY_ID,
        amountPaise: parsed.paise,
        direction,
        kind: "adjustment"
      });
      const moved = adjustmentShiftPaise(parsed.paise, parsed.direction);
      setAdjustment("");
      await onSaved(
        isCard
          ? `Outstanding adjusted by ${signedAmount(parsed.paise, parsed.direction)}. Now ${formatINRWhole(
              Math.max(account.outstandingPaise + moved, 0)
            )} owed.`
          : `Balance adjusted by ${signedAmount(parsed.paise, parsed.direction)}. Now ${formatINRWhole(
              account.balancePaise + moved
            )}.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : `Could not adjust the ${isCard ? "outstanding" : "balance"}.`);
    } finally {
      setAdjusting(false);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    let openingPaise: number;
    let limitPaise: number | undefined;
    let minimumPaise: number | undefined;
    let customFields: CustomField[];
    try {
      customFields = fromDraftFields(fields);
      openingPaise = strictAmountToPaise(draft.opening, isCard ? "Outstanding" : "Opening balance");
      limitPaise = isCard ? strictAmountToPaise(draft.limit, "Credit limit") : undefined;
      minimumPaise = isCard ? undefined : strictAmountToPaise(draft.minimum, "Minimum balance");
    } catch (err) {
      onError(err instanceof Error ? err.message : "That amount could not be read.");
      return;
    }
    if (draft.name.trim().length < 2) {
      onError("Give the account a name of at least 2 characters.");
      return;
    }
    if (openingPaise < 0 || (limitPaise !== undefined && limitPaise < 0)) {
      onError("Amounts can't be negative.");
      return;
    }
    const typedDueDay = draft.dueDay.trim();
    const dueDay = typedDueDay ? Number.parseInt(typedDueDay, 10) : null;
    if (typedDueDay && (!Number.isInteger(dueDay) || dueDay! < 1 || dueDay! > 31)) {
      onError("Payment due day must be a day of the month, 1 to 31.");
      return;
    }
    if (minimumPaise !== undefined && minimumPaise < 0) {
      onError("A minimum balance can't be negative.");
      return;
    }
    setSaving(true);
    try {
      await Api.updateAccount(account.id, {
        name: draft.name.trim(),
        startingBalancePaise: openingPaise,
        ...(limitPaise !== undefined ? { creditLimitPaise: limitPaise, paymentDueDay: dueDay } : {}),
        ...(minimumPaise !== undefined ? { minimumBalancePaise: minimumPaise } : {}),
        customFields,
        logo: draft.logo
      });
      /* Only when it changed: unticking this account must not clear a default that is another's. */
      if (draft.isDefault !== isDefault) {
        await Api.updateSettings({ defaultAccountId: draft.isDefault ? account.id : null });
      }
      const shift = openingPaise - account.startingBalancePaise;
      const defaultNote =
        draft.isDefault === isDefault
          ? ""
          : draft.isDefault
            ? ` New transactions start on ${draft.name.trim()}.`
            : " New transactions start on the first account.";
      await onSaved(
        (shift === 0
          ? "Account updated."
          : `Account updated. ${isCard ? "Outstanding" : "Balance"} moved by ${signedImpact(shift)}.`) + defaultNote
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not update the account.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <FormDialog title={`Edit ${account.name}`} onClose={onClose}>
      <form className="stack-form account-edit-form" onSubmit={save}>
        <label>
          Name
          <input autoFocus value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
        </label>
        <BrandPicker
          value={draft.logo}
          name={draft.name}
          kinds={isCard ? ["card", "bank"] : ["bank"]}
          onChange={(logo) => setDraft({ ...draft, logo })}
        />
        <label>
          {isCard ? "Opening outstanding" : "Opening balance"}
          <input
            inputMode="decimal"
            value={draft.opening}
            onChange={(event) => setDraft({ ...draft, opening: event.target.value })}
          />
          <small className="field-hint">
            {isCard
              ? "What you owed on this card before your first transaction here. Change it to match your statement."
              : "The balance before your first transaction here. Change it if the app doesn't match your bank."}
          </small>
        </label>
        {isCard && (
          <>
            <label>
              Credit limit
              <input
                inputMode="decimal"
                value={draft.limit}
                onChange={(event) => setDraft({ ...draft, limit: event.target.value })}
              />
            </label>
            <label>
              Payment due day
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={31}
                value={draft.dueDay}
                onChange={(event) => setDraft({ ...draft, dueDay: event.target.value })}
                placeholder="18"
              />
              <small className="field-hint">
                The day the bill is due each month. Leave it blank for no reminder.
              </small>
            </label>
          </>
        )}
        {!isCard && (
          <label>
            Minimum balance
            <input
              inputMode="decimal"
              value={draft.minimum}
              onChange={(event) => setDraft({ ...draft, minimum: event.target.value })}
              placeholder="0"
            />
            <small className="field-hint">
              The app flags this account when it falls below this. Leave it blank for no alert.
            </small>
          </label>
        )}
        <label className="vacation-check">
          <input
            type="checkbox"
            checked={draft.isDefault}
            onChange={(event) => setDraft({ ...draft, isDefault: event.target.checked })}
          />
          Default for new transactions
        </label>
        <CustomFieldsEditor kind="account" value={fields} onChange={setFields} otherRecords={otherFields} />
        <div className="budget-dialog-actions">
          <button type="button" className="secondary-action danger-action" onClick={onDelete} disabled={saving}>
            <Trash2 size={16} />
            Delete
          </button>
          <div className="budget-dialog-close">
            <button type="button" className="secondary-action" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="primary-action" disabled={saving}>
              <Check size={16} />
              {saving ? "Saving..." : "Save"}
            </button>
          </div>
        </div>
      </form>

      {/*
        * Its own form, beside the account's rather than inside it.
        *
        * This block used to sit within the account-edit form, and a field inside a form submits
        * that form on Enter -- so typing "+500" and pressing Enter saved the account, closed the
        * dialog, said "Account updated." and threw the adjustment away without a word. Pressing
        * Apply had always worked; Enter is the ordinary gesture in a form, which is why this
        * read as the feature not working at all.
        *
        * Nested forms are not allowed in HTML, so this is a sibling. Enter in the amount now
        * applies the adjustment, and Enter anywhere in the account's fields still saves the
        * account.
        */}
      <form className="account-adjust" onSubmit={(event) => { event.preventDefault(); void applyAdjustment(); }}>
        <label>
          {isCard ? "Adjust outstanding" : "Adjust balance"}
          <div className="account-adjust-row">
            <input
              inputMode="text"
              value={adjustment}
              onChange={(event) => setAdjustment(event.target.value)}
              placeholder="+500 or -500"
              aria-describedby={adjustHintId}
            />
            <button type="submit" className="secondary-action" disabled={adjusting || !adjustment.trim()}>
              {adjusting ? "Adjusting..." : "Apply"}
            </button>
          </div>
          <small className="field-hint" id={adjustHintId}>
            {isCard
              ? "For when the app and your card statement disagree. The amount is the size of the correction, so +500 means ₹500 more owed and -500 means ₹500 less. It corrects what you have spent on the card; an EMI sitting on the card keeps its own balance and is not touched. It is written as its own transaction, which you can delete to undo it, and it counts as neither spending nor income."
              : "For when the app and your bank disagree. The amount is the size of the correction, so +500 raises the balance by ₹500 and -500 lowers it. It is written as its own transaction, which you can delete to undo it, and it counts as neither spending nor income."}
          </small>
        </label>
      </form>
    </FormDialog>
  );
}

function Panel({
  title,
  action,
  scopeNote,
  foldOnPhone = false,
  children
}: {
  title: string;
  action?: React.ReactNode;
  /**
   * Said when a filter is active and this panel does not obey it.
   *
   * Some figures narrow to one account and some cannot: a month's spending has a per-account
   * answer, a household's net worth does not, and a budget is kept by SubType and knows nothing
   * about accounts at all. Leaving that difference unsaid is what let two "Outflow" figures
   * disagree on one screen while both looked filtered. The panel that ignores the filter now
   * admits it in its own header.
   */
  scopeNote?: string;
  /**
   * Shut on a phone until you ask for it.
   *
   * For a panel that answers "where did it all go" rather than "can I afford this". Measured
   * at 375px, Spending mix alone was 743px of a 2439px Overview -- a third of the page, and
   * three screens of scrolling before Cards, which is the thing you actually check at a till.
   * Folded it costs 44px and still says what it is, and one press opens it.
   *
   * Desktop is untouched: there is room for everything at once there, and the whole point of
   * a dashboard on a laptop is seeing it at once.
   */
  foldOnPhone?: boolean;
  children: React.ReactNode;
}) {
  const phone = usePhoneWidth();
  const header = (
    <>
      <h2>{title}</h2>
      {scopeNote && <span className="panel-scope">{scopeNote}</span>}
      {action && <div className="panel-action">{action}</div>}
    </>
  );

  if (foldOnPhone && phone) {
    return (
      <section className="panel is-foldable">
        <details className="panel-fold">
          <summary className="panel-header">{header}</summary>
          <div className="panel-fold-body">{children}</div>
        </details>
      </section>
    );
  }

  return (
    <section className="panel">
      <div className="panel-header">{header}</div>
      {children}
    </section>
  );
}

/* Editing used to happen in a form parked at the top of the page, so changing a holding near the
   bottom of a long list meant scrolling up to the form and scrolling back down to see what it
   did. The form comes to the item instead. One dialog serves every section. */
/*
 * How far a dialog may travel from the control that opened it.
 *
 * Far enough to read as coming from somewhere, short enough that it is not a flight across the
 * page. Applied as one scale factor over the whole vector so the direction survives -- see the
 * comment at the use site for what happens when it is applied per axis instead.
 */
const MAX_DIALOG_TRAVEL_X = 160;
const MAX_DIALOG_TRAVEL_Y = 200;

/**
 * Where the last press landed.
 *
 * The dialog used to ask `document.activeElement` which control opened it, which sounds right
 * and is not: by the time the dialog has mounted, focus has often moved on, and on these pages
 * the answer came back as the topbar search field. The dialog then grew out of the search box
 * no matter which card was pressed -- the animation ran, looked plausible, and said something
 * false.
 *
 * A pointer press is recorded here instead, at capture time so nothing can stop it first, with
 * the box taken there and then. Keyboard activation is covered by falling back to the focused
 * control, which for a keyboard user is the right answer and is still focused.
 */
let lastPressedBox: { rect: DOMRect; at: number } | null = null;
if (typeof document !== "undefined") {
  document.addEventListener(
    "pointerdown",
    (event) => {
      const control = (event.target as HTMLElement | null)?.closest?.("button, [role=button], a[href]");
      if (control) lastPressedBox = { rect: control.getBoundingClientRect(), at: Date.now() };
    },
    true
  );
}

/** The press that opened this dialog, if it was recent enough to be this one. */
function openerRectForDialog(focused: HTMLElement | null): DOMRect | null {
  if (lastPressedBox && Date.now() - lastPressedBox.at < 800) return lastPressedBox.rect;
  // No recent press: a keyboard user, whose focus really is on the control they activated.
  const viaKeyboard = focused?.closest?.("button, [role=button], a[href]");
  return viaKeyboard ? viaKeyboard.getBoundingClientRect() : null;
}

function FormDialog({
  title,
  onClose,
  wide = false,
  sheet = false,
  footer,
  children
}: {
  title: string;
  onClose: () => void;
  /** For a form laid out in columns -- the entry form has four, and 560px gives it one. */
  wide?: boolean;
  /**
   * Sit on the bottom edge of a phone instead of in the middle of it.
   *
   * Only below 720px, and only for the dialogs that ask: everything else in this application is
   * a centred card that grows from whatever opened it, and one overlay behaving differently for
   * no reason is worse than a thumb reaching a little further. The ledger's filters ask for it
   * because they are a control you work and re-work with one hand while reading the list, which
   * is the case a sheet is actually for.
   */
  sheet?: boolean;
  /** Actions that stay on screen while the fields scroll past them. */
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const titleId = useId();
  const dialog = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
      /* A modal that lets Tab wander out onto the page behind it is not modal. Tab cycles
         inside the dialog instead, wrapping at both ends. */
      if (event.key !== "Tab" || !dialog.current) return;
      const focusable = [...dialog.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )].filter((element) => element.offsetParent !== null);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (!event.shiftKey && (active === last || !dialog.current.contains(active))) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && (active === first || !dialog.current.contains(active))) {
        event.preventDefault();
        last.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  /* Holding the page still while the dialog is open. overflow:hidden alone is ignored by Safari
     on a phone, so the body is pinned at its current offset and put back afterwards -- which is
     also what keeps the page exactly where it was when the dialog closes. */
  useEffect(() => {
    const offset = window.scrollY;
    const body = document.body;
    const before = {
      position: body.style.position,
      top: body.style.top,
      width: body.style.width,
      overflow: body.style.overflow
    };
    body.style.position = "fixed";
    body.style.top = `-${offset}px`;
    body.style.width = "100%";
    body.style.overflow = "hidden";
    /* Whatever was focused when the dialog opened -- the Edit button, almost always -- gets the
       focus back when it closes, so the keyboard does not land back at the top of the page. */
    const opener = document.activeElement as HTMLElement | null;

    /*
     * The dialog grows out of whatever opened it.
     *
     * Every one of these dialogs is reached by pressing something that is already on screen and
     * already shows the figures being corrected -- an account card, a loan, a holding, a row in
     * the ledger. Sheeting up from the bottom of the window says nothing about which of them you
     * pressed, and on a page of near-identical cards that is the one thing worth saying. So the
     * panel starts at the opener's place and arrives at its own, and closing puts the focus back
     * on that same control, which it already did.
     *
     * Measured before the body is pinned below, because pinning moves everything. Clamped,
     * because an opener near the edge of a long page would otherwise fling the panel across the
     * screen: the point is to show which thing was pressed, not to travel the true distance.
     * No opener, or one with no box, falls through to the ordinary sheet.
     */
    const sheet = dialog.current;
    const from = openerRectForDialog(opener);
    let frame = 0;
    if (sheet && from && from.width > 0 && from.height > 0) {
      /* The attribute marks "this dialog knows where it came from" and is set either way: under
         reduced motion the stylesheet answers it with a plain fade instead of a journey. Setting
         it only when movement was allowed left that reduced-motion rule unreachable, which the
         first capture caught -- a reduced path nobody can get to is not a reduced path. */
      if (prefersReducedMotion()) {
        sheet.dataset.grown = "true";
      } else {
        /*
         * Measured a frame late, and held invisible until then.
         *
         * Read in the mounting tick, the panel reported a centre two hundred pixels below where
         * it actually comes to rest -- the backdrop had not finished laying out -- so every
         * dialog on a phone set off in the same wrong direction from a target that was not
         * there. One frame of an invisible panel costs nothing anybody can see; a journey
         * computed against the wrong destination costs the whole point of it.
         */
        sheet.style.opacity = "0";
        frame = window.requestAnimationFrame(() => {
          const to = sheet.getBoundingClientRect();
          const dx = from.left + from.width / 2 - (to.left + to.width / 2);
          const dy = from.top + from.height / 2 - (to.top + to.height / 2);
          /*
           * One factor for the whole vector, not a limit per axis.
           *
           * Clamping x and y separately shortened the journey and bent it: an opener past the
           * limit on both axes landed on exactly (-160, -200) whatever its real direction, so
           * on a page of near-identical cards every card above the dialog started from one
           * point and every card below from another. The cue that says WHICH card was pressed
           * collapsed into a cue that says above or below -- which is the one thing this
           * animation exists to do, done wrong. Scaling the vector keeps its direction.
           *
           * Whole pixels, because the panel is full of figures and type rasterised off the grid
           * is softer than type on it.
           */
          const reach = Math.min(1, MAX_DIALOG_TRAVEL_X / Math.abs(dx), MAX_DIALOG_TRAVEL_Y / Math.abs(dy));
          sheet.style.setProperty("--from-x", `${Math.round(dx * reach)}px`);
          sheet.style.setProperty("--from-y", `${Math.round(dy * reach)}px`);
          sheet.dataset.grown = "true";
          sheet.style.opacity = "";
        });
      }
    }

    dialog.current?.focus({ preventScroll: true });
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      body.style.position = before.position;
      body.style.top = before.top;
      body.style.width = before.width;
      body.style.overflow = before.overflow;
      window.scrollTo(0, offset);
      opener?.focus?.({ preventScroll: true });
    };
  }, []);

  /* Through a portal onto the body, not into the page. A page that is mid-transition carries a
     transform, and a transform makes its subtree the containing block for position:fixed -- which
     put the first version of this dialog a page and a half above the top of the screen. */
  const content = (
    <div
      className={`modal-backdrop form-dialog-backdrop${sheet ? " is-sheet-backdrop" : ""}`}
      role="presentation"
      ref={leaveOnUnmount}
      /* mousedown rather than click: a drag that starts on a field and ends on the backdrop
         should not throw the form away. */
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className={`form-dialog${wide ? " is-wide" : ""}${sheet ? " is-sheet" : ""}${footer ? " has-footer" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        ref={dialog}
        tabIndex={-1}
      >
        <div className="form-dialog-header">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label={`Close ${title}`}>
            <X size={18} />
          </button>
        </div>
        <div className="form-dialog-body">{children}</div>
        {footer && <div className="form-dialog-footer">{footer}</div>}
      </div>
    </div>
  );

  // There is no body to portal onto while this is being rendered to a string off the browser.
  return typeof document === "undefined" ? content : createPortal(content, document.body);
}


function SummaryCard({
  label,
  value,
  icon,
  tone = "neutral",
  note,
  countPaise,
  valueClassName
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  tone?: "neutral" | "warning" | "good";
  note?: React.ReactNode;
  /** When given, the figure counts up to this amount (the formatted `value` stays the accessible text). */
  countPaise?: number;
  /** Colours the figure itself, for cards whose meaning follows the sign of the number. */
  valueClassName?: string;
}) {
  return (
    <div className={`summary-card ${tone}`} style={{ "--chars": Math.max(value.length, 6) } as React.CSSProperties}>
      <span>{icon}</span>
      <div>
        <p>{label}</p>
        {/*
          * The figure is the actual amount, not a rounding of it.
          *
          * This showed short scale -- "₹6.76 L" -- and put the real number in a `title`, which
          * is to say behind a hover. On the device this product is built around there is no
          * hover, so a sighted person on a phone could never see what they had; the number was
          * reachable only by mouse or by screen reader. Measured at 375px, the tiles are 116
          * to 142px wide and "₹6,75,636" wants 70, so the shortening was buying 18px that
          * nothing needed. The short form is still there for anywhere genuinely narrow.
          */}
        <strong className={valueClassName}>
          {countPaise === undefined ? value : <CountUp paise={countPaise} label={value} />}
        </strong>
        {note}
      </div>
    </div>
  );
}

/** A money figure that counts up to its value when it first appears or changes. */
function CountUp({ paise, label }: { paise: number; label: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  /*
   * The figure that counts up has to land on the label beside it.
   *
   * The comment here used to claim the two could not disagree, and they did. The label is
   * whatever the caller formatted -- whole rupees, for every headline tile in this app -- while
   * the animation always used `formatINR`, which shows paise whenever the amount has any. So a
   * tile asked for "Rs 2,21,380" and painted "Rs 2,21,379.79", and the rounding the ledger
   * totals were given months ago reached the screen reader and not the screen. The owner
   * reported that figure twice and I twice called it a stale bundle.
   *
   * The precision now comes from the label: no decimal point in it, no decimals in the count.
   * Whatever the caller formatted is what the tile ends on, which is what was always promised.
   */
  useCountUp(ref, paise, countFormatterFor(label, paise));
  return (
    <>
      <span className="visually-hidden">{label}</span>
      <span ref={ref} aria-hidden="true" className="count-up" />
    </>
  );
}

/**
 * The figure in the middle of a ring, counting up to itself.
 *
 * SVG has no span to hide behind, so the accessible name is carried by the chart's own
 * aria-label and this text is marked decorative: a screen reader would otherwise read a number
 * that is still moving.
 */
function CountUpText({
  paise,
  /* Not `format`: SVG has an attribute of that name, so the prop would be handed to the element. */
  formatValue,
  ...props
}: { paise: number; formatValue: (value: number) => string } & React.SVGProps<SVGTextElement>) {
  const ref = useRef<SVGTextElement>(null);
  useCountUp(ref, paise, formatValue);
  return <text {...props} ref={ref} aria-hidden="true" />;
}

function ChangeVsLastMonth({
  current,
  previous,
  comparison,
  higherIsGood
}: {
  current: number;
  previous: number;
  comparison: Overview["comparison"];
  higherIsGood: boolean;
}) {
  // Nothing to compare against; a percentage off zero would be meaningless.
  if (previous <= 0) return null;
  const [year, month] = comparison.month.split("-").map(Number);
  const shortMonth = new Date(year, month - 1, 1).toLocaleDateString("en-IN", { month: "short" });
  const days = comparison.throughDay === 1 ? "1" : `1-${comparison.throughDay}`;
  const period = comparison.partial ? `${days} ${shortMonth}` : shortMonth;
  const change = Math.round(((current - previous) / previous) * 100);
  if (change === 0) {
    return <small className="summary-change">Same as {period}</small>;
  }
  const up = change > 0;
  const good = up === higherIsGood;
  return (
    <small className={`summary-change ${good ? "good" : "bad"}`} title={`${formatINR(previous)} over ${period}`}>
      {up ? "↑" : "↓"} {Math.abs(change)}% vs {period}
    </small>
  );
}


function Metric({ label, value, warning = false }: { label: string; value: string; warning?: boolean }) {
  return (
    <div className={`metric ${warning ? "warning" : ""}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

/**
 * `art` is for a page meeting someone before they have added anything: one object from the
 * household this page keeps track of (the steel tin for a budget, the passbook for investments).
 * Never on an error, a filter that matched nothing or an empty period -- a picture there would
 * read as all being well. Decorative, so it carries no alt text; the sentence says it all.
 */
function EmptyState({ text, art }: { text: string; art?: string }) {
  if (!art) return <div className="empty-state">{text}</div>;
  return (
    <div className="empty-state has-art">
      <img className="empty-art" src={art} alt="" width={128} height={128} decoding="async" />
      <p>{text}</p>
    </div>
  );
}

/**
 * A panel whose data did not arrive.
 *
 * Distinct from an empty state on purpose. An empty state says something about the reader's
 * data -- "add budget lines" -- and saying that when the request failed is a lie that invites
 * them to re-enter data they already have. This says something about the request, names the
 * reason, and offers the one action that can help.
 *
 * role="alert" because it replaces content the reader was waiting for, and a screen reader that
 * was told "loading" needs to hear that it stopped.
 */
function PanelError({ title, reason, onRetry }: { title: string; reason: string; onRetry: () => void }) {
  return (
    <div className="panel-error" role="alert">
      <CircleAlert size={18} />
      <div>
        <strong>{title}</strong>
        {reason ? <small>{reason}</small> : null}
      </div>
      <button type="button" className="secondary-action" onClick={onRetry}>
        Retry
      </button>
    </div>
  );
}

function PanelLoader({ label }: { label: string }) {
  return (
    <div className="skeleton-block" role="status" aria-busy="true">
      <span className="visually-hidden">{label}</span>
      <span className="skeleton-line" />
      <span className="skeleton-line" />
      <span className="skeleton-line" />
      <span className="skeleton-line" />
    </div>
  );
}

/**
 * A short look at the app, shown once on a new install and replayable from Profile. Muted so the
 * browser lets it start, and always skippable.
 */
/*
 * The words over the intro film, one per shot. The film itself carries no text: AI footage cannot
 * letter reliably, and words set by the app stay sharp and in its own type.
 */
const INTRO_CAPTIONS = [
  { from: 0.5, to: 4.2, title: "Every account and card, in one place", body: "Bank accounts, credit cards and food cards, with what each holds today" },
  { from: 4.9, to: 8.5, title: "See where the month went", body: "Every spend has its category, and a budget warns before it is crossed" },
  { from: 9.2, to: 12.8, title: "The household notebook, kept for you", body: "Loans, EMIs, SIPs and investments, each with what is left and what it is worth" },
  { from: 13.5, to: 18, title: "Know what is due before it is due", body: "Bills, EMIs and AutoPay, soonest first" }
];

function IntroVideo({ onClose }: { onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [caption, setCaption] = useState(-1);
  // Closing is a handoff, not an unmount: the overlay plays itself out and then goes.
  const [leaving, setLeaving] = useState(false);
  const leave = useCallback(() => setLeaving(true), []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") leave();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [leave]);

  // The film now plays on every open, so it must never be the thing standing in the way.
  // If it cannot start within a few seconds -- blocked request, decode failure, a stalled
  // network -- it hands off by itself rather than leaving a dark rectangle on screen.
  useEffect(() => {
    const watchdog = window.setTimeout(() => {
      const video = videoRef.current;
      if (!video || video.readyState < 3 || (video.paused && video.currentTime === 0)) leave();
    }, 4000);
    return () => window.clearTimeout(watchdog);
  }, [leave]);

  // Belt and braces: if the leaving animation never reports back, close anyway.
  useEffect(() => {
    if (!leaving) return;
    const fallback = window.setTimeout(onClose, 900);
    return () => window.clearTimeout(fallback);
  }, [leaving, onClose]);

  return (
    <div
      className={`intro-overlay${leaving ? " is-leaving" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="What Financial Tracker does"
      onAnimationEnd={(event) => {
        if (leaving && event.target === event.currentTarget) onClose();
      }}
    >
      <div className="intro-frame">
        <video
          ref={videoRef}
          className="intro-video"
          src="/intro.mp4"
          autoPlay
          muted
          playsInline
          preload="auto"
          onTimeUpdate={(event) => {
            const time = event.currentTarget.currentTime;
            setCaption(INTRO_CAPTIONS.findIndex((line) => time >= line.from && time < line.to));
          }}
          onEnded={leave}
          onError={leave}
          onStalled={leave}
        />
        {caption >= 0 && (
          <div className="intro-caption" key={caption} aria-live="polite">
            <strong>{INTRO_CAPTIONS[caption].title}</strong>
            <span>{INTRO_CAPTIONS[caption].body}</span>
          </div>
        )}
        <div className="intro-actions">
          <button type="button" className="primary-action" onClick={leave}>
            Skip
          </button>
        </div>
      </div>
    </div>
  );
}

function FullScreenState({
  icon,
  title,
  detail
}: {
  icon: React.ReactNode;
  title: string;
  detail?: string;
}) {
  return (
    <div className="fullscreen-state">
      <div>{icon}</div>
      <h1>{title}</h1>
      {detail && <p>{detail}</p>}
    </div>
  );
}

function ConfirmModal({
  request,
  onCancel,
  onDone
}: {
  request: ConfirmRequest;
  onCancel: () => void;
  onDone: () => void;
}) {
  const [working, setWorking] = useState(false);

  async function confirm() {
    setWorking(true);
    try {
      await request.onConfirm();
      onDone();
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" ref={leaveOnUnmount}>
      <div className={`confirm-modal ${request.tone === "danger" ? "danger" : ""}`} role="dialog" aria-modal="true">
        <div className="confirm-icon">
          <Trash2 size={20} />
        </div>
        <div>
          <h2>{request.message}</h2>
          {request.detail && <p>{request.detail}</p>}
        </div>
        <div className="confirm-actions">
          <button className="secondary-action" onClick={onCancel} disabled={working}>
            Cancel
          </button>
          <button className="primary-action danger-confirm" onClick={confirm} disabled={working}>
            {working ? "Working..." : request.confirmLabel ?? "Confirm"}
          </button>
        </div>
      </div>
    </div>
  );
}

function monthEndForInput(month: string) {
  const [year, monthIndex] = month.split("-").map(Number);
  const date = new Date(year, monthIndex, 0);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("-");
}

// Splits and refunds depend on other records (split lines, the original purchase), so a
// one-tap copy can't reproduce them faithfully, so those are left to the normal form.
// Money back only makes sense for something that was paid out: not transfers or card bills.
function shiftMonth(month: string, count: number) {
  const [year, monthIndex] = month.split("-").map(Number);
  const date = new Date(year, monthIndex - 1 + count, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/** One-tap periods for Reports: step month by month, or jump to the ranges people ask about. */
function ReportPeriodBar({
  from,
  to,
  onChange
}: {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
}) {
  const [customOpen, setCustomOpen] = useState(false);
  const thisMonth = todayISO().slice(0, 7);
  const anchorMonth = (from || `${thisMonth}-01`).slice(0, 7);
  const isWholeMonth = from === `${anchorMonth}-01` && to === monthEndForInput(anchorMonth);
  const thisYear = Number(thisMonth.slice(0, 4));
  /* This year so far is a whole year as far as stepping goes: back from it is all of the one before. */
  const yearRange = (year: number) => [`${year}-01-01`, year === thisYear ? monthEndForInput(thisMonth) : `${year}-12-31`] as const;
  const anchorYear = Number(anchorMonth.slice(0, 4));
  const isWholeYear = !isWholeMonth && from === yearRange(anchorYear)[0] && to === yearRange(anchorYear)[1];
  const step = (by: number) => {
    if (isWholeYear) return onChange(...yearRange(anchorYear + by));
    const month = shiftMonth(anchorMonth, by);
    onChange(`${month}-01`, monthEndForInput(month));
  };
  const presets = [
    { label: "This month", from: `${thisMonth}-01`, to: monthEndForInput(thisMonth) },
    { label: "Last month", from: `${shiftMonth(thisMonth, -1)}-01`, to: monthEndForInput(shiftMonth(thisMonth, -1)) },
    { label: "Last 3 months", from: `${shiftMonth(thisMonth, -2)}-01`, to: monthEndForInput(thisMonth) },
    { label: "This year", from: yearRange(thisYear)[0], to: yearRange(thisYear)[1] },
    { label: "Last year", from: yearRange(thisYear - 1)[0], to: yearRange(thisYear - 1)[1] }
  ];
  // The first that fits: in January, this month and this year are the same days.
  const activePreset = presets.find((preset) => preset.from === from && preset.to === to);

  const matchesAPreset = Boolean(activePreset) || isWholeMonth || isWholeYear;

  return (
    <div className="report-period-bar">
      <div className="report-month-stepper">
        <button type="button" className="icon-button" aria-label={isWholeYear ? "Previous year" : "Previous month"} onClick={() => step(-1)}>
          <ChevronLeft size={18} />
        </button>
        <strong>
          {isWholeMonth ? formatMonth(anchorMonth) : isWholeYear ? anchorYear : activePreset?.label ?? "Custom range"}
        </strong>
        <button
          type="button"
          className="icon-button"
          aria-label={isWholeYear ? "Next year" : "Next month"}
          disabled={isWholeYear ? anchorYear >= thisYear : anchorMonth >= thisMonth && isWholeMonth}
          onClick={() => step(1)}
        >
          <ChevronRight size={18} />
        </button>
      </div>
      <div className="report-presets" role="group" aria-label="Report period">
        {presets.map((preset) => {
          const active = preset === activePreset;
          return (
            <button
              key={preset.label}
              type="button"
              className={`filter-chip${active ? " active" : ""}`}
              aria-pressed={active}
              onClick={() => onChange(preset.from, preset.to)}
            >
              {preset.label}
            </button>
          );
        })}
        {/*
          * The exact range, as the last pill rather than as two date fields above everything.
          *
          * It lights up on its own when the dates match no preset, so a range arrived at from
          * a link or a back button is not silently unlabelled -- and opening it is one tap,
          * which is the right cost for the thing asked for least.
          */}
        <button
          type="button"
          className={`filter-chip${customOpen || !matchesAPreset ? " active" : ""}`}
          aria-pressed={customOpen || !matchesAPreset}
          aria-expanded={customOpen}
          onClick={() => setCustomOpen((open) => !open)}
        >
          Custom range
        </button>
      </div>
      {(customOpen || !matchesAPreset) && (
        <div className="report-custom-range">
          <label>
            From
            <input
              type="date"
              min={EARLIEST_DATE}
              max={LATEST_DATE}
              value={from}
              onChange={(event) => onChange(event.target.value, to)}
            />
          </label>
          <label>
            To
            <input
              type="date"
              min={EARLIEST_DATE}
              max={LATEST_DATE}
              value={to}
              onChange={(event) => onChange(from, event.target.value)}
            />
          </label>
        </div>
      )}
    </div>
  );
}

function previousMonthOf(month: string) {
  const [year, monthIndex] = month.split("-").map(Number);
  const date = new Date(year, monthIndex - 2, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function canRefund(transaction: Transaction) {
  return (
    transaction.direction === "outflow" &&
    transaction.status !== "split" &&
    transaction.sharedWith.length === 0 &&
    transaction.refundedPaise < transaction.amountPaise &&
    (transaction.kind === "expense" || transaction.kind === "investment" || transaction.kind === "emi")
  );
}

function canAddAgain(transaction: Transaction) {
  return transaction.status !== "split" && transaction.kind !== "refund" && transaction.kind !== "reversal";
}

function draftFromTransaction(
  transaction: Transaction,
  categoryTypes: CategoryType[],
  accounts: Account[]
): TransactionEditDraft {
  const fallbackType = typeForKind(categoryTypes, transaction.kind);
  return {
    id: transaction.id,
    date: transaction.date,
    accountId: transaction.accountId,
    kind: transaction.kind,
    method: transaction.method,
    merchant: transaction.merchant ?? "",
    note: transaction.note ?? "",
    typeId: transaction.typeId ?? fallbackType?.id ?? "",
    subcategoryId: transaction.subcategoryId ?? "",
    amount: (transaction.amountPaise / 100).toFixed(2),
    transferAccountId:
      transaction.transferAccountId ??
      (transaction.subcategoryId === SELF_TRANSFER_SUBCATEGORY_ID
        ? ""
        : accounts.find((account) => account.type === "credit_card")?.id ?? ""),
    loanId: transaction.loanId ?? "",
    loanPaymentType: transaction.loanPaymentType ?? "emi",
    subscriptionId: transaction.subscriptionId ?? "",
    investmentId: transaction.investmentId ?? "",
    units: transaction.investmentQuantity == null ? "" : String(transaction.investmentQuantity),
    vacationId: transaction.vacationId ?? "",
    lentLoanId: transaction.lentLoanId ?? "",
    split: splitFromBill(transaction),
    cardEmiPaise: transaction.cardEmiPaise
  };
}

function flattenSubcategories(categoryTypes: CategoryType[]): Category[] {
  return categoryTypes.flatMap((type) =>
    type.subcategories.map((subcategory) => subcategoryToCategory(subcategory))
  );
}

function preferredType(categoryTypes: CategoryType[], behavior: TaxonomyBehavior) {
  return categoryTypes.find((type) => type.behavior === behavior);
}

function typeForKind(categoryTypes: CategoryType[], kind: TransactionKind) {
  return categoryTypes.find((type) => type.behavior === behaviorForKind(kind));
}

function behaviorForKind(kind: TransactionKind): TaxonomyBehavior {
  if (kind === "income") return "income";
  if (kind === "investment") return "investment";
  if (kind === "emi") return "loan";
  if (kind === "transfer") return "transfer";
  if (kind === "card_payment") return "card_payment";
  if (kind === "refund" || kind === "reversal") return "refund";
  if (kind === "adjustment") return "adjustment";
  return "expense";
}

function subcategoryToCategory(subcategory: Subcategory): Category {
  return {
    id: subcategory.id,
    name: subcategory.name,
    icon: subcategory.icon,
    color: subcategory.color,
    isSystem: subcategory.isSystem,
    isLocked: subcategory.isLocked,
    sortOrder: subcategory.sortOrder
  };
}

function typeToCategory(type: CategoryType | MonthlyReport["types"][number]): Category {
  const id = "typeId" in type ? type.typeId : type.id;
  return {
    id,
    name: type.name,
    icon: type.icon,
    color: type.color,
    isSystem: "isSystem" in type ? type.isSystem : true,
    isLocked: "isLocked" in type ? type.isLocked : false,
    sortOrder: "sortOrder" in type ? type.sortOrder : 0
  };
}

function selfTransferTargetAccounts(accounts: Account[], sourceAccountId: string) {
  return accounts.filter((account) => account.type === "bank" && account.id !== sourceAccountId);
}

function isSelfTransfer(transaction: Transaction) {
  return transaction.subcategoryId === SELF_TRANSFER_SUBCATEGORY_ID && Boolean(transaction.transferAccountId);
}

/** Up is good, down is danger, exactly unchanged is ordinary text (white would vanish in light mode). */
/**
 * One segment per credit card that owes money: the amount outstanding, carrying the card's limit so
 * the bar view can draw it as utilisation rather than against the biggest card.
 */
/** Distinct colours for items that would otherwise share one colour, such as holdings of one type. */
const segmentPalette = ["#3a55b4", "#0f766e", "#b45309", "#9333ea", "#be123c", "#0891b2", "#4d7c0f", "#a21caf"];

/** The holdings of one type, each with its own colour so the slices can be told apart. */
/**
 * Which group a holding sits in on the Investments page: its built-in type, or the kind the owner
 * named for it. Two Silver holdings share a group; a Silver one and an old "Other" one do not.
 */
function investmentKindId(item: Investment) {
  return item.subcategoryId ? `kind:${item.subcategoryId}` : item.type;
}

/**
 * The kinds that hold something, in the page's order: the built-in types first, then the kinds the
 * owner named in the order they first appear, then any older holding filed under Other.
 *
 * A named kind takes its name from its SubType. Its colour is the next one of the chart's own
 * that no built-in type uses, because a kind made in the form takes the Investment Type's blue,
 * which is already Mutual Funds' -- two slices of one colour would read as one.
 */
function investmentKinds(investments: Investment[]) {
  const builtIn = INVESTMENT_TYPES.filter(
    (type) => type.id !== "other" && investments.some((item) => !item.subcategoryId && item.type === type.id)
  ).map((type) => ({ id: type.id as string, label: type.label as string, icon: type.icon as string, color: type.color as string }));
  const taken = new Set<string>(INVESTMENT_TYPES.map((type) => type.color));
  const spare = segmentPalette.filter((color) => !taken.has(color));
  const named: Array<{ id: string; label: string; icon: string; color: string }> = [];
  for (const item of investments) {
    if (!item.subcategoryId || named.some((kind) => kind.id === investmentKindId(item))) continue;
    named.push({ id: investmentKindId(item), label: item.typeLabel, icon: item.icon, color: spare[named.length % spare.length] });
  }
  const other = investments.some((item) => !item.subcategoryId && item.type === "other")
    ? [{ id: "other", label: "Other", icon: "wallet", color: "#64748b" }]
    : [];
  return [...builtIn, ...named, ...other];
}

function holdingSegments(investments: Investment[], typeId: string): DonutSegment[] {
  return investments
    .filter((item) => investmentKindId(item) === typeId && item.currentValuePaise > 0)
    .sort((a, b) => b.currentValuePaise - a.currentValuePaise)
    .map((item, index) => ({
      id: item.id,
      name: item.name,
      color: segmentPalette[index % segmentPalette.length],
      amountPaise: item.currentValuePaise
    }));
}

/** One segment per kind that holds something: all stocks together, all the Silver together. */
function investmentTypeSegments(investments: Investment[]): DonutSegment[] {
  return investmentKinds(investments).map((type) => ({
    id: type.id,
    name: type.label,
    color: type.color,
    amountPaise: investments
      .filter((item) => investmentKindId(item) === type.id)
      .reduce((sum, item) => sum + item.currentValuePaise, 0)
  }))
    .filter((segment) => segment.amountPaise > 0)
    .sort((a, b) => b.amountPaise - a.amountPaise);
}

function cardUtilisationSegments(accounts: Account[]): DonutSegment[] {
  const palette = ["#3a55b4", "#b45309", "#0f766e", "#9333ea", "#be123c", "#15803d"];
  return accounts
    .filter((account) => account.type === "credit_card" && account.outstandingPaise > 0)
    .sort((a, b) => b.outstandingPaise - a.outstandingPaise)
    .map((account, index) => ({
      id: account.id,
      name: account.name,
      color: palette[index % palette.length],
      amountPaise: account.outstandingPaise,
      maxPaise: account.creditLimitPaise ?? undefined
    }));
}

function gainToneClass(paise: number) {
  if (paise > 0) return "amount-in";
  if (paise < 0) return "amount-out";
  return "amount-flat";
}

function signedImpact(paise: number) {
  if (paise === 0) return formatINR(0);
  return `${paise > 0 ? "+" : "-"}${formatINR(Math.abs(paise))}`;
}

/** The same, in whole rupees, for a headline tile that has no room for paise. */
function signedImpactWhole(paise: number) {
  if (paise === 0) return formatINRWhole(0);
  return `${paise > 0 ? "+" : "-"}${formatINRWhole(Math.abs(paise))}`;
}

function formatShare(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0%";
  if (value < 1) return "<1%";
  if (value < 10) return `${Math.round(value * 10) / 10}%`;
  return `${Math.round(value)}%`;
}

function amountInputFromPaise(paise: number) {
  return (paise / 100).toFixed(2);
}

function parseRateToBps(value: string) {
  const normalized = value.replace("%", "").trim();
  const rate = Number.parseFloat(normalized);
  if (!Number.isFinite(rate) || rate < 0) {
    throw new Error("Enter a valid interest rate.");
  }
  return Math.round(rate * 100);
}

function rateInputFromBps(bps: number) {
  return String(Math.round((bps / 100) * 100) / 100);
}

function formatRateFromBps(bps: number) {
  return `${rateInputFromBps(bps)}%`;
}

function loanProgressPercent(loan: Loan) {
  const principal = safePaise(loan.principalAmountPaise);
  if (principal <= 0) return 0;
  return Math.min(Math.max((loanPrincipalPaidValue(loan) / principal) * 100, 0), 100);
}

function safePaise(value: number | null | undefined) {
  return Number.isFinite(value) ? Number(value) : 0;
}

function loanOutstandingValue(loan: Loan) {
  return safePaise(loan.outstandingPaise);
}

function loanPrincipalPaidValue(loan: Loan) {
  const direct = safePaise(loan.principalPaidPaise);
  if (direct > 0) return direct;
  return Math.max(safePaise(loan.principalAmountPaise) - loanOutstandingValue(loan), 0);
}

function loanInterestPaidValue(loan: Loan) {
  return safePaise(loan.interestPaidPaise);
}

function accountIconForType(type: Account["type"], size = 16) {
  if (type === "credit_card") return <CreditCard size={size} />;
  if (type === "food_card") return <Utensils size={size} />;
  return <Landmark size={size} />;
}

function accountTypeLabel(type: Account["type"]) {
  if (type === "credit_card") return "Credit card";
  if (type === "food_card") return "Food card";
  return "Bank account";
}


function creditUtilization(account: Account) {
  const limit = account.creditLimitPaise ?? 0;
  if (account.type !== "credit_card" || limit <= 0) {
    return 0;
  }
  return Math.min(Math.max(Math.round((account.outstandingPaise / limit) * 100), 0), 100);
}

function formatBackupStatus(status: BackupStatus | null) {
  if (!status) return "Unknown";
  return status.managedBy === "host" ? "Kept by the database host" : "Not being kept";
}

function formatBackupDetail(status: BackupStatus | null) {
  if (!status) return "The app could not reach the database to ask.";
  return status.managedBy === "host"
    ? "The database is hosted, and its host takes the backups. The app does not copy it, and could not: a hosted database does not hand a client its own storage."
    : "This database is running locally and nothing is backing it up.";
}

/* Exported for the gate verifier in .unlazy/forms-19, which renders these to static markup to
   check what a page shows before anything has been clicked. Nothing else imports them. */
export {
  AccountForm,
  AccountsPage,
  consolidateDonutSegments,
  BudgetPlannerPage,
  CategoriesPage,
  FormDialog,
  InvestmentForm,
  InvestmentsPage,
  LedgerRow,
  LoanForm,
  LoansPage,
  SubscriptionCard,
  SubscriptionForm,
  SubscriptionsPage,
  TransactionsPage,
  navItems,
  VacationForm,
  WhatsNewPage,
  VacationsPage
};
