import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Keyboard, RotateCcw } from "lucide-react";
import Header from "@/components/Header";
import { Button } from "@/components/ui/button";
import CollapsibleFAQ from "@/components/CollapsibleFAQ";
import { SEOHead, createBreadcrumbSchema, createFAQSchema } from "@/components/SEOHead";
import { cn } from "@/lib/utils";

const WPM_SECONDS = 60;
const SPACE_MODES = [10, 30, 60] as const;
type SpaceMode = (typeof SPACE_MODES)[number];
type Mode = "wpm" | "space";
type Phase = "idle" | "running" | "done";
type Attempt =
  | { at: string; kind: "wpm"; wpm: number; raw: number; accuracy: number; device: "touch" | "keyboard" }
  | { at: string; kind: "space"; seconds: SpaceMode; presses: number; perSec: number; device: "touch" | "keyboard" };

const STORE = "wpmTestHistory";
const TITLE = "WPM Test — 1-Minute Typing Speed Test with a Spacebar Counter";
const DESC =
  "Free 1-minute WPM test: type the passage and get words per minute, raw speed and accuracy. Switch to spacebar counter mode to count presses in 10, 30 or 60 seconds. Your tries are saved in this browser.";

const SENTENCES = [
  "The bus was late again, so she walked the last two stops and still got there first.",
  "A small garden on the roof gives the building fresh herbs for most of the summer.",
  "He keeps a notebook by the door to write down ideas before they slip away.",
  "Our team meets on Monday mornings to plan the week and share what went wrong.",
  "The library stays open late during exams, and every table is full by nine.",
  "Rain on a tin roof is loud at first, but after a while it helps you sleep.",
  "She learned to cook by watching her grandmother and asking a lot of questions.",
  "If the river rises any higher, the old wooden bridge will have to close.",
  "Good shoes matter more than a fast bike when the trail turns to rocks and mud.",
  "The market sells bread, cheese and fruit from farms less than an hour away.",
  "Every winter the town hangs lights along the main street and plays music at dusk.",
  "He fixed the kitchen chair with two screws, some glue and a lot of patience.",
  "A good map shows you where you are, but a friend shows you where to eat.",
  "The new train line cut her trip to work from fifty minutes to twenty.",
  "They painted the fence blue, then argued for a week about whether it was green.",
  "Most of the bread was gone by noon, so they ate soup with crackers instead.",
];

const makePassage = () => {
  const start = Math.floor(Math.random() * SENTENCES.length);
  return Array.from({ length: SENTENCES.length }, (_, i) => SENTENCES[(start + i) % SENTENCES.length]).join(" ");
};

const faqs = [
  {
    question: "How is WPM calculated?",
    answer:
      "Typing tests count a word as 5 characters, spaces included, so long and short words are treated the same. Your WPM is the number of correctly typed characters divided by 5, per minute. Raw speed uses every character you typed, right or wrong. Accuracy is correct characters divided by all characters typed.",
  },
  {
    question: "When does the timer start?",
    answer:
      "On your first keystroke in the typing box, not when the page loads, so reading the first line does not cost you time. The round ends after exactly 60 seconds and anything typed after that is ignored.",
  },
  {
    question: "Can I fix mistakes?",
    answer:
      "Yes. Backspace works, and a corrected character counts as correct. Fixing mistakes costs time, so there is a trade-off between speed and accuracy, which is why both numbers are shown.",
  },
  {
    question: "How does the spacebar counter mode work?",
    answer:
      "Pick 10, 30 or 60 seconds and press the spacebar as many times as you can. The timer starts on your first press. Holding the key down counts once, because the automatic key repeat of your keyboard is not a press. On a phone or tablet, tap the large box instead.",
  },
  {
    question: "Is my result saved?",
    answer:
      "Your last 20 results from both modes are kept only in this browser (local storage), with the time and whether you used touch or a keyboard. Nothing is sent to a server. Clearing your browser data removes them.",
  },
];

