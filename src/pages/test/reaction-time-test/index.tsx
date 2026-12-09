import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, RotateCcw, Zap } from "lucide-react";
import Header from "@/components/Header";
import { Button } from "@/components/ui/button";
import CollapsibleFAQ from "@/components/CollapsibleFAQ";
import { SEOHead, createBreadcrumbSchema, createFAQSchema } from "@/components/SEOHead";
import { cn } from "@/lib/utils";

const ROUNDS = 5;
const MIN_MS = 100;
type Attempt = { at: string; avg: number; best: number; times: number[]; falseStarts: number; device: "touch" | "mouse" };
type Phase = "idle" | "waiting" | "go" | "result" | "early" | "done";

const STORE = "reactionTestHistory";
const TITLE = "Reaction Time Test — Average of 5 Tries, False Starts Excluded";
const DESC =
  "Free reaction time test: click the moment the box turns green. Your score is the average of 5 valid tries; false starts are shown and not counted, and the page explains how your screen and device add delay.";

const faqs = [
  {
    question: "How is my reaction time score calculated?",
    answer:
      "You do 5 valid tries. Each try measures the milliseconds from the moment the box turns green to your click or tap. Your score is the average of those 5 times, rounded to the nearest millisecond. Your fastest single try is shown separately.",
  },
  {
    question: "What counts as a false start?",
    answer:
      "Clicking while the box is still red is a false start. So is a response faster than 100 ms after green, because that is treated as a guess rather than a reaction (sprint starts use the same 0.1 second line). False starts are counted and shown, but they are never part of your average: that try is simply repeated.",
  },
  {
    question: "Why does the wait before green change every time?",
    answer:
      "The delay is random, between 1.5 and 4.5 seconds, so you cannot learn the rhythm and click early on purpose. A fixed delay would measure timing, not reaction.",
  },
  {
    question: "Why is my score slower on some devices?",
    answer:
      "Part of every measured time is not you. The screen has to draw the green box: a 60 Hz screen redraws every 16.7 ms, so green can appear up to one frame after it was set. The mouse or touch screen, the operating system and the browser each add their own delay too. Compare tries made on the same device, and the history table records whether you used touch or a mouse.",
  },
  {
    question: "Is my result saved?",
    answer:
      "Your last 20 sessions are kept only in this browser (local storage), with the time, average, best try, false starts and input type. Nothing is sent to a server. Clearing your browser data removes them.",
  },
];

const detectDevice = (): "touch" | "mouse" =>
  typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches ? "touch" : "mouse";

const loadHistory = (): Attempt[] => {
  try {
    return JSON.parse(localStorage.getItem(STORE) || "[]");
  } catch {
    return [];
  }
};

