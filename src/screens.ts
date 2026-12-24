// Walkies: title, a park (draw each dog's route; no crossed leads), the walk, results, the pack.
import titleSvg from "./title.svg.txt?raw";
import { afterRound } from "./kit/adplan";
import { core } from "./kit/core";
import { icon } from "./kit/icons";
import { Loop, Stage, rr } from "./kit/loop";
import { rewardedReady, showRewarded } from "./kit/native";
import { askIfDue, noteGoodMoment } from "./kit/review";
import { settingsScreen } from "./kit/settings";
import { sfx, vibrate } from "./kit/sound";
import { go, h, sheet, svg, toast, type Screen } from "./kit/ui";

interface P {
  x: number;
  y: number;
}
interface Ob {
  kind: string;
  x: number;
  y: number;
  rx: number;
  ry: number;
}
interface Dog {
  id: number;
  name: string;
  breed: string;
  coat: string;
  eye: string;
  ring: string;
  habit: string;
  start: P;
  target: P;
  target_name: string;
}
interface Park {
  park: number;
  name: string;
  dogs: Dog[];
  obstacles: Ob[];
  gate: P;
  par: number;
}
interface Problem {
  dog: number;
  kind: string;
  at: P | null;
}
interface Check {
  ok: boolean;
  problems: Problem[];
  length: number;
  par: number;
  stars: number;
}
interface State {
  park: number;
  name: string;
  stars: number;
  parksDone: number;
  hints: number;
  pack: number;
  packTotal: number;
}
interface Result {
  park: number;
  name: string;
  stars: number;
  seconds: number;
  dogs: number;
  newDog: { name: string; breed: string; coat: string; eye: string; habit: string; line: string } | null;
  totalStars: number;
  parksDone: number;
  pack: number;
  packTotal: number;
  nextPark: number;
  nextName: string;
  hints: number;
}
interface PackDog {
  met: boolean;
  name: string;
  breed: string;
  coat: string;
  eye: string;
  habit: string;
}

const H = 1.5;
const INK = "#21402B";
const err = (e: unknown) => toast(String((e as Error).message || e));
const STAR = (on: boolean, size = 22) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l3 6.5 7 .8-5.2 4.8 1.4 7-6.2-3.6-6.2 3.6 1.4-7L2 9.3l7-.8z" fill="${on ? "#F2A81D" : "#CFE0BD"}"/></svg>`;

// ---- Title -----------------------------------------------------------------------------

export function titleScreen(): Screen {
  let root: HTMLElement;
  return {
    banner: true,
    render() {
      root = h("div", { class: "screen", style: { paddingTop: "0" } });
      return root;
    },
    async mounted() {
      const st = await core<State>("state").catch(() => null);
      root.append(
        h("div", { class: "title-art", style: { position: "relative" } }, svg(titleSvg), h("button", { class: "icon-btn", "aria-label": "Settings", html: icon.gear, style: { position: "absolute", right: "16px", top: "calc(var(--top) + 12px)" }, onclick: () => go(settings()) })),
        h("h1", { class: "big-title", style: { marginTop: "12px" } }, "Walkies!"),
        h("p", { class: "muted", style: { fontSize: "18px", marginTop: "6px" } }, "Draw each dog's route. Get them all to the park before the leads get in a knot."),
        h("div", { class: "spacer" }),
        h("div", { class: "col" }, h("button", { class: "btn primary wide", id: "btn-walk", onclick: () => (sfx.tap(), startPark()) }, `${st && st.park > 1 ? "Next walk" : "Morning walk"} · Park ${st?.park ?? 1}`), h("button", { class: "btn wide", onclick: () => go(packScreen()) }, `My dogs · ${st?.pack ?? 4} of ${st?.packTotal ?? 24}`)),
      );
    },
    back: () => false,
  };
}

function settings(): Screen {
  return settingsScreen({
    about: "Walkies is a puzzle game about walking dogs: draw each dog's route to the park without the leads crossing. It is free and shows ads from Google AdMob.",
    privacy: "anuragstpl.github.io/walkies/privacy",
    onReset: async () => void (await core("reset")),
    back: () => go(titleScreen()),
    backIcon: icon.back,
  });
}

async function startPark(n?: number): Promise<void> {
  try {
    go(parkScreen(await core<Park>("start", n ? { park: n } : {})));
  } catch (e) {
    err(e);
  }
}

