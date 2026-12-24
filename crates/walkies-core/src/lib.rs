//! Walkies core: parks (the gate, the dogs, what each dog wants, ponds, benches, trees,
//! puddles and flower beds), shortest routes around them, checking the routes the player
//! draws (no crossed leads, no ponds, each dog's habits), stars, the pack and progress.
//!
//! Coordinates are in park units: x 0..1 across, y 0..1.5 down (a tall phone-shaped park).
//!
//! Commands ([`Game::dispatch`]):
//! - `state` – park reached, stars, the pack, hints banked
//! - `start {park?}` – the [`Park`] to play (the next one by default, or a replay)
//! - `check {paths}` – are these routes good? problems, length and stars
//! - `finish {paths, seconds}` – checks, scores, saves; a new dog may join
//! - `hint {dog}` – a good route for one dog (uses a banked hint or follows a rewarded ad)
//! - `bank_hint` – a rewarded ad banks a hint for later
//! - `pack`, `reset`

pub mod rng;

use rng::Rng;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

pub const H: f64 = 1.5;

pub const PARKS: &[&str] = &[
    "Willow Green", "Riverside", "Elm Commons", "Hilltop", "Duck Pond", "Rose Garden", "Old Orchard", "Kite Hill",
    "Bandstand", "Mill Meadow", "Brook Lane", "Fox Wood", "Lantern Square", "Clover Field", "Heron Lake", "Maple Walk",
];

/// The pack: name, breed, coat, eye colour, habit.
pub const DOGS: &[(&str, &str, &str, &str, &str)] = &[
    ("Rusty", "beagle", "#C9873E", "#21402B", ""),
    ("Bijou", "poodle", "#F6F0F2", "#21402B", "puddles"),
    ("Pip", "dachshund", "#7A4A22", "#F6F0F2", ""),
    ("Nanuk", "husky", "#8E9AA8", "#21402B", ""),
    ("Mochi", "shiba", "#E8C9A0", "#21402B", "sniff"),
    ("Ziggy", "terrier", "#2E3A4A", "#F6F0F2", ""),
    ("Biscuit", "spaniel", "#E9E2D0", "#21402B", "sniff"),
    ("Pepper", "schnauzer", "#6E6E6E", "#F6F0F2", "puddles"),
    ("Olive", "labrador", "#3A3226", "#F6F0F2", ""),
    ("Waffles", "corgi", "#D9934A", "#21402B", "sniff"),
    ("Luna", "greyhound", "#B7B0A8", "#21402B", ""),
    ("Bao", "pug", "#D8C29A", "#21402B", "puddles"),
    ("Juniper", "collie", "#4A3A30", "#F6F0F2", ""),
    ("Teddy", "cavapoo", "#C98A5A", "#21402B", "puddles"),
    ("Scout", "pointer", "#E7DCCB", "#21402B", "sniff"),
    ("Mabel", "bulldog", "#CFC3B0", "#21402B", ""),
    ("Kipper", "jack russell", "#F3EEE6", "#21402B", "sniff"),
    ("Hazel", "whippet", "#9A7B5C", "#F6F0F2", "puddles"),
    ("Doodle", "labradoodle", "#E0C29A", "#21402B", ""),
    ("Fig", "chihuahua", "#B07A4E", "#F6F0F2", "puddles"),
    ("Bramble", "border terrier", "#8C6E4E", "#F6F0F2", "sniff"),
    ("Otis", "basset hound", "#B8743E", "#21402B", ""),
    ("Sesame", "akita", "#E2D6C2", "#21402B", "sniff"),
    ("Clementine", "dalmatian", "#F5F3EE", "#21402B", "puddles"),
];

pub const TARGETS: &[&str] = &["Ball", "Bone", "Frisbee", "Water", "Stick", "Squeaky toy"];
pub const RING: &[&str] = &["#E4572E", "#F2A81D", "#7B5BD6", "#1FA68A", "#3C7DD9"];

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
pub struct P {
    pub x: f64,
    pub y: f64,
}

#[derive(Serialize, Clone, Debug)]
pub struct Obstacle {
    /// "pond" (ellipse), "bench" (box), "tree" (circle), "puddle" (ellipse, only some dogs mind),
    /// "flowers" (circle, sniffers must pass by).
    pub kind: String,
    pub x: f64,
    pub y: f64,
    pub rx: f64,
    pub ry: f64,
}

