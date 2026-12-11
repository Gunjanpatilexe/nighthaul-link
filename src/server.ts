/**
 * The connection Nighthaul opens from the browser. Shared by the real helper and the pretend sim.
 *
 * - Listens on 127.0.0.1 only: nothing outside this PC can reach it.
 * - Accepts only pages from gunjanpatil.com, and localhost while developing.
 * - Sends only: anything the browser sends is ignored.
 */
import { createServer } from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import { LINK_PORT, LINK_PROTOCOL, type LinkMessage, type SampleMessage, type SimMessage } from "./protocol.ts";

const SITE_ORIGINS = new Set(["https://gunjanpatil.com", "https://www.gunjanpatil.com"]);
const DEV_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;

export function isAllowedOrigin(origin: string | undefined): boolean {
  return !!origin && (SITE_ORIGINS.has(origin) || DEV_ORIGIN.test(origin));
}

export interface LinkServer {
  readonly port: number;
  /** The sim's name once connected, null when it is not running. */
  setSim(name: string | null): void;
  sendSample(sample: SampleMessage): void;
  clientCount(): number;
  close(): Promise<void>;
}

export class PortInUseError extends Error {}

export function startLinkServer(opts: { helper: string; port?: number; log?: (line: string) => void }): Promise<LinkServer> {
  const log = opts.log ?? (() => {});
  const http = createServer((_req, res) => {
    res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
    res.end(`${opts.helper} is running. Open Nighthaul in Chrome or Edge on this PC.\n`);
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  let sim: SimMessage = { type: "sim", connected: false, name: null };
  let lastSample: SampleMessage | null = null;

  const send = (ws: WebSocket, m: LinkMessage) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(m));
  const broadcast = (m: LinkMessage) => wss.clients.forEach((ws) => send(ws, m));

  http.on("upgrade", (req, socket, head) => {
    const origin = req.headers.origin;
    if (!isAllowedOrigin(origin)) {
      log(`Refused a connection from ${origin ?? "a program with no origin"}.`);
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      log(`Nighthaul connected (${origin}).`);
      send(ws, { type: "hello", protocol: LINK_PROTOCOL, helper: opts.helper });
      send(ws, sim);
      if (sim.connected && lastSample) send(ws, lastSample);
      ws.on("close", () => log("Nighthaul disconnected."));
      ws.on("error", () => ws.terminate());
    });
  });

  return new Promise((resolve, reject) => {
    http.once("error", (e: NodeJS.ErrnoException) =>
      reject(e.code === "EADDRINUSE" ? new PortInUseError(`Port ${opts.port ?? LINK_PORT} is already in use: is Nighthaul Link already running?`) : e),
    );
    http.listen(opts.port ?? LINK_PORT, "127.0.0.1", () => {
      const address = http.address();
      resolve({
        port: typeof address === "object" && address ? address.port : (opts.port ?? LINK_PORT),
        setSim(name) {
          const next: SimMessage = { type: "sim", connected: name !== null, name };
          if (next.connected === sim.connected && next.name === sim.name) return;
          sim = next;
          if (!sim.connected) lastSample = null;
          broadcast(sim);
        },
        sendSample(sample) {
          lastSample = sample;
          broadcast(sample);
        },
        clientCount: () => wss.clients.size,
        close: () =>
          new Promise<void>((done) => {
            wss.clients.forEach((ws) => ws.terminate());
            wss.close();
            http.close(() => done());
          }),
      });
    });
  });
}
