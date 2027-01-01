/**
 * The logos a Type or SubType can wear, in the order the picker shows them.
 *
 * `color` is the one the logo arrives in when nobody has chosen another. `words` are names it
 * suits: a SubType called "Petrol" gets the pump without anybody going looking for it. A logo with
 * no `words` is never guessed, only picked.
 *
 * An id is stored with every Type and SubType, so one may be added here but never renamed or taken
 * away. The drawings themselves are in src/category-glyphs.ts.
 */
export const CATEGORY_ICONS = [
  { id: "carrot", label: "Groceries", color: "#16a34a", words: "groceries, grocery, vegetables, vegetable, veggies, fruits, fruit, kirana, sabzi, milk, dairy, eggs, provisions, ration, supermarket" },
  { id: "shopping-basket", label: "Basket", color: "#16a34a", words: "" },
  { id: "utensils", label: "Eating out", color: "#f97316", words: "food, dining, restaurant, restaurants, eating out, breakfast, lunch, dinner, meals, tiffin, canteen, swiggy, zomato" },
  { id: "pizza", label: "Snacks", color: "#ea580c", words: "snacks, snack, fast food, junk food, street food, pizza, burger" },
  { id: "coffee", label: "Tea and coffee", color: "#92400e", words: "coffee, tea, chai, cafe" },
  { id: "martini", label: "Drinks", color: "#a21caf", words: "drinks, drink, alcohol, liquor, beer, wine, bar, pub" },
  { id: "ice-cream", label: "Sweets", color: "#db2777", words: "sweets, dessert, desserts, ice cream, bakery, cake, chocolate" },
  { id: "shopping-bag", label: "Shopping", color: "#db2777", words: "shopping, mall, amazon, flipkart" },
  { id: "t-shirt", label: "Clothes", color: "#2563eb", words: "clothes, clothing, dress, fashion, apparel, shoes, footwear, laundry, tailor" },
  { id: "gift", label: "Gifts", color: "#16a34a", words: "gifts, gift, birthday, wedding, anniversary" },
  { id: "package", label: "Parcels", color: "#92400e", words: "parcel, parcels, courier, delivery, shipping, online order, online orders" },
  { id: "home", label: "Home", color: "#92400e", words: "home, house, household, society, maintenance" },
  { id: "key", label: "Rent", color: "#0f766e", words: "rent, house rent, home rent, pg, hostel, lease" },
  { id: "couch", label: "Furniture", color: "#ca8a04", words: "furniture, decor, furnishing, appliances, appliance" },
  { id: "wrench", label: "Repairs", color: "#64748b", words: "repairs, repair, servicing, service, plumber, electrician, carpenter, hardware, tools" },
  { id: "broom", label: "House help", color: "#0891b2", words: "maid, house help, househelp, servant, cleaning, cleaner, cook" },
  { id: "zap", label: "Electricity", color: "#d97706", words: "electricity, power, utilities, utility" },
  { id: "drop", label: "Water", color: "#0891b2", words: "water" },
  { id: "flame", label: "Gas", color: "#dc2626", words: "gas, lpg, cylinder" },
  { id: "phone", label: "Mobile", color: "#2563eb", words: "mobile, phone, recharge, prepaid, postpaid, jio, airtel" },
  { id: "wifi", label: "Internet", color: "#7c3aed", words: "internet, wifi, wi fi, broadband, fibre, fiber" },
  { id: "tv", label: "TV and streaming", color: "#dc2626", words: "tv, dth, cable, ott, streaming, netflix, hotstar" },
  { id: "bus", label: "Transport", color: "#2563eb", words: "transport, transportation, commute, bus" },
  { id: "train", label: "Train and metro", color: "#4f46e5", words: "train, trains, metro, railway, irctc" },
  { id: "taxi", label: "Cab and auto", color: "#ca8a04", words: "cab, cabs, taxi, auto, rickshaw, uber, ola, rapido" },
  { id: "car", label: "Car", color: "#2563eb", words: "car, vehicle, parking, toll, tolls, fastag" },
  { id: "scooter", label: "Scooter and bike", color: "#ea580c", words: "scooter, scooty, bike, motorcycle, two wheeler" },
  { id: "fuel", label: "Fuel", color: "#dc2626", words: "fuel, petrol, diesel, cng, gas station, ev charging" },
  { id: "plane", label: "Travel", color: "#0891b2", words: "travel, flight, flights, trip, trips, vacation, holiday, holidays, tour" },
  { id: "bed", label: "Hotel", color: "#7c3aed", words: "hotel, hotels, stay, lodging, accommodation, airbnb, oyo" },
  { id: "globe", label: "Abroad", color: "#0284c7", words: "abroad, international, visa, passport, forex" },
  { id: "heart-pulse", label: "Health", color: "#10b981", words: "health, healthcare, medical, doctor, hospital, clinic, checkup, lab tests" },
  { id: "pill", label: "Medicine", color: "#dc2626", words: "medicine, medicines, medication, pharmacy, chemist, tablets" },
  { id: "tooth", label: "Dentist", color: "#0891b2", words: "dentist, dental" },
  { id: "barbell", label: "Gym", color: "#0f766e", words: "gym, fitness, workout, yoga" },
  { id: "flower", label: "Personal care", color: "#a21caf", words: "personal care, beauty, skincare, cosmetics, makeup, spa, parlour, parlor" },
  { id: "scissors", label: "Haircut", color: "#64748b", words: "haircut, hair, salon, saloon, barber, grooming" },
  { id: "users", label: "Family", color: "#4f46e5", words: "family, parents, mother, father, mom, mum, dad, amma, nanna, wife, husband, brother, sister" },
  { id: "baby", label: "Children", color: "#f97316", words: "children, child, kids, kid, baby, son, daughter, daycare, creche, toys" },
  { id: "paw", label: "Pets", color: "#db2777", words: "pets, pet, dog, cat, vet" },
  { id: "user", label: "Person", color: "#be123c", words: "personal, self" },
  { id: "handshake", label: "Friends", color: "#7c3aed", words: "friends, friend" },
  { id: "hand-heart", label: "Giving", color: "#be123c", words: "charity, donation, donations, ngo" },
  { id: "pray", label: "Prayer", color: "#d97706", words: "temple, puja, pooja, prayer, church, mosque" },
  { id: "graduation-cap", label: "Education", color: "#65a30d", words: "education, school, college, tuition, tuitions, course, courses, exam, exams" },
  { id: "book-open", label: "Books", color: "#92400e", words: "books, book, stationery, newspaper, magazine" },
  { id: "masks", label: "Entertainment", color: "#7c3aed", words: "entertainment, theatre, amusement, fun" },
  { id: "film", label: "Movies", color: "#dc2626", words: "movies, movie, cinema, film, films" },
  { id: "ticket", label: "Events", color: "#db2777", words: "events, event, concert, concerts, tickets, ticket" },
  { id: "game", label: "Games", color: "#4f46e5", words: "games, game, gaming" },
  { id: "music", label: "Music", color: "#16a34a", words: "music, songs, spotify" },
  { id: "football", label: "Sport", color: "#0f766e", words: "sports, sport, football, badminton, turf, hobbies, hobby" },
  { id: "cricket", label: "Cricket", color: "#2563eb", words: "cricket" },
  { id: "confetti", label: "Parties", color: "#a21caf", words: "party, parties, celebration, function, festival, festivals, diwali" },
  { id: "camera", label: "Photos", color: "#64748b", words: "photos, photo, photography, camera" },
  { id: "laptop", label: "Gadgets", color: "#0284c7", words: "gadgets, gadget, electronics, laptop, computer, software, apps" },
  { id: "plant", label: "Garden", color: "#65a30d", words: "garden, gardening, plants" },
  { id: "briefcase", label: "Work", color: "#059669", words: "salary, work, job, office, business, freelance, bonus" },
  { id: "receipt", label: "Receipt", color: "#16a34a", words: "expense, expenses, bill, bills, tax, taxes, gst, fee, fees, charges, fine, penalty" },
  { id: "calendar-clock", label: "Repeating", color: "#4f46e5", words: "autopay, subscription, subscriptions, membership, memberships" },
  { id: "shield", label: "Insurance", color: "#0284c7", words: "insurance, policy, premium, lic" },
  { id: "umbrella", label: "Cover", color: "#4f46e5", words: "term cover, term plan" },
  { id: "emi", label: "EMI", color: "#be123c", words: "emi, emis, instalment, instalments, installment" },
  { id: "credit-card", label: "Card", color: "#ea580c", words: "credit card, card" },
  { id: "landmark", label: "Bank", color: "#2563eb", words: "bank" },
  { id: "hand-coins", label: "Loan", color: "#be123c", words: "loan, loans, borrowed, debt" },
  { id: "lent", label: "Money lent", color: "#ea580c", words: "lent, lend" },
  { id: "repaid", label: "Money repaid", color: "#059669", words: "repaid, loan repaid" },
  { id: "wallet", label: "Wallet", color: "#0f766e", words: "wallet, pocket money, allowance" },
  { id: "banknote", label: "Cash", color: "#16a34a", words: "cash, atm, withdrawal" },
  { id: "coins", label: "Coins", color: "#ca8a04", words: "cashback, reward, rewards, dividend, dividends, other income" },
  { id: "percent", label: "Interest", color: "#ca8a04", words: "interest, commission" },
  { id: "piggy-bank", label: "Savings", color: "#059669", words: "savings, saving, pf, ppf, epf, nps, provident fund" },
  { id: "chart-line", label: "Investment", color: "#0284c7", words: "investment, investments" },
  { id: "chart-pie", label: "Mutual funds", color: "#0284c7", words: "mutual fund, mutual funds, sip, sips, etf" },
  { id: "chart-bar", label: "Stocks", color: "#4f46e5", words: "stocks, stock, shares, equity, trading" },
  { id: "trending-up", label: "Growth", color: "#059669", words: "" },
  { id: "gold", label: "Gold", color: "#d97706", words: "gold, silver, jewellery, jewelry" },
  { id: "vault", label: "Deposit", color: "#0891b2", words: "fixed deposit, recurring deposit, deposit, deposits, fd, rd" },
  { id: "certificate", label: "Bonds", color: "#2563eb", words: "bonds, bond" },
  { id: "mailbox", label: "Post office", color: "#ea580c", words: "post office, postal" },
  { id: "buildings", label: "Property", color: "#7c3aed", words: "property, flat, apartment, real estate" },
  { id: "map-pin", label: "Land", color: "#0f766e", words: "land, plot, site" },
  { id: "paper-plane", label: "Sent", color: "#4f46e5", words: "transfer, transfers, sent" },
  { id: "arrow-left-right", label: "Between accounts", color: "#0891b2", words: "self transfer" },
  { id: "arrow-down-circle", label: "Money in", color: "#059669", words: "income, received" },
  { id: "rotate-ccw", label: "Refund", color: "#0891b2", words: "refund, refunds, reversal" },
  { id: "scales", label: "Balance", color: "#64748b", words: "adjustment, adjustments" },
  { id: "star", label: "Star", color: "#ca8a04", words: "" },
  { id: "heart", label: "Heart", color: "#dc2626", words: "" },
  { id: "dots", label: "Other", color: "#64748b", words: "other, others, misc, miscellaneous" },
  { id: "circle-question", label: "Not sure", color: "#64748b", words: "" }
] as const;

