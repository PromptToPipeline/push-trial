// Match what was sent with what this phone recorded. Pure logic, no page.

export const ON_TIME_MS = 60_000; // "on time" is within 1 minute
const CLOCK_SLACK_MS = 30_000; // the phone's clock may be a little behind

// The rows of sends.csv for one phone, oldest first, as
// { time: milliseconds, status: number }.
export function readSends(text, phone) {
  return text
    .split("\n")
    .map((line) => line.trim().split(","))
    .filter((parts) => parts.length === 3 && parts[1] === phone)
    .map((parts) => ({ time: Date.parse(parts[0]), status: Number(parts[2]) }))
    .filter((send) => Number.isFinite(send.time))
    .sort((a, b) => a.time - b.time);
}

// Give each send the first unused arrival that belongs to it: from just
// before it was sent (the clock allowance, smaller when two sends were
// close together) until the next send. Answers the same sends with
// arrived: milliseconds or null.
export function matchUp(sends, arrivals) {
  const unused = [...arrivals].sort((a, b) => a - b);
  const from = sends.map((send, i) =>
    send.time - (i === 0 ? CLOCK_SLACK_MS : Math.min(CLOCK_SLACK_MS, (send.time - sends[i - 1].time) / 2))
  );
  return sends.map((send, i) => {
    const until = from[i + 1] ?? Infinity;
    const found = unused.findIndex((time) => time >= from[i] && time < until);
    const arrived = found === -1 ? null : unused.splice(found, 1)[0];
    return { ...send, arrived };
  });
}

// "On time", "45 min late" and so on, for one matched send. now is used so
// a notification sent moments ago isn't called missing yet.
export function describe(send, now) {
  if (send.arrived !== null) {
    const late = send.arrived - send.time;
    if (late <= ON_TIME_MS) return `On time (${Math.max(0, Math.round(late / 1000))} s)`;
    return `Late (${Math.round(late / 60_000)} min)`;
  }
  if (send.status < 200 || send.status > 299) return `Not accepted (${send.status})`;
  return now - send.time < ON_TIME_MS ? "Waiting…" : "Missing";
}

export function countUp(matched, now) {
  const count = { sent: matched.length, onTime: 0, late: 0, missing: 0 };
  for (const send of matched) {
    const words = describe(send, now);
    if (words.startsWith("On time")) count.onTime += 1;
    else if (words.startsWith("Late")) count.late += 1;
    else if (words !== "Waiting…") count.missing += 1;
  }
  return count;
}
