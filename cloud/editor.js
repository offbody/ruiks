import { createHash, randomBytes } from "node:crypto";
import { writeFileSync, existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

// Credentials stay outside dist and git. Never reuse the old browser verifier.
const local = process.argv[2] === "--local";
const file = local ? ".env.editor-local" : join(homedir(), ".ruiks-editor");
const retry = process.argv[2] === "--retry";
if ((!retry && existsSync(file)) || (local && existsSync(".dev.vars"))) {
  throw new Error("Editor credentials already exist. No files changed.");
}
const credentials = retry ? readFileSync(file, "utf8").trim().split("\n") : ["ruiks", randomBytes(24).toString("base64url")];
if (credentials.length !== 2 || credentials[1].length < 32) throw new Error("Invalid credentials file");
const digest = createHash("sha256").update(JSON.stringify(credentials)).digest("hex");
if (!retry) writeFileSync(file, credentials.join("\n") + "\n", { mode: 0o600, flag: "wx" });
if (local) {
  writeFileSync(".dev.vars", "ADMIN_DIGEST=" + digest + "\n", { mode: 0o600, flag: "wx" });
} else {
  execFileSync("npx", ["--no-install", "wrangler", "secret", "put", "ADMIN_DIGEST"], {
    input: digest, stdio: ["pipe", "inherit", "inherit"]
  });
}
