// The test page: turns notifications on, hands over this phone's code, and
// shows which test notifications arrived. Nothing is sent from this page.

import { readArrivals } from "./arrivals.js";
import { countUp, describe, matchUp, readSends } from "./results.js";
import { PUBLIC_KEY } from "./public-key.js";

const $ = (id) => document.getElementById(id);
const isIPhone = /iPhone|iPad|iPod/.test(navigator.userAgent);
const phone = isIPhone ? "iPhone" : "Pixel";
const onHomeScreen = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
let registration = null;

const say = (words) => {
  $("status").textContent = words;
};

// The public key as the bytes the browser wants.
function keyBytes(text) {
  const plain = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(plain, (c) => c.charCodeAt(0));
}

// https://<owner>.github.io/<repo>/ -> that repo's sends.csv
function sendsAddress() {
  const owner = location.hostname.split(".")[0];
  const repo = location.pathname.split("/")[1];
  return `https://raw.githubusercontent.com/${owner}/${repo}/main/sends.csv`;
}

async function showResults() {
  $("results").hidden = false;
  const arrivals = await readArrivals();
  let text;
  try {
    const answer = await fetch(sendsAddress(), { cache: "no-store" });
    if (!answer.ok) throw new Error();
    text = await answer.text();
  } catch {
    $("summary").textContent = `This phone recorded ${arrivals.length} arrivals. The list of what was sent can't be read right now.`;
    return;
  }
  const now = Date.now();
  const matched = matchUp(readSends(text, phone), arrivals);
  const count = countUp(matched, now);
  $("summary").textContent =
    `${phone}: ${count.sent} sent, ${count.onTime} on time, ${count.late} late, ${count.missing} missing. New ones can take 5 minutes to show here.`;
  $("rows").replaceChildren(
    ...matched.reverse().map((send) => {
      const row = document.createElement("tr");
      for (const words of [new Date(send.time).toLocaleString(), describe(send, now)]) {
        const cell = document.createElement("td");
        cell.textContent = words;
        row.append(cell);
      }
      return row;
    })
  );
}

// What this phone can do now. It only looks: it never signs the phone up
// again by itself, because a phone that has stopped is what we test for.
async function refresh() {
  const subscription = await registration.pushManager.getSubscription();
  const wasOn = localStorage.getItem("was-on") === "yes";
  $("turn-on").hidden = subscription !== null;
  $("copy-code").hidden = subscription === null;
  if (subscription) {
    const changed = localStorage.getItem("code") !== subscription.endpoint;
    say(changed ? "STOPPED: this phone's code has changed. Tell the Architect." : "Notifications are ON for this phone.");
  } else if (wasOn) {
    say("STOPPED: notifications were on and have turned off. Tell the Architect before tapping the button.");
  } else {
    say("Notifications are off. Tap button 1.");
  }
  if (subscription || wasOn) await showResults();
}

$("turn-on").addEventListener("click", async () => {
  try {
    // Safari needs this call to come straight from the tap.
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes(PUBLIC_KEY),
    });
    localStorage.setItem("was-on", "yes");
    localStorage.setItem("code", subscription.endpoint);
    await refresh();
  } catch (error) {
    say(
      Notification.permission === "denied"
        ? "Notifications are blocked for this page in the phone's settings."
        : `That didn't work (${error.name}). Try once more.`
    );
  }
});

async function copy(text, done) {
  try {
    await navigator.clipboard.writeText(text);
    say(done);
  } catch {
    $("code").hidden = false;
    $("code").value = text;
    $("code").select();
    say("Copy the text in the box by hand.");
  }
}

$("copy-code").addEventListener("click", () => copy(localStorage.getItem("code"), "Copied this phone's code."));
$("copy-results").addEventListener("click", () => {
  const lines = [...$("rows").children].map((row) => [...row.children].map((cell) => cell.textContent).join(" | "));
  copy([$("status").textContent, $("summary").textContent, ...lines].join("\n"), "Copied the results.");
});

async function start() {
  if (!onHomeScreen) {
    say(
      isIPhone
        ? "First add this page to the Home Screen: tap Share, then Add to Home Screen. Then open it from its icon."
        : "First install this page: tap the 3 dots at the top right, then Add to Home screen, then Install. Then open it from its icon."
    );
    return;
  }
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    say("This phone can't get web notifications. An iPhone needs iOS 16.4 or later.");
    return;
  }
  await navigator.serviceWorker.register("sw.js", { type: "module", scope: "./" });
  registration = await navigator.serviceWorker.ready;
  await refresh();
}

start().catch((error) => say(`Something went wrong (${error.name}). Close this and open it again.`));
