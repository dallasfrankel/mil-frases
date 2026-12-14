// Keep a Cloudflare quick tunnel open to the Mil Frases server, and publish its current address for the app.
// A quick tunnel needs no Cloudflare account, but its address (https://<random>.trycloudflare.com) changes every
// time it starts. So whenever a new one comes up, this writes {"url": ...} to endpoint.json on the `tunnel` branch
// of the app's GitHub repo (a commit of its own, pushed over SSH, the main branch untouched); the app reads it there.
// The address is signed with a key that never leaves this computer (~/.config/mil-frases/endpoint-signing-key.pem);
// the app only uses an address whose signature matches the public key built into it, so nobody who could write to
// the repo could point the phone somewhere else.
// Every 5 minutes it checks the tunnel through its public address; after 3 failures in a row it exits, and systemd
// starts it again with a fresh tunnel.
//   node server/tunnel.mjs      (TARGET, BRANCH, REPO_DIR, CLOUDFLARED can be set in the environment)
import { spawn, execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import crypto from "node:crypto";
import { join } from "node:path";
import { homedir } from "node:os";

const CLOUDFLARED = process.env.CLOUDFLARED || join(homedir(), ".local", "bin", "cloudflared");
const TARGET = process.env.TARGET || "http://127.0.0.1:8790";
const REPO = process.env.REPO_DIR || join(homedir(), "code", "mil-frases");
const BRANCH = process.env.BRANCH || "tunnel";
const SIGNING_KEY = crypto.createPrivateKey(readFileSync(process.env.SIGNING_KEY || join(homedir(), ".config", "mil-frases", "endpoint-signing-key.pem")));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (m) => console.log(`[tunnel] ${m}`);

const child = spawn(CLOUDFLARED, ["tunnel", "--no-autoupdate", "--url", TARGET], { stdio: ["ignore", "pipe", "pipe"] });
let url = null, failures = 0;
const onOutput = (buf) => {
  const m = buf.toString().match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
  if (m && m[0] !== url) { url = m[0]; say("tunnel up at " + url); publish(url).catch((e) => say("publish failed: " + e.message)); }
};
child.stdout.on("data", onOutput);
child.stderr.on("data", onOutput);
child.on("exit", (code) => { say("cloudflared exited with " + code); process.exit(1); });
for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => { child.kill("SIGTERM"); process.exit(0); });

async function reachable(u) { try { const r = await fetch(u + "/mil-frases/ping", { signal: AbortSignal.timeout(10000) }); return r.ok; } catch { return false; } }

async function publish(u) {
  // Wait until the new address answers (its DNS name can take a few seconds), then push it.
  for (let i = 0; i < 45 && !(await reachable(u)); i++) await sleep(2000);
  if (u !== url) return;
  const git = (args, input) => execFileSync("git", ["-C", REPO, ...args], { input, encoding: "utf8" }).trim();
  const at = new Date().toISOString();
  const sig = crypto.sign("sha256", Buffer.from(`${u}\n${at}`), { key: SIGNING_KEY, dsaEncoding: "ieee-p1363" }).toString("base64url");
  const blob = git(["hash-object", "-w", "--stdin"], JSON.stringify({ url: u, at, sig }) + "\n");
  const tree = git(["mktree"], `100644 blob ${blob}\tendpoint.json\n`);
  const commit = git(["commit-tree", tree, "-m", "Mil Frases server address"]);
  for (let i = 0; i < 5; i++) {
    try { git(["push", "--force", "--quiet", "origin", `${commit}:refs/heads/${BRANCH}`]); say(`published ${u} to the ${BRANCH} branch`); return; }
    catch (e) { say("push failed, trying again: " + String(e.message).split("\n")[0]); await sleep(15000 * (i + 1)); }
  }
}

setInterval(async () => {
  if (!url) return;
  if (await reachable(url)) { failures = 0; return; }
  failures++; say(`tunnel check failed (${failures})`);
  if (failures >= 3) { say("restarting for a fresh tunnel"); child.kill("SIGTERM"); }
}, 5 * 60 * 1000);