const ReactionTimeTest = () => {
  const [phase, setPhase] = useState<Phase>("idle");
  const [times, setTimes] = useState<number[]>([]);
  const [falseStarts, setFalseStarts] = useState(0);
  const [lastMs, setLastMs] = useState<number | null>(null);
  const [earlyWhy, setEarlyWhy] = useState<"red" | "fast">("red");
  const [history, setHistory] = useState<Attempt[]>([]);
  const timer = useRef<number | null>(null);
  const greenAt = useRef(0);

  useEffect(() => setHistory(loadHistory()), []);
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);

  const startWait = () => {
    setPhase("waiting");
    const delay = 1500 + Math.random() * 3000;
    timer.current = window.setTimeout(() => {
      greenAt.current = performance.now();
      setPhase("go");
      // Measure from the frame that shows green, not from when it was requested.
      requestAnimationFrame(() => { greenAt.current = performance.now(); });
    }, delay);
  };

  const save = (all: number[], fs: number) => {
    const a: Attempt = {
      at: new Date().toISOString(),
      avg: Math.round(all.reduce((x, y) => x + y, 0) / all.length),
      best: Math.min(...all),
      times: all,
      falseStarts: fs,
      device: detectDevice(),
    };
    const next = [a, ...loadHistory()].slice(0, 20);
    try {
      localStorage.setItem(STORE, JSON.stringify(next));
    } catch {
      /* storage blocked: keep in memory only */
    }
    setHistory(next);
  };

  const onPress = () => {
    const now = performance.now();
    if (phase === "idle" || phase === "result" || phase === "early") return startWait();
    if (phase === "waiting") {
      if (timer.current) window.clearTimeout(timer.current);
      setFalseStarts((n) => n + 1);
      setEarlyWhy("red");
      setPhase("early");
      return;
    }
    if (phase === "go") {
      const ms = Math.round(now - greenAt.current);
      if (ms < MIN_MS) {
        setFalseStarts((n) => n + 1);
        setEarlyWhy("fast");
        setLastMs(ms);
        setPhase("early");
        return;
      }
      const all = [...times, ms];
      setTimes(all);
      setLastMs(ms);
      if (all.length >= ROUNDS) {
        save(all, falseStarts);
        setPhase("done");
      } else setPhase("result");
    }
  };

  const reset = () => {
    if (timer.current) window.clearTimeout(timer.current);
    setTimes([]);
    setFalseStarts(0);
    setLastMs(null);
    setPhase("idle");
  };

  const avg = times.length ? Math.round(times.reduce((x, y) => x + y, 0) / times.length) : null;
  const last = history[0];
  const prevSame = phase === "done" ? history.slice(1).filter((h) => h.device === last?.device) : [];
  const bestAvg = prevSame.length ? Math.min(...prevSame.map((h) => h.avg)) : null;

  const boxText: Record<Phase, string> = {
    idle: "Click or tap here to start",
    waiting: "Wait for green…",
    go: "Click now!",
    result: `${lastMs} ms — click to go on`,
    early:
      earlyWhy === "red"
        ? "Too soon: false start. This try is not counted — click to retry"
        : `${lastMs} ms is faster than 100 ms: counted as a guess, not a reaction. Click to retry`,
    done: `Done: average ${avg} ms`,
  };

  return (
    <div className="min-h-screen gradient-hero flex flex-col">
      <SEOHead
        title={TITLE}
        description={DESC}
        path="/test/reaction-time-test/"
        jsonLd={[
          createBreadcrumbSchema([
            { name: "Home", path: "/" },
            { name: "Reaction Time Test", path: "/test/reaction-time-test/" },
          ]),
          createFAQSchema(faqs),
        ]}
      />
      <Header />
      <main className="flex-1 px-4 py-8">
        <div className="max-w-lg mx-auto test-card text-center">
          <div className="flex justify-center mb-3">
            <Zap className="w-12 h-12 text-primary" />
          </div>
          <h1 className="text-3xl md:text-4xl font-bold mb-2">Reaction Time Test</h1>
          <p className="text-muted-foreground mb-4">
            When the box turns green, click or tap as fast as you can. Your score is the average of {ROUNDS} valid tries.
          </p>
          <p className="text-sm rounded-lg bg-muted/50 p-3 mb-4 text-left">
            <span className="font-semibold">False-start rule:</span> a click while the box is red, or less than {MIN_MS} ms
            after green, is a false start. It is shown and counted below, never added to your average, and that try is repeated.
          </p>

          <div className="grid grid-cols-3 gap-2 mb-4 text-sm">
            <div className="rounded-lg bg-muted/50 p-3">
              <div className="text-muted-foreground">Try</div>
              <div className="text-2xl font-bold tabular-nums">
                {Math.min(times.length + (phase === "done" ? 0 : 1), ROUNDS)}/{ROUNDS}
              </div>
            </div>
            <div className="rounded-lg bg-muted/50 p-3">
              <div className="text-muted-foreground">Average</div>
              <div className="text-2xl font-bold tabular-nums">{avg !== null ? `${avg}` : "–"}</div>
            </div>
            <div className="rounded-lg bg-muted/50 p-3">
              <div className="text-muted-foreground">False starts</div>
              <div className="text-2xl font-bold tabular-nums">{falseStarts}</div>
            </div>
          </div>

          <button
            onPointerDown={(e) => {
              e.preventDefault();
              onPress();
            }}
            onKeyDown={(e) => {
              if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
                e.preventDefault();
                onPress();
              }
            }}
            disabled={phase === "done"}
            className={cn(
              "w-full h-56 rounded-2xl border-2 select-none touch-manipulation text-lg font-semibold px-4 transition-none",
              phase === "waiting" && "bg-red-600 border-red-700 text-white",
              phase === "go" && "bg-green-500 border-green-600 text-white",
              phase === "early" && "bg-amber-100 border-amber-400 text-amber-900",
              (phase === "idle" || phase === "result") && "border-dashed border-primary/50 bg-background hover:bg-primary/5",
              phase === "done" && "border-primary bg-primary/10 opacity-80"
            )}
            style={{ WebkitTapHighlightColor: "transparent" }}
          >
            {boxText[phase]}
          </button>

          {times.length > 0 && (
            <ol className="mt-4 flex flex-wrap justify-center gap-2 text-sm" aria-label="Valid tries">
              {times.map((t, i) => (
                <li key={i} className="rounded-md border border-border bg-card px-2 py-1 tabular-nums">
                  #{i + 1}: {t} ms
                </li>
              ))}
            </ol>
          )}

          {phase === "done" && (
            <div className="mt-6 text-left space-y-4">
              <div className="rounded-lg border border-border bg-card p-4">
                <p className="text-lg font-semibold">
                  Average of {ROUNDS} tries: {avg} ms
                </p>
                <p className="text-sm text-muted-foreground mt-1">
                  Fastest try {Math.min(...times)} ms, slowest {Math.max(...times)} ms. False starts not counted: {falseStarts}.
                  {bestAvg !== null &&
                    (last && last.avg < bestAvg
                      ? ` New best average on ${last.device} (previous best ${bestAvg} ms).`
                      : ` Your best average on ${last?.device} is ${bestAvg} ms.`)}
                </p>
              </div>
              <Button onClick={reset} size="lg" className="w-full gap-2">
                <RotateCcw className="w-4 h-4" /> Try again
              </Button>
            </div>
          )}

          {history.length > 0 && (
            <div className="mt-6 text-left">
              <h2 className="font-semibold mb-2">Your recent sessions (this browser only)</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-muted-foreground border-b border-border">
                      <th className="py-1 pr-2 text-left font-medium">When</th>
                      <th className="py-1 pr-2 text-left font-medium">Average</th>
                      <th className="py-1 pr-2 text-left font-medium">Best</th>
                      <th className="py-1 pr-2 text-left font-medium">False starts</th>
                      <th className="py-1 text-left font-medium">Input</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.slice(0, 10).map((h) => (
                      <tr key={h.at} className="border-b border-border/50">
                        <td className="py-1 pr-2 tabular-nums">
                          {new Date(h.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                        </td>
                        <td className="py-1 pr-2 tabular-nums font-semibold">{h.avg} ms</td>
                        <td className="py-1 pr-2 tabular-nums">{h.best} ms</td>
                        <td className="py-1 pr-2 tabular-nums">{h.falseStarts}</td>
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
            <h2 className="text-2xl font-bold mb-4">What Is a Reaction Time Test?</h2>
            <p className="text-muted-foreground leading-relaxed mb-3">
              A reaction time test measures how long it takes you to respond to a signal you cannot predict. Here
              the signal is the box turning from red to green after a random wait, and the response is your click
              or tap. The result is in milliseconds (thousandths of a second).
            </p>
            <p className="text-muted-foreground leading-relaxed">
              One try can be lucky or unlucky, so this test always averages {ROUNDS} valid tries and lists each one.
              Clicks that come too early are not quietly dropped: they are counted on screen as false starts, so
              you can see whether a fast average came from reacting or from guessing.
            </p>
          </div>

          <div>
            <h2 className="text-2xl font-bold mb-4">Your Device Adds Delay</h2>
            <p className="text-muted-foreground leading-relaxed mb-3">
              Every time measured in a browser includes more than your reaction. The screen has to show the green
              box: a 60 Hz screen draws a new frame every 16.7 ms (1000 ÷ 60), so green can appear up to one frame
              after the page asks for it. This test starts the clock on the frame that draws green to reduce that
              gap, but it cannot remove it.
            </p>
            <p className="text-muted-foreground leading-relaxed">
              Your mouse or touch screen, the operating system and the browser also each take some time to pass the
              click to the page, and the amount differs from one device to another. That is why your history records
              touch or mouse: compare a phone with a phone and a mouse with a mouse, not one with the other.
            </p>
          </div>

          <CollapsibleFAQ faqs={faqs} title="Reaction Time Test FAQ" />

          <div>
            <h2 className="text-2xl font-bold mb-4">More Tests to Try</h2>
            <div className="grid sm:grid-cols-3 gap-3">
              {[
                { to: "/test/cps-test/", label: "CPS Test (clicks per second)" },
                { to: "/test/mental-age-test/", label: "Mental Age Test" },
                { to: "/test/big-five-test/", label: "Big Five Personality Test" },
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

export default ReactionTimeTest;