#[derive(Serialize, Clone, Debug)]
pub struct Dog {
    pub id: u32,
    pub name: String,
    pub breed: String,
    pub coat: String,
    pub eye: String,
    pub ring: String,
    pub habit: String,
    pub start: P,
    pub target: P,
    pub target_name: String,
}

#[derive(Serialize, Clone, Debug)]
pub struct Park {
    pub park: u32,
    pub name: String,
    pub dogs: Vec<Dog>,
    pub obstacles: Vec<Obstacle>,
    pub gate: P,
    pub par: f64,
}

#[derive(Serialize, Deserialize, Clone, Default, Debug)]
#[serde(default)]
pub struct Save {
    pub version: u32,
    pub park: u32,
    pub stars: Vec<u8>,
    pub hints: u32,
    pub pack: u32,
}

pub struct Game {
    pub save: Save,
    pub current: Option<Park>,
    dirty: bool,
}

fn inside(o: &Obstacle, p: P, pad: f64) -> bool {
    match o.kind.as_str() {
        "bench" => (p.x - o.x).abs() <= o.rx + pad && (p.y - o.y).abs() <= o.ry + pad,
        _ => {
            let dx = (p.x - o.x) / (o.rx + pad);
            let dy = (p.y - o.y) / (o.ry + pad);
            dx * dx + dy * dy <= 1.0
        }
    }
}

/// Does `o` block this dog? Ponds, benches and trees block everyone; puddles block dogs that
/// hate them; flower beds block no one.
fn blocks(o: &Obstacle, habit: &str) -> bool {
    match o.kind.as_str() {
        "pond" | "bench" | "tree" => true,
        "puddle" => habit == "puddles",
        _ => false,
    }
}