// ---- A park ----------------------------------------------------------------------------

const HABIT_LINE: Record<string, (n: string) => string> = {
  puddles: (n) => `${n} won't walk through puddles`,
  sniff: (n) => `${n} has to sniff a flower bed on the way`,
};

export function parkScreen(p: Park): Screen {
  const paths: Array<P[] | null> = p.dogs.map(() => null);
  const order: number[] = [];
  let drawing: { dog: number; pts: P[]; bad: boolean } | null = null;
  let check: Check | null = null;
  let walking = false;
  let walkT = 0;
  let t0 = Date.now();
  let hints = 0;
  let stage: Stage;
  let loop: Loop;
  const els: Record<string, HTMLElement> = {};

  // park units <-> canvas pixels
  const fit = () => {
    const s = Math.min(stage.w, stage.h / H);
    return { s, ox: (stage.w - s) / 2, oy: (stage.h - s * H) / 2 };
  };
  const toPx = (q: P) => {
    const f = fit();
    return { x: f.ox + q.x * f.s, y: f.oy + q.y * f.s };
  };
  const toPark = (q: P) => {
    const f = fit();
    return { x: (q.x - f.ox) / f.s, y: (q.y - f.oy) / f.s };
  };
  const blocks = (o: Ob, habit: string) => o.kind === "pond" || o.kind === "bench" || o.kind === "tree" || (o.kind === "puddle" && habit === "puddles");
  const inside = (o: Ob, q: P) => (o.kind === "bench" ? Math.abs(q.x - o.x) <= o.rx && Math.abs(q.y - o.y) <= o.ry : ((q.x - o.x) / o.rx) ** 2 + ((q.y - o.y) / o.ry) ** 2 <= 1);

  const drawnCount = () => paths.filter(Boolean).length;
  const runCheck = async () => {
    check = await core<Check>("check", { paths: paths.map((x) => x ?? []) });
    const done = drawnCount();
    els.title.textContent = `${done} of ${p.dogs.length} routes drawn`;
    const real = check.problems.filter((x) => x.kind !== "unfinished");
    const first = real[0];
    const dog = first ? p.dogs.find((d) => d.id === first.dog) : null;
    els.hint.classList.toggle("bad", !!first);
    els.hint.textContent = first
      ? first.kind === "cross"
        ? "Leads crossing! Redraw one of them"
        : first.kind === "puddle"
          ? HABIT_LINE.puddles(dog!.name)
          : first.kind === "sniff"
            ? HABIT_LINE.sniff(dog!.name)
            : `${dog!.name}'s route goes through something`
      : done < p.dogs.length
        ? nextHint()
        : "Lovely. Let's go!";
    const est = check.ok ? check.stars : 0;
    els.stars.innerHTML = [0, 1, 2].map((i) => STAR(i < est)).join("");
    (els.go as HTMLButtonElement).disabled = !check.ok;
    (els.undo as HTMLButtonElement).disabled = !order.length;
  };
  const nextHint = () => {
    const k = paths.findIndex((x) => !x);
    if (k < 0) return "";
    const d = p.dogs[k];
    return `Draw ${d.name}'s route to the ${d.target_name.toLowerCase()}${d.habit ? ` · ${d.habit === "puddles" ? "no puddles!" : "via flowers"}` : ""}`;
  };

  const down = (e: PointerEvent) => {
    if (walking) return;
    const q = toPark(stage.at(e));
    const f = fit();
    let best = -1;
    let bd = 34 / f.s;
    p.dogs.forEach((d, k) => {
      const dd = Math.hypot(d.start.x - q.x, d.start.y - q.y);
      if (dd < bd) {
        bd = dd;
        best = k;
      }
    });
    if (best < 0) return;
    drawing = { dog: best, pts: [p.dogs[best].start], bad: false };
    sfx.soft();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (!drawing) return;
    const q = toPark(stage.at(e));
    const last = drawing.pts[drawing.pts.length - 1];
    if (Math.hypot(q.x - last.x, q.y - last.y) < 0.012) return;
    drawing.pts.push(q);
    const d = p.dogs[drawing.dog];
    if (p.obstacles.some((o) => blocks(o, d.habit) && inside(o, q))) {
      if (!drawing.bad) vibrate(20);
      drawing.bad = true;
    }
  };
  const up = () => {
    if (!drawing) return;
    const d = p.dogs[drawing.dog];
    const last = drawing.pts[drawing.pts.length - 1];
    if (Math.hypot(last.x - d.target.x, last.y - d.target.y) < 0.075 && drawing.pts.length > 2) {
      drawing.pts.push({ ...d.target });
      paths[drawing.dog] = drawing.pts;
      const i = order.indexOf(drawing.dog);
      if (i >= 0) order.splice(i, 1);
      order.push(drawing.dog);
      sfx.good();
      void runCheck();
    } else if (drawing.pts.length > 3) {
      toast(`Finish ${d.name}'s route at the ${d.target_name.toLowerCase()}`);
      sfx.soft();
    }
    drawing = null;
  };

  const hint = async () => {
    const k = Math.max(0, paths.findIndex((x, i) => !x || check?.problems.some((pr) => pr.dog === p.dogs[i].id)));
    try {
      let r: { path: P[]; hints: number };
      if (hints > 0) r = await core("hint", { dog: k });
      else {
        if (!rewardedReady()) return toast("No ad is ready yet. Try again in a moment.");
        if (!(await showRewarded())) return;
        r = await core("hint", { dog: k, rewarded: true });
      }
      hints = r.hints;
      paths[k] = r.path;
      if (!order.includes(k)) order.push(k);
      sfx.good();
      await runCheck();
      els.hintBtn.innerHTML = `${icon.ad} Hint${hints ? ` (${hints})` : ""}`;
    } catch (e) {
      err(e);
    }
  };

  const go2 = async () => {
    if (!check?.ok) return;
    walking = true;
    walkT = 0;
    els.hint.textContent = "Off we go!";
    sfx.whistle();
    for (const b of [els.go, els.undo, els.hintBtn]) (b as HTMLButtonElement).disabled = true;
  };

  const finish = async () => {
    loop.stop();
    try {
      const r = await core<Result>("finish", { paths, seconds: Math.round((Date.now() - t0) / 1000) });
      await afterRound();
      go(resultsScreen(r));
    } catch (e) {
      err(e);
      walking = false;
      void runCheck();
    }
  };

  const at = (path: P[], f: number) => {
    let total = 0;
    for (let i = 1; i < path.length; i++) total += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
    let want = f * total;
    for (let i = 1; i < path.length; i++) {
      const l = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
      if (want <= l) return { x: path[i - 1].x + ((path[i].x - path[i - 1].x) * want) / Math.max(l, 1e-6), y: path[i - 1].y + ((path[i].y - path[i - 1].y) * want) / Math.max(l, 1e-6) };
      want -= l;
    }
    return path[path.length - 1];
  };

  const step = (dt: number) => {
    if (walking) {
      walkT = Math.min(1, walkT + dt / 3.2);
      if (walkT >= 1 && walking) {
        walking = false;
        sfx.great();
        setTimeout(() => void finish(), 500);
      }
    }
    draw();
  };

  const draw = () => {
    const c = stage.ctx;
    const f = fit();
    c.clearRect(0, 0, stage.w, stage.h);
    c.fillStyle = "#9FD07A";
    c.fillRect(0, 0, stage.w, stage.h);
    // grass stripes
    c.fillStyle = "rgba(255,255,255,0.06)";
    for (let y = 0; y < stage.h; y += 44) c.fillRect(0, y, stage.w, 22);
    // gate path
    const gate = toPx(p.gate);
    c.strokeStyle = "#E8D5A6";
    c.lineWidth = f.s * 0.12;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(gate.x, stage.h + 20);
    c.lineTo(gate.x, toPx({ x: 0, y: H - 0.2 }).y);
    c.stroke();
    c.beginPath();
    c.moveTo(toPx({ x: 0.15, y: H - 0.12 }).x, toPx({ x: 0, y: H - 0.12 }).y);
    c.lineTo(toPx({ x: 0.85, y: H - 0.12 }).x, toPx({ x: 0, y: H - 0.12 }).y);
    c.stroke();
    // obstacles
    for (const o of p.obstacles) {
      const q = toPx(o);
      const rx = o.rx * f.s;
      const ry = o.ry * f.s;
      c.lineWidth = 3;
      if (o.kind === "pond") {
        c.fillStyle = "#6FB8D9";
        c.strokeStyle = "#4F97B8";
        c.beginPath();
        c.ellipse(q.x, q.y, rx, ry, 0, 0, Math.PI * 2);
        c.fill();
        c.stroke();
      } else if (o.kind === "puddle") {
        c.fillStyle = "rgba(111,184,217,0.6)";
        c.beginPath();
        c.ellipse(q.x, q.y, rx, ry, 0.2, 0, Math.PI * 2);
        c.fill();
      } else if (o.kind === "bench") {
        c.fillStyle = "#8A5B34";
        rr(c, q.x - rx, q.y - ry, rx * 2, ry * 2, 4);
        c.fill();
      } else if (o.kind === "tree") {
        c.fillStyle = "#4E9A3A";
        c.beginPath();
        c.arc(q.x, q.y, rx, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#3E7E2E";
        c.beginPath();
        c.arc(q.x + rx * 0.25, q.y + rx * 0.2, rx * 0.5, 0, Math.PI * 2);
        c.fill();
      } else {
        c.fillStyle = "#7CBF5A";
        c.beginPath();
        c.arc(q.x, q.y, rx, 0, Math.PI * 2);
        c.fill();
        const cols = ["#E85D8A", "#F2C14E", "#FFFFFF", "#B48CE8"];
        for (let k = 0; k < 7; k++) {
          const a = (k / 7) * Math.PI * 2;
          c.fillStyle = cols[k % 4];
          c.beginPath();
          c.arc(q.x + Math.cos(a) * rx * 0.55, q.y + Math.sin(a) * rx * 0.55, rx * 0.22, 0, Math.PI * 2);
          c.fill();
        }
      }
    }
    // routes
    const drawPath = (pts: P[], color: string, bad: boolean, dash = false) => {
      c.strokeStyle = bad ? "#E4572E" : color;
      c.lineWidth = 6;
      c.lineJoin = "round";
      c.setLineDash(dash ? [10, 8] : []);
      c.beginPath();
      pts.forEach((q, i) => {
        const z = toPx(q);
        i ? c.lineTo(z.x, z.y) : c.moveTo(z.x, z.y);
      });
      c.stroke();
      c.setLineDash([]);
    };
    paths.forEach((pts, k) => pts && drawPath(pts, p.dogs[k].ring, !!check?.problems.some((pr) => pr.dog === p.dogs[k].id && pr.kind !== "unfinished")));
    if (drawing) drawPath(drawing.pts, p.dogs[drawing.dog].ring, drawing.bad, true);
    // problem markers
    for (const pr of check?.problems ?? []) {
      if (!pr.at || pr.kind === "unfinished") continue;
      const z = toPx(pr.at);
      c.fillStyle = "#fff";
      c.strokeStyle = "#E4572E";
      c.lineWidth = 3;
      c.beginPath();
      c.arc(z.x, z.y, 14, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = "#E4572E";
      c.font = `700 16px "Fredoka", sans-serif`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText("!", z.x, z.y + 1);
    }
    // targets
    p.dogs.forEach((d) => {
      const z = toPx(d.target);
      const r = Math.max(22, f.s * 0.075);
      c.fillStyle = "#fff";
      c.strokeStyle = d.ring;
      c.lineWidth = 4;
      c.beginPath();
      c.arc(z.x, z.y, r, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = INK;
      c.font = `700 ${d.target_name.length > 6 ? 10.5 : 12.5}px "Fredoka", sans-serif`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(d.target_name, z.x, z.y + 1);
    });
    // leads and dogs
    const walker = toPx({ x: p.gate.x, y: H - 0.04 });
    p.dogs.forEach((d, k) => {
      const pos = walking || walkT >= 1 ? at(paths[k] ?? [d.start], walkT) : d.start;
      const z = toPx(pos);
      if (walking) {
        c.strokeStyle = "rgba(33,64,43,0.5)";
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(walker.x, walker.y);
        c.lineTo(z.x, z.y);
        c.stroke();
      }
      const r = Math.max(16, f.s * 0.05);
      c.fillStyle = d.coat;
      c.strokeStyle = d.ring;
      c.lineWidth = 4;
      c.beginPath();
      c.arc(z.x, z.y, r, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = d.eye;
      c.beginPath();
      c.arc(z.x - r * 0.3, z.y - r * 0.15, r * 0.14, 0, Math.PI * 2);
      c.arc(z.x + r * 0.3, z.y - r * 0.15, r * 0.14, 0, Math.PI * 2);
      c.fill();
      if (!walking && !paths[k]) {
        c.fillStyle = INK;
        c.font = `600 11px "Fredoka", sans-serif`;
        c.textAlign = "center";
        c.fillText(d.name, z.x, z.y + r + 11);
      }
    });
  };

  return {
    banner: false,
    render() {
      els.title = h("div", { style: { fontWeight: "700", fontSize: "21px", lineHeight: "1.1" } }, `0 of ${p.dogs.length} routes drawn`);
      els.stars = h("div", { class: "stars", role: "img", "aria-label": "Stars" }, ...[0, 1, 2].map(() => h("span", { html: STAR(false) })));
      els.hint = h("div", { class: "hint" }, "");
      els.undo = h("button", {
        class: "btn",
        disabled: true,
        onclick: () => {
          const k = order.pop();
          if (k !== undefined) paths[k] = null;
          sfx.soft();
          void runCheck();
        },
      }, "Undo");
      els.hintBtn = h("button", { class: "btn", html: `${icon.ad} Hint`, onclick: hint });
      els.go = h("button", { class: "btn primary grow", id: "btn-go", disabled: true, onclick: go2 }, "Let's go!");
      return h(
        "div",
        { class: "screen play" },
        h(
          "div",
          { class: "hud" },
          h("button", { class: "icon-btn", "aria-label": "Back", html: icon.pause, onclick: () => leave() }),
          h("div", { class: "grow" }, h("div", { class: "muted", style: { fontSize: "14px", fontWeight: "500" } }, `Park ${p.park} · ${p.name}`), els.title),
          els.stars,
        ),
        h("div", { class: "park", onpointerdown: down, onpointermove: move, onpointerup: up, onpointercancel: up }, h("canvas", { "aria-label": "The park" }), els.hint),
        h("div", { class: "row" }, els.undo, els.hintBtn, els.go),
      );
    },
    async mounted(root) {
      stage = new Stage(root.querySelector("canvas")!, () => draw());
      loop = new Loop(step);
      loop.start();
      t0 = Date.now();
      hints = (await core<State>("state")).hints;
      if (hints) els.hintBtn.innerHTML = `${icon.ad} Hint (${hints})`;
      void runCheck();
      (window as unknown as Record<string, unknown>).__park = {
        state: () => ({ drawn: drawnCount(), dogs: p.dogs.length, ok: !!check?.ok, walking }),
        // test hook: set a dog's route (park units) as if drawn
        set: async (k: number, pts: P[]) => {
          paths[k] = pts;
          if (!order.includes(k)) order.push(k);
          await runCheck();
          return check;
        },
        go: () => go2(),
        dogs: () => p.dogs,
        obstacles: () => p.obstacles,
      };
    },
    leave() {
      loop?.stop();
      stage?.dispose();
    },
    back: () => leave(),
  };

  function leave(): boolean {
    void sheet(h("div", { class: "col" }, h("h2", {}, "Leave the park?"), h("p", { class: "muted" }, "Your routes for this park won't be kept.")), [
      { label: "Keep drawing", value: "stay", kind: "primary" },
      { label: "Leave", value: "leave" },
    ]).then((v) => v === "leave" && go(titleScreen()));
    return true;
  }
}

// ---- Results ---------------------------------------------------------------------------

function stat(v: string | number, label: string) {
  return h("div", { class: "stat" }, h("b", {}, String(v)), h("span", {}, label));
}

function pup(d: PackDog | { name: string; coat: string; eye: string; met?: boolean }) {
  const met = (d as PackDog).met ?? true;
  return h("div", { class: `pup ${met ? "" : "unmet"}` }, h("div", { class: "face", style: { background: d.coat } }, h("i", { style: { background: d.eye } }), h("i", { style: { background: d.eye } })), met ? d.name : "?");
}

export function resultsScreen(r: Result): Screen {
  let root: HTMLElement;
  return {
    banner: true,
    render() {
      root = h("div", { class: "screen" });
      return root;
    },
    async mounted() {
      const pack = await core<PackDog[]>("pack");
      const bank = h("button", {
        class: "btn reward wide",
        id: "btn-bank",
        html: `${icon.ad} Watch an ad: a route hint for the next park`,
        onclick: async () => {
          if (!rewardedReady()) return toast("No ad is ready yet. Try again in a moment.");
          if (await showRewarded()) {
            try {
              await core("bank_hint");
              sfx.good();
              toast("Hint saved for later");
              bank.remove();
            } catch (x) {
              err(x);
            }
          }
        },
      });
      const words = r.dogs === 2 ? "both" : r.dogs === 3 ? "all three" : r.dogs === 4 ? "all four" : "all five";
      root.append(
        h("div", { class: "bigstars" }, ...[0, 1, 2].map((i) => h("span", { html: STAR(i < r.stars, i === 1 ? 48 : 40) }))),
        h("h1", { style: { textAlign: "center", fontSize: "32px", marginTop: "4px" } }, r.stars === 3 ? `Good dogs, ${words}` : r.stars === 2 ? "Nicely walked" : "Everyone made it"),
        h("p", { class: "muted", style: { textAlign: "center" } }, r.stars === 3 ? `No knots, no puddles, ${r.seconds} seconds` : "Shorter routes earn more stars"),
        r.newDog
          ? h("div", { class: "newdog", style: { marginTop: "12px" } }, h("div", { style: { width: "72px", flexShrink: "0" } }, pup(r.newDog)), h("div", {}, h("div", { style: { fontSize: "13px", fontWeight: "600", color: "var(--accent)" } }, "NEW DOG JOINS YOUR WALKS"), h("h2", {}, `${r.newDog.name} the ${r.newDog.breed}`), h("p", { class: "muted", style: { fontSize: "14.5px" } }, r.newDog.line)))
          : "",
        h("div", { class: "stats", style: { marginTop: "12px" } }, stat(r.parksDone, "parks done"), stat(r.totalStars, "stars"), stat(`${r.pack}/${r.packTotal}`, "dogs met")),
        h("div", { class: "card", style: { marginTop: "12px" } }, h("div", { class: "row" }, h("h3", { class: "grow" }, "Your pack"), h("span", { class: "muted", style: { fontSize: "13.5px" } }, "Habits shown in My dogs")), h("div", { class: "pack", style: { marginTop: "10px" } }, pack.slice(0, 8).map(pup))),
        h("div", { class: "spacer" }),
        h("div", { class: "col" }, r.hints < 3 ? bank : "", h("button", { class: "btn primary wide", id: "btn-next", onclick: () => startPark() }, `Next park · ${r.nextName}`)),
      );
      if (r.stars === 3) noteGoodMoment();
      sfx.great();
      askIfDue(5);
    },
    back: () => (go(titleScreen()), true),
  };
}

export function packScreen(): Screen {
  let root: HTMLElement;
  return {
    banner: true,
    render() {
      root = h("div", { class: "screen" });
      return root;
    },
    async mounted() {
      const pack = await core<PackDog[]>("pack");
      const st = await core<State>("state");
      root.append(
        h("div", { class: "row", style: { marginBottom: "12px" } }, h("button", { class: "icon-btn", "aria-label": "Back", html: icon.back, onclick: () => go(titleScreen()) }), h("h2", { class: "grow" }, "My dogs"), h("span", { class: "pill" }, `${st.pack} of ${st.packTotal}`)),
        h(
          "div",
          { class: "list" },
          pack.map((d) =>
            d.met
              ? h("div", { class: "item" }, h("div", { style: { width: "56px" } }, pup(d)), h("div", { class: "grow" }, h("b", {}, `${d.name} · ${d.breed}`), h("div", { class: "muted", style: { fontSize: "14px" } }, d.habit === "puddles" ? "Won't walk through puddles" : d.habit === "sniff" ? "Must sniff a flower bed on every walk" : "Goes anywhere")))
              : h("div", { class: "item", style: { opacity: "0.6" } }, h("div", { style: { width: "56px" } }, pup(d)), h("span", { class: "muted" }, "Not met yet")),
          ),
        ),
        h("div", { class: "row", style: { marginTop: "14px" } }, ...Array.from({ length: Math.max(0, st.park - 1) }, (_, i) => h("button", { class: "btn", style: { minHeight: "40px", padding: "0 12px" }, onclick: () => startPark(i + 1) }, `Park ${i + 1}`)).slice(-6)),
      );
    },
    back: () => (go(titleScreen()), true),
  };
}
