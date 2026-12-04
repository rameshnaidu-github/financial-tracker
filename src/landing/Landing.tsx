/*
 * What somebody who is signed out sees: the app's own note, turned over section by section as
 * they scroll, and the sign-in form on its back at the end.
 *
 * Loaded only for people who are signed out (App imports it lazily), so three.js, GSAP and
 * Lenis are never downloaded by anybody already inside.
 *
 * The scroll belongs to the reader. Lenis only smooths the wheel; a finger scrolls the page
 * natively, nothing snaps and nothing is pinned. The note follows the scroll position rather
 * than playing on its own, so stopping scrolling stops it. With reduced motion asked for, there
 * is no smoothing and no travel: each section shows the note in its place as it arrives.
 *
 * The figures are a sample household's and say so. Nobody's real money is shown before the
 * password.
 */
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import "../design/landing.css";
import { RupeeMark } from "../money-art";
import { prefersReducedMotion } from "../motion";
import { SignInForm } from "../sign-in-form";
import { REGIONS, readPalette } from "./note-art";
import { NoteScene, backFocus, frontFocus, type Pose } from "./note-scene";

gsap.registerPlugin(ScrollTrigger);

type Row = { name: string; value: string; detail?: string };
type Chapter = { id: string; title: string; body: string; rows: Row[] };

const CHAPTERS: Chapter[] = [
  {
    id: "accounts",
    title: "Accounts and cards",
    body: "Every bank account, credit card and food card, with what each holds today and what each card owes.",
    rows: [
      { name: "HDFC savings", value: "₹1,84,320" },
      { name: "SBI salary", value: "₹62,410" },
      { name: "ICICI Amazon Pay card", detail: "Due 12 Dec", value: "₹18,960" },
      { name: "Pluxee food card", value: "₹3,150" }
    ]
  },
  {
    id: "spending",
    title: "Where the month went",
    body: "Every spend has a SubType, so the month splits itself, and a budget says Watch before it is crossed.",
    rows: [
      { name: "Rent", value: "₹28,000" },
      { name: "Groceries", detail: "Watch", value: "₹14,820" },
      { name: "Eating out", value: "₹6,240" },
      { name: "Fuel", value: "₹4,910" }
    ]
  },
  {
    id: "loans",
    title: "Loans and EMIs",
    body: "What is left on each loan, how many months to go and the month it closes. Card EMIs sit inside the card bill.",
    rows: [
      { name: "Home loan", detail: "142 months left", value: "₹38,12,400" },
      { name: "Car loan", detail: "19 months left", value: "₹2,96,800" },
      { name: "Phone, on the card", detail: "EMI 4 of 6", value: "₹8,400" }
    ]
  },
  {
    id: "investments",
    title: "What it is worth now",
    body: "Mutual funds, stocks, gold, PF, deposits, and kinds of your own like silver. Every payment into one lands on its holding.",
    rows: [
      { name: "Mutual funds", detail: "+12.3%", value: "₹7,18,560" },
      { name: "PF", detail: "+8.1%", value: "₹4,82,300" },
      { name: "Gold", detail: "+21.8%", value: "₹1,46,200" },
      { name: "Silver", detail: "+6.1%", value: "₹38,900" }
    ]
  },
  {
    id: "trips",
    title: "Trips, kept together",
    body: "Mark a spend as part of a trip and it adds up under the trip, while still counting in its month.",
    rows: [
      { name: "Goa, 4 days", detail: "Budget ₹45,000", value: "₹38,420" },
      { name: "Hampi weekend", value: "₹11,860" },
      { name: "Coorg", detail: "Budget ₹25,000", value: "₹22,300" }
    ]
  }
];

/** How much of each stretch between two sections the note spends still, so it can be read. */
const HOLD = 0.24;

/**
 * Where the sheet the words are printed on lies, for each section: -1 off the left edge, 0 on
 * the left, 1 on the right. The note slides under it, so a close look at one part of the note
 * never runs under the words. Phones have no sheet; their words sit under the note instead.
 */
const SHEET = [-1, 0, 1, 0, 1, 0, -1];