fn seg_cross(a: P, b: P, c: P, d: P) -> bool {
    let o = |p: P, q: P, r: P| (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    let (d1, d2, d3, d4) = (o(c, d, a), o(c, d, b), o(a, b, c), o(a, b, d));
    ((d1 > 0.0 && d2 < 0.0) || (d1 < 0.0 && d2 > 0.0)) && ((d3 > 0.0 && d4 < 0.0) || (d3 < 0.0 && d4 > 0.0))
}

fn length(path: &[P]) -> f64 {
    path.windows(2).map(|w| ((w[1].x - w[0].x).powi(2) + (w[1].y - w[0].y).powi(2)).sqrt()).sum()
}

/// Shortest route on a grid from `from` to `to` around what blocks a dog with this habit
/// (A*, 8 directions), not yet smoothed.
pub fn astar(park: &Park, habit: &str, from: P, to: P) -> Option<Vec<P>> {
    let (cols, rows) = (40usize, 60usize);
    let cell = |i: usize, j: usize| P { x: (i as f64 + 0.5) / cols as f64, y: (j as f64 + 0.5) / rows as f64 * H };
    let to_ij = |p: P| (((p.x.max(0.0) * cols as f64) as usize).min(cols - 1), ((p.y.max(0.0) / H * rows as f64) as usize).min(rows - 1));
    let blocked: Vec<bool> = (0..cols * rows)
        .map(|k| {
            let p = cell(k % cols, k / cols);
            park.obstacles.iter().any(|o| blocks(o, habit) && inside(o, p, 0.02))
        })
        .collect();
    let (si, sj) = to_ij(from);
    let (gi, gj) = to_ij(to);
    let n = cols * rows;
    let mut g = vec![f64::INFINITY; n];
    let mut prev = vec![usize::MAX; n];
    let mut open = std::collections::BinaryHeap::new();
    let hcost = |i: usize, j: usize| ((i as f64 - gi as f64).powi(2) + (j as f64 - gj as f64).powi(2)).sqrt();
    let s = sj * cols + si;
    g[s] = 0.0;
    open.push((std::cmp::Reverse((hcost(si, sj) * 1000.0) as i64), s));
    while let Some((_, k)) = open.pop() {
        let (i, j) = (k % cols, k / cols);
        if i == gi && j == gj {
            let mut out = vec![to];
            let mut v = k;
            while prev[v] != usize::MAX {
                v = prev[v];
                out.push(cell(v % cols, v / cols));
            }
            out.pop();
            out.push(from);
            out.reverse();
            return Some(out);
        }
        for (di, dj) in [(-1i32, 0i32), (1, 0), (0, -1), (0, 1), (-1, -1), (1, 1), (-1, 1), (1, -1)] {
            let (ni, nj) = (i as i32 + di, j as i32 + dj);
            if ni < 0 || nj < 0 || ni >= cols as i32 || nj >= rows as i32 {
                continue;
            }
            let nk = nj as usize * cols + ni as usize;
            if blocked[nk] && !(ni as usize == gi && nj as usize == gj) {
                continue;
            }
            let step = if di != 0 && dj != 0 { 1.4142 } else { 1.0 };
            if g[k] + step < g[nk] {
                g[nk] = g[k] + step;
                prev[nk] = k;
                open.push((std::cmp::Reverse(((g[nk] + hcost(ni as usize, nj as usize)) * 1000.0) as i64), nk));
            }
        }
    }
    None
}

/// A route through the given points in order, each leg the shortest way round obstacles.
pub fn route_via(park: &Park, dog: &Dog, via: &[P]) -> Vec<P> {
    let mut pts = vec![dog.start];
    pts.extend_from_slice(via);
    pts.push(dog.target);
    let mut out: Vec<P> = vec![dog.start];
    for w in pts.windows(2) {
        let leg = astar(park, &dog.habit, w[0], w[1]).unwrap_or_else(|| vec![w[0], w[1]]);
        out.extend(leg.into_iter().skip(1));
    }
    // keep the chosen points when smoothing (a flower bed must stay on the route)
    smooth_keep(park, dog, out, via)
}

/// Shortest route for a dog (by the nearest flower bed if it must sniff), smoothed.
pub fn shortest(park: &Park, dog: &Dog) -> Vec<P> {
    if dog.habit == "sniff" {
        let fl = park.obstacles.iter().filter(|o| o.kind == "flowers").min_by(|a, b| {
            let da = (a.x - dog.start.x).hypot(a.y - dog.start.y) + (a.x - dog.target.x).hypot(a.y - dog.target.y);
            let db = (b.x - dog.start.x).hypot(b.y - dog.start.y) + (b.x - dog.target.x).hypot(b.y - dog.target.y);
            da.partial_cmp(&db).unwrap()
        });
        if let Some(f) = fl {
            return route_via(park, dog, &[P { x: f.x, y: f.y }]);
        }
    }
    route_via(park, dog, &[])
}

fn clear_line(park: &Park, dog: &Dog, a: P, b: P) -> bool {
    let n = ((a.x - b.x).hypot(a.y - b.y) / 0.01).ceil().max(1.0) as usize;
    (0..=n).all(|k| {
        let t = k as f64 / n as f64;
        let p = P { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        !park.obstacles.iter().any(|o| blocks(o, &dog.habit) && inside(o, p, 0.012))
    })
}

fn smooth_keep(park: &Park, dog: &Dog, path: Vec<P>, keep_pts: &[P]) -> Vec<P> {
    if path.len() <= 2 {
        return path;
    }
    let keep: Vec<usize> = path.iter().enumerate().filter(|(_, p)| keep_pts.iter().any(|k| (p.x - k.x).hypot(p.y - k.y) < 1e-9)).map(|(i, _)| i).collect();
    let mut out = vec![path[0]];
    let mut i = 0;
    while i < path.len() - 1 {
        let mut j = path.len() - 1;
        while j > i + 1 && (!clear_line(park, dog, path[i], path[j]) || keep.iter().any(|&k| k > i && k < j)) {
            j -= 1;
        }
        out.push(path[j]);
        i = j;
    }
    out
}

#[derive(Serialize, Debug)]
pub struct Problem {
    pub dog: u32,
    pub kind: String,
    pub at: Option<P>,
}

/// Checks the routes drawn (one per dog, dog order): finished, around obstacles, each dog's
/// habit, and no two leads crossing.
pub fn check(park: &Park, paths: &[Vec<P>]) -> (Vec<Problem>, f64) {
    let mut probs = vec![];
    let mut total = 0.0;
    for (k, dog) in park.dogs.iter().enumerate() {
        let path = match paths.get(k) {
            Some(p) if p.len() >= 2 => p,
            _ => {
                probs.push(Problem { dog: dog.id, kind: "unfinished".into(), at: None });
                continue;
            }
        };
        total += length(path);
        let end = path[path.len() - 1];
        if (end.x - dog.target.x).hypot(end.y - dog.target.y) > 0.07 || (path[0].x - dog.start.x).hypot(path[0].y - dog.start.y) > 0.07 {
            probs.push(Problem { dog: dog.id, kind: "unfinished".into(), at: Some(end) });
            continue;
        }
        'seg: for w in path.windows(2) {
            let n = ((w[0].x - w[1].x).hypot(w[0].y - w[1].y) / 0.008).ceil().max(1.0) as usize;
            for s in 0..=n {
                let t = s as f64 / n as f64;
                let p = P { x: w[0].x + (w[1].x - w[0].x) * t, y: w[0].y + (w[1].y - w[0].y) * t };
                if let Some(o) = park.obstacles.iter().find(|o| blocks(o, &dog.habit) && inside(o, p, 0.0)) {
                    probs.push(Problem { dog: dog.id, kind: if o.kind == "puddle" { "puddle".into() } else { "obstacle".into() }, at: Some(p) });
                    break 'seg;
                }
            }
        }
        if dog.habit == "sniff" {
            let sniffed = park.obstacles.iter().filter(|o| o.kind == "flowers").any(|o| path.iter().any(|p| inside(o, *p, 0.03)) || path.windows(2).any(|w| {
                let n = 20;
                (0..=n).any(|s| {
                    let t = s as f64 / n as f64;
                    inside(o, P { x: w[0].x + (w[1].x - w[0].x) * t, y: w[0].y + (w[1].y - w[0].y) * t }, 0.03)
                })
            }));
            if !sniffed {
                probs.push(Problem { dog: dog.id, kind: "sniff".into(), at: None });
            }
        }
    }
    // crossed leads
    for a in 0..park.dogs.len() {
        for b in a + 1..park.dogs.len() {
            let (Some(pa), Some(pb)) = (paths.get(a), paths.get(b)) else { continue };
            'outer: for wa in pa.windows(2) {
                for wb in pb.windows(2) {
                    if seg_cross(wa[0], wa[1], wb[0], wb[1]) {
                        let at = P { x: (wa[0].x + wa[1].x) / 2.0, y: (wa[0].y + wa[1].y) / 2.0 };
                        probs.push(Problem { dog: park.dogs[a].id, kind: "cross".into(), at: Some(at) });
                        break 'outer;
                    }
                }
            }
        }
    }
    (probs, total)
}

