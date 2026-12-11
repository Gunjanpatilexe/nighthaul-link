# Nighthaul Link

A small Windows program that runs next to Microsoft Flight Simulator and passes the aircraft's live numbers to [Nighthaul Ops](https://gunjanpatil.com/nighthaul/) in Chrome or Edge on the same PC. The plan and roadmap are in `nighthaul-ops/docs/V2_LIVE_PLAN.md`.

- Listens on `ws://127.0.0.1:47474` only: nothing outside the PC can reach it.
- Accepts only pages from gunjanpatil.com (and localhost while developing).
- Only sends; it never writes to the sim.

## Status

0.1.0: built and tested on a Mac against the pretend sim; not yet run with MSFS (that is the first real flight, step 6 of the plan).

## Install (for pilots)

1. Download `nighthaul-link.exe` from the [latest release](https://github.com/Gunjanpatilexe/nighthaul-link/releases/latest). If the browser warns that the file isn't commonly downloaded, choose Keep.
2. Run it on the PC with MSFS. Windows SmartScreen asks the first time (the program isn't code-signed): More info, then Run anyway. Leave its window open while you fly; it waits for MSFS and reconnects when the sim restarts.
3. Open Nighthaul (gunjanpatil.com/nighthaul/) in Chrome or Edge on the same PC: Settings, Sim link, switch it on, and choose Allow if the browser asks to connect to apps on this device.

## Commands

Needs Node 26.

| Command | What it does |
|---|---|
| `npm start` | The real helper: waits for MSFS, then sends its values |
| `npm run pretend -- --from KMEM --to EDDP --speed 20` | The pretend sim: replays a made-up flight between two airports in Nighthaul's list, 20 times faster than real time |
| `npm test` | Tests: the flight profile, the server, and that `src/protocol.ts` matches Nighthaul's |
| `npm run typecheck` | TypeScript check |
| `npm run sync` | Copies the message format and the airport list from `../nighthaul-ops` |
| `npm run build` | Builds `dist/nighthaul-link.exe`, the helper for Windows |
| `npm run build:test` | Builds `dist/nighthaul-link-test.exe`, the pretend sim for Windows (a connection test that needs no MSFS) |

`scripts/package.mjs` builds a Windows `.exe` on any computer: it bundles the code with esbuild, downloads the official Windows Node of the same version (checked against nodejs.org's checksums), and joins them with `node --build-sea`. `--host` builds for this computer instead, to try it here. The `.exe` is not code-signed: Windows SmartScreen asks once (More info, then Run anyway).

## Publishing a release

Nighthaul's Settings link to `releases/latest/download/nighthaul-link.exe` on this repository, so the file name must stay `nighthaul-link.exe`. Publish the release before the website that links to it.

```
cd ~/Documents/projects/flight\ sim/nighthaul-link
gh repo create Gunjanpatilexe/nighthaul-link --public --source . --push --description "Passes MSFS's live numbers to Nighthaul Ops in the browser on the same PC"
npm test && npm run build && npm run build:test
gh release create v0.1.0 dist/nighthaul-link.exe dist/nighthaul-link-test.exe --repo Gunjanpatilexe/nighthaul-link --title "Nighthaul Link 0.1.0" --notes-file RELEASE_NOTES.md
```

For the next version: bump `version` in `package.json`, rebuild, and `gh release create v0.1.1 …` the same way.

## Files

- `src/protocol.ts`: the messages (a copy of `nighthaul-ops/src/lib/link/protocol.ts`; do not edit here).
- `src/main.ts`: the helper: SimConnect sessions, waiting and reconnecting.
- `src/sim.ts`: which values are read from the sim and how they become a sample.
- `src/server.ts`: the local WebSocket server shared by the helper and the pretend sim.
- `src/profile.ts`: the pretend flight.
- `src/pretend.ts`: the pretend sim's command line.
