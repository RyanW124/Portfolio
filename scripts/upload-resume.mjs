// Uploads the résumé to Vercel Blob, where the site serves it from (see next.config.ts).
//
//   npm run resume                     upload public/Ryan_Wong_Resume.pdf as it is
//   npm run resume -- path/to/new.pdf  copy that file over public/Ryan_Wong_Resume.pdf first
//
// The live copy updates within about 5 minutes (its cache lifetime); no redeploy is needed.
// Uses the Blob store's read-write token from .env.local (created by `vercel blob create-store`).
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const NAME = "Ryan_Wong_Resume.pdf"; // must match the rewrite in next.config.ts
const root = process.cwd();
const local = path.join(root, "public", NAME);

const fail = (msg) => {
  console.error(`resume: ${msg}`);
  process.exit(1);
};

// npm runs scripts from the project root; INIT_CWD is where the command was typed.
const arg = process.argv[2];
if (arg) {
  const src = path.resolve(process.env.INIT_CWD ?? root, arg);
  if (!fs.existsSync(src) || !fs.statSync(src).isFile()) fail(`no file at ${src}`);
  const head = Buffer.alloc(5);
  const fd = fs.openSync(src, "r");
  fs.readSync(fd, head, 0, 5, 0);
  fs.closeSync(fd);
  if (head.toString("latin1") !== "%PDF-") fail(`${src} is not a PDF`);
  if (path.resolve(src) !== local) {
    fs.copyFileSync(src, local);
    console.log(`resume: copied ${src} to public/${NAME}`);
  }
}
if (!fs.existsSync(local)) fail(`public/${NAME} does not exist; pass a PDF path to upload`);

const env = fs.existsSync(path.join(root, ".env.local")) ? fs.readFileSync(path.join(root, ".env.local"), "utf8") : "";
const token = process.env.BLOB_READ_WRITE_TOKEN ?? env.match(/^BLOB_READ_WRITE_TOKEN="?([^"\r\n]+)"?/m)?.[1];
if (!token) fail("no BLOB_READ_WRITE_TOKEN in .env.local; run `vercel env pull .env.local`");

// The Vercel CLI is an npm .cmd shim on Windows, which needs a shell. Every argument here is
// fixed or the token, so nothing typed by the user reaches the shell.
const args = ["blob", "put", `public/${NAME}`, "--access", "public", "--pathname", NAME, "--content-type", "application/pdf", "--cache-control-max-age", "300", "--force", "--rw-token", token];
const r = process.platform === "win32"
  ? spawnSync(["vercel", ...args].join(" "), { stdio: "inherit", shell: true })
  : spawnSync("vercel", args, { stdio: "inherit" });
if (r.status !== 0) fail("upload failed");
console.log(`resume: live at /${NAME} within about 5 minutes`);