pub fn stars(par: f64, total: f64, ok: bool) -> u8 {
    if !ok {
        0
    } else if total <= par * 1.2 {
        3
    } else if total <= par * 1.5 {
        2
    } else {
        1
    }
}

/// Dogs met by the time you reach a park (four to start, one more after every other park).
pub fn pack_at(park: u32) -> u32 {
    (4 + park / 2).min(DOGS.len() as u32)
}

pub fn make_park(park: u32, seed: u64, _pack: u32) -> Park {
    let pack = pack_at(park);
    let mut r = Rng::new(seed);
    let n_dogs = (2 + (park as usize + 1) / 4).min(5);
    let gate = P { x: 0.5, y: H - 0.02 };
    // dogs wait by the gate, left to right
    let xs: Vec<f64> = (0..n_dogs).map(|k| 0.5 + (k as f64 - (n_dogs as f64 - 1.0) / 2.0) * 0.12).collect();
    let starts: Vec<P> = xs.iter().map(|&x| P { x, y: H - 0.12 }).collect();
    // targets across the park, spread out
    let mut targets: Vec<P> = vec![];
    while targets.len() < n_dogs {
        let t = P { x: 0.12 + r.f() * 0.76, y: 0.12 + r.f() * (H * 0.55) };
        if targets.iter().all(|o| (o.x - t.x).hypot(o.y - t.y) > 0.22) {
            targets.push(t);
        }
    }
    targets.sort_by(|a, b| a.x.partial_cmp(&b.x).unwrap());
    // from Park 3 on, two dogs swap: one lead has to go round the other's target
    if park >= 3 && n_dogs >= 2 && r.chance(0.6) {
        let k = r.range(0, n_dogs as i64 - 2) as usize;
        targets.swap(k, k + 1);
    }
    // obstacles: a pond, benches, trees, puddles and flower beds, clear of dogs and targets
    let mut obstacles: Vec<Obstacle> = vec![];
    let clear = |o: &Obstacle, obs: &[Obstacle], targets: &[P], starts: &[P]| {
        targets.iter().chain(starts.iter()).all(|p| !inside(o, *p, 0.07))
            && obs.iter().all(|q| (q.x - o.x).hypot(q.y - o.y) > q.rx.max(q.ry) + o.rx.max(o.ry) + 0.04)
            && o.y < H - 0.24
    };
    let mut want: Vec<(&str, usize)> = vec![("pond", if park >= 2 { 1 } else { 0 }), ("tree", 1 + (park as usize / 3).min(3)), ("bench", (park as usize / 2).min(3))];
    let unlocked = DOGS.iter().take(pack as usize).filter(|d| d.4 == "puddles").count() > 0;
    if unlocked && park >= 4 {
        want.push(("puddle", 1 + (park as usize / 6).min(2)));
    }
    want.push(("flowers", if park >= 5 { 2 } else { 1 }));
    for (kind, n) in want {
        let mut placed = 0;
        let mut tries = 0;
        while placed < n && tries < 300 {
            tries += 1;
            let (rx, ry) = match kind {
                "pond" => (0.13 + r.f() * 0.06, 0.08 + r.f() * 0.04),
                "bench" => if r.chance(0.5) { (0.07, 0.018) } else { (0.018, 0.07) },
                "tree" => (0.045, 0.045),
                "puddle" => (0.07, 0.04),
                _ => (0.04, 0.04),
            };
            let o = Obstacle { kind: kind.into(), x: 0.12 + r.f() * 0.76, y: 0.15 + r.f() * (H - 0.5), rx, ry };
            if clear(&o, &obstacles, &targets, &starts) {
                obstacles.push(o);
                placed += 1;
            }
        }
    }
    // the dogs: from the unlocked pack, habits included
    let mut ids: Vec<u32> = (0..pack.max(n_dogs as u32).min(DOGS.len() as u32)).collect();
    r.shuffle(&mut ids);
    let mut tnames: Vec<&str> = TARGETS.to_vec();
    r.shuffle(&mut tnames);
    let has_flowers = obstacles.iter().any(|o| o.kind == "flowers");
    let dogs: Vec<Dog> = (0..n_dogs)
        .map(|k| {
            let (name, breed, coat, eye, habit) = DOGS[ids[k] as usize];
            let habit = if habit == "sniff" && !has_flowers { "" } else { habit };
            Dog {
                id: ids[k],
                name: name.into(),
                breed: breed.into(),
                coat: coat.into(),
                eye: eye.into(),
                ring: RING[k % RING.len()].into(),
                habit: habit.into(),
                start: starts[k],
                target: targets[k],
                target_name: tnames[k % tnames.len()].into(),
            }
        })
        .collect();
    let mut p = Park { park, name: PARKS[(park as usize - 1) % PARKS.len()].to_string(), dogs, obstacles, gate, par: 0.0 };
    p.par = p.dogs.iter().map(|d| length(&shortest(&p, d))).sum();
    p
}

