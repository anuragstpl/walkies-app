// Hooks for the emulator smoke test and store screenshots: an autopilot that draws good routes.
import { core } from "./kit/core";
import { go, wait } from "./kit/ui";
import { titleScreen, packScreen } from "./screens";

type W = Window & Record<string, any>;
type P = { x: number; y: number };
async function until(f: () => boolean, ms = 15000) {
  const t = Date.now();
  while (Date.now() - t < ms) {
    if (f()) return true;
    await wait(100);
  }
  return false;
}
const text = () => (document.querySelector("#app .screen") as HTMLElement | null)?.innerText.slice(0, 400) ?? "";

export function installTestHooks(): void {
  const w = window as W;
  w.__g = {
    core,
    text,
    go: { title: () => go(titleScreen()), pack: () => go(packScreen()) },
    /** Draws every dog's route (shortest, with detours round crossings); `stop` = how many to draw before returning. */
    async autoPark(stop = -1, walk = true) {
      w.__park = null;
      go(titleScreen());
      await until(() => !!document.querySelector("#btn-walk"));
      (document.querySelector("#btn-walk") as HTMLElement).click();
      if (!(await until(() => !!w.__park))) return "no park";
      const dogs = w.__park.dogs();
      for (let k = 0; k < dogs.length; k++) {
        if (stop >= 0 && k >= stop) return text();
        const r = await core<{ path: P[] }>("hint", { dog: k, rewarded: true });
        await w.__park.set(k, r.path);
        await wait(250);
      }
      let chk = await w.__park.set(0, (await core<{ path: P[] }>("hint", { dog: 0, rewarded: true })).path);
      // crossed leads: send one dog round the other's target (by a flower bed if it must sniff)
      const flowers: P[] = (w.__park.obstacles?.() ?? []).filter((o: any) => o.kind === "flowers");
      for (let tries = 0; tries < 4 && chk && !chk.ok; tries++) {
        const bad = chk.problems.find((x: any) => x.kind !== "unfinished");
        if (!bad) break;
        const a = dogs.findIndex((d: any) => d.id === bad.dog);
        let fixed = false;
        for (const b of dogs.keys()) {
          if (b === a || fixed) continue;
          for (const [mover, other] of [[a, b], [b, a]]) {
            const m = dogs[mover];
            const t = dogs[other].target;
            const via: Array<P | null> = m.habit === "sniff" ? flowers : [null];
            for (const rad of [0.13, 0.2]) {
              for (let s = 0; s < 8 && !fixed; s++) {
                const ang = (s / 8) * Math.PI * 2;
                const way = { x: t.x + Math.cos(ang) * rad, y: t.y + Math.sin(ang) * rad };
                for (const f of via) {
                  for (const v of f ? [[{ x: f.x, y: f.y }, way], [way, { x: f.x, y: f.y }]] : [[way]]) {
                    if (fixed) break;
                    const pts = await core<P[]>("route_via", { dog: mover, via: v });
                    const c = await w.__park.set(mover, pts);
                    if (c.ok) {
                      chk = c;
                      fixed = true;
                    }
                  }
                }
              }
            }
            if (fixed) break;
            await w.__park.set(mover, (await core<{ path: P[] }>("hint", { dog: mover, rewarded: true })).path);
          }
        }
        if (!fixed) break;
      }
      if (!walk) return text();
      if (!w.__park.state().ok) return "could not solve: " + text();
      await w.__park.go();
      if (!(await until(() => !!document.querySelector("#btn-next"), 20000))) return "no results: " + text();
      await wait(700);
      return text();
    },
  };
}
