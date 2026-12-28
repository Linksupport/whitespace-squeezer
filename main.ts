import { readFileSync, writeFileSync, readdirSync } from "node:fs";

const IN_DIR = process.env.MAKEFUN_INPUT_DIR ?? "/input";
const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

const id = readdirSync(IN_DIR)[0].replace(/\.in$/, "");

function squeeze(buf) {
  const len = buf.length;
  const out = Buffer.allocUnsafe(len);
  let w = 0;
  let lineContent = false;
  let pendingSpace = false;
  for (let i = 0; i < len; i++) {
    const b = buf[i];
    if (b === 0x0a) {
      out[w++] = b;
      lineContent = false;
      pendingSpace = false;
    } else if (b === 0x20 || b === 0x09) {
      if (lineContent) pendingSpace = true;
    } else {
      if (pendingSpace) {
        out[w++] = 0x20;
        pendingSpace = false;
      }
      out[w++] = b;
      lineContent = true;
    }
  }
  return out.subarray(0, w);
}

writeFileSync(`${OUT_DIR}/${id}.out`, squeeze(readFileSync(`${IN_DIR}/${id}.in`)));