/** Where the note goes for each section, in order: the opening, the five chapters, the back. */
function posesFor(scene: NoteScene, phone: boolean): Pose[] {
  const at = (region: { x: number; y: number }) => frontFocus(region.x, region.y);
  // On a phone the part shown sits in the top half and the words sit under it; on a wider
  // screen it sits on the side the words are not.
  const place = (side: 1 | -1) => (phone ? { sx: 0, sy: 0.4 } : { sx: 0.4 * side, sy: 0 });
  const near = phone ? 1.55 : 1;
  const opening: Pose = phone
    ? // Whole, and above the words: none of it runs into the ground the headline sits on.
      { rx: -0.34, ry: -0.18, rz: -1.2, fx: 0, fy: 0, dist: scene.fitDistance(0.86, 0.42, true), sx: 0, sy: 0.44, bend: 0.05 }
    : { rx: -0.3, ry: -0.5, rz: 0.1, fx: 0, fy: 0, dist: scene.fitDistance(0.6, 0.86), sx: 0.36, sy: 0.02, bend: 0.06 };
  // On a phone the note is turned on end and the camera comes in on the clear panel until it
  // spans the screen, so the form on it has room; the landscape runs off the bottom edge.
  const panel = REGIONS.panel;
  const panelAcross = (panel.bottom - panel.top) / 1000;
  const tan = Math.tan((15 * Math.PI) / 180);
  const finale: Pose = phone
    ? {
        rx: 0,
        ry: Math.PI,
        rz: -Math.PI / 2,
        ...backFocus((panel.left + panel.right) / 2, (panel.top + panel.bottom) / 2),
        dist: panelAcross / 0.94 / (2 * tan * scene.aspect),
        sx: 0,
        sy: 0,
        bend: 0
      }
    : { rx: 0, ry: Math.PI, rz: 0, fx: 0, fy: 0, dist: scene.fitDistance(0.86, 0.8), sx: 0, sy: -0.05, bend: 0 };
  return [
    opening,
    // Accounts: in close along the thread, turned so it runs across and its windows read.
    {
      rx: -0.16,
      ry: 0.14,
      rz: -Math.PI / 2 + 0.06,
      ...at(REGIONS.thread),
      dist: 1.05 * near,
      ...(phone ? { sx: 0, sy: 0.42 } : { sx: 0.4, sy: 0.12 }),
      bend: 0.03
    },
    { rx: 0.08, ry: -0.34, rz: -0.03, ...at(REGIONS.window), dist: 1.5 * near, ...place(-1), bend: 0.03 },
    { rx: -0.58, ry: 0.16, rz: 0.06, ...at(REGIONS.ladder), dist: 1.65 * near, ...place(1), bend: 0.03 },
    { rx: 0.12, ry: 0.4, rz: -0.08, ...frontFocus(REGIONS.seal.x - 30, REGIONS.seal.y), dist: 1.55 * near, ...place(-1), bend: 0.04 },
    {
      rx: -0.08,
      ry: Math.PI - 0.34,
      rz: 0.04,
      ...backFocus(REGIONS.vignette.x, REGIONS.vignette.y),
      dist: 1.9 * near,
      ...place(1),
      bend: 0.04
    },
    finale
  ];
}

