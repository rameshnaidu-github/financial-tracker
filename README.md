# Financial Tracker

A personal finance tracker for one household's real money: accounts and cards, budgets, loans and EMIs,
investments that pay you back, subscriptions that pay themselves, and reports that agree with each other.

It runs two ways from the same code. **Hosted**, so it opens on a phone like any other site: the app is
deployed to Vercel and keeps its data in a hosted Postgres database, behind a sign-in. **On your own machine**,
where it starts an in-process Postgres under `data/` and reaches nothing outside the project. Which one you get
is decided by a single environment variable, `DATABASE_URL`.

![Financial Tracker overview: available cash, this month's spending mix and budget guardrails](assets/screenshots/overview.png)

> The screenshot uses a made-up household's figures.

## Features

### Every day

- **Create account** from the sign-in page: anyone with the link can make one with a name, email and password,
  and is signed straight in to a ledger that is theirs alone.
- **Welcome tour** for a new account: six stops that light up the real controls (Record, Overview, Transactions,
  the Plan and Own & owe sections, Profile) with a line on each. Shown once; Take the tour again in the FAQ replays it.
- **Getting started** on a new account's Overview: four steps (a first transaction, a budget, an AutoPay, a second
  account) that tick themselves from what you have actually done, with a button to each, until you put it away.
  Pages such as Budgets, AutoPay and Loans also say in one line what they are for on your first visit.
- **Forgot password?** on the sign-in page emails a link to choose a new one; it works once, for 30 minutes, and
  signs out every other device. Shown only where the site can send email (see Deploying it).
- **Delete account** in Profile removes your account and everything in it, after asking for your password.
- **Overview**: available cash on a seal that fills in as the month goes, card outstanding, outflow and inflow,
  the month's spending mix, budget guardrails, cashflow, net worth, asset allocation and an emergency-fund
  runway. A bell lists only what needs attention: a card near your own alert level, an EMI, bill, AutoPay or
  premium due soon (and gone once it is paid), a policy about to lapse, transactions with no category, a budget
  over or on course to go over, three days with nothing recorded (a tap opens Add transaction), and a payment
  that repeats every month and could be tracked as an AutoPay.
- **Milestones** on Overview, one at a time and once each: a loan past halfway, three quarters or paid off, net
  worth past a round figure, every budget held last month, a goal reached. Put away on every device.
- **Record** a spend from anywhere. On a phone it sits in the middle of the bottom bar. Add transaction opens
  on your default account, suggests shops from your own history as you type (picking one brings back the
  SubType it was last recorded under, if none is chosen yet), and can make a new SubType, such as Silver,
  without leaving the form.
- **Speak** a transaction: tap the microphone, say "I paid 300 rupees from HDFC on groceries", and a card comes
  back filled in to check and save. Nothing is added until you tap Save. It asks when two of your accounts fit, and
  opens the full form for a transfer, a card bill or anything else the card does not cover. Needs an OpenAI key
  (see Deploying); without one the microphone is not shown.
- **Transactions**: a ruled ledger grouped by day, with search (shop, SubType or amount), Type, SubType and
  date filters (a sheet from the bottom on a phone), an uncategorised-only view, CSV export of what the
  filters show, undo after delete, add again, and multi-select delete. Money out, Money in and Net above the
  list cover this month, or the dates you set, and count what Reports counts: a card purchase once, when it is bought,
  and not again when the bill is paid. **Calendar** shows the same filters as a month: what each day
  came to, money in less money out, green when ahead and red when behind, and a day's transactions beside it, each with the list's
  Edit and Refund.
- **Refunds** tied to the purchase they came from, so money back reduces that purchase's category instead of
  counting as income.
- **Self transfers** between your own accounts move both balances and count as neither spending nor income.
- **Simple mode**, for a phone: Overview, Transactions, Budget Planner and Accounts, with less on each.
- **Logos** for close to 300 Indian banks, cards, payment apps, brokers, fund houses, insurers, utilities,
  fuel, subscriptions, shops, food, travel and health brands, recognised from an account's, a subscription's,
  a policy's or a merchant's name and shown wherever it appears: account cards, card faces, ledger rows,
  loans, EMIs, insurance policies and calendars. Pick another, or none, under Logo. The files ship with the
  app in `public/brands/`; `node scripts/fetch-brand-logos.mjs` remakes them from the list in `shared/brands.ts`.

### Planning