const detectDevice = (): "touch" | "keyboard" =>
  typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches ? "touch" : "keyboard";

const loadHistory = (): Attempt[] => {
  try {
    return JSON.parse(localStorage.getItem(STORE) || "[]");
  } catch {
    return [];
  }
};

const scoreTyping = (passage: string, typed: string, seconds: number) => {
  let correct = 0;
  for (let i = 0; i < typed.length; i++) if (typed[i] === passage[i]) correct++;
  const minutes = seconds / 60;
  return {
    correct,
    wpm: Math.round(correct / 5 / minutes),
    raw: Math.round(typed.length / 5 / minutes),
    accuracy: typed.length ? Math.round((correct / typed.length) * 100) : 0,
  };
};

const WpmTest = () => {
  const [mode, setMode] = useState<Mode>("wpm");
  const [phase, setPhase] = useState<Phase>("idle");
  const [passage, setPassage] = useState(SENTENCES.join(" "));
  const [typed, setTyped] = useState("");
  const [spaceSecs, setSpaceSecs] = useState<SpaceMode>(10);
  const [presses, setPresses] = useState(0);
  const [left, setLeft] = useState(WPM_SECONDS);
  const [history, setHistory] = useState<Attempt[]>([]);
  const startedAt = useRef(0);
  const tick = useRef<number | null>(null);
  const typedRef = useRef("");
  const pressesRef = useRef(0);
  const phaseRef = useRef<Phase>("idle");
  const boxRef = useRef<HTMLTextAreaElement | null>(null);

  const duration = mode === "wpm" ? WPM_SECONDS : spaceSecs;

  useEffect(() => {
    setHistory(loadHistory());
    setPassage(makePassage());
  }, []);
  useEffect(() => () => { if (tick.current) window.clearInterval(tick.current); }, []);

  const save = (a: Attempt) => {
    const next = [a, ...loadHistory()].slice(0, 20);
    try {
      localStorage.setItem(STORE, JSON.stringify(next));
    } catch {
      /* storage blocked: keep in memory only */
    }
    setHistory(next);
  };

  const finish = () => {
    if (phaseRef.current !== "running") return;
    if (tick.current) window.clearInterval(tick.current);
    phaseRef.current = "done";
    setPhase("done");
    setLeft(0);
    const at = new Date().toISOString();
    if (mode === "wpm") {
      const s = scoreTyping(passage, typedRef.current, WPM_SECONDS);
      save({ at, kind: "wpm", wpm: s.wpm, raw: s.raw, accuracy: s.accuracy, device: detectDevice() });
    } else {
      const n = pressesRef.current;
      save({ at, kind: "space", seconds: spaceSecs, presses: n, perSec: Math.round((n / spaceSecs) * 10) / 10, device: detectDevice() });
    }
  };

  const start = () => {
    startedAt.current = performance.now();
    phaseRef.current = "running";
    setPhase("running");
    tick.current = window.setInterval(() => {
      const rem = duration - (performance.now() - startedAt.current) / 1000;
      if (rem <= 0) finish();
      else setLeft(Math.ceil(rem));
    }, 100);
  };

  const timeUp = () => phaseRef.current === "running" && performance.now() - startedAt.current >= duration * 1000;

  const reset = (nextMode: Mode = mode, nextSecs: SpaceMode = spaceSecs) => {
    if (tick.current) window.clearInterval(tick.current);
    phaseRef.current = "idle";
    typedRef.current = "";
    pressesRef.current = 0;
    setPhase("idle");
    setTyped("");
    setPresses(0);
    setMode(nextMode);
    setSpaceSecs(nextSecs);
    setLeft(nextMode === "wpm" ? WPM_SECONDS : nextSecs);
    if (nextMode === "wpm") setPassage(makePassage());
  };

  const onType = (value: string) => {
    if (phaseRef.current === "done") return;
    if (timeUp()) return finish();
    if (phaseRef.current === "idle") {
      if (!value) return;
      start();
    }
    const v = value.slice(0, passage.length);
    typedRef.current = v;
    setTyped(v);
    if (v.length >= passage.length) finish();
  };

  const press = () => {
    if (phaseRef.current === "done") return;
    if (timeUp()) return finish();
    if (phaseRef.current === "idle") start();
    pressesRef.current += 1;
    setPresses(pressesRef.current);
  };

  useEffect(() => {
    if (mode !== "space") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" && e.key !== " ") return;
      e.preventDefault();
      if (!e.repeat) press();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const live = scoreTyping(passage, typed, Math.max(1, Math.min(duration, (performance.now() - startedAt.current) / 1000)));
  const final = phase === "done" && mode === "wpm" ? scoreTyping(passage, typed, WPM_SECONDS) : null;
  const shown = passage.slice(0, Math.max(typed.length + 160, 220));
  const last = history[0];
  const prevSame =
    phase === "done" && last
      ? history.slice(1).filter((h) =>
          h.kind === last.kind && h.device === last.device && (h.kind === "wpm" || (last.kind === "space" && h.seconds === last.seconds))
        )
      : [];
  const bestPrev = prevSame.length
    ? Math.max(...prevSame.map((h) => (h.kind === "wpm" ? h.wpm : h.presses)))
    : null;

  return (
    <div className="min-h-screen gradient-hero flex flex-col">
      <SEOHead
        title={TITLE}
        description={DESC}
        path="/test/wpm-test/"
        jsonLd={[
          createBreadcrumbSchema([
            { name: "Home", path: "/" },
            { name: "WPM Test", path: "/test/wpm-test/" },
          ]),
          createFAQSchema(faqs),
        ]}
      />
      <Header />
      <main className="flex-1 px-4 py-8">
        <div className="max-w-2xl mx-auto test-card text-center">
          <div className="flex justify-center mb-3">
            <Keyboard className="w-12 h-12 text-primary" />
          </div>
          <h1 className="text-3xl md:text-4xl font-bold mb-2">WPM Test</h1>
          <p className="text-muted-foreground mb-4">
            {mode === "wpm"
              ? "Type the passage below for 1 minute. The timer starts on your first keystroke."
              : "Press the spacebar as many times as you can. The timer starts on your first press."}
          </p>

          <div className="flex justify-center gap-2 mb-3" role="tablist" aria-label="Test mode">
            {([
              ["wpm", "Typing speed (WPM)"],
              ["space", "Spacebar counter"],
            ] as const).map(([m, label]) => (
              <button
                key={m}
                role="tab"
                aria-selected={mode === m}
                onClick={() => reset(m)}
                className={cn(
                  "px-4 py-2 rounded-lg border text-sm font-semibold",
                  mode === m ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:border-primary/40"
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {mode === "space" && (
            <div className="flex justify-center gap-2 mb-4" aria-label="Round length">
              {SPACE_MODES.map((s) => (
                <button
                  key={s}
                  onClick={() => reset("space", s)}
                  aria-pressed={spaceSecs === s}
                  className={cn(
                    "px-3 py-1 rounded-md border text-sm",
                    spaceSecs === s ? "border-primary bg-primary/10 font-semibold" : "border-border bg-card"
                  )}
                >
                  {s} s
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-3 gap-2 mb-4 text-sm">
            <div className="rounded-lg bg-muted/50 p-3">
              <div className="text-muted-foreground">Time left</div>
              <div className="text-2xl font-bold tabular-nums">{left}s</div>
            </div>
            {mode === "wpm" ? (
              <>
                <div className="rounded-lg bg-muted/50 p-3">
                  <div className="text-muted-foreground">WPM</div>
                  <div className="text-2xl font-bold tabular-nums">{phase === "idle" ? "–" : (final ?? live).wpm}</div>
                </div>
                <div className="rounded-lg bg-muted/50 p-3">
                  <div className="text-muted-foreground">Accuracy</div>
                  <div className="text-2xl font-bold tabular-nums">{phase === "idle" ? "–" : `${(final ?? live).accuracy}%`}</div>
                </div>
              </>
            ) : (
              <>
                <div className="rounded-lg bg-muted/50 p-3">
                  <div className="text-muted-foreground">Presses</div>
                  <div className="text-2xl font-bold tabular-nums">{presses}</div>
                </div>
                <div className="rounded-lg bg-muted/50 p-3">
                  <div className="text-muted-foreground">Per second</div>
                  <div className="text-2xl font-bold tabular-nums">
                    {phase === "done" ? (Math.round((presses / spaceSecs) * 10) / 10).toFixed(1) : "–"}
                  </div>
                </div>
              </>
            )}
          </div>

          {mode === "wpm" ? (
            <>
              <p
                className="text-left text-lg leading-relaxed rounded-lg border border-border bg-card p-4 mb-3 font-mono break-words"
                aria-label="Passage to type"
                onClick={() => boxRef.current?.focus()}
              >
                {shown.split("").map((ch, i) => (
                  <span
                    key={i}
                    className={cn(
                      i < typed.length && (typed[i] === ch ? "text-green-700" : "bg-red-200 text-red-800"),
                      i === typed.length && phase !== "done" && "underline decoration-2 decoration-primary"
                    )}
                  >
                    {ch}
                  </span>
                ))}
                {shown.length < passage.length && <span className="text-muted-foreground">…</span>}
              </p>
              <textarea
                ref={boxRef}
                value={typed}
                onChange={(e) => onType(e.target.value)}
                onPaste={(e) => e.preventDefault()}
                disabled={phase === "done"}
                rows={3}
                autoCapitalize="off"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                aria-label="Type the passage here"
                placeholder="Start typing here…"
                className="w-full rounded-lg border-2 border-dashed border-primary/50 bg-background p-3 text-base font-mono focus:outline-none focus:border-primary"
              />
            </>
          ) : (
            <button
              onPointerDown={(e) => {
                if (e.pointerType === "mouse") return;
                e.preventDefault();
                press();
              }}
              disabled={phase === "done"}
              className={cn(
                "w-full h-48 rounded-2xl border-2 select-none touch-manipulation text-lg font-semibold px-4",
                phase === "running" ? "border-primary bg-primary/10" : "border-dashed border-primary/50 bg-background",
                phase === "done" && "opacity-80"
              )}
              style={{ WebkitTapHighlightColor: "transparent" }}
            >
              {phase === "done"
                ? `Done: ${presses} presses in ${spaceSecs} s`
                : phase === "running"
                  ? "Keep pressing!"
                  : "Press the spacebar (or tap here) to start"}
            </button>
          )}

          {phase === "done" && (
            <div className="mt-6 text-left space-y-4">
              <div className="rounded-lg border border-border bg-card p-4">
                {final ? (
                  <>
                    <p className="text-lg font-semibold">
                      {final.wpm} WPM, {final.accuracy}% accuracy
                    </p>
                    <p className="text-sm text-muted-foreground mt-1">
                      {final.correct} correct characters of {typed.length} typed in 60 seconds. Raw speed {final.raw} WPM.
                      {bestPrev !== null &&
                        (final.wpm > bestPrev
                          ? ` New best on ${last?.device} (previous best ${bestPrev} WPM).`
                          : ` Your best on ${last?.device} is ${bestPrev} WPM.`)}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-lg font-semibold">
                      {presses} presses in {spaceSecs} seconds
                    </p>
                    <p className="text-sm text-muted-foreground mt-1">
                      That is {(Math.round((presses / spaceSecs) * 10) / 10).toFixed(1)} presses per second.
                      {bestPrev !== null &&
                        (presses > bestPrev
                          ? ` New best for ${spaceSecs} s on ${last?.device} (previous best ${bestPrev}).`
                          : ` Your best for ${spaceSecs} s on ${last?.device} is ${bestPrev}.`)}
                    </p>
                  </>
                )}
              </div>
              <Button onClick={() => reset()} size="lg" className="w-full gap-2">
                <RotateCcw className="w-4 h-4" /> Try again
              </Button>
            </div>
          )}

          {history.length > 0 && (
            <div className="mt-6 text-left">
              <h2 className="font-semibold mb-2">Your recent results (this browser only)</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-muted-foreground border-b border-border">
                      <th className="py-1 pr-2 text-left font-medium">When</th>
                      <th className="py-1 pr-2 text-left font-medium">Mode</th>
                      <th className="py-1 pr-2 text-left font-medium">Result</th>
                      <th className="py-1 text-left font-medium">Input</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.slice(0, 10).map((h) => (
                      <tr key={h.at} className="border-b border-border/50">
                        <td className="py-1 pr-2 tabular-nums">
                          {new Date(h.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                        </td>
                        <td className="py-1 pr-2">{h.kind === "wpm" ? "Typing 60 s" : `Spacebar ${h.seconds} s`}</td>
                        <td className="py-1 pr-2 tabular-nums font-semibold">
                          {h.kind === "wpm" ? `${h.wpm} WPM, ${h.accuracy}%` : `${h.presses} (${h.perSec}/s)`}
                        </td>
                        <td className="py-1">{h.device}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </main>

      <section className="px-4 pb-16">
        <div className="max-w-2xl mx-auto space-y-10">
          <div>
            <h2 className="text-2xl font-bold mb-4">What Is a WPM Test?</h2>
            <p className="text-muted-foreground leading-relaxed mb-3">
              WPM means words per minute. Because real words differ in length, typing tests use a standard word of 5
              characters, spaces and punctuation included. Typing 250 correct characters in one minute is therefore
              50 WPM, whatever the actual words were.
            </p>
            <p className="text-muted-foreground leading-relaxed">
              This test shows three numbers. WPM counts only correct characters. Raw speed counts everything you
              typed, so the gap between the two shows what mistakes cost you. Accuracy is the share of characters
              you typed correctly. The passage is plain everyday English, picked from a random starting sentence
              each time so you cannot memorise it.
            </p>
          </div>

          <div>
            <h2 className="text-2xl font-bold mb-4">Spacebar Counter Mode</h2>
            <p className="text-muted-foreground leading-relaxed mb-3">
              The second mode measures one key only: how many times you can press the spacebar in 10, 30 or 60
              seconds. It is a quick test of finger speed, separate from reading and spelling. Each press is counted
              when the key goes down, and holding the key is counted once, so only real presses add up.
            </p>
            <p className="text-muted-foreground leading-relaxed">
              Both modes save to the same history, with the input type, so you can compare a keyboard with a
              keyboard and a touch screen with a touch screen.
            </p>
          </div>

          <CollapsibleFAQ faqs={faqs} title="WPM Test FAQ" />

          <div>
            <h2 className="text-2xl font-bold mb-4">More Tests to Try</h2>
            <div className="grid sm:grid-cols-3 gap-3">
              {[
                { to: "/test/cps-test/", label: "CPS Test (clicks per second)" },
                { to: "/test/reaction-time-test/", label: "Reaction Time Test" },
                { to: "/test/mental-age-test/", label: "Mental Age Test" },
              ].map((t) => (
                <Link
                  key={t.to}
                  to={t.to}
                  className="flex items-center justify-between gap-2 p-4 rounded-lg border border-border bg-card hover:border-primary/40 transition-colors cursor-pointer"
                >
                  <span className="font-medium text-sm">{t.label}</span>
                  <ArrowRight className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default WpmTest;
