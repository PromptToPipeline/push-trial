// Sends one test notification to each phone, if one is due.
//
// GitHub's timer can be hours late or skip a run, so it wakes this often and
// this decides: between 8 a.m. and 9 p.m. Eastern, at least 2 hours 10
// minutes after the last send. A run started by hand always sends.
//
// The push is empty: the words are on the phone (sw.js). sends.csv and the
// log hold only a time, the phone's label and a status number, because this
// repo is public. A phone's code and the key are never printed.

import { createECDH, createPrivateKey, sign } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const GAP_MS = 130 * 60_000;
const FIRST_HOUR = 8;
const LAST_HOUR = 21; // stops at 9 p.m.
const PUSH_HOSTS = [/(^|\.)push\.apple\.com$/, /(^|\.)googleapis\.com$/, /(^|\.)google\.com$/];

const b64 = (data) => Buffer.from(data).toString("base64url");

export function easternHour(now) {
  return Number(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(now)
  );
}

export function lastSend(csv) {
  const times = csv.split("\n").map((line) => Date.parse(line.split(",")[0])).filter(Number.isFinite);
  return times.length ? Math.max(...times) : -Infinity;
}

export function isDue(now, csv, lastDay) {
  const hour = easternHour(now);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(now);
  return today <= lastDay && hour >= FIRST_HOUR && hour < LAST_HOUR && now - lastSend(csv) >= GAP_MS;
}

export function keysFrom(privateText) {
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(Buffer.from(privateText, "base64url"));
  const point = ecdh.getPublicKey();
  const key = createPrivateKey({
    format: "jwk",
    key: { kty: "EC", crv: "P-256", d: privateText, x: b64(point.subarray(1, 33)), y: b64(point.subarray(33)) },
  });
  return { key, publicText: b64(point) };
}

// The signed pass that proves who is sending (RFC 8292), good for 12 hours.
export function vapid(endpoint, keys, subject, now) {
  const head = b64(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const body = b64(
    JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })
  );
  const signature = sign("sha256", Buffer.from(`${head}.${body}`), { key: keys.key, dsaEncoding: "ieee-p1363" });
  return `vapid t=${head}.${body}.${b64(signature)}, k=${keys.publicText}`;
}

export function isPushAddress(text) {
  try {
    const url = new URL(text);
    return url.protocol === "https:" && PUSH_HOSTS.some((host) => host.test(url.hostname));
  } catch {
    return false;
  }
}

// Answers the status number, or 0 if the push service couldn't be reached.
async function push(endpoint, keys, subject, now, web) {
  try {
    const answer = await web(endpoint, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
      headers: { TTL: "3600", Urgency: "high", Authorization: vapid(endpoint, keys, subject, now) },
    });
    return answer.status;
  } catch {
    return 0;
  }
}

export async function run({ env, csv, append, clock = Date.now, web = fetch, say = console.log }) {
  if (env.BY_HAND !== "true" && !isDue(clock(), csv, env.LAST_DAY)) {
    say("Nothing due.");
    return 0;
  }
  const privateText = (env.PRIVATE_KEY ?? "").trim();
  if (!/^[A-Za-z0-9_-]{43}$/.test(privateText)) {
    say("STOPPED: the PRIVATE_KEY secret is missing or has the wrong shape.");
    return 1;
  }
  const keys = keysFrom(privateText);
  let sent = 0;
  let bad = 0;
  for (const [phone, code] of [["iPhone", env.IPHONE_CODE], ["Pixel", env.PIXEL_CODE]]) {
    const endpoint = (code ?? "").trim();
    if (!endpoint) {
      say(`${phone}: not set up yet.`);
      continue;
    }
    if (!isPushAddress(endpoint)) {
      say(`${phone}: STOPPED, its code has the wrong shape.`);
      bad += 1;
      continue;
    }
    const time = clock();
    const status = await push(endpoint, keys, env.SUBJECT, time, web);
    append(`${new Date(time).toISOString()},${phone},${status}\n`);
    say(`${phone}: sent, status ${status}.`);
    sent += 1;
  }
  if (!sent && !bad) say("No phone is set up yet.");
  return bad ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = new URL("../sends.csv", import.meta.url);
  process.exitCode = await run({
    env: process.env,
    csv: readFileSync(file, "utf8"),
    append: (line) => appendFileSync(file, line),
  });
}
