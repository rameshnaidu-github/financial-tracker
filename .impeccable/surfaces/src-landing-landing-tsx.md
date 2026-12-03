---
version: 1
slug: "src-landing-landing-tsx"
primary_target: "src/landing/Landing.tsx"
related_targets: []
---

# Landing before sign-in

Scope: the signed-out route (replaces the bare sign-in screen). Mode: Persuade.
Audience: the owner and the two people he invited, arriving signed out. No strangers, no funnel; no real figures may appear before sign-in.
Job: show what the tracker keeps, section by section, then sign in. Action: Sign in, always in the top bar, and the full form at the end.
Proof: the app's own sections with a sample household's figures, labelled as sample.
Constraints (owner, 2026-12-04): three.js scene, GSAP ScrollTrigger, Lenis. Must not look like a crypto ad, must not stutter on a phone, must not hijack the scroll, must match the app (Anek Latin, plate greys, note hues, the thread). three/gsap/lenis load only for signed-out visitors.

## Direction contract

THESIS: The page is one engraved note, the app's own, never a real rupee. Scrolling turns it and brings the camera to one part of it per section. Refuses the split hero with a row of feature cards.
OWN-WORLD: Matte note paper on the plate's deep grey, intaglio line work in raking light. Each region is inked in its section's note hue: thread teal for Accounts, 200-orange for Spending, 2000-magenta for Loans, 5-green for Investments, 50-blue for Trips. Anek Latin, wide-stretch display. Hairline ledgers, the broken thread.
STORY: It's your household's money, all in one place: accounts, spending, loans and EMIs, investments, trips. They believe it because each part is shown working on sample figures. Then they sign in on the back of the note.
FIRST VIEWPORT: Top bar with the rupee mark and name on the left, Sign in on the right. A large wide headline on the left third. The note sits in 3D on the right two-thirds, tilted, filling the height. A thread scroll indicator runs down the left edge.
FORM: One note, turned over. seed: none (pinned) — owner's locked answer: "One note, turned over — one 3D engraved note … at the end the note flips and its back carries the sign-in form".
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
