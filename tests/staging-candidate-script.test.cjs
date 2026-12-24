// Führt den echten Freigabebau (candidate.sh) offline in einem Wegwerf-Repo aus:
// Er kopiert nur ausgewählte Dateien; fehlt eine, die build.cjs liest, bricht erst die Bereitstellung ab.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");

test("candidate.sh baut den TEST-Kandidaten aus seinen eigenen Kopien vollständig", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cwl-candidate-"));
  try {
    const repo = path.join(tmp, "repo");
    fs.mkdirSync(repo);
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (entry.isFile()) fs.copyFileSync(path.join(root, entry.name), path.join(repo, entry.name));
    }
    for (const dir of ["scripts", "supabase"]) fs.cpSync(path.join(root, dir), path.join(repo, dir), { recursive: true });
    const git = (...args) => execFileSync("git", ["-c", "user.name=test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false", ...args], { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    git("init", "-q");
    git("add", "-A");
    git("commit", "-qm", "kandidat");
    git("remote", "add", "origin", repo);
    const sha = git("rev-parse", "HEAD").trim();
    const out = path.join(tmp, "out");
    const env = { ...process.env, CWL_OFFLINE_TEST: "1", CWL_STAGING_PUBLISHABLE_KEY: "sb_publishable_synthetic_test_1234567890", STAGING_SCHEMA: "offline_test" };
    delete env.CWL_STAGING_PWA_MODE;
    execFileSync("bash", ["scripts/staging/candidate.sh", "commit", sha, out], { cwd: repo, env, stdio: ["ignore", "pipe", "pipe"] });
    const dist = path.join(out, "dist");
    assert.equal(JSON.parse(fs.readFileSync(path.join(dist, "stand.json"), "utf8")).app, sha);
    assert.equal(fs.readFileSync(path.join(dist, "live-export.sql"), "utf8"), fs.readFileSync(path.join(root, "scripts/staging/mirror/live-export.sql"), "utf8"));
    assert.ok(fs.existsSync(path.join(out, "staging.tar")));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