- **Budget Planner**: monthly budgets per SubType with usage, a month-end projection and early warnings. A new
  month can copy last month's plan in one press; the offer shows only while some of last month's lines are missing.
- **Goals**: a target, a rank (1 matters most), an optional date, and what fills it: a bank account's balance, an
  investment's value, or an amount you update. Each says what a month gets you there. They are listed by rank, and
  Overview shows the first three.
- **Reports**: inflow, outflow and savings, an outflow mix and per-Type breakdowns for any month, year or range.
  Trends draws a line for every Type, or every SubType of one, by week, month or year, and Budget vs actual a line
  for every budget against one budget line. Any year on record can be seen month by month, as lines and as a table.
- **Monthly report**: one month on three A4 pages, to print or save as a PDF from Profile. The four figures
  that matter, up to three plain sentences on what stood out, six months of money in and out, and a health check
  (savings rate, EMIs against income, months of spending in the bank); then spending by SubType against the
  three-month average, budgets and the biggest one-off payments; then loans, cards, savings, investments and
  insurance, and what falls due next month. Every transaction can follow as an appendix.
- **AutoPay**: subscriptions that come out monthly, quarterly or yearly until an end date, paid from the
  account you choose, only when it can cover them, and never back-dated. A month calendar shows the day each
  one leaves the bank: taken, still to come, or not taken. Pause one until a day you choose or until you resume
  it; what it skips is never made up. A payment recorded by hand to the same place for three months running is
  offered at the top of the page, ready to track.
- **Insurance**: each policy's kind, number, dates, cadence and premium, paid by the same rules as AutoPay,
  with a warning on the card and in the bell before cover ends (30 days by default, set in Profile).
- **Vacations**: tag a spend to a trip and it counts as normal spending while also adding up under the trip,
  with a per-SubType breakdown and an optional trip budget.

### What you own and owe

- **Accounts**: bank accounts, credit cards and food cards, each with an optional minimum balance. A card shows
  six months of what was spent on it. **Adjust balance**, on a bank account or a card, corrects the figure to
  match your statement as a transaction of its own, which counts as neither spending nor income. Any account
  can be the default for new transactions.
- **Loans and card EMIs**: a suggested EMI, the interest and principal of each payment on a reducing balance,
  months left and the closure month. A month calendar shows when each instalment falls and whether it has been
  paid; a missed loan EMI can be recorded from its day. Paying a card bill settles that month's instalment of the EMIs on it, in
  one ledger entry. Loans group into Active and Closed by what is still owed, with the closed ones folded away,
  and deleting one keeps every payment made towards it.
- **Money lent**: who, how much and from which account; repayments come off what they owe. Neither counts as
  spending or income. Folded away on the Loans page, under a heading that says what you are owed.
- **Split with people**: an expense shared out equally, or by the amounts you type, among up to 20 people, with
  or without you. The whole bill leaves the account and only your share is spending, in reports, budgets and
  trips. Each person's share is added to the one card that carries their name on Loans, which lists the bills
  behind it, takes repayments oldest bill first, and writes the message that asks for what is left.
