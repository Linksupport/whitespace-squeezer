import { readFileSync, readdirSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const KIT = "/home/hatch/workspace/.makefun/u-hazel-marten-61-8892-whitespace-squeezer-fastest-3c064f36-kit/examples";

function squeezeBuffer(buf) {
  const out = Buffer.allocUnsafe(buf.length);
  let w = 0, lineContent = false, pendingSpace = false;
  for (let i = 0; i < buf.length; i++) {
    const b = buf[i];
    if (b === 0x0a) { out[w++] = b; lineContent = false; pendingSpace = false; }
    else if (b === 0x20 || b === 0x09) { if (lineContent) pendingSpace = true; }
    else { if (pendingSpace) { out[w++] = 0x20; pendingSpace = false; } out[w++] = b; lineContent = true; }
  }
  return out.subarray(0, w);
}

function squeezeRegex(buf) {
  let s = buf.toString("latin1");
  s = s.replace(/[ \t]+/g, " ").replace(/^ | $/gm, "");
  return Buffer.from(s, "latin1");
}

function eq(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function time(fn, buf) {
  fn(buf);
  let best = Infinity;
  for (let k = 0; k < 5; k++) {
    const t = process.hrtime.bigint();
    fn(buf);
    const dt = Number(process.hrtime.bigint() - t) / 1e6;
    if (dt < best) best = dt;
  }
  return best;
}

let failures = 0;
function check(name, input, expected) {
  const a = squeezeBuffer(input);
  const b = squeezeRegex(input);
  if (!eq(a, expected)) { failures++; console.log("FAIL buffer " + name); }
  if (!eq(b, expected)) { failures++; console.log("FAIL regex  " + name); }
  if (!eq(a, b)) { failures++; console.log("MISMATCH " + name); }
  return failures === 0 || true;
}

// --- kit examples ---
const inputDir = join(KIT, "input");
const refDir = join(KIT, "reference");
for (const f of readdirSync(inputDir)) {
  const inBuf = readFileSync(join(inputDir, f));
  const refBuf = readFileSync(join(refDir, f.replace(/\.in$/, ".out")));
  check("kit " + f, inBuf, refBuf);
}

// --- synthetics ---
const B = (a) => Buffer.from(a);
check("empty", B([]), B([]));
check("only-blanks-no-LF", B([0x20, 0x20, 0x09, 0x20]), B([]));
check("blanks+LF", B([0x20, 0x20, 0x0a]), B([0x0a]));
check("CRLF", B("a  b\r\nc", "latin1"), B("a b\r\nc", "latin1"));
check("CR-mid-line", B("a\r  b", "latin1"), B("a\r b", "latin1"));
check("no-trailing-LF", B("a  b", "latin1"), B("a b", "latin1"));
check("tabs", B("a\t\tb", "latin1"), B("a b", "latin1"));
check("BOM", B([0xef, 0xbb, 0xbf, 0x20, 0x20, 0x61]), B([0xef, 0xbb, 0xbf, 0x20, 0x61]));
check("NBSP", B([0x61, 0xc2, 0xa0, 0xc2, 0xa0, 0x62]), B([0x61, 0xc2, 0xa0, 0xc2, 0xa0, 0x62]));
check("VT-FF", B([0x61, 0x0b, 0x0c, 0x20, 0x20, 0x62]), B([0x61, 0x0b, 0x0c, 0x20, 0x62]));
const big = Buffer.alloc(200002);
big[0] = 0x61; big[200001] = 0x62; big.fill(0x20, 1, 200001);
check("200k-run", big, B("a b", "latin1"));

console.log(`correctness: ${failures === 0 ? "ALL PASS" : failures + " FAILURES"}`);

// --- benchmark on practice ---
const pBuf = readFileSync(join(inputDir, "p1-practice.in"));
const tBuf = time(squeezeBuffer, pBuf);
const tRx = time(squeezeRegex, pBuf);
const tBigBuf = time(squeezeBuffer, big);
const tBigRx = time(squeezeRegex, big);
console.log(`bench p1 (2.8MB)  buffer=${tBuf.toFixed(1)}ms  regex=${tRx.toFixed(1)}ms`);
console.log(`bench 200k-run    buffer=${tBigBuf.toFixed(2)}ms  regex=${tBigRx.toFixed(2)}ms`);

// --- run main.ts end-to-end via env override ---
const tmp = mkdirSync(join(tmpdir(), "wsverify-" + Date.now()), { recursive: true });
const tin = join(tmp, "input"); const tout = join(tmp, "output");
mkdirSync(tin); mkdirSync(tout);
let e2eFail = 0;
for (const f of readdirSync(inputDir)) {
  writeFileSync(join(tin, f), readFileSync(join(inputDir, f)));
  const r = spawnSync("node", ["--experimental-strip-types", "main.ts"], {
    env: { ...process.env, MAKEFUN_INPUT_DIR: tin, MAKEFUN_OUTPUT_DIR: tout }, encoding: null });
  if (r.status !== 0) { e2eFail++; console.log("E2E exit!=0 for " + f + ": " + r.stderr); }
  const outBuf = readFileSync(join(tout, f.replace(/\.in$/, ".out")));
  const refBuf = readFileSync(join(refDir, f.replace(/\.in$/, ".out")));
  if (!eq(outBuf, refBuf)) { e2eFail++; console.log("E2E mismatch " + f); }
  rmSync(join(tin, f)); rmSync(join(tout, f.replace(/\.in$/, ".out")));
}
rmSync(tmp, { recursive: true, force: true });
console.log(`end-to-end main.ts: ${e2eFail === 0 ? "ALL PASS" : e2eFail + " FAILURES"}`);