export type CategoryIcon = (typeof CATEGORY_ICONS)[number]["id"];

export const ICON_OPTIONS = CATEGORY_ICONS.map((icon) => icon.id) as [CategoryIcon, ...CategoryIcon[]];

const plainWords = (text: string) => ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;

const SUITS = CATEGORY_ICONS.flatMap((icon) =>
  icon.words
    .split(",")
    .map((phrase) => phrase.trim())
    .filter(Boolean)
    .map((phrase) => ({ phrase: ` ${phrase} `, icon: icon.id as CategoryIcon, color: icon.color as string }))
);

/**
 * The logo a name asks for, or null when it asks for none.
 *
 * The word that comes first decides, because in a name like these the first word is the particular
 * one: "Pet food" is about the pet, "Car insurance" the car, "School bus" the school. Where two
 * phrases start together the longer one knows more: "House rent" is rent, not house.
 */
export function logoForName(name: string): { icon: CategoryIcon; color: string } | null {
  const text = plainWords(name);
  let best: { at: number; length: number; icon: CategoryIcon; color: string } | null = null;
  for (const { phrase, icon, color } of SUITS) {
    const at = text.indexOf(phrase);
    if (at < 0) continue;
    if (!best || at < best.at || (at === best.at && phrase.length > best.length)) {
      best = { at, length: phrase.length, icon, color };
    }
  }
  return best && { icon: best.icon, color: best.color };
}
