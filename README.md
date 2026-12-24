# Walkies

A route-drawing puzzle game for Android and iOS. Every park has a handful of dogs at the gate
and the things they want: a ball, a bone, a frisbee, the water bowl. Draw each dog's route
with your finger, round the pond, the benches and the trees, and don't let the leads cross.
Some dogs have habits: Bijou won't set a paw in a puddle, Mochi has to sniff every flower
bed. Shorter routes earn more stars, a new dog joins your walks every other park, and there
are 24 to meet.

Free, with ads from Google AdMob: a banner on menu screens only (never while drawing), an
optional video for a route hint, and an occasional full-screen ad between parks (never in
the first three, at most every third).

Built with [Tauri 2](https://tauri.app): a Rust core shared by Android and iOS, and an
HTML/TypeScript interface drawn on canvas.

## Layout

| Path | What |
| --- | --- |
| `crates/walkies-core` | Parks, A* routes round obstacles, checking drawn routes (crossed leads, puddles, flower beds), stars, the pack (with tests) |
| `src-tauri` | One `core` command into the Rust rules, and the progress file |
| `src/screens.ts` | Title, the park (drawing and the walk), results, my dogs |
| `src/kit` | Shared game kit: ads (banner, rewarded, interstitial pacing), sound, screens, loop |
| `plugins/mobilekit` | Native side (Kotlin/Swift): AdMob, safe-area insets, system bars, rating prompt |
| `scripts/smoke` | Emulator smoke test and store screenshot run |

## Build

```sh
npm ci
cargo test --manifest-path crates/walkies-core/Cargo.toml
npm run tauri android build -- --debug --apk --target aarch64
```

## Privacy

See [PRIVACY.md](PRIVACY.md). No account, no permissions; progress stays on the phone.