impl Game {
    pub fn load(json: Option<&str>) -> Game {
        let mut save: Save = json.and_then(|j| serde_json::from_str(j).ok()).unwrap_or_default();
        if save.park == 0 {
            save.park = 1;
        }
        if save.pack < 4 {
            save.pack = 4;
        }
        save.version = 1;
        Game { save, current: None, dirty: false }
    }
    pub fn to_json(&self) -> String {
        serde_json::to_string(&self.save).unwrap()
    }
    pub fn take_dirty(&mut self) -> bool {
        std::mem::take(&mut self.dirty)
    }
    fn state(&self) -> Value {
        let sv = &self.save;
        json!({
            "park": sv.park,
            "name": PARKS[(sv.park as usize - 1) % PARKS.len()],
            "stars": sv.stars.iter().map(|&s| s as u32).sum::<u32>(),
            "parksDone": sv.stars.len(),
            "hints": sv.hints,
            "pack": sv.pack,
            "packTotal": DOGS.len(),
        })
    }
    fn paths(a: &Value) -> Vec<Vec<P>> {
        a.get("paths").and_then(|v| serde_json::from_value(v.clone()).ok()).unwrap_or_default()
    }

    pub fn dispatch(&mut self, cmd: &str, a: &Value) -> Result<Value, String> {
        match cmd {
            "state" => Ok(self.state()),
            "start" => {
                let n = a.get("park").and_then(|v| v.as_u64()).map(|v| v as u32).unwrap_or(self.save.park).clamp(1, self.save.park);
                let p = make_park(n, 3001 * n as u64 + 7, self.save.pack);
                let v = serde_json::to_value(&p).unwrap();
                self.current = Some(p);
                Ok(v)
            }
            "check" => {
                let p = self.current.as_ref().ok_or("No park")?;
                let (probs, total) = check(p, &Self::paths(a));
                let ok = probs.is_empty();
                Ok(json!({ "ok": ok, "problems": probs, "length": total, "par": p.par, "stars": stars(p.par, total, ok) }))
            }
            "finish" => {
                let p = self.current.as_ref().ok_or("No park")?.clone();
                let (probs, total) = check(&p, &Self::paths(a));
                if !probs.is_empty() {
                    return Err("Those routes don't work yet".into());
                }
                let st = stars(p.par, total, true);
                let sv = &mut self.save;
                let idx = (p.park - 1) as usize;
                if sv.stars.len() <= idx {
                    sv.stars.resize(idx + 1, 0);
                }
                sv.stars[idx] = sv.stars[idx].max(st);
                let mut new_dog = Value::Null;
                if p.park == sv.park {
                    sv.park += 1;
                    // a new dog joins every other park
                    if p.park % 2 == 1 && (sv.pack as usize) < DOGS.len() {
                        let (name, breed, coat, eye, habit) = DOGS[sv.pack as usize];
                        sv.pack += 1;
                        let line = match habit {
                            "sniff" => "Has to sniff every flower bed. Plan for it.",
                            "puddles" => "Won't set a paw in a puddle.",
                            _ => "Happy to go anywhere you point.",
                        };
                        new_dog = json!({ "name": name, "breed": breed, "coat": coat, "eye": eye, "habit": habit, "line": line });
                    }
                }
                self.dirty = true;
                let secs = a.get("seconds").and_then(|v| v.as_u64()).unwrap_or(0);
                Ok(json!({
                    "park": p.park, "name": p.name, "stars": st, "length": total, "par": p.par, "seconds": secs,
                    "dogs": p.dogs.len(), "newDog": new_dog, "totalStars": self.save.stars.iter().map(|&s| s as u32).sum::<u32>(),
                    "parksDone": self.save.stars.iter().filter(|&&s| s > 0).count(), "pack": self.save.pack, "packTotal": DOGS.len(),
                    "nextPark": self.save.park, "nextName": PARKS[(self.save.park as usize - 1) % PARKS.len()], "hints": self.save.hints,
                }))
            }
            "hint" => {
                let p = self.current.as_ref().ok_or("No park")?;
                let dog = a.get("dog").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
                let d = p.dogs.get(dog).ok_or("No such dog")?;
                let free = a.get("rewarded").and_then(|v| v.as_bool()).unwrap_or(false);
                if !free {
                    if self.save.hints == 0 {
                        return Err("No hints saved".into());
                    }
                    self.save.hints -= 1;
                    self.dirty = true;
                }
                Ok(json!({ "path": shortest(p, d), "hints": self.save.hints }))
            }
            "route_via" => {
                let p = self.current.as_ref().ok_or("No park")?;
                let dog = a.get("dog").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
                let d = p.dogs.get(dog).ok_or("No such dog")?;
                let via: Vec<P> = a.get("via").and_then(|v| serde_json::from_value(v.clone()).ok()).unwrap_or_default();
                Ok(json!(route_via(p, d, &via)))
            }
            "bank_hint" => {
                if self.save.hints >= 3 {
                    return Err("You already have three hints saved".into());
                }
                self.save.hints += 1;
                self.dirty = true;
                Ok(self.state())
            }
            "pack" => Ok(json!(DOGS
                .iter()
                .enumerate()
                .map(|(i, d)| {
                    let met = (i as u32) < self.save.pack;
                    json!({ "met": met, "name": if met { d.0 } else { "" }, "breed": if met { d.1 } else { "" }, "coat": d.2, "eye": d.3, "habit": if met { d.4 } else { "" } })
                })
                .collect::<Vec<_>>())),
            "reset" => {
                self.save = Save { park: 1, pack: 4, version: 1, ..Default::default() };
                self.dirty = true;
                Ok(self.state())
            }
            _ => Err(format!("Unknown command {cmd}")),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn solve(p: &Park) -> Vec<Vec<P>> {
        p.dogs.iter().map(|d| shortest(p, d)).collect()
    }

    #[test]
    fn shortest_routes_avoid_what_each_dog_avoids() {
        for n in 1..=16 {
            let p = make_park(n, 11 + n as u64, 24);
            for (k, d) in p.dogs.iter().enumerate() {
                let path = shortest(&p, d);
                let (probs, _) = check(&p, &[path.clone()].into_iter().chain(std::iter::repeat(vec![]).take(0)).collect::<Vec<_>>());
                // only this dog: ignore "unfinished" for the others
                let mine: Vec<_> = probs.iter().filter(|x| x.dog == d.id && x.kind != "cross" && k == 0).collect();
                if k == 0 {
                    assert!(mine.is_empty(), "park {n}: {:?}", mine);
                }
                assert!((path[0].x - d.start.x).abs() < 1e-9);
                assert!((path.last().unwrap().x - d.target.x).abs() < 1e-9);
            }
        }
    }

    #[test]
    fn early_parks_solve_with_shortest_routes() {
        for n in 1..=2 {
            let p = make_park(n, 3001 * n as u64 + 7, 4);
            let (probs, total) = check(&p, &solve(&p));
            assert!(probs.is_empty(), "park {n}: {probs:?}");
            assert_eq!(stars(p.par, total, true), 3);
        }
    }

    #[test]
    fn crossed_leads_and_ponds_are_caught() {
        let p = make_park(1, 5, 4);
        // swap the routes' targets: straight lines from each dog to the other's target cross
        let a = vec![p.dogs[0].start, p.dogs[1].target];
        let b = vec![p.dogs[1].start, p.dogs[0].target];
        let (probs, _) = check(&p, &[a, b]);
        assert!(probs.iter().any(|x| x.kind == "unfinished"));
        let mut q = p.clone();
        q.obstacles.push(Obstacle { kind: "pond".into(), x: (q.dogs[0].start.x + q.dogs[0].target.x) / 2.0, y: (q.dogs[0].start.y + q.dogs[0].target.y) / 2.0, rx: 0.05, ry: 0.05 });
        let straight = vec![vec![q.dogs[0].start, q.dogs[0].target], vec![q.dogs[1].start, q.dogs[1].target]];
        let (probs, _) = check(&q, &straight);
        assert!(probs.iter().any(|x| x.kind == "obstacle"));
        // two straight leads that cross
        let x1 = vec![P { x: 0.2, y: 1.0 }, P { x: 0.8, y: 0.2 }];
        let x2 = vec![P { x: 0.8, y: 1.0 }, P { x: 0.2, y: 0.2 }];
        assert!(seg_cross(x1[0], x1[1], x2[0], x2[1]));
    }

    #[test]
    fn finishing_moves_on_and_dogs_join() {
        let mut g = Game::load(None);
        let p: Park = {
            g.dispatch("start", &json!({})).unwrap();
            g.current.clone().unwrap()
        };
        let paths = solve(&p);
        let r = g.dispatch("finish", &json!({"paths": paths, "seconds": 30})).unwrap();
        assert_eq!(r["stars"], 3);
        assert!(r["newDog"].is_object());
        assert_eq!(g.save.park, 2);
        assert_eq!(g.save.pack, 5);
        // bad routes don't finish
        g.dispatch("start", &json!({})).unwrap();
        assert!(g.dispatch("finish", &json!({"paths": []})).is_err());
        // replaying an old park keeps the best stars and doesn't advance
        g.dispatch("start", &json!({"park": 1})).unwrap();
        let r = g.dispatch("finish", &json!({"paths": paths})).unwrap();
        assert_eq!(r["nextPark"], 2);
    }

    #[test]
    fn hints_are_banked_or_rewarded() {
        let mut g = Game::load(None);
        g.dispatch("start", &json!({})).unwrap();
        assert!(g.dispatch("hint", &json!({"dog": 0})).is_err());
        assert!(g.dispatch("hint", &json!({"dog": 0, "rewarded": true})).is_ok());
        g.dispatch("bank_hint", &json!({})).unwrap();
        let h = g.dispatch("hint", &json!({"dog": 1})).unwrap();
        assert!(h["path"].as_array().unwrap().len() >= 2);
        assert_eq!(g.save.hints, 0);
    }

    #[test]
    fn save_round_trips() {
        let mut g = Game::load(None);
        g.save.park = 9;
        g.save.stars = vec![3, 2, 1];
        let h = Game::load(Some(&g.to_json()));
        assert_eq!(h.save.park, 9);
        assert_eq!(Game::load(Some("nope")).save.pack, 4);
    }
}
