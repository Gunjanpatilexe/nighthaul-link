# Nighthaul Link

A small Windows program that runs next to Microsoft Flight Simulator and passes the aircraft's live numbers to [Nighthaul Ops](https://gunjanpatil.com/nighthaul/) in Chrome or Edge on the same PC. The plan and roadmap are in `nighthaul-ops/docs/V2_LIVE_PLAN.md`.

- Listens on `ws://127.0.0.1:47474` only: nothing outside the PC can reach it.
- Accepts only pages from gunjanpatil.com (and localhost while developing).
- Only sends; it never writes to the sim.

## Status

Step 3 of the roadmap: the connection test. The real SimConnect helper comes in step 5.

## Commands

Needs Node 26.

| Command | What it does |
|---|---|
| `npm run pretend -- --from KMEM --to EDDP --speed 20` | The pretend sim: replays a made-up flight between two airports in Nighthaul's list, 20 times faster than real time |
| `npm test` | Tests: the flight profile, the server, and that `src/protocol.ts` matches Nighthaul's |
| `npm run typecheck` | TypeScript check |
| `npm run sync` | Copies the message format and the airport list from `../nighthaul-ops` |
| `npm run build:test` | Builds `dist/nighthaul-link-test.exe`, the pretend sim for Windows |

`scripts/package.mjs` builds a Windows `.exe` on any computer: it bundles the code with esbuild, downloads the official Windows Node of the same version (checked against nodejs.org's checksums), and joins them with `node --build-sea`. `--host` builds for this computer instead, to try it here. The `.exe` is not code-signed: Windows SmartScreen asks once (More info, then Run anyway).

## Files

- `src/protocol.ts`: the messages (a copy of `nighthaul-ops/src/lib/link/protocol.ts`; do not edit here).
- `src/server.ts`: the local WebSocket server shared by the helper and the pretend sim.
- `src/profile.ts`: the pretend flight.
- `src/pretend.ts`: the pretend sim's command line.
