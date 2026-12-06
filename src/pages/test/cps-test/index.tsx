import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, MousePointerClick, RotateCcw } from "lucide-react";
import Header from "@/components/Header";
import { Button } from "@/components/ui/button";
import CollapsibleFAQ from "@/components/CollapsibleFAQ";
import { SEOHead, createBreadcrumbSchema, createFAQSchema } from "@/components/SEOHead";
import { cn } from "@/lib/utils";

const MODES = [1, 5, 10, 60] as const;
type Mode = (typeof MODES)[number];
type Attempt = { at: string; mode: Mode; clicks: number; cps: number; sdMs: number; device: "touch" | "mouse" };

const STORE = "cpsTestHistory";
const TITLE = "CPS Test — Clicks Per Second in 1, 5, 10 or 60 Seconds";
const DESC =
  "Free CPS test: click as fast as you can for 1, 5, 10 or 60 seconds. See your clicks per second, a chart of every gap between clicks, and how this try compares with your last ones.";

const faqs = [
  {
    question: "How is CPS calculated?",
    answer:
      "CPS is the number of clicks you made divided by the length of the round in seconds. The timer starts on your first click, so reaction time before that click is not counted.",
  },
  {
    question: "Which mode should I use: 1, 5, 10 or 60 seconds?",
    answer:
      "Short rounds show your top burst speed; long rounds show how well you keep the pace. Most people score higher in 1 or 5 seconds than in 60, because the hand tires. Comparing the same mode over several tries is the fairest way to track progress.",
  },
  {
    question: "What does the click-gap chart show?",
    answer:
      "Each bar is the time in milliseconds between two clicks. Even bars mean a steady rhythm. A rising line of bars near the end of the round means you slowed down. The consistency figure is the standard deviation of those gaps: lower is steadier.",
  },
  {
    question: "Is my score saved?",
    answer:
      "Your last 20 tries are kept only in this browser (local storage), with the time, mode and whether you used touch or a mouse, so you can compare tries. Nothing is sent to a server. Clearing your browser data removes them.",
  },
  {
    question: "Why is my score different on my phone?",
    answer:
      "Tapping a touch screen and clicking a mouse button use different movements, and devices handle input differently. That is why each saved try records the input type: compare touch with touch and mouse with mouse.",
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

const sd = (xs: number[]) => {
  if (xs.length < 2) return 0;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
};

const GapChart = ({ gaps }: { gaps: number[] }) => {
  if (gaps.length === 0) return null;
  const max = Math.max(...gaps, 1);
  const w = 320;
  const h = 120;
  const bw = w / gaps.length;
  return (
    <svg role="img" aria-label={`Gap between clicks, ${gaps.length} gaps`} viewBox={`0 0 ${w} ${h}`} className="w-full h-32" preserveAspectRatio="none">
      {gaps.map((g, i) => {
        const bh = (g / max) * (h - 4);
        return <rect key={i} x={i * bw} y={h - bh} width={Math.max(bw - 1, 0.5)} height={bh} className="fill-primary/70" />;
      })}
    </svg>
  );
};

const CpsTest = () => {
  const [mode, setMode] = useState<Mode>(5);
  const [phase, setPhase] = useState<"idle" | "running" | "done">("idle");
  const [clicks, setClicks] = useState(0);
  const [left, setLeft] = useState<number>(5);
  const [gaps, setGaps] = useState<number[]>([]);
  const [history, setHistory] = useState<Attempt[]>([]);
  const times = useRef<number[]>([]);
  const timer = useRef<number | null>(null);
  const over = useRef(false);

  useEffect(() => setHistory(loadHistory()), []);
  useEffect(() => () => { if (timer.current) window.clearInterval(timer.current); }, []);

  const reset = (m: Mode = mode) => {
    if (timer.current) window.clearInterval(timer.current);
    times.current = [];
    over.current = false;
    setMode(m);
    setPhase("idle");
    setClicks(0);
    setLeft(m);
    setGaps([]);
  };

  const finish = () => {
    if (timer.current) window.clearInterval(timer.current);
    over.current = true;
    const t = times.current;
    setClicks(t.length);
    const g = t.slice(1).map((x, i) => Math.round(x - t[i]));
    setGaps(g);
    setPhase("done");
    const a: Attempt = {
      at: new Date().toISOString(),
      mode,
      clicks: t.length,
      cps: Math.round((t.length / mode) * 100) / 100,
      sdMs: Math.round(sd(g)),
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

  const onClick = () => {
    if (over.current) return;
    const now = performance.now();
    if (phase === "idle") {
      const end = now + mode * 1000;
      times.current = [now];
      setClicks(1);
      setPhase("running");
      timer.current = window.setInterval(() => {
        const rest = (end - performance.now()) / 1000;
        if (rest <= 0) finish();
        else setLeft(Math.ceil(rest * 10) / 10);
      }, 50);
      return;
    }
    times.current.push(now);
    setClicks(times.current.length);
  };

  const elapsed = mode - left;
  const live = phase === "running" && elapsed > 0 ? clicks / elapsed : 0;
  const last = history[0];
  const prevSame = phase === "done" ? history.slice(1).filter((h) => h.mode === mode && h.device === last?.device) : [];
  const best = prevSame.length ? Math.max(...prevSame.map((h) => h.cps)) : null;

  return (
    <div className="min-h-screen gradient-hero flex flex-col">
      <SEOHead
        title={TITLE}
        description={DESC}
        path="/test/cps-test/"
        jsonLd={[
          createBreadcrumbSchema([
            { name: "Home", path: "/" },
            { name: "CPS Test", path: "/test/cps-test/" },
          ]),
          createFAQSchema(faqs),
        ]}
      />
      <Header />
      <main className="flex-1 px-4 py-8">
        <div className="max-w-lg mx-auto test-card text-center">
          <div className="flex justify-center mb-3">
            <MousePointerClick className="w-12 h-12 text-primary" />
          </div>
          <h1 className="text-3xl md:text-4xl font-bold mb-2">CPS Test</h1>
          <p className="text-muted-foreground mb-6">
            Pick a length, then click the box as fast as you can. The timer starts on your first click.
          </p>

          <div className="grid grid-cols-4 gap-2 mb-4" role="group" aria-label="Round length">
            {MODES.map((m) => (
              <button
                key={m}
                onClick={() => reset(m)}
                disabled={phase === "running"}
                className={cn(
                  "py-2 rounded-lg border-2 text-sm font-semibold transition-colors",
                  m === mode ? "border-primary bg-primary/10 text-foreground" : "border-border bg-background text-muted-foreground hover:border-primary/50"
                )}
              >
                {m} sec
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-2 mb-4 text-sm">
            <div className="rounded-lg bg-muted/50 p-3">
              <div className="text-muted-foreground">Time left</div>
              <div className="text-2xl font-bold tabular-nums">{phase === "done" ? "0.0" : left.toFixed(1)}</div>
            </div>
            <div className="rounded-lg bg-muted/50 p-3">
              <div className="text-muted-foreground">Clicks</div>
              <div className="text-2xl font-bold tabular-nums">{clicks}</div>
            </div>
            <div className="rounded-lg bg-muted/50 p-3">
              <div className="text-muted-foreground">CPS</div>
              <div className="text-2xl font-bold tabular-nums">
                {phase === "done" ? (clicks / mode).toFixed(2) : live.toFixed(1)}
              </div>
            </div>
          </div>

          <button
            onPointerDown={(e) => {
              e.preventDefault();
              onClick();
            }}
            onKeyDown={(e) => {
              if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
                e.preventDefault();
                onClick();
              }
            }}
            disabled={phase === "done"}
            className={cn(
              "w-full h-56 rounded-2xl border-2 border-dashed select-none touch-manipulation text-lg font-semibold transition-colors",
              phase === "running" ? "border-primary bg-primary/15" : "border-primary/50 bg-background hover:bg-primary/5",
              phase === "done" && "opacity-60"
            )}
            style={{ WebkitTapHighlightColor: "transparent" }}
          >
            {phase === "idle" && "Click here to start"}
            {phase === "running" && "Keep clicking!"}
            {phase === "done" && "Time's up"}
          </button>

          {phase === "done" && (
            <div className="mt-6 text-left space-y-4">
              <div className="rounded-lg border border-border bg-card p-4">
                <p className="text-lg font-semibold">
                  {clicks} clicks in {mode} {mode === 1 ? "second" : "seconds"} = {(clicks / mode).toFixed(2)} CPS
                </p>
                <p className="text-sm text-muted-foreground mt-1">
                  Consistency: {last?.sdMs ?? 0} ms spread between clicks (lower is steadier).
                  {best !== null &&
                    (last && last.cps > best
                      ? ` New best for ${mode} sec on ${last.device} (previous best ${best.toFixed(2)}).`
                      : ` Your best for ${mode} sec on ${last?.device} is ${best.toFixed(2)}.`)}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-card p-4">
                <h2 className="font-semibold mb-2">Gap between each click (ms)</h2>
                {gaps.length ? (
                  <>
                    <GapChart gaps={gaps} />
                    <p className="text-xs text-muted-foreground mt-1">
                      Shortest {Math.min(...gaps)} ms, longest {Math.max(...gaps)} ms. Bars rising toward the right mean you slowed down.
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">Click at least twice to see the chart.</p>
                )}
              </div>
              <Button onClick={() => reset()} size="lg" className="w-full gap-2">
                <RotateCcw className="w-4 h-4" /> Try again
              </Button>
            </div>
          )}

          {history.length > 0 && (
            <div className="mt-6 text-left">
              <h2 className="font-semibold mb-2">Your recent tries (this browser only)</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-muted-foreground border-b border-border">
                      <th className="py-1 pr-2 text-left font-medium">When</th>
                      <th className="py-1 pr-2 text-left font-medium">Mode</th>
                      <th className="py-1 pr-2 text-left font-medium">CPS</th>
                      <th className="py-1 pr-2 text-left font-medium">Spread</th>
                      <th className="py-1 text-left font-medium">Input</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.slice(0, 10).map((h) => (
                      <tr key={h.at} className="border-b border-border/50">
                        <td className="py-1 pr-2 tabular-nums">
                          {new Date(h.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                        </td>
                        <td className="py-1 pr-2">{h.mode}s</td>
                        <td className="py-1 pr-2 tabular-nums font-semibold">{h.cps.toFixed(2)}</td>
                        <td className="py-1 pr-2 tabular-nums">{h.sdMs} ms</td>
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
            <h2 className="text-2xl font-bold mb-4">What Is a CPS Test?</h2>
            <p className="text-muted-foreground leading-relaxed mb-3">
              A CPS test counts how many times you can click in a set time and turns it into clicks per second.
              Gamers use it to check their speed for games where fast clicking matters, and many people just
              enjoy trying to beat their own number.
            </p>
            <p className="text-muted-foreground leading-relaxed">
              This test puts the 1, 5, 10 and 60 second rounds on one screen, so you can switch length without
              leaving the page. After each round you see every gap between your clicks, not only the final number,
              and your recent tries are listed with the time and input type so you can see whether you are
              actually getting faster.
            </p>
          </div>

          <div>
            <h2 className="text-2xl font-bold mb-4">How to Read Your Result</h2>
            <p className="text-muted-foreground leading-relaxed">
              CPS tells you speed; the gap chart tells you rhythm. Two people with the same CPS can click very
              differently: one steady, one in fast bursts with pauses. The spread figure (standard deviation of the
              gaps, in milliseconds) puts that into a single number. If your bars climb toward the end of a 10 or 60
              second round, your hand is tiring, and a slightly slower but steady pace may give a higher total.
            </p>
          </div>

          <CollapsibleFAQ faqs={faqs} title="CPS Test FAQ" />

          <div>
            <h2 className="text-2xl font-bold mb-4">More Tests to Try</h2>
            <div className="grid sm:grid-cols-3 gap-3">
              {[
                { to: "/test/mental-age-test/", label: "Mental Age Test" },
                { to: "/test/introvert-extrovert-test/", label: "Introvert or Extrovert Test" },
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

export default CpsTest;
