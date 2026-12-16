// Run once on the laptop. Makes the trial's two keys:
//   public-key.js   written beside this file; it goes on the page
//   the private key  put on the clipboard only: never shown, never saved
// It refuses to run twice, because a new pair would break the phones.

import { createECDH } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";

const file = new URL("./public-key.js", import.meta.url);
if (existsSync(file)) {
  console.log("STOPPED: public-key.js is already here, so the keys were made before. Nothing was changed.");
  process.exit(1);
}
const ecdh = createECDH("prime256v1");
let privateText;
do {
  ecdh.generateKeys();
  privateText = ecdh.getPrivateKey().toString("base64url");
} while (privateText.length !== 43); // always 32 bytes
const copied = spawnSync(process.env.CLIP ?? "clip", { input: privateText });
if (copied.status !== 0) {
  console.log("STOPPED: the clipboard didn't work. Nothing was saved.");
  process.exit(1);
}
writeFileSync(file, `export const PUBLIC_KEY = "${ecdh.getPublicKey().toString("base64url")}";\n`);
console.log("Done. public-key.js is saved, and the private key is on your clipboard.");