export default function Landing({ onSignedIn, sessionEnded = false }: { onSignedIn: () => void; sessionEnded?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const email = useRef<HTMLInputElement>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const [noScene, setNoScene] = useState(false);

  useEffect(() => {
    const host = root.current;
    const surface = canvas.current;
    if (!host || !surface) return;
    const reduced = prefersReducedMotion();
    const phoneQuery = window.matchMedia("(max-width: 759px)");

    let scene: NoteScene;
    try {
      scene = new NoteScene(surface, { phone: phoneQuery.matches });
    } catch {
      // No WebGL: the page still reads and still signs in, over the plain plate.
      setNoScene(true);
      return;
    }

    const lenis = reduced ? null : new Lenis({ lerp: 0.11, smoothWheel: true, wheelMultiplier: 0.9 });
    lenisRef.current = lenis;
    const lenisTick = (time: number) => lenis?.raf(time * 1000);
    if (lenis) {
      lenis.on("scroll", ScrollTrigger.update);
      gsap.ticker.add(lenisTick);
      gsap.ticker.lagSmoothing(0);
    }

    const sections = Array.from(host.querySelectorAll<HTMLElement>("[data-stop]"));
    const pose: Pose = { rx: 0, ry: 0, rz: 0, fx: 0, fy: 0, dist: 4, sx: 0, sy: 0, bend: 0 };
    // The arrival: the note settles into the opening once, and never again.
    const arrival = { k: reduced ? 0 : 1 };
    // A slight lean toward a mouse pointer, so the note feels like something you could pick up.
    const lean = { x: 0, y: 0 };
    const shown: Pose = { ...pose };
    const sheet = { at: SHEET[0] };
    let sheetShown = NaN;
    let poses: Pose[] = [];
    let timeline: gsap.core.Timeline | null = null;
    let scrub: ScrollTrigger | null = null;
    let stepTriggers: ScrollTrigger[] = [];

    const draw = () => {
      Object.assign(shown, pose);
      shown.rx += -0.26 * arrival.k + lean.y * 0.05;
      shown.ry += 0.55 * arrival.k + lean.x * 0.08;
      shown.sy += -0.1 * arrival.k;
      shown.dist *= 1 + 0.18 * arrival.k;
      if (scene.render(shown)) host.classList.add("is-drawn");
      if (sheet.at !== sheetShown) {
        sheetShown = sheet.at;
        host.style.setProperty("--sheet", sheet.at.toFixed(4));
      }
    };

    const layOutForm = () => {
      const rect = scene.panelRect(poses[poses.length - 1]);
      host.style.setProperty("--panel-left", `${rect.left}px`);
      host.style.setProperty("--panel-top", `${rect.top}px`);
      host.style.setProperty("--panel-width", `${rect.width}px`);
      host.style.setProperty("--panel-height", `${rect.height}px`);
    };

    /*
     * One timeline across the whole page, measured in pixels of scroll: each section's pose is
     * reached when that section is centred, and held for a while around it.
     */
    const build = () => {
      scrub?.kill();
      timeline?.kill();
      stepTriggers.forEach((trigger) => trigger.kill());
      stepTriggers = [];
      scene.resize(surface.clientWidth, surface.clientHeight);
      poses = posesFor(scene, phoneQuery.matches);
      layOutForm();

      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const stops = sections.map((section, index) => {
        if (index === 0) return 0;
        if (index === sections.length - 1) return max;
        const top = section.getBoundingClientRect().top + window.scrollY;
        return Math.min(max, Math.max(0, top + section.offsetHeight / 2 - window.innerHeight / 2));
      });

      if (reduced) {
        // No travel: the note is simply in each section's place when that section arrives.
        const settle = (index: number) => {
          Object.assign(pose, poses[index]);
          sheet.at = SHEET[index];
        };
        settle(0);
        sections.forEach((section, index) => {
          stepTriggers.push(
            ScrollTrigger.create({
              trigger: section,
              start: index === sections.length - 1 ? "top 60%" : "top center",
              end: index === sections.length - 1 ? "bottom bottom" : "bottom center",
              onToggle: (self) => self.isActive && settle(index),
              onLeaveBack: () => settle(Math.max(0, index - 1))
            })
          );
        });
      } else {
        Object.assign(pose, poses[0]);
        sheet.at = SHEET[0];
        timeline = gsap.timeline({ paused: true });
        timeline.set(pose, { ...poses[0] }, 0);
        timeline.set(sheet, { at: SHEET[0] }, 0);
        for (let i = 1; i < poses.length; i += 1) {
          const span = stops[i] - stops[i - 1];
          const start = stops[i - 1] + span * HOLD;
          const duration = span * (1 - 2 * HOLD);
          timeline.to(pose, { ...poses[i], duration, ease: "power2.inOut" }, start);
          timeline.to(sheet, { at: SHEET[i], duration, ease: "power3.inOut" }, start);
        }
        timeline.set({}, {}, max);
        scrub = ScrollTrigger.create({ start: 0, end: max, scrub: true, animation: timeline });
      }
      ScrollTrigger.refresh();
      draw();
    };

    // The thread down the edge, inked as far as the reader has come.
    const progress = ScrollTrigger.create({
      start: 0,
      end: "max",
      onUpdate: (self) => host.style.setProperty("--read", self.progress.toFixed(4))
    });
    // Near the end the bar's own Sign in steps aside: the form is right there.
    const atForm = ScrollTrigger.create({
      trigger: sections[sections.length - 1],
      start: "top 40%",
      onToggle: (self) => host.classList.toggle("at-form", self.isActive)
    });

    gsap.ticker.add(draw);

    let disposed = false;
    const paint = () => {
      if (!disposed) scene.setPalette(readPalette());
    };
    // The engraving is lettered in the app's face: wait for it, or the canvas falls back to
    // another and the note is printed in the wrong type.
    Promise.all([
      document.fonts.load('500 76px "Anek Latin Variable"'),
      document.fonts.load('600 15px "Anek Latin Variable"')
    ])
      .catch(() => undefined)
      .then(() => {
        paint();
        build();
        if (!reduced) gsap.to(arrival, { k: 0, duration: 2.1, ease: "expo.out", delay: 0.1 });
      });

    const themeWatch = new MutationObserver(paint);
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    let resizeTimer = 0;
    const onResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(build, 120);
    };
    window.addEventListener("resize", onResize);

    const leanTo = { x: gsap.quickTo(lean, "x", { duration: 1.2, ease: "power3.out" }), y: gsap.quickTo(lean, "y", { duration: 1.2, ease: "power3.out" }) };
    const fine = window.matchMedia("(pointer: fine)").matches && !reduced;
    const onPointer = (event: PointerEvent) => {
      leanTo.x((event.clientX / window.innerWidth) * 2 - 1);
      leanTo.y((event.clientY / window.innerHeight) * 2 - 1);
    };
    if (fine) window.addEventListener("pointermove", onPointer);

    return () => {
      disposed = true;
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointer);
      window.clearTimeout(resizeTimer);
      themeWatch.disconnect();
      gsap.ticker.remove(draw);
      gsap.ticker.remove(lenisTick);
      gsap.killTweensOf(arrival);
      gsap.killTweensOf(lean);
      progress.kill();
      atForm.kill();
      stepTriggers.forEach((trigger) => trigger.kill());
      scrub?.kill();
      timeline?.kill();
      lenis?.destroy();
      lenisRef.current = null;
      scene.dispose();
      // The app opens at its top, not at the scroll position the sign-in form was at.
      window.scrollTo(0, 0);
    };
  }, []);

  /* Sent here because a session ran out mid-use: straight to the form, not to the top of a tour
     the person has already been through. Instant, not the long glide the bar's button takes. */
  useEffect(() => {
    if (!sessionEnded) return;
    document.getElementById("sign-in")?.scrollIntoView();
    email.current?.focus({ preventScroll: true });
  }, [sessionEnded]);

  const toForm = (event: React.MouseEvent) => {
    event.preventDefault();
    const target = document.getElementById("sign-in");
    if (!target) return;
    const focus = () => email.current?.focus({ preventScroll: true });
    if (lenisRef.current) {
      lenisRef.current.scrollTo(target, { duration: 2.4, easing: (t) => 1 - Math.pow(1 - t, 4), onComplete: focus });
    } else {
      target.scrollIntoView();
      focus();
    }
  };

  return (
    <div ref={root} className={`landing${noScene ? " no-scene" : ""}`}>
      <canvas ref={canvas} className="landing-canvas" aria-hidden="true" />
      <div className="landing-sheet" aria-hidden="true" />
      <div className="landing-thread" aria-hidden="true">
        <span />
      </div>

      <header className="landing-bar">
        <span className="landing-brand">
          <RupeeMark />
          Financial Tracker
        </span>
        <a className="primary-action landing-bar-action" href="#sign-in" onClick={toForm}>
          Sign in
        </a>
      </header>

      <main>
        <section className="landing-opening" data-stop>
          <h1>Every rupee the household has, owes and spends</h1>
          <p>
            Accounts and cards, the month’s spending, loans and EMIs, investments and trips, in one place. For a few
            people, by invitation.
          </p>
          <span className="landing-cue">Scroll to turn the note over</span>
        </section>

        {CHAPTERS.map((chapter, index) => (
          <section key={chapter.id} className="landing-chapter" data-stop data-side={index % 2 === 0 ? "left" : "right"}>
            <div className="landing-copy">
              <h2>{chapter.title}</h2>
              <p>{chapter.body}</p>
              <dl className="landing-ledger">
                {chapter.rows.map((row) => (
                  <div key={row.name} className="landing-row">
                    <dt>
                      {row.name}
                      {row.detail && <span>{row.detail}</span>}
                    </dt>
                    <dd>{row.value}</dd>
                  </div>
                ))}
              </dl>
              <p className="landing-sample">A sample household. Your own figures stay behind the sign-in.</p>
            </div>
          </section>
        ))}

        <section className="landing-finale" id="sign-in" data-stop>
          <div className="landing-form">
            <div className="landing-form-inner">
              <h2>Sign in</h2>
              <p role={sessionEnded ? "status" : undefined}>
                {sessionEnded
                  ? "Your session ended, so nothing after that point was saved. Sign in to carry on."
                  : "Use the email your account was made with."}
              </p>
              <SignInForm ref={email} onSignedIn={onSignedIn} />
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
