/**
 * What changed, written for the person using the application rather than for whoever changed it.
 *
 * Two kinds of line and no others: something you can now do, and something that was wrong and is
 * no longer. Nothing about the work itself -- no reviews, no counts of fixes, no notes on how the
 * application came to be the way it is. A reader opens this to find out what the application does
 * today, and every line that is not that is a line they have to read past.
 *
 * Newest first, one entry per day something shipped, and each date appears once. Add to the top of
 * this list as part of the change itself; an entry written weeks later is one nobody writes. The
 * dot beside What's new in Setup is on until the reader has seen the newest date here.
 */
export type NewsEntry = {
  /** The day it shipped. Also its identity, which is why no two entries share one. */
  date: string;
  /** What you can now do that you could not before. */
  added?: string[];
  /** What was wrong, and is not any more. */
  fixed?: string[];
};

export const WHATS_NEW: NewsEntry[] = [
  {
    date: "2027-01-01",
    added: [
      "Split a bill with people. When you add an expense, tick Split with people?, say how many it is between and whether you are one of them, and name the rest: shares are equal until you type a different amount. Only your share counts as your spending. What each person owes goes on a card with their name on Loans, listing the bills it came from, and the next bill with the same person is added to it.",
      "On that card, Repayment records money they gave you back, and Ask writes them a message with what is left and what it was for.",
      "Trends in Reports draws a line for every Type, or for every SubType of one Type, on the same chart. Slide along it to read any month, tap a name to see that line alone, and open the transactions behind it. Every month's figures are in a table underneath.",
      "Budget vs actual draws a line for every budget against one budget line, so you can see at a glance which went over and when. Choose one budget to see it in rupees, or Weeks to see how quickly a month's budget was used up.",
      "Inflow, outflow and saved can be seen together in Trends, with the share of your income you kept.",
      "Goals are ranked 1, 2, 3 and so on, with 1 the one that matters most. They come in that order on Goals and on Overview, and moving one makes room among the others. Goals you already had are ranked in the order you added them.",
      "Pause an AutoPay, or the SIP in a mutual fund, until a day you choose or until you resume it. What falls due while it is paused is skipped and never made up later, and it leaves your monthly total, upcoming payments, the bell and the calendar. A payment you already owed before pausing stays owed. The money itself stops only when you pause it in your UPI app, fund app or bank too.",
      "The top of every page stays in place as you scroll, so Add investment, Add loan and the rest are always in reach. On a phone the page's name may scroll away to leave room, but its buttons stay.",
      "Gold can be 18K as well as 24K and 22K, valued at an 18K price you set.",
      "Closed loans, closed EMIs and money you have lent are folded away on their pages. The heading says how many there are, and what is owed to you; tap it to see them.",
      "Every Type and SubType has a logo of its own: a coloured picture on a round badge, wherever it is listed and beside the field as you choose it. Tap the pencil next to any of them on Categories to choose another picture or colour. A new one gets a logo from its name as you type, so Petrol arrives with a pump. Ones you had already made got theirs the same way, unless you had picked an icon yourself."
    ],
    fixed: [
      "Once a new year began, Reports could show the year before only as one total. Choose the year in Trends or Budget vs actual to see all twelve of its months, or press Last year at the top.",
      "When your net worth had been below zero in an earlier month, its line on Overview ran out of its box and across the page. Those months now sit under a marked ₹0 line, inside the chart.",
      "The Interest SubType under Income showed a question mark instead of its icon.",
      "Importing transactions ended on a page saying it could not be shown, even though they had been saved. It now tells you how many were added. A row with a date that is not on the calendar is named along with what is wrong with it, nothing is saved until every row is right, and the corrected file can be chosen again under the same name.",
      "After you opened the form from Record (+), it could open again by itself each time you went back to Transactions.",
      "Reports counted balance corrections as outflow, so its figure could be higher than Overview's for the same month.",
      "Money out on Transactions counted card spending twice: when you bought something, and again when you paid the card's bill. It now counts once, and only the EMI instalments in a bill are added. Money you lend or get back, balance corrections and other people's shares of a bill are left out too, as in Reports. Choose Credit Card Payment as the Type to add up the bills themselves.",
      "The total beside each day in Transactions, the calendar and the line in your monthly story count the same way.",
      "In the AutoPay and Loan calendars, a day already paid shows what was paid on it. It used to change whenever the price or EMI changed later.",
      "The monthly report compared each month with an average over three months even when you had started recording more recently, which made steady spending look like a rise. It now averages the months you have. If you own more investments than it has room for, it says how many more and what they are worth.",
      "The bell's transactions that need a category opens just those, instead of the whole list. Its budget lines change as soon as you change a budget, and one that is nearly used up early in the month says so, instead of saying it is on course to go over.",
      "With a food card chosen at the top of Overview, the first figure was ₹0. It is now the card's balance.",
      "You can change your name or email on Profile without giving your age.",
      "On a tablet, long amounts in the calendars were cut off. On a phone, so was Export CSV.",
      "When something in a form is missing or not allowed, the message now says what in plain words."
    ]
  },
  {
    date: "2026-12-30",
    added: [
      "Say a transaction instead of filling one in. Tap Speak, beside Record at the bottom of a phone or beside Add transaction on the Transactions page on a larger screen, and say something like \"I paid 300 rupees from HDFC on groceries\". It stops listening when you do, and a card comes back with the amount, account, SubType, date and shop filled in. Correct anything that is wrong and tap Save; nothing is added until you do. If two of your accounts fit, it asks which one, and a shop you have used before brings back its last SubType. OpenAI reads the recording, along with the names of your accounts, Types and SubTypes, and anything you have put in Merchant / note more than once, but no balances. Speak appears once this site is set up for it."
    ],
    fixed: [
      "Speak could turn a loan EMI, an investment or a friend paying you back into a transfer between your own accounts when a second bank came up in the sentence. It now keeps what you said the payment was for.",
      "Saying a payment was by a credit card you have not added here could put it on your account at the same bank. It now says that card is not here and asks which account to use.",
      "Speak sent OpenAI your most used entries from Merchant / note, including ones written only once, which can be a private note. Only what you have written there more than once is sent now.",
      "When OpenAI cannot be reached, that try no longer counts towards your 40 a day."
    ]
  },
  {
    date: "2026-12-27",
    added: [
      "Goals, under Plan: name what you are saving for, the amount and, if you like, the date you want it by. Link a bank account or an investment and the goal fills itself as money moves; link nothing and update the amount yourself. Each goal says how much a month gets you there, and Overview shows the three closest to done.",
      "Two emails, once this site is set up to send email: on the 1st, last month in a few lines (what came in and went out, what stood out, how the budgets held), and a reminder three days before a card bill, an EMI, an AutoPay or a SIP is due. Both are on until you switch them off under Email in Profile, and each email says where to do that.",
      "In the first week of January the story behind the ₹ logo opens with the whole year: what came in and went out across twelve months, the month that kept the most, where the money went, what you invested and paid down on loans, and how many entries you made. Then December, as any month.",
      "The bell now says when a budget has gone over, or is on course to by the end of the month, and when nothing has been recorded for three days, with a tap that opens Add transaction.",
      "A payment that has gone to the same place every month for three months running, around the same day and for about the same amount, is offered as an AutoPay, in the bell and at the top of AutoPay. Track as AutoPay fills the form in from it; Not a subscription puts it away for good.",
      "Good news, once: Overview marks a loan past halfway, three quarters repaid or paid off, net worth past a round figure such as ₹10 lakh, every budget held last month, or a goal reached. Nice puts it away on every device.",
      "Typing a shop you have recorded before, or picking it from the suggestions, now fills in the SubType you used for it last time, as long as you have not chosen one yourself.",
      "The site can go on your home screen: Add to Home Screen on an iPhone, or Install in Chrome, gives it its own ₹ icon and opens it without the browser bar."
    ]
  },
  {
    date: "2026-12-25",
    added: [
      "A new account now gets a short welcome tour: six stops that light up where to record a spend, Overview, Transactions, the planning and owning sections, and your profile, each with a line on what it is for. Skip it at any point, and take it again whenever you like from Take the tour again at the top of the FAQ.",
      "A new account's Overview opens with Get started: record a first transaction, set a budget, add an AutoPay and add a card or second account. Each step ticks itself once you have done it, from anywhere in the app, and has a button that takes you there. Put it away with Don't show this again.",
      "The first time a new account opens Reports, Budgets, AutoPay, Insurance, Vacations, Accounts, Loans, Investments or EMI, one line at the top says what the page is for. Close it and it stays closed.",
      "Forgot password? on the sign-in page sends a link to your email to choose a new password. The link works once, for 30 minutes, and every device you were signed in on is signed out.",
      "Delete account at the bottom of Profile removes your account and everything you have recorded in it, once you confirm with your password. It cannot be undone, so download the report first if you want a copy.",
      "The report is a monthly report now: pick a month under Your data in Profile and Download gives three A4 pages instead of a printout of every screen. Page 1 has money in, money out, what you saved and your net worth, up to three plain sentences on what stood out, six months of money in and out, and a health check of your savings rate, EMIs against income and months of spending in the bank. Page 2 is where the money went: each SubType against its three-month average, your budgets and the biggest one-off payments. Page 3 is what you owe and own, and what falls due next month. Turn on Include every transaction to add them all after page 3."
    ],
    fixed: [
      "Downloading the report, or opening several pages quickly, could fail with \"The application could not start\" and keep failing for a while afterwards. It starts every time now, and a start that does fail is tried again on your next click instead of repeating the same error."
    ]
  },
  {
    date: "2026-12-22",
    added: [
      "Somebody without an account can make one now: Create account on the sign-in page asks for a name, an email and a password of at least 12 characters, and signs them straight in. What they keep is theirs alone, and they start with the same Types and SubTypes as everyone else.",
      "AutoPay, Loans and EMI each have a month calendar now. Every debit or instalment sits on the day it leaves, in teal while it is still to come and grey once it is taken; a loan EMI with no payment recorded shows amber, and Record payment on that day adds it. Pick a day to see what goes out on it, with what has gone and what is still to come this month.",
      "Banks, cards and the companies you pay wear their own logos now, close to 300 of them from across India: HDFC, SBI, ICICI, Canara, IndusInd and small finance banks on their accounts and card faces; Netflix, JioHotstar, Spotify, Airtel, Jio and BSNL on AutoPay; PhonePe, Google Pay, CRED, Groww, Zerodha and fund houses; LIC, HDFC Life, Star Health and other insurers on their policies; electricity boards, IndianOil, HP and Bharat Petroleum; and Swiggy, Zomato, Zepto, Blinkit, Amazon, Flipkart, IRCTC, MakeMyTrip, Apollo and more beside a transaction made with them. The logo is picked from the name, so it appears on its own, and follows the account onto its transactions, the loans and EMIs on it, and every calendar. If one is wrong or you would rather have none, choose it under Logo when adding or editing the account or subscription. The logos come with the app, so nothing about your accounts is sent anywhere to fetch them.",
      "Transactions can be read as a calendar: switch List to Calendar above the totals. Each day shows what it came to, money in less money out: +₹3 in green when more came in, -₹3 in red when more went out. Pick a day for its transactions; each has the same ⋯ menu as the list, so you can edit or refund it right there, and Show in the list to see just that day in the list. The search, Type and account filters still apply, and the totals follow the month on screen."
    ],
    fixed: [
      "Removing a Post Office scheme, fixed deposit or bond, say once it has matured, no longer takes the interest it paid with it. Each credit stays in Transactions and in the bank's balance, still under the scheme's name, and the confirmation now says so before you remove it.",
      "A balance adjustment can be edited again. Saving one used to stop with \"Selected Type does not match the transaction behavior\"; now it saves, and an adjustment that raised a balance still raises it. Adjust balance on the account is where new adjustments are made, so Adjustment is no longer offered as a Type when adding a transaction."
    ]
  },
  {
    date: "2026-12-10",
    added: [
      "The app moves with you now. A form opens out of the button you pressed and closes back the way it came; on a phone it slides up from the bottom. Menus and panels open from their button, lists settle into place top to bottom, a message drops away when it is done, and buttons give a little as you press them. If your phone or computer is set to reduce motion, all of it becomes a plain fade.",
      "Money out, Money in and Net on Transactions now add up this month, and say which month above them. Search or pick an account and they still narrow to that; set your own From and To dates and they add up those dates instead.",
      "A page you have not used yet now shows something from the household it keeps track of: a steel tin of coins for the budget, a passbook for investments, a train ticket for vacations, a bill spike for AutoPay. They go away as soon as you add the first one.",
      "Charts draw themselves when they first appear: a spending ring sweeps round slice by slice, bars rise month by month, a trend line runs left to right and progress bars fill to where you are. With Reduce Motion on, they simply fade in.",
      "Last month, as a short story. From the 1st to the 7th of each month the ₹ logo wears a ring; tap it for a few slides on the month that just ended: what it came to against the month before, your three biggest categories, how the budget held, the biggest single spends and what your investments paid, and what is due next. Tap or swipe to move on, press and hold to pause. Once watched the ring goes grey, and the story can be replayed until the 7th. On a phone or tablet the logo is in the top bar.",
      "A new film plays after you sign in: a home through one day, from the morning desk to the calendar by the door, with what the app does written over each shot.",
      "The sign-in page is one screen now: a quiet film of a morning desk, with the form right on it, so there is nothing to scroll past to sign in. What the app keeps is still below for anyone who scrolls. With Reduce Motion on, or when saving data, the film stands still as a picture."
    ]
  },
  {
    date: "2026-12-07",
    added: [
      "The iPhone app reminds you on the lock screen: at 9 am three days before, and again on the day, for each card bill, loan EMI, autopay debit, policy renewal and date field marked Remind me. The reminder names the bill, never the amount, and tapping it opens that page. Open the app now and then: each time it opens it books the next 45 days, and a bill you have paid stops reminding you."
    ]
  },
  {
    date: "2026-12-06",
    added: [
      "Any investment can pay you an income: rent from a flat or land, a dividend from shares, a fund's IDCW payout, or something of your own. Tick the switch in Add investment, then say how often it pays (monthly, quarterly, every six months or yearly), how much, the day it next pays and the bank it goes to. It is added to that bank as income on each pay day from then on, never for days already gone. Dividends are filed under Income › Stocks, fund payouts under Income › Mutual Funds, and everything else under Other income. The holding's card shows the income received and the next payment, and the holding's value stays as it is."
    ]
  },
  {
    date: "2026-12-05",
    added: [
      "A calculator in the top bar, beside the theme switch. Type a sum or use its keys: it answers in rupees as you go, takes brackets and per cent (28000 + 10% adds ten per cent), and Copy puts the plain number on the clipboard for any amount field. The sum stays there while the app is open.",
      "Fields of your own on policies, accounts, loans, EMIs, investments and vacations. Add a field in the form offers ones that suit the record, such as Nominee, IFSC code or Folio number, plus any you have made before, or Create your own field as Text, Date, Amount, Number, Notes or Sensitive. They show on the record's card with a copy button.",
      "A date field can remind you: tick Remind me and it shows in the bell from 30 days before. A Sensitive field stays hidden until you tap it and is left out of exports. It is meant for IDs like a customer ID; keep passwords in a password manager."
    ],
    fixed: [
      "A loan that starts in a later month shows its closure counted from its first EMI. It used to count from today, so a loan starting in February 2029 could show a closure month before it had even begun.",
      "Same as last month in Budget Planner now appears only while some of last month's budget lines are missing. Once a month has them all, the row goes away instead of showing a greyed-out Nothing to copy.",
      "On a phone, the list behind the bell in the top bar opens fully on screen. It used to open mostly off the left edge, leaving only a sliver of it visible."
    ]
  },
  {
    date: "2026-12-04",
    added: [
      "Gold is counted in grams and stocks in shares, each valued at a price you set. Add investment asks a gold holding's purity, grams and price per gram, or a stock's shares and price per share, and works out the value as you type. On Investments, Update prices changes them in one go and shows each new value before you save.",
      "A gold or stock payment in Add transaction asks how many grams or shares it bought and adds them to the holding. A stock bought at a new price moves the holding to that price; gold keeps the price you set, because a jeweller's bill includes making charges and tax.",
      "Every investment payment goes into a holding. Choosing Mutual Funds, Stocks, Gold or a kind of your own lists that kind's holdings, with + New holding at the end, so all the money you invest shows up on Investments.",
      "A kind of investment of your own, such as Silver, gets its own group and chart colour on Investments. In Add investment, + Add new\u2026 takes the place of Other, and Property, PF, Fixed Deposit, Bonds and Post Office are there from the start.",
      "Signed out, the app opens on a page that shows what it keeps track of, with a sample household's figures, and the sign-in at the end. The Sign in button in the bar takes you straight there.",
      "Changing the email in Profile asks for your current password, because it is also the email you sign in with."
    ],
    fixed: [
      "Text and field borders are easier to read in both themes. The sidebar and the phone's bottom bar are dark and the page stays light, so the figures are where the eye goes, and teal marks only the main action and where you are.",
      "An AutoPay or a premium paid from a credit card with no limit entered is taken on its day again. It had been skipped as though the card had no room.",
      "Deleting several transactions at once deletes each one or keeps it, on its own. One that could not be deleted used to undo the rest while the app still said they were gone.",
      "If you are signed out while using the app, it takes you to sign in and says why, instead of failing every save with \u201cNot signed in.\u201d",
      "A refused save names the field to fix, such as \u201cAmount: \u2026\u201d, instead of only \u201cValidation error\u201d.",
      "Search finds \u201c50%\u201d as typed. A % or _ used to match anything.",
      "An amount like 1e3, or one with three decimals, is refused instead of being saved as a different figure.",
      "A spreadsheet import takes up to 1,000 rows and says so when a file has more, instead of running out of time part-way and saving nothing.",
      "Liabilities show a minus sign only when something is owed. Nothing owed used to read \u2212\u20b90.",
      "Overview's asset allocation shows its category names on mid-sized laptop screens, where they had shrunk to nothing.",
      "If a screen fails to draw, it shows a message and a Reload button instead of a blank page."
    ]
  },
  {
    date: "2026-12-03",
    added: [
      "Any account can be your default: tick it in the account's edit dialog, and Add transaction opens on it. An account filter on Transactions still comes first.",
      "The merchant field suggests shops from your own history as you type, the ones you use most first.",
      "Every SubType list in Add transaction ends with + Add new\u2026, so a new SubType such as Silver can be made while you record the payment.",
      "Opening Investments, a lemon goes once round the screen and into a dustbin, and the page is stamped nazar-free. It never gets in the way of a tap, and it is skipped when your device asks for less motion."
    ],
    fixed: [
      "Self transfers no longer count in Money in and Money out on Transactions. Overview and Reports already left them out."
    ]
  },
  {
    date: "2026-12-01",
    added: [
      "A new look throughout, drawn from the Indian banknote: ruled ledgers instead of grids of boxes, credit cards drawn as cards, and available cash on a seal with a petal for each day of the month."
    ],
    fixed: [
      "Date fields on an iPhone no longer run into the field beside them.",
      "Every bar in a card's spending history shows its amount, not only the latest one.",
      "Card utilisation turns amber and red at your own alert level, as each card's bar does, rather than at a fixed 80 and 90%.",
      "A due day reads 3rd, not 3th."
    ]
  },
  {
    date: "2026-11-29",
    added: [
      "Money you lend has a place of its own. Money lent on Loans records who, how much and from which account, and a repayment recorded as Loan \u2192 Loan repaid comes off what they owe. Neither counts as spending or income."
    ],
    fixed: [
      "A loan EMI, card bill or AutoPay already paid this cycle leaves the bell.",
      "An AutoPay that falls on a month end no longer takes one extra debit.",
      "Opening the app in two places at once no longer pays an instalment twice.",
      "Between midnight and 5:30 in the morning, today's entries are no longer refused as future dates, and automatic debits are no longer a day late.",
      "A typo in an amount, such as a letter O for a zero, is refused instead of saved as \u20b90.",
      "Simple mode and your other display settings are your own, not shared with everyone who uses the app.",
      "A yearly AutoPay no longer announces \u201cdebits in 3 days\u201d every month.",
      "The loan form's balance field is labelled Opening outstanding, which is what it holds. It said Current outstanding, a different figure, so typing the card's figure in quietly changed the loan.",
      "An overdrawn bank account says how much it is overdrawn by, and a card past its limit how far over it is, instead of a negative \u201cavailable\u201d and \u201c\u20b90 left\u201d."
    ]
  },
  {
    date: "2026-11-28",
    added: [
      "AutoPay can come out monthly, quarterly or yearly, and runs until an end date rather than for a count of months.",
      "Insurance has a page of its own: each policy's kind, number, dates, cadence and premium, with the premium paid automatically from the account you choose.",
      "A policy warns on its card and in the bell when its cover is about to end, 30 days ahead or whatever you set in Profile, and stays red once it has lapsed.",
      "On a phone, Filters on Transactions opens from the bottom of the screen and leaves the list where it was."
    ],
    fixed: [
      "Transactions fits a phone's width. It was wider than the screen, so Filters and the end of every row were off the edge.",
      "Headline figures show whole rupees, as the rest of the page does. They counted up to an amount with paise."
    ]
  },
  {
    date: "2026-11-27",
    added: [
      "Each credit card shows six months of what was spent on it, by calendar month, with the average of the months that are finished.",
      "Loans and EMIs have one Delete in place of Archive and Restore, and are grouped into Active and Closed by what is still owed. Deleting a loan keeps every payment you made towards it."
    ],
    fixed: [
      "The page is quieter. The coloured background, the disc behind every figure and the all-capitals labels are gone, so the figures are what stands out.",
      "Deleting an account says plainly what happens: it leaves your accounts and every figure, and its transactions stay.",
      "The month arrows on Reports are big enough to tap on a phone."
    ]
  },
  {
    date: "2026-11-24",
    fixed: [
      "The spending pie is on the Overview on a phone, with every category's share and amount beside it. It used to be folded away behind an \u201cOpen reports\u201d button, so the one chart that answers \u201cwhere did it go\u201d was two taps and another screen away on the device this app is built around. It is drawn smaller here than on a laptop so it costs a few hundred pixels rather than a third of the page.",
      "The five figures at the top of Overview read as two answers and three supporting figures. The fifth used to be stranded on a row of its own, and one label wrapped where its neighbour did not, which left the two amounts sitting at different heights with the rule between them cutting across. They line up now.",
      "Available cash and Credit card outstanding each answer with one figure. The notes under them \u2014 what sits on food cards, which card is near its limit \u2014 are gone; the food card is on Accounts and the cards are in the panel a little further down the same page.",
      "On a narrow phone, \u201cavailable\u201d was drawn across \u201cOpened at \u20b945,000\u201d on the Accounts cards, and \u201cover\u201d across \u201cNothing left this month\u201d on Budget. The figure and the word under it now wrap inside their own column.",
      "A long shop name is no longer cut short where the row has space for it. \u201cOutstanding adjustment\u201d and the like wrap onto a second line instead of trailing off, and chart legends do the same \u2014 a key that is cut does not say which slice it belongs to.",
      "The account filter shows which account you have picked. On a narrow phone it had been squeezed to a third of the width its own label needs, so the control that decides which money the whole page shows could not show which money it was showing. It takes a line of its own now."
    ]
  },
  {
    date: "2026-11-23",
    fixed: [
      "The figures on Overview, Budget Planner and Accounts show the actual amount \u2014 \u20b96,75,636, not \u20b96.76 L. The exact number used to be the hover tooltip, which a phone has no way to reach, so on the device this app is built around you could never see what you had.",
      "A summary tile is tinted by what it means rather than by where it sits. Four of them took a colour each from their position in the row, so a figure that wanted watching could come out reassuringly green for being fifth. Amber now marks what wants watching and green what is well.",
      "In simple mode on a phone, a transaction is one line: the shop, a tag and the amount. The three round buttons on every row have gone \u2014 tapping the row opens it, and refund and add-again are on the form that opens. The list is a third shorter.",
      "Record no longer wears the same green as the section you are in. Tapping Budget used to leave Budget and Record both green, so the one colour that says where you are was being used by something that is not a place. Record is amber.",
      "Type is a step smaller throughout simple mode on a phone, and tags are smaller again, so a tag reads as the footnote it is rather than competing with the shop and the amount. Nothing you tap got smaller.",
      "Transactions fits a phone. A row is two lines instead of three, the count of what you are looking at is stated once next to the More button rather than twice, and the totals put Export beside the heading instead of under the figures.",
      "A transaction's payment method no longer takes a line of its own in the phone ledger. It is still on the row's edit form and on a laptop; what you scan the list by is the shop and the amount."
    ]
  },
  {
    date: "2026-11-22",
    added: [
      "Record sits in the middle of the bar at the bottom of a phone, so logging a spend is one press from wherever you are instead of a trip to Transactions.",
      "Simple mode is the four sections you actually use day to day \u2014 Overview, Transactions, Budget Planner and Accounts. Reports and Investments are no longer part of it; turn the mode off in Profile to get everything back."
    ],
    fixed: [
      "The top of every screen on a phone was three rows deep \u2014 the page's name, the account filter, then a row of small circles \u2014 and took up a fifth of the screen before a single figure. It is one row now.",
      "Nothing you tap on a phone is smaller than your thumb any more. The tick that selects a transaction, the Edit buttons, the spending-mix rows and the chart switches were all below the size a thumb reliably hits.",
      "Budget Planner and Accounts open on what you came for. Both spent three quarters of a screen on four summary tiles stacked one per row; the tiles sit two across now, and a budget line is a third shorter.",
      "Overview fits a phone. It opens on the month's figures, and Cashflow is folded until you ask for it \u2014 it was repeating the money in and money out already shown at the top of the same page.",
      "Simple mode on a phone shows less, instead of only hiding sections. Overview leads with the two figures you open it for \u2014 available cash and card outstanding \u2014 and the month's spends, outflow and inflow sit quietly underneath them.",
      "The \u201cvs last month\u201d percentages are gone from Overview in simple mode on a phone. They were comparisons on a part-month, so a quiet month could read \u201c\u2191 2816%\u201d.",
      "Budget guardrails shows how much of the budget is used and how many categories are on track, watched or over. Unplanned spend and the uncategorised count moved off the phone's Overview in simple mode; they are reconciliation, and Budget Planner and Transactions have them.",
      "The Transactions page no longer stacks Add transaction and Import above the ledger on a phone. Record is in the bar at the bottom, and importing a spreadsheet is something you do at a desk.",
      "Paying a credit card bill that covers an EMI is one entry in the ledger again, not two. The bill still settles the instalment and the card's outstanding still comes down by the whole payment \u2014 the instalment is named on the bill itself rather than listed beside it as a second payment you never made.",
      "A card bill no longer asks how much of it goes to each EMI. It settles that month's instalment, or whatever is left of it if the EMI is nearly paid off, and shows you the figure.",
      "The search box is on Transactions, where the transactions are. It used to sit at the top of every screen, where it could not search what was in front of you."
    ]
  },
  {
    date: "2026-11-21",
    added: [
      "A credit card's outstanding can be corrected the same way a bank balance can, from the card's edit popup, for when the app and your statement disagree.",
      "This page opens on the newest release and keeps the rest folded away, instead of listing every change ever made."
    ],
    fixed: [
      "Anything added to the app after your account was created now reaches it. The EMI SubType and Adjust balance were missing for everyone except the first account."
    ]
  },
  {
    date: "2026-11-08",
    added: [
      "Budget planner: a month can take last month's plan in one press, whether it is empty or already part-planned. The offer says how many lines it will copy and what they come to.",
      "Setting a budget line shows what that category was budgeted last month and what it actually cost, and either figure fills the amount in one press.",
      "Profile is laid out in groups — you, preferences, your data and your account — instead of one long list.",
      "What's new: this page, with a dot beside it in Setup until you have read the newest entry.",
      "An EMI can be moved to a different card, or taken off a card altogether, in which case it becomes an ordinary loan.",
      "An AutoPay can have its bank removed. It goes back to only reminding you, and stops paying itself."
    ],
    fixed: [
      "A fund moved from SIP back to lump sum now really does lose its schedule, and stops taking instalments.",
      "A credit balance on a card no longer reads as spending power: the available limit stops at the card's limit, and a card in credit is no longer counted as money you have.",
      "An archived card EMI still counts as owed on the card it sits on. It used to vanish, which quietly raised your net worth.",
      "A trip no longer counts spending that was refunded, so a fully refunded trip expense costs the trip nothing.",
      "A transaction can no longer be dated in the future. A mistyped year was quietly moving your balance.",
      "A transfer can only name another account when it is a self transfer or a card payment. On any other subtype the money left one bank and arrived nowhere.",
      "An AutoPay that cannot pay because its bank was archived now says so under Upcoming payments instead of going quiet.",
      "The theme control in Profile said the same thing whichever theme you were in. It now says which one it will switch to.",
      "The intro film no longer plays over the sign-in screen."
    ]
  },
  {
    date: "2026-11-07",
    added: [
      "The transactions list is grouped by day, with each heading carrying that day's count and net. Rows no longer repeat the date, and are about half as tall as they were.",
      "Editing anything opens a popup where you are, instead of sending you to a form at the top of the page. Closing it leaves the page exactly where it was.",
      "The add forms are folded away behind a single row until you want them.",
      "An AutoPay shows the bank it is taken from, beside its status."
    ],
    fixed: [
      "Loan and EMI interest paid before you started recording EMIs is now read from the loan's own schedule rather than the calendar. A loan entered with nothing yet repaid correctly shows no interest paid."
    ]
  },
  {
    date: "2026-11-01",
    added: [
      "Post Office schemes, fixed deposits and bonds credit their bank on schedule until their last paying day, and show interest earned rather than a paper gain.",
      "A mutual fund can be bought as a SIP: it takes its own instalment from a bank you choose, when the balance covers it.",
      "An AutoPay with a bank attached pays itself, and waits quietly when the balance is short.",
      "Paying a credit card asks which of that card's EMIs the payment settled, and updates both together.",
      "The Overview shows what you charged to your cards this month, EMIs excluded.",
      "Transactions can be deleted several at a time, and holdings can be grouped by the year or month you invested."
    ]
  }
];

/** Every line in an entry, in the order the page shows them. */
export function newsLines(entry: NewsEntry): string[] {
  return [...(entry.added ?? []), ...(entry.fixed ?? [])];
}

/**
 * Is there an entry the reader has not seen?
 *
 * `lastSeen` is the date of the newest entry they have read, or null on a first visit -- when
 * everything is unread, which is the honest answer rather than the quiet one.
 *
 * Compared for difference, not for being later. A newest entry whose date is corrected backwards
 * -- which happened once, to an entry dated a day ahead of the day it shipped -- is still an
 * entry the reader has not seen, and a rule that only looked forward would have hidden it.
 */
export function hasUnreadNews(entries: NewsEntry[], lastSeen: string | null): boolean {
  const newest = entries[0]?.date;
  if (!newest) {
    return false;
  }
  return newest !== lastSeen;
}

/** The date to remember once the page has been opened. */
export function newestNewsDate(entries: NewsEntry[]): string | null {
  return entries[0]?.date ?? null;
}
