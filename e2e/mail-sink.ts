// A tiny SMTP server for tests: accepts every message and appends it to .mail/inbox.jsonl.
import net from "node:net";
import fs from "node:fs";
import path from "node:path";

export const INBOX = path.resolve(".mail/inbox.jsonl");
export const SMTP_PORT = 2526;

export default async function globalSetup() {
  fs.rmSync(path.dirname(INBOX), { recursive: true, force: true });
  fs.mkdirSync(path.dirname(INBOX), { recursive: true });
  const server = net.createServer((sock) => {
    let buf = "", data = false, rcpt: string[] = [];
    const say = (l: string) => sock.write(l + "\r\n");
    say("220 sink ready");
    sock.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      for (;;) {
        if (data) {
          const end = buf.indexOf("\r\n.\r\n"); if (end < 0) return;
          fs.appendFileSync(INBOX, JSON.stringify({ to: rcpt, raw: buf.slice(0, end) }) + "\n");
          buf = buf.slice(end + 5); data = false; rcpt = []; say("250 queued"); continue;
        }
        const nl = buf.indexOf("\r\n"); if (nl < 0) return;
        const line = buf.slice(0, nl); buf = buf.slice(nl + 2);
        const cmd = line.slice(0, 4).toUpperCase();
        if (cmd === "EHLO" || cmd === "HELO") say("250 sink");
        else if (cmd === "RCPT") { rcpt.push(line.replace(/^.*<|>.*$/g, "")); say("250 ok"); }
        else if (cmd === "DATA") { data = true; say("354 go"); }
        else if (cmd === "QUIT") { say("221 bye"); sock.end(); }
        else say("250 ok");
      }
    });
    sock.on("error", () => {});
  });
  await new Promise<void>((r) => server.listen(SMTP_PORT, "127.0.0.1", r));
  return async () => { server.close(); };
}

/** Messages sent to `to`, newest last, with quoted-printable soft breaks undone. */
export function mailTo(to: string): string[] {
  if (!fs.existsSync(INBOX)) return [];
  return fs.readFileSync(INBOX, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l))
    .filter((m) => m.to.includes(to)).map((m) => String(m.raw).replace(/=\r\n/g, "").replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))));
}
