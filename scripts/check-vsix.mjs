// Fails if a file that has no business in a published package ended up in the
// VSIX.
//
// .vscodeignore is a pattern list: a file no pattern matches simply ships. A
// package is published to the marketplace, so anything that never needed to be
// there is at best dead weight. This reads the archive instead of trusting the
// ignore file, because the check has to fail on what actually shipped.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";

/**
 * The package to check: the one named on the command line, or else the newest
 * `.vsix` in the repository root. Deriving it means a version bump does not also
 * require editing the npm script that calls this.
 */
function resolveTarget() {
  const explicit = process.argv[2];
  if (explicit) return explicit;

  const candidates = readdirSync(".").filter((name) => name.endsWith(".vsix"));
  if (candidates.length === 0) return "";

  // Highest version wins: the file just built is the one to inspect.
  const manifest = JSON.parse(readFileSync("package.json", "utf8"));
  const expected = `project-rail-${manifest.version}.vsix`;
  return candidates.includes(expected) ? expected : candidates.sort().at(-1);
}

const vsix = resolveTarget();

if (!vsix || !existsSync(vsix)) {
  console.error(`Usage: node scripts/check-vsix.mjs [file.vsix]  (found: ${vsix || "none"})`);
  process.exit(2);
}

// Entries are normalised to forward slashes before matching: some archivers on
// Windows write `extension\media\icon.png`, and patterns anchored on "/" then
// miss everything.
const FORBIDDEN = [
  // Local tooling, development aids and their output. The dot-prefixed names are
  // the scratch files the preview, screenshot and test scripts write; `.tmp-` and
  // `.zoom` are listed explicitly because a pattern covering only the names
  // already known would let the next helper's output ship silently.
  /(^|\/)scripts\//,
  /(^|\/)\.p-[^/]*$/,
  /(^|\/)\.(preview|listing|candidates|shot-|t-|tmp-|zoom|clean-terms)[^/]*$/,
  /(^|\/)node_modules\//,
  // Files that are never useful in an extension and often hold local state.
  /(^|\/)\.git[^/]*(\/|$)/,
  /(^|\/)\.env[^/]*$/,
  /(^|\/)\.vscode\//,
  /(^|\/)\.github\//,
];

const listing = execFileSync("unzip", ["-Z1", vsix], { encoding: "utf8" })
  .split(/\r?\n/)
  .filter(Boolean)
  .map((entry) => entry.replace(/\\/g, "/"));

const offenders = listing.filter((entry) => FORBIDDEN.some((re) => re.test(entry)));

console.log(`checked ${listing.length} entries in ${vsix}`);

if (offenders.length > 0) {
  console.error("\nFILES THAT SHOULD NOT SHIP:");
  for (const entry of offenders) console.error(`  ${entry}`);
  console.error("\nAdd a .vscodeignore rule and repackage.");
  process.exit(1);
}

// The listing body and the icon are what the marketplace shows; both are
// required, and both are easy to drop with an over-broad ignore rule.
const required = ["readme.md", "media/icon.png"];
const missing = required.filter((name) => !listing.some((e) => e.endsWith(name)));
if (missing.length > 0) {
  console.error(`\nMISSING REQUIRED FILES: ${missing.join(", ")}`);
  process.exit(1);
}

// A README with no screenshot means the listing page renders as a wall of text.
const readme = execFileSync("unzip", ["-p", vsix, "extension/readme.md"], { encoding: "utf8" });
const imageRefs = readme.match(/!\[[^\]]*\]\([^)]+\)/g) ?? [];
console.log(`readme: ${readme.length} chars, ${imageRefs.length} image reference(s)`);
if (imageRefs.length === 0) {
  console.warn("warning: README has no images — the listing page will be text only");
}

console.log("package contents ok");