- **Investments**: mutual funds, stocks, gold, land, property, PF, fixed deposits, bonds, Post Office schemes,
  and kinds of your own such as Silver, each with its own group and colour. Every investment payment goes into
  a holding, so all the money you invest shows up here.
  - Gold is counted in grams (24K, 22K or 18K) and stocks in shares, valued at prices you set; **Update prices**
    shows each new value before you save.
  - Post Office schemes, fixed deposits and bonds credit their bank on schedule and show interest earned.
    Removing one, once it has matured, leaves the interest it paid in Transactions and in the bank.
  - Any other holding can pay an income (rent, dividends, a fund's IDCW) monthly, quarterly, half-yearly or
    yearly. It is credited to the bank you choose as income from its next pay day, and the card shows what has
    come in.
  - A mutual fund bought as a SIP takes its own monthly instalment from the bank you choose, and can be paused
    like an AutoPay.

### Around it

- A **landing page** for signed-out visitors: the app's own banknote, turned as you scroll, with the sign-in on
  its back. Its 3D libraries load only for signed-out visitors.
- **What's new**, opening on the newest release, with a dot in the sidebar until you have read it.
- A built-in **FAQ** explaining how each figure is worked out.
- **Import** transactions from a spreadsheet, up to 1,000 rows a file; the template accepts new accounts,
  Types and SubTypes typed straight in.
- Custom Types and SubTypes, each with a **logo**: a coloured picture on a round badge, chosen from its name as you
  type it (Petrol gets a pump) and changed with the pencil beside it on Categories. A SubType a holding uses cannot
  be deleted. To add a picture to the list, put it in `shared/category-icons.ts` and run
  `node scripts/generate-category-glyphs.mjs`.
- **Fields of your own** on policies, accounts, loans, EMIs, investments and vacations: suggested ones for each
  kind of record (Nominee, IFSC code, Folio number…) or your own as Text, Date, Amount, Number, Notes or
  Sensitive. A date can remind you in the bell 30 days ahead; a Sensitive value stays hidden and out of exports.
- A **calculator** in the top bar for quick sums: brackets and per cent, answers in rupees as you type, and a
  Copy button that gives the plain number an amount field takes.
- Light and dark themes, both meeting WCAG AA contrast, with body text at AAA.
- Quiet motion throughout: forms open out of the button that opened them (from the bottom on a phone), menus
  from their button, lists settle top to bottom, and closing is quicker than opening. Reduce Motion turns all of
  it into a plain fade.
- A page you have not used yet shows one household object (a steel tin for the budget, a passbook for
  investments), generated with Higgsfield and kept as small images in `src/assets/empty/`.
- Charts draw in the first time they appear (rings sweep, bars rise, lines run, progress fills), once, not on
  every redraw.
- **Last month as a story**: from the 1st to the 7th, the ₹ logo wears a ring; tapping it plays a few slides on
  the month just ended (net against the month before, top categories, budget kept, the big spends, what is due
  next). The ring goes grey once watched and disappears after the 7th. In January the story opens with the
  **year in review**: twelve months of money in and out, the best month, where the year went, what was invested
  and repaid, and how much was recorded.
- **Email**, where the site can send it: last month's summary on the 1st, and a reminder three days before each
  bill, EMI, AutoPay or SIP. Each can be switched off in Profile.
- **Add to Home Screen**: a web app manifest and icons in `public/icons/`, so the site installs on a phone or in
  Chrome and opens without the browser bar.
- A sign-in page that is one screen: a looping film of a morning desk with the form on it, and the intro film
  after sign-in, both made with Higgsfield and kept in `public/film/` and `public/intro.mp4`.
- Automatic local backups, every 30 minutes and on shutdown.

## How it works

- **Frontend:** React 19 and Vite, with its own design system in `src/design`; the landing page is a separate
  chunk that signed-in visits never fetch
- **Backend:** Node.js 24 and Fastify 5, with zod schemas shared with the client
- **Database:** Postgres, either hosted (`DATABASE_URL`, Supabase in production) or PGlite in process under
  `data/` when that variable is unset. One schema serves both, so what the tests meet is the engine production
  runs.

### Accounts and privacy

Anyone with the link can make an account: **Create account** on the sign-in page asks for a name, an email and
a password of at least 12 characters, and signs them straight in with the same default Types every account
starts with. To keep a script from filling the database, one address can try five times an hour and the whole
site accepts twenty new accounts an hour; the second count is kept in the database, so it holds across server
instances. The owner can still make one from a terminal:

```bash
node server/account.ts create someone@example.com
```

Every row in every table carries whose it is, and three things keep one person's rows away from another:

- **Every query names the person.** This is what actually does the work. A test in the suite reads every
  statement the services hand to the database and fails if one touches a table carrying `user_id` without
  naming it, so a forgotten clause is caught before it ships rather than after.
- **Composite foreign keys**, so a row cannot point at another person's row even by accident.
- **Row-level security**, with a policy on every table. Each policy compares the row's owner with
  `app.user_id`, a setting the application declares at the start of each request's transaction, so the
  database can answer "whose row is this" without being told again in every query.

  Whether it is *enforcing* depends on which role `DATABASE_URL` names. A role carrying `rolbypassrls`,
  such as Supabase's `postgres`, is exempt and the query scoping above is then the only protection. The
  `finance_app` role exists for this and carries no such exemption; switching to it is what turns the
  policies on. `DATABASE_ADMIN_URL` then names a role that may change the schema, because the role the
  policies apply to deliberately cannot alter the tables they sit on. Start-up runs entirely on that
  second credential: it updates the schema and writes new defaults for every account before any
  request has said whose rows it may touch.

Every account starts with the same shipped Types and SubTypes, and keeps receiving them: a default added in
a later release reaches an account created before it existed. Which defaults an account has been given is
recorded against that account, so one deleted on purpose stays deleted.

The local database files and the `backups/` folder are excluded from git, so only source code is
version-controlled.

Account deletion is history-safe:

- Accounts with no linked transactions are deleted permanently.
- Accounts that already have linked transactions are hidden from active screens so historical transactions and
  reports can still be calculated correctly.

Signing in:

- A session lasts 30 days. Changing your password signs out your other devices; if a session ends while the
  app is open, it goes to the sign-in and says why.
- Sign-in allows 10 attempts per 5 minutes from one address, and 10 failures for one email in 15 minutes
  before that email has to wait.
- The profile's email is also the sign-in email, so changing it asks for your current password.

## How money is counted

One rule decides what counts as money coming in versus going out, and both the Overview and Reports pages use it, so
their figures always agree:

- **Inflow** — Income, plus any refund that isn't tied to a purchase.
- **Outflow** — everything else: Expense, Loan, Investment, Transfer, and anything uncategorized.
- **Savings** — Inflow minus Outflow.

**Self transfers and credit-card payments are excluded from both sides.** Moving money from one of your own bank
accounts to another is neither income nor spending. A credit-card payment is the same idea: the spending was already
counted when you charged the card, so counting the bill payment again would double-count it. Both still show in your
transaction list and adjust the balances involved — a card payment lowers your bank balance and clears the card's
outstanding.

To record a self transfer, add a transaction on the account the money leaves, choose Type = Transfer and
SubType = Self transfer, then pick the receiving account.

A **refund tied to its purchase** (recorded with the Refund button) isn't inflow at all: it reduces the purchase's
SubType, so returning ₹2,000 of a ₹5,499 Shopping order leaves ₹3,499 of Shopping. It also lowers the card's
outstanding when the purchase was on a card. Refunds can never add up to more than was paid.

The **spending mix** on the Overview leaves out money you put into investments (it's saved, not spent). Outflow still
includes it, and the cashflow panel shows how much of the outflow was invested.

**Budget projections** estimate month-end spend for each line. Once a line has at least two recent months of history,
the estimate is what you've spent so far plus what that line typically adds in the rest of the month. Rent paid on the
3rd therefore projects to the rent, not double it. Without that history it follows your pace so far, and in the first
days of a month it just shows what you've spent.

The **emergency-fund runway** divides your liquid cash by your average monthly outflow over the last three months.

## Requirements

- [Node.js](https://nodejs.org/) 24 or later
- [pnpm](https://pnpm.io/installation) (`npm install -g pnpm`)

## Install and run (single machine)

```bash
# 1. Clone the repository
git clone https://github.com/rameshnaidu-github/financial-tracker.git
cd financial-tracker

# 2. Install dependencies
pnpm install

# 3. Build the app
pnpm build

# 4. Start it
pnpm start
```

The app will be available at **http://127.0.0.1:4000**.
To deliberately allow other devices on your network to reach it, start with `HOST=0.0.0.0 pnpm start` and use that
only on a trusted network.

On first run the app starts its own Postgres in process and keeps it under `data/` — no database to install. It
then needs one account before anyone can sign in:

```bash
node server/account.ts create you@example.com
```

These steps work the same on **macOS, Windows, and Linux** — install Node.js and pnpm for your platform and run the
commands above from a terminal (on Windows, use PowerShell or Command Prompt). The optional `scripts/start.sh` /
`scripts/stop.sh` helpers are macOS/Linux-only; on Windows just use `pnpm start` and stop with `Ctrl+C`.

### Development mode

To run the frontend and backend with hot-reload while making changes:

```bash
pnpm dev
```

### Checks

```bash
pnpm typecheck
```

```bash
pnpm test:qa
```

The QA suite runs against an in-memory Postgres, so it never touches `data/` or a hosted database.

## Stopping the app

Press `Ctrl+C` in the terminal where it's running. This triggers a graceful shutdown backup before exiting.

## Backups

These apply to a database the app keeps on disk. When `DATABASE_URL` points at a hosted Postgres there is no file
to copy and the app takes no backups of its own — that database's host keeps them.

Locally, backups are written to the `backups/` folder (excluded from git):

- Every 30 minutes while the server is running
- On graceful shutdown (`Ctrl+C`)

The newest 5 backups are always kept, plus the newest backup of each of the last 7 days, so a bad afternoon can't
push every good copy out. If you run a second copy against another database with `FINANCE_DB_PATH`, its backups go
to a `backups/` folder beside that database (or to `FINANCE_BACKUP_DIR` if set), never into this app's `backups/`.

Either way, the Transactions page exports everything the current filters show, which is a copy you hold yourself.

## Deploying it

The hosted build runs on Vercel: `vercel.json` builds the client with Vite and serves the API from a single
function in `api/`. Set `DATABASE_URL` for **every** environment you deploy — Production, Preview and
Development each read their own — because a hosted runtime has no disk to fall back to, and the app refuses to
start rather than quietly accept transactions it would lose. The schema applies itself at boot, so a deploy that
adds a column needs no migration step.

**Email, for Forgot password.** The site sends reset links through [Resend](https://resend.com). Set
`RESEND_API_KEY` and `MAIL_FROM` (an address on a domain you have verified with Resend, such as
`Financial Tracker <no-reply@yourdomain.in>`) in Vercel; until both are set, the sign-in page does not offer
Forgot password at all. The link points at `PUBLIC_APP_URL` if you set it, otherwise at the project's production
domain, and never at whatever address a request claims to come from. Locally, `FINANCE_MAIL_OUTBOX=<folder>` writes
each email to that folder as a file instead of sending it.

**The daily emails.** The monthly summary and bill reminders go out from `/api/cron/daily`, which `vercel.json`
schedules for 08:00 India time. Set `CRON_SECRET` in Vercel (a long random string; Vercel sends it with each
scheduled call) along with the two email settings above. Without `CRON_SECRET` the job refuses to run, and
without email set up it runs and sends nothing.

**Speaking a transaction.** Speak sends the recording to [OpenAI](https://platform.openai.com), which turns it into
words and then into the fields of a transaction. Set `OPENAI_API_KEY` in Vercel; until it is set, no microphone is
shown. The key stays on the server. The names of the person's accounts, Types and SubTypes, and whatever they have
written in Merchant / note more than once, go with the recording so it can be matched to them; balances, past
transactions, and their name and email do not. Each person can speak 40 a day and the whole site 200, both set in
`shared/voice.ts`. Those limit how many recordings are sent, not how long each one is, so give the key a budget in
OpenAI too.

## The iPhone app

`ios/` holds a SwiftUI app that shows the hosted site full screen, so every change to the site reaches the app
with no app update. What it adds around the site:

- a Face ID (or passcode) lock, switched in the iPhone's Settings app under Financial Tracker; it asks again
  after 30 seconds away
- a cover over the figures in the app switcher
- pull to refresh, and a "Can't reach" screen with a retry when offline
- exports and the import template open the share sheet, so they can be saved to Files or sent on
- links off the site open in Safari
- the microphone, for Speak and for nothing but the site itself. This is the one part of Speak that lives in the
  app, so a copy installed before it was added has to be built again from Xcode once
- reminders on the lock screen at 9 am, three days before and on the day, for card bills, loan EMIs, autopay
  debits, policy renewals and date fields marked Remind me; tapping one opens its page. The site hands the app
  the next 45 days whenever it loads, so they are booked on the phone itself and refresh each time the app is
  opened; signing out clears them. They name the bill, never the amount

Open `ios/FinancialTracker.xcodeproj` in Xcode (iOS 17 or later). The site it loads is the `SITE_URL` build
setting; point it at a preview deploy to try a branch. To hand it to other people through TestFlight:

1. Join the Apple Developer Program (paid) with your Apple ID.
2. In Xcode, select the FinancialTracker target, then Signing & Capabilities: choose your team. If that team is not
   the owner's, change the bundle identifier `com.rameshchintala.financetracker` to one of your own.
3. Product › Archive, then Distribute App › TestFlight & App Store, and add testers by email in App Store
   Connect. Testers outside your team need Apple's one-time beta review first.

## For a friend/second machine

Two ways to share it, and they are not the same.

**Their own copy.** Cloning this repo on another computer and running the steps above creates a brand-new, empty
database on that machine. Nothing is shared or synced with any other install.

**An account on yours.** Send them the link: they make their own with Create account on the sign-in page, or you
make one with `node server/account.ts create them@example.com`. They sign in to the same deployment and see only
their own rows. Never hand anyone `DATABASE_URL` or `DATABASE_ADMIN_URL`: they are passwords to the database, and
the admin one bypasses row-level security, so it reads and writes everyone's money.
