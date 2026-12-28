# Whitespace squeezer — NOTES

## Round 1 — design

### Spec recap
- blank = space `0x20` or tab `0x09` only. LF `0x0A` only line end.
- Collapse blank runs -> single space; trim blanks at start/end of each line.
- Empty lines stay empty. Never add/remove LF. No trailing LF if input lacks it.
- All other bytes (CR, VT, FF, BOM, UTF-8 multibyte) unchanged.
- Empty input -> empty output. Largest ~8.7MB with 200k blank runs (no quadratic).
- Single file in `/input` named `<id>.in`; write `/output/<id>.out`; exit 0; small stdout.

### Approach A — single-pass Buffer byte loop (expected winner)
Pre-allocate output Buffer = input length (output <= input, never grows).
State per line: `lineContent` (seen non-blank this line), `pendingSpace` (one candidate interior blank not yet flushed).
- byte == LF: emit LF, reset line state (drops any pending trailing blank).
- byte is blank: only mark `pendingSpace=true` if `lineContent` (skip leading, collapse runs).
- other byte: flush pending space first, then emit byte, set `lineContent`.
O(n), one output allocation, no regex engine. Correctly drops leading/trailing blanks, empty lines -> just LF.

### Approach B — latin1 string + regex
`buf.toString('latin1')` then `.replace(/[ \t]+/g,' ')` (squeeze first) then `.replace(/^ | $/gm,'')` (line trim).
Order matters: squeeze BEFORE trim (trim-before-squeeze is quadratic). After squeeze, runs are length 1, so trim regex matches at most one space per side.
Simpler but allocates full string + intermediate replace strings.

### Plan
1. main.ts v1 = Approach A (Buffer loop).
2. verify.mjs benchmarks A vs B on p1-practice (2.8MB) + synthetic 200k-run, checks byte-exactness vs kit reference and synthetics, then runs main.ts against kit examples.
3. Pick faster correct one, rewrite main.ts fully, re-run, final notes.

### Synthetic cases to cover
empty; only blanks no LF; blanks+LF; CRLF; CR alone mid-line; no trailing LF; tabs; BOM; NBSP bytes (0xC2 0xA0); VT/FF preserved; 200k blank run.

## Round 2 — results + bench (verify.mjs)

Correctness: buffer approach passes all kit examples + all synthetics.
Regex approach FAILS "CR-mid-line": JS `^`/`$` with `m` flag treat `\r` as a line
terminator, so `^` matches right after the CR and trims the following space,
yielding `a\rb` instead of `a\r b`. Buffer loop treats CR as ordinary byte and
does the right thing. => regex approach is DISQUALIFIED on correctness.

Bench (best of 5):
- p1-practice (2.8MB):  buffer=14.8ms   regex=51.1ms   (buffer ~3.4x faster)
- 200k-run synthetic:   buffer=0.32ms   regex=0.35ms

End-to-end main.ts (buffer) via env override: ALL PASS on all 6 kit examples.

Decision: keep Approach A (single-pass Buffer loop). Regex is slower AND wrong on CR.

## Round 3 — final constraint verification

- blank = space/tab only: code tests only 0x20 and 0x09. PASS.
- LF 0x0A only line end: 0x0A branch resets line state; CR/VT/FF handled as plain bytes. PASS (CRLF, CR-mid-line, VT-FF synthetics byte-exact).
- collapse runs -> one space: pendingSpace flag emits at most one 0x20 per run. PASS.
- trim start/end of each line: leading blanks skipped (pendingSpace only when lineContent); trailing blanks dropped (pendingSpace cleared on LF). PASS.
- empty lines stay empty: LF-only line emits just LF. PASS.
- never add/remove LF: only emit LF on LF branch; no extra LF. PASS (no-trailing-LF synthetic).
- other bytes unchanged: UTF-8 multibyte, BOM, NBSP, CR, VT, FF all copied verbatim. PASS.
- empty input -> empty output: loop no-op, subarray(0,0). PASS.
- no quadratic: single O(n) loop, output <= input; 200k-run 0.32ms. PASS.
- single file /input -> /output same id; exit 0; minimal stdout (only verify logs). PASS.
- largest ~8.7MB: Buffer.allocUnsafe(len) once; 2.8MB p1 in ~15-19ms => 8.7MB ~50-60ms << 2.05s cap. PASS.

End-to-end main.ts ALL PASS on 6 kit examples (byte-exact vs reference).
Final size: main.ts ~1.0KB. Buffer loop chosen over regex (regex wrong on CR + 3.4x slower).
