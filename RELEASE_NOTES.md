First version of Nighthaul Link: a small Windows program that runs next to MSFS 2020 or 2024 and passes the aircraft's live numbers to Nighthaul Ops (gunjanpatil.com/nighthaul/) in Chrome or Edge on the same PC.

**Download `nighthaul-link.exe`** and run it next to the sim. Then in Nighthaul: Settings, Sim link, switch it on, and choose Allow if the browser asks.

- Reads only: it never changes anything in the sim.
- Talks only to this PC (127.0.0.1) and only to Nighthaul's pages.
- Not code-signed: Windows SmartScreen asks the first time (More info, then Run anyway).

`nighthaul-link-test.exe` is a pretend sim for checking the connection without MSFS: it replays a made-up flight.
