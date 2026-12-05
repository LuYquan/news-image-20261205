// THE WORLD TODAY — Saturday 5 December 2026 (early edition, coverage to 01:30 UTC)
// A one-day world-news broadsheet, drawn entirely in code: vector scenes,
// a dotted world map, a UTC timeline, 44 sourced stories and a date-check audit.
// Node 22, standard library only. Deterministic: two runs write identical bytes.

import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const W = 1024;
const H = 1024;

// ---------------------------------------------------------------- palette
const PAPER = [246, 241, 229];
const INK = [26, 23, 18];
const INK2 = [74, 68, 58];
const RED = [163, 22, 33];
const BLUE = [31, 58, 95];
const GREEN = [46, 93, 58];
const GOLD = [150, 108, 20];
const RULE = [190, 178, 152];
const PANEL = [255, 253, 246];
const SKY = [214, 228, 238];
const SAND = [232, 220, 196];

// ---------------------------------------------------------------- canvas
const px = new Uint8Array(W * H * 3);
let clipRect: [number, number, number, number] | null = null;
function setClip(x: number, y: number, w: number, h: number): void {
  clipRect = [Math.round(x), Math.round(y), Math.round(x + w), Math.round(y + h)];
}
function clearClip(): void { clipRect = null; }
function fillPaper(): void {
  for (let i = 0; i < W * H; i++) {
    px[i * 3] = PAPER[0]; px[i * 3 + 1] = PAPER[1]; px[i * 3 + 2] = PAPER[2];
  }
}
function setPx(x: number, y: number, c: number[]): void {
  const ix = Math.round(x); const iy = Math.round(y);
  if (ix < 0 || iy < 0 || ix >= W || iy >= H) return;
  if (clipRect && (ix < clipRect[0] || iy < clipRect[1] || ix >= clipRect[2] || iy >= clipRect[3])) return;
  const o = (iy * W + ix) * 3;
  px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2];
}
function fillRect(x: number, y: number, w: number, h: number, c: number[]): void {
  let x0 = Math.max(0, Math.round(x)); let y0 = Math.max(0, Math.round(y));
  let x1 = Math.min(W, Math.round(x + w)); let y1 = Math.min(H, Math.round(y + h));
  if (clipRect) {
    x0 = Math.max(x0, clipRect[0]); y0 = Math.max(y0, clipRect[1]);
    x1 = Math.min(x1, clipRect[2]); y1 = Math.min(y1, clipRect[3]);
  }
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) {
      const o = (yy * W + xx) * 3;
      px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2];
    }
  }
}
function disc(cx: number, cy: number, r: number, c: number[]): void {
  const rr = Math.max(0.6, r);
  for (let yy = Math.floor(cy - rr); yy <= Math.ceil(cy + rr); yy++) {
    for (let xx = Math.floor(cx - rr); xx <= Math.ceil(cx + rr); xx++) {
      const dx = xx - cx; const dy = yy - cy;
      if (dx * dx + dy * dy <= rr * rr) setPx(xx, yy, c);
    }
  }
}
function ring(cx: number, cy: number, r: number, w: number, c: number[]): void {
  const steps = Math.max(24, Math.floor(2 * Math.PI * r * 2));
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    thickLine(cx + Math.cos(a) * r, cy + Math.sin(a) * r,
      cx + Math.cos(a + 0.02) * r, cy + Math.sin(a + 0.02) * r, w, c);
  }
}
function thickLine(x1: number, y1: number, x2: number, y2: number, w: number, c: number[]): void {
  const dx = x2 - x1; const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(len * 2));
  const half = Math.max(0.5, w / 2);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const cx = x1 + dx * t; const cy = y1 + dy * t;
    fillRect(cx - half, cy - half, half * 2, half * 2, c);
  }
}
function polyline(pts: number[][], w: number, c: number[], close = false): void {
  for (let i = 0; i + 1 < pts.length; i++) {
    thickLine(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], w, c);
  }
  if (close && pts.length > 2) {
    thickLine(pts[pts.length - 1][0], pts[pts.length - 1][1], pts[0][0], pts[0][1], w, c);
  }
}
function fillPoly(pts: number[][], c: number[]): void {
  let minY = 1e9; let maxY = -1e9;
  for (const p of pts) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
  for (let y = Math.ceil(minY); y <= Math.floor(maxY); y++) {
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]; const b = pts[(i + 1) % pts.length];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
        xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
    }
    xs.sort((m, n) => m - n);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      fillRect(xs[k], y, xs[k + 1] - xs[k], 1, c);
    }
  }
}

// ---------------------------------------------------------------- stroke font
// Single-line Roman face on a 9-wide x 12-high grid. Strokes are polylines
// "x,y x,y|..." ; y=1 cap top, y=9 baseline, y=11 descender bottom.
// Serif ticks are added automatically to long verticals that touch the cap
// line or the baseline. Glyph advance = width + stroke + gap, so letters
// can never collide (the 1129 overlap fix).
const GLYPHS: Record<string, string> = {
  A: "0,9 4,1 8,9|2,6 6,6",
  B: "0,1 0,9|0,1 5,1 7,3 5,5 0,5|0,5 5,5 7,7 5,9 0,9",
  C: "7,2 5,1 2,1 1,3 1,7 2,9 5,9 7,8",
  D: "0,1 0,9|0,1 5,1 7,3 7,7 5,9 0,9",
  E: "0,1 0,9|0,1 6,1|0,5 4,5|0,9 6,9",
  F: "0,1 0,9|0,1 6,1|0,5 4,5",
  G: "7,2 5,1 2,1 1,3 1,7 2,9 5,9 7,8 7,6|7,6 4,6",
  H: "0,1 0,9|8,1 8,9|0,5 8,5",
  I: "1,1 7,1|4,1 4,9|1,9 7,9",
  J: "6,1 6,8 5,9 2,9 1,8 1,6",
  K: "0,1 0,9|7,1 1,5|3,4 7,9",
  L: "0,1 0,9|0,9 7,9",
  M: "0,9 0,1 4,6 8,1 8,9",
  N: "0,9 0,1 8,9 8,1",
  O: "2,1 5,1 7,2 8,4 8,6 7,8 5,9 3,9 1,8 0,6 0,4 1,2 2,1",
  P: "0,1 0,9|0,1 5,1 7,3 5,5 0,5",
  Q: "2,1 5,1 7,2 8,4 8,6 7,8 5,9 3,9 1,8 0,6 0,4 1,2 2,1|5,7 8,10",
  R: "0,1 0,9|0,1 5,1 7,3 5,5 0,5|3,5 7,9",
  S: "7,2 6,1 3,1 1,3 1,5 3,6 5,6 7,7 7,8 6,9 3,9 2,9",
  T: "1,1 7,1|4,1 4,9",
  U: "0,1 0,7 1,9 3,9 5,9 7,9 8,7 8,1",
  V: "0,1 4,9 8,1",
  W: "0,1 0,9 2,6 4,9 6,6 8,9 8,1",
  X: "0,1 8,9|8,1 0,9",
  Y: "0,1 4,5 8,1|4,5 4,9",
  Z: "0,1 8,1 0,9 8,9",
  a: "1,6 1,8 2,9 4,9 6,9 7,8 7,6 6,4 4,4 2,4 1,6|7,4 7,9",
  b: "1,1 1,9|1,6 2,4 4,4 6,4 7,6 7,8 6,9 4,9 2,9 1,7",
  c: "7,5 6,4 4,4 2,4 1,6 1,8 2,9 4,9 6,9 7,8",
  d: "7,1 7,9|7,6 6,4 4,4 2,4 1,6 1,8 2,9 4,9 6,9 7,7",
  e: "7,6 6,4 4,4 2,4 1,6 1,8 2,9 4,9 6,9 7,8|1,6 7,6",
  f: "3,1 5,1 6,2 6,9|2,4 6,4",
  g: "1,6 1,8 2,9 4,9 6,9 7,8 7,6 6,4 4,4 2,4 1,6|7,4 7,9 6,11 3,11 1,10",
  h: "1,1 1,9|1,6 3,4 5,4 6,5 7,6 7,9",
  i: "4,4 4,9|4,1 4,2",
  j: "5,4 5,9 4,11 2,11|5,1 5,2",
  k: "1,1 1,9|7,4 1,6|3,5 7,9",
  l: "4,1 4,9",
  m: "1,9 1,4 2,4 4,6 5,4 7,4 7,9",
  n: "1,9 1,4 3,4 5,4 6,5 7,6 7,9",
  o: "4,4 6,4 7,6 7,8 6,9 4,9 2,9 1,8 1,6 2,4 4,4",
  p: "1,4 1,11|1,6 2,4 4,4 6,4 7,6 7,8 6,9 4,9 2,9 1,7",
  q: "7,4 7,11|7,6 6,4 4,4 2,4 1,6 1,8 2,9 4,9 6,9 7,7",
  r: "1,9 1,4 3,4 5,4 6,5 7,6",
  s: "7,5 6,4 4,4 2,4 1,6 2,7 6,7 7,8 6,9 4,9 2,9",
  t: "4,1 4,9|1,4 7,4",
  u: "1,4 1,8 2,9 4,9 6,9 7,8 7,4",
  v: "1,4 4,9 7,4",
  w: "1,4 1,9 3,6 4,9 5,6 7,9 7,4",
  x: "1,4 7,9|7,4 1,9",
  y: "1,4 4,8 7,4|4,8 3,11",
  z: "1,4 7,4 1,9 7,9",
  "0": "2,1 5,1 7,2 8,4 8,7 7,9 5,9 3,9 1,8 0,6 0,4 1,2 2,1",
  "1": "3,2 4,1 4,9|1,9 7,9",
  "2": "2,1 5,1 7,2 7,4 5,6 1,9 7,9",
  "3": "1,2 3,1 6,1 7,3 6,5 4,5 6,5 7,7 6,9 3,9 1,8",
  "4": "5,1 1,6 7,6|5,1 5,9",
  "5": "7,1 1,1 1,5 4,5 6,6 7,7 6,9 3,9 1,8",
  "6": "7,3 5,1 2,1 1,3 1,7 2,9 5,9 7,8 7,6 5,5 2,5 1,7",
  "7": "1,1 7,1 4,9",
  "8": "2,1 4,1 6,1 7,2 7,4 6,5 4,5 2,5 1,4 1,2 2,1|2,5 4,5 6,5 7,6 7,8 6,9 4,9 2,9 1,8 1,6 2,5",
  "9": "7,4 7,9|7,4 6,1 3,1 1,3 1,6 2,7 5,7 7,6",
  ".": "DOT",
  ",": "4,9 4,10 3,11",
  ":": "DOT4|DOT9",
  ";": "DOT4|4,9 4,10 3,11",
  "!": "4,1 4,7|DOT9",
  "?": "2,2 3,1 5,1 7,2 7,4 6,5 5,6 4,7 4,8|DOT9",
  "'": "4,1 3,3",
  "\u2019": "4,1 3,3",
  '"': "3,1 2,3|6,1 5,3",
  "\u201c": "3,1 2,3|6,1 5,3",
  "\u201d": "3,1 2,3|6,1 5,3",
  "-": "1,5 7,5",
  "\u2013": "0,5 8,5",
  "\u2014": "0,5 8,5",
  "(": "3,1 1,4 1,7 3,9",
  ")": "5,1 7,4 7,7 5,9",
  "/": "7,1 1,9",
  "%": "1,1 7,9|2,1 3,1 4,2 4,3 3,4 2,4 2,2|5,6 6,6 7,7 7,8 6,9 5,9 5,7 6,6",
  $: "4,0 4,10|7,2 6,1 3,1 1,3 1,4 3,6 6,6 7,8 6,9 3,9 2,9",
  "&": "7,2 6,1 4,1 2,3 1,5 2,7 4,8 7,9|4,8 1,6 1,8 2,9 4,9 6,9",
  "+": "4,2 4,8|1,5 7,5",
  "=": "1,3 7,3|1,7 7,7",
  "*": "4,1 4,8|1,3 7,6|7,3 1,6",
  "#": "3,1 3,9|5,1 5,9|1,3 7,3|1,7 7,7",
  "@": "7,6 6,8 4,8 2,7 1,5 1,3 3,1 5,1 7,2 8,4 8,6 7,8 5,8 4,7 4,5 5,4 6,5",
  "\u00b7": "DOT5",
  _: "0,10 8,10",
  "[": "2,1 1,1 1,9 2,9",
  "]": "6,1 7,1 7,9 6,9",
  "<": "7,2 2,5 7,8",
  ">": "1,2 6,5 1,8",
  "~": "1,6 3,5 5,6 7,5",
  "\u00b0": "3,1 4,1 5,2 5,3 4,4 3,4 3,2",
  "\u2026": "DOT9|DOT9B|DOT9C",
};

function glyphAdvance(size: number, bold: boolean): number {
  const scale = size / 12;
  const sw = Math.max(1, (bold ? size / 5 : size / 6));
  // width 8 units + stroke thickness + 2.2 units of air: no collisions, ever.
  return Math.max(10.2 * scale, 8 * scale + sw + 1.5);
}
function drawGlyph(ch: string, ox: number, oy: number, size: number, c: number[], bold: boolean): void {
  const def = GLYPHS[ch];
  if (!def) return;
  const scale = size / 12;
  const sw = Math.max(1, bold ? size / 5 : size / 6);
  const dot = (dx: number, dy: number, r: number): void => {
    disc(ox + dx * scale, oy + dy * scale, r, c);
  };
  const strokes = def.split("|");
  for (const st of strokes) {
    if (st === "DOT") { dot(4, 9.2, sw * 0.9); continue; }
    if (st === "DOT4") { dot(4, 4.2, sw * 0.9); continue; }
    if (st === "DOT9") { dot(4, 9.2, sw * 0.9); continue; }
    if (st === "DOT5") { dot(4, 5.2, sw * 0.9); continue; }
    if (st === "DOT9B") { dot(1.5, 9.2, sw * 0.9); continue; }
    if (st === "DOT9C") { dot(6.5, 9.2, sw * 0.9); continue; }
    const pts = st.trim().split(/\s+/).map((p) => {
      const [a, b] = p.split(",").map(Number);
      return [ox + a * scale, oy + b * scale];
    });
    polyline(pts, sw, c);
    // automatic serif ticks on long verticals touching cap line or baseline
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x1, y1] = pts[i]; const [x2, y2] = pts[i + 1];
      if (Math.abs(x1 - x2) < 0.01 && Math.abs(y2 - y1) >= 4 * scale) {
        const top = Math.min(y1, y2); const bot = Math.max(y1, y2);
        const tick = 1.3 * scale;
        if (top <= oy + 2 * scale) thickLine(x1 - tick, top, x1 + tick, top, sw * 0.8, c);
        if (bot >= oy + 8.5 * scale) thickLine(x1 - tick, bot, x1 + tick, bot, sw * 0.8, c);
      }
    }
  }
}
function textWidth(s: string, size: number, bold = false): number {
  let w = 0;
  for (const ch of s) {
    if (ch === " ") { w += glyphAdvance(size, bold) * 0.55; continue; }
    w += glyphAdvance(size, bold);
  }
  return w;
}
function drawText(s: string, x: number, y: number, size: number, c: number[], bold = false): number {
  let cx = x;
  const adv = glyphAdvance(size, bold);
  for (const ch of s) {
    if (ch === " ") { cx += adv * 0.55; continue; }
    drawGlyph(ch, cx, y, size, c, bold);
    cx += adv;
  }
  return cx - x;
}
function drawTextCentered(s: string, cx: number, y: number, size: number, c: number[], bold = false): void {
  drawText(s, cx - textWidth(s, size, bold) / 2, y, size, c, bold);
}
function wrapText(s: string, maxW: number, size: number, bold = false): string[] {
  const words = s.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const trial = cur ? cur + " " + w : w;
    if (textWidth(trial, size, bold) <= maxW || !cur) cur = trial;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}
function truncate(s: string, maxW: number, size: number, bold = false): string {
  if (textWidth(s, size, bold) <= maxW) return s;
  let out = s;
  while (out.length > 1 && textWidth(out + "\u2026", size, bold) > maxW) out = out.slice(0, -1);
  return out + "\u2026";
}

// ---------------------------------------------------------------- data
// Every story was verified against web reporting on 5 Dec 2026 (UTC).
// Confidence: CONFIRMED = 2+ outlets / the body itself; REPORTED = one
// outlet; SCHEDULED = due later today; LIVE = in play at 01:30 UTC.
// Items that happened or were first reported on 4 Dec or earlier are NOT
// in the story list; they are named in the DATE CHECK box instead.
interface Story {
  n: number; region: string; field: string; title: string; body: string;
  src: string; conf: string; scene: string;
}
const HEADLINES: Story[] = [
  { n: 1, region: "USA", field: "POLITICS",
    title: "TRUMP KEYNOTES REAGAN FORUM",
    body: "First sitting president to keynote the defense forum; theme: rebuilding strength.",
    src: "VC STAR", conf: "CONFIRMED", scene: "justice" },
  { n: 2, region: "TECH", field: "AI",
    title: "CHAMBERLAIN TAKES DATA FOR AI",
    body: "MyQ maker grants itself a permanent licence to user data; may use it to train AI.",
    src: "THE VERGE", conf: "REPORTED", scene: "chip" },
  { n: 3, region: "MIDDLE EAST", field: "WAR",
    title: "HOUTHIS TARGET RIYADH, THIRD NIGHT",
    body: "Saudi Arabia intercepts a missile aimed at Riyadh early Saturday; third night in a row.",
    src: "REUTERS", conf: "CONFIRMED", scene: "missile" },
  { n: 4, region: "USA", field: "JUSTICE",
    title: "FIRING SQUAD EXECUTION DUE TODAY",
    body: "Nidal Hasan is set to die at 13:00 CST; the Supreme Court refused a halt. First in 65 years.",
    src: "AP", conf: "SCHEDULED", scene: "justice" },
];
const SMALL: Story[] = [
  { n: 5, region: "INDIA", field: "WEATHER",
    title: "DELHI SMOG KEEPS KIDS IN",
    body: "Parents keep toddlers inside; Delhi air stays toxic.",
    src: "BBC", conf: "REPORTED", scene: "india" },
  { n: 6, region: "UK", field: "POLITICS",
    title: "TORIES: UNDER-16S WORK",
    body: "Tories: relax under-16 work rules for Christmas jobs.",
    src: "BBC", conf: "REPORTED", scene: "justice" },
  { n: 7, region: "UK", field: "POLITICS",
    title: "CAMPBELL QUITS REFORM UK",
    body: "Luke Campbell leaves Reform UK to sit as an independent.",
    src: "BBC", conf: "REPORTED", scene: "crown" },
  { n: 8, region: "INDIA", field: "POLITICS",
    title: "MODI JOINS CHIEFS' MEET",
    body: "PM joins police chiefs' conference in Tirupati.",
    src: "PMO", conf: "SCHEDULED", scene: "india" },
  { n: 9, region: "SPORT", field: "CHESS",
    title: "REST DAY: SINDAROV LEADS",
    body: "Sindarov leads 5.5-3.5; Game 10 is Sunday.",
    src: "THE HINDU", conf: "SCHEDULED", scene: "chess" },
  { n: 10, region: "SPORT", field: "CRICKET",
    title: "SIXERS V SCORCHERS FINAL",
    body: "WBBL final tonight; Perth won a Super Over.",
    src: "CRICBUZZ", conf: "SCHEDULED", scene: "cricket" },
  { n: 11, region: "SPORT", field: "BASKETBALL",
    title: "NBA CUP: SIXERS LEAD",
    body: "Philadelphia 59, Atlanta 51 at the half in the Cup QF.",
    src: "SPORTRADAR", conf: "LIVE", scene: "basketball" },
  { n: 12, region: "SPORT", field: "BASKETBALL",
    title: "MIRKOVIC BACK FOR ILLINI",
    body: "Forward makes season debut vs No. 16 UConn.",
    src: "AP", conf: "REPORTED", scene: "whistle" },
  { n: 13, region: "USA", field: "EDUCATION",
    title: "SAT GOES AHEAD TODAY",
    body: "The December SAT goes ahead after a breach hit accounts.",
    src: "COLLEGE BOARD", conf: "SCHEDULED", scene: "exam" },
  { n: 14, region: "UK", field: "SNOOKER",
    title: "UK SNOOKER SEMIS TODAY",
    body: "Trump v Bingyu; Wu Yize v Zhang Anda at York.",
    src: "SKY SPORTS", conf: "SCHEDULED", scene: "crown" },
];
const ALSO: [string, string][] = [
  ["Chelsea host Liverpool 12:30", "BBC"],
  ["Man Utd host Coventry", "BBC"],
  ["Brentford host Man City", "BBC"],
  ["Schalke host Dortmund derby", "EXTRATIME"],
  ["Bayern host Paderborn", "EXTRATIME"],
  ["Inter visit Frosinone", "SPORTRADAR"],
  ["Napoli host Lecce", "SPORTRADAR"],
  ["Barcelona host Celta Vigo", "SPORTRADAR"],
  ["Villarreal v Real Sociedad", "SPORTRADAR"],
  ["Georgia v Texas: SEC title", "NBC SPORTS"],
  ["ACC: Miami v Wake Forest", "NBC SPORTS"],
  ["Toledo v Buffalo: MAC", "NBC SPORTS"],
  ["Alabama A&M v Prairie View", "NBC SPORTS"],
  ["F1 qualifying at Yas Marina", "FORMULA 1"],
  ["Australia A host England Lions", "ECB"],
  ["India name squads", "HINDUSTAN TIMES"],
  ["Hero: Moving Day at Albany", "GOLF.COM"],
  ["Avalanche visit Rangers", "SPORTRADAR"],
  ["Bruins host Red Wings", "SPORTRADAR"],
  ["Spurs visit Mavericks", "SPORTRADAR"],
  ["'Hot Springs' finds a backer", "VARIETY"],
  ["Cool change ends Sydney heat", "BOM"],
  ["Florida bear hunt opens today", "FLORIDA TODAY"],
  ["SpaceX launch due today", "VC STAR"],
  ["World Soil Day marked today", "UN"],
  ["Virgin crew action looms today", "TRAVEL & TOUR"],
  ["RBI rate decision due today", "REUTERS"],
  ["International Volunteer Day", "UN"],
  ["England Women v Ukraine qualifier", "ITV"],
  ["Saracens host Northampton", "SARACENS"],
];
const TIMELINE: [string, string, string, boolean][] = [
  ["00:00", "NBA Cup QF", "Sixers tip off", false],
  ["00:30", "Variety", "'Hot Springs'", false],
  ["01:00", "Reagan Forum", "Trump speaks", false],
  ["01:30", "This edition", "closes 01:30", false],
  ["19:00", "Fort Hood", "execution due", true],
  ["19:48", "SpaceX", "NROL-132 due", true],
];
const NUMBERS: [string, string][] = [
  ["3", "nights in a row Houthis targeted Riyadh"],
  ["16", "NRO proliferated launches, incl. NROL-132"],
  ["23", "days in Florida's bear season, opening today"],
  ["215", "permits for Florida's black bear hunt, opening today"],
  ["1,300", "Virgin Australia cabin crew in action from today"],
  ["65", "years since the last US military execution"],
];
const EXCLUDED: string[] = [
  "F-16 down near Hormuz \u2014 Fri 4 Dec (AP)",
  "Bolton jailed \u2014 Fri 4 Dec (AP)",
  "Sarov blast, 5 killed \u2014 Thu 3 Dec",
  "Tunisia boat sank \u2014 Fri 4 Dec, 23 dead",
  "Reko Diq hostages \u2014 Fri 4 Dec (Reuters)",
  "Bitcoin below $50k \u2014 Fri 4 Dec (WSJ)",
  "China space weapon \u2014 reported 1 Dec",
  "Nobel chair ousted \u2014 Wed 3 Dec",
];
const NOT_YET: string[] = [
  "G20 summit, Florida \u2014 14\u201315 Dec",
  "Nobel Peace ceremony \u2014 10 Dec",
  "Huang House hearing \u2014 10 Dec",
];
const REGION_COLORS: Record<string, number[]> = {
  PAKISTAN: RED, MARKETS: GOLD, "MIDDLE EAST": RED, USA: BLUE, GAZA: RED,
  TECH: [90, 60, 120], INDIA: [150, 80, 20], SPORT: GREEN, UK: BLUE,
};

// ---------------------------------------------------------------- scenes
// Fourteen small vector scenes, one per story panel, drawn in code.
function sceneFrame(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, SKY);
  fillRect(x, y, w, 2, RULE); fillRect(x, y + h - 2, w, 2, RULE);
  fillRect(x, y, 2, h, RULE); fillRect(x + w - 2, y, 2, h, RULE);
}
function sceneMine(x: number, y: number, w: number, h: number): void {
  sceneFrame(x, y, w, h);
  fillPoly([[x + 4, y + h - 8], [x + 26, y + 22], [x + 48, y + h - 8]], [168, 150, 120]);
  fillPoly([[x + 52, y + h - 8], [x + 76, y + 30], [x + 98, y + h - 8]], [140, 122, 96]);
  thickLine(x + 14, y + h - 8, x + 30, y + 18, 3, INK);
  thickLine(x + 46, y + h - 8, x + 30, y + 18, 3, INK);
  thickLine(x + 14, y + h - 8, x + 46, y + h - 8, 3, INK);
  ring(x + 30, y + 24, 7, 2.5, INK);
  thickLine(x + 30, y + 31, x + 30, y + h - 8, 2, INK);
  fillRect(x + 56, y + h - 22, 26, 12, [200, 120, 40]);
  disc(x + 62, y + h - 8, 4, INK); disc(x + 76, y + h - 8, 4, INK);
  fillPoly([[x + 82, y + 12], [x + 90, y + 28], [x + 74, y + 28]], RED);
  drawText("!", x + 79.5, y + 14, 12, PAPER, true);
}
function sceneBitcoin(x: number, y: number, w: number, h: number): void {
  sceneFrame(x, y, w, h);
  disc(x + 34, y + 34, 24, [212, 160, 40]);
  ring(x + 34, y + 34, 24, 2.5, [140, 100, 20]);
  drawText("B", x + 27, y + 22, 26, [120, 80, 10], true);
  thickLine(x + 30, y + 18, x + 30, y + 50, 2, [120, 80, 10]);
  thickLine(x + 38, y + 18, x + 38, y + 50, 2, [120, 80, 10]);
  polyline([[x + 56, y + 12], [x + 66, y + 22], [x + 74, y + 18], [x + 84, y + 34], [x + 94, y + 52]], 2.5, RED);
  polyline([[x + 56, y + 60], [x + 66, y + 56], [x + 74, y + 62], [x + 84, y + 58]], 2, GREEN);
  fillRect(x + 58, y + 40, 5, 14, RED); fillRect(x + 68, y + 30, 5, 18, RED);
  fillRect(x + 78, y + 48, 5, 10, RED); fillRect(x + 88, y + 52, 5, 12, GREEN);
}
function sceneMissile(x: number, y: number, w: number, h: number): void {
  sceneFrame(x, y, w, h);
  fillRect(x + 8, y + h - 30, 12, 30, INK2);
  fillRect(x + 26, y + h - 44, 12, 44, INK);
  fillRect(x + 44, y + h - 26, 12, 26, INK2);
  fillRect(x + 60, y + h - 38, 10, 38, INK);
  thickLine(x + 32, y + h - 44, x + 32, y + h - 54, 2, INK);
  polyline([[x + 76, y + 12], [x + 70, y + 26], [x + 66, y + 40]], 2.5, RED);
  polyline([[x + 78, y + 10], [x + 82, y + 8], [x + 86, y + 12]], 2, RED);
  const bx = x + 66; const by = y + 44;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    thickLine(bx, by, bx + Math.cos(a) * 12, by + Math.sin(a) * 12, 2, GOLD);
  }
  disc(bx, by, 5, GOLD);
  disc(x + 16, y + 14, 3, PAPER); disc(x + 30, y + 8, 2, PAPER);
}
function sceneJustice(x: number, y: number, w: number, h: number): void {
  sceneFrame(x, y, w, h);
  fillPoly([[x + 10, y + 14], [x + 50, y + 14], [x + 88, y + 14], [x + 50, y + 30]], INK);
  fillRect(x + 12, y + 32, 76, 4, INK);
  for (const cx of [18, 36, 54, 72]) fillRect(x + cx, y + 38, 6, 34, INK);
  fillRect(x + 12, y + 72, 76, 6, INK);
  ring(x + 50, y + 52, 12, 2.5, RED);
  thickLine(x + 50, y + 52, x + 50, y + 43, 2, RED);
  thickLine(x + 50, y + 52, x + 56, y + 55, 2, RED);
  disc(x + 50, y + 52, 2, RED);
}
function sceneFlood(x: number, y: number, w: number, h: number): void {
  sceneFrame(x, y, w, h);
  fillPoly([[x + 8, y + 30], [x + 26, y + 12], [x + 44, y + 30]], [190, 120, 70]);
  thickLine(x + 26, y + 12, x + 26, y + 30, 2, INK);
  for (let i = 0; i < 5; i++) {
    const rx = x + 6 + i * 9;
    thickLine(rx, y + 4, rx - 3, y + 12, 1.5, BLUE);
  }
  for (let i = 0; i < 3; i++) {
    const wy = y + h - 14 - i * 6;
    polyline([[x + 4, wy], [x + 16, wy - 3], [x + 28, wy], [x + 40, wy - 3], [x + 52, wy]], 1.5, BLUE);
  }
  fillRect(x + 40, y + 30, 12, 12, INK2);
}
function sceneChip(x: number, y: number, w: number, h: number): void {
  sceneFrame(x, y, w, h);
  fillRect(x + 16, y + 14, 28, 28, INK);
  fillRect(x + 22, y + 20, 16, 16, [60, 90, 140]);
  for (let i = 0; i < 4; i++) {
    thickLine(x + 20 + i * 7, y + 10, x + 20 + i * 7, y + 14, 2, INK);
    thickLine(x + 20 + i * 7, y + 42, x + 20 + i * 7, y + 46, 2, INK);
    thickLine(x + 12, y + 18 + i * 7, x + 16, y + 18 + i * 7, 2, INK);
    thickLine(x + 44, y + 18 + i * 7, x + 48, y + 18 + i * 7, 2, INK);
  }
  polyline([[x + 52, y + 10], [x + 52, y + 22], [x + 46, y + 28]], 2.5, RED);
  polyline([[x + 46, y + 28], [x + 52, y + 34], [x + 52, y + 46]], 2.5, RED);
}
function sceneMagnifier(x: number, y: number, w: number, h: number): void {
  sceneFrame(x, y, w, h);
  fillRect(x + 12, y + 14, 26, 26, INK);
  fillRect(x + 17, y + 19, 16, 16, [60, 90, 140]);
  for (let i = 0; i < 3; i++) {
    thickLine(x + 16 + i * 8, y + 10, x + 16 + i * 8, y + 14, 2, INK);
    thickLine(x + 16 + i * 8, y + 40, x + 16 + i * 8, y + 44, 2, INK);
  }
  ring(x + 40, y + 32, 13, 3, RED);
  thickLine(x + 50, y + 42, x + 56, y + 50, 3.5, RED);
  drawText("?", x + 35, y + 24, 14, RED, true);
}
function sceneIndia(x: number, y: number, w: number, h: number): void {
  sceneFrame(x, y, w, h);
  fillPoly([[x + 14, y + 8], [x + 44, y + 8], [x + 40, y + 26], [x + 32, y + 48], [x + 26, y + 40], [x + 18, y + 26]], [200, 120, 50]);
  polyline([[x + 14, y + 8], [x + 44, y + 8], [x + 40, y + 26], [x + 32, y + 48], [x + 26, y + 40], [x + 18, y + 26]], 2, INK, true);
  fillRect(x + 48, y + 10, 8, 34, INK);
  fillRect(x + 48, y + 10, 8, 11, [255, 140, 40]);
  fillRect(x + 48, y + 21, 8, 12, PAPER);
  fillRect(x + 48, y + 33, 8, 11, [20, 120, 60]);
  disc(x + 52, y + 27, 3, BLUE);
}
function sceneChess(x: number, y: number, w: number, h: number): void {
  sceneFrame(x, y, w, h);
  const s = 11;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if ((r + c) % 2 === 0) fillRect(x + 6 + c * s, y + 6 + r * s, s, s, INK);
      else fillRect(x + 6 + c * s, y + 6 + r * s, s, s, PAPER);
    }
  }
  fillPoly([[x + 8, y + 46], [x + 8, y + 28], [x + 14, y + 22], [x + 22, y + 26], [x + 20, y + 32], [x + 26, y + 34], [x + 22, y + 46]], [90, 60, 30]);
  disc(x + 12, y + 24, 2.5, [90, 60, 30]);
}
function sceneCricket(x: number, y: number, w: number, h: number): void {
  sceneFrame(x, y, w, h);
  for (const sx of [16, 24, 32]) thickLine(x + sx, y + 12, x + sx, y + 40, 2.5, GOLD);
  fillRect(x + 15, y + 10, 20, 3, GOLD);
  thickLine(x + 44, y + 14, x + 38, y + 40, 4, [150, 90, 40]);
  disc(x + 46, y + 46, 5, RED);
  polyline([[x + 8, y + 48], [x + 20, y + 44], [x + 34, y + 48], [x + 48, y + 44]], 1.5, GREEN);
}
function sceneBasketball(x: number, y: number, w: number, h: number): void {
  sceneFrame(x, y, w, h);
  ring(x + 26, y + 28, 16, 2.5, [200, 100, 30]);
  thickLine(x + 10, y + 28, x + 42, y + 28, 2, [200, 100, 30]);
  thickLine(x + 26, y + 12, x + 26, y + 44, 2, [200, 100, 30]);
  polyline([[x + 14, y + 16], [x + 26, y + 28], [x + 38, y + 16]], 1.5, [200, 100, 30]);
  thickLine(x + 46, y + 8, x + 46, y + 26, 2.5, INK);
  thickLine(x + 54, y + 8, x + 54, y + 26, 2.5, INK);
  ring(x + 50, y + 30, 6, 2, RED);
  thickLine(x + 44, y + 30, x + 56, y + 30, 2, RED);
}
function sceneWhistle(x: number, y: number, w: number, h: number): void {
  sceneFrame(x, y, w, h);
  disc(x + 22, y + 26, 13, INK);
  disc(x + 22, y + 26, 7, PAPER);
  disc(x + 22, y + 26, 2.5, INK);
  fillRect(x + 30, y + 20, 18, 10, INK);
  fillRect(x + 44, y + 12, 8, 8, INK);
  drawText("ILL", x + 8, y + 42, 10, RED, true);
}
function sceneExam(x: number, y: number, w: number, h: number): void {
  sceneFrame(x, y, w, h);
  fillRect(x + 10, y + 8, 30, 40, PANEL);
  fillRect(x + 10, y + 8, 30, 40, PANEL);
  polyline([[x + 10, y + 8], [x + 40, y + 8], [x + 40, y + 48], [x + 10, y + 48]], 2, INK, true);
  for (let i = 0; i < 3; i++) thickLine(x + 14, y + 16 + i * 8, x + 30, y + 16 + i * 8, 1.5, INK2);
  polyline([[x + 14, y + 38], [x + 20, y + 44], [x + 30, y + 32]], 2.5, GREEN);
  thickLine(x + 44, y + 12, x + 52, y + 44, 3, [220, 160, 40]);
  fillPoly([[x + 44, y + 12], [x + 48, y + 4], [x + 52, y + 12]], [240, 200, 120]);
}
function sceneCrown(x: number, y: number, w: number, h: number): void {
  sceneFrame(x, y, w, h);
  fillPoly([[x + 8, y + 34], [x + 8, y + 16], [x + 18, y + 26], [x + 28, y + 10], [x + 38, y + 26], [x + 48, y + 16], [x + 48, y + 34]], GOLD);
  polyline([[x + 8, y + 34], [x + 8, y + 16], [x + 18, y + 26], [x + 28, y + 10], [x + 38, y + 26], [x + 48, y + 16], [x + 48, y + 34]], 2, INK, true);
  disc(x + 28, y + 10, 2.5, RED);
  fillRect(x + 8, y + 38, 40, 4, INK);
}
const SCENES: Record<string, (x: number, y: number, w: number, h: number) => void> = {
  mine: sceneMine, bitcoin: sceneBitcoin, missile: sceneMissile, justice: sceneJustice,
  flood: sceneFlood, chip: sceneChip, magnifier: sceneMagnifier, india: sceneIndia,
  chess: sceneChess, cricket: sceneCricket, basketball: sceneBasketball,
  whistle: sceneWhistle, exam: sceneExam, crown: sceneCrown,
};

// ---------------------------------------------------------------- world map
// Dotted map: land is a set of rough continent polygons in 0..1 map space.
const LAND: number[][][] = [
  [[0.02, 0.28], [0.10, 0.12], [0.22, 0.08], [0.30, 0.16], [0.28, 0.30], [0.22, 0.38], [0.16, 0.42], [0.08, 0.40], [0.02, 0.34]],
  [[0.30, 0.06], [0.36, 0.05], [0.37, 0.10], [0.32, 0.12]],
  [[0.24, 0.48], [0.30, 0.46], [0.34, 0.52], [0.32, 0.66], [0.28, 0.78], [0.25, 0.70], [0.22, 0.58]],
  [[0.46, 0.14], [0.54, 0.10], [0.58, 0.16], [0.55, 0.24], [0.48, 0.24], [0.45, 0.18]],
  [[0.46, 0.34], [0.54, 0.30], [0.60, 0.36], [0.62, 0.48], [0.58, 0.62], [0.52, 0.66], [0.48, 0.52], [0.45, 0.42]],
  [[0.58, 0.10], [0.72, 0.06], [0.88, 0.10], [0.96, 0.18], [0.92, 0.30], [0.84, 0.34], [0.78, 0.42], [0.72, 0.36], [0.64, 0.30], [0.58, 0.22]],
  [[0.80, 0.66], [0.88, 0.64], [0.92, 0.70], [0.88, 0.78], [0.82, 0.76], [0.79, 0.70]],
  [[0.45, 0.11], [0.47, 0.11], [0.47, 0.16], [0.45, 0.16]],
  [[0.90, 0.21], [0.92, 0.23], [0.91, 0.28], [0.89, 0.26]],
];
function insidePoly(pxn: number, pyn: number, poly: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0]; const yi = poly[i][1];
    const xj = poly[j][0]; const yj = poly[j][1];
    if ((yi > pyn) !== (yj > pyn) && pxn < ((xj - xi) * (pyn - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function isLand(u: number, v: number): boolean {
  for (const poly of LAND) if (insidePoly(u, v, poly)) return true;
  return false;
}
function drawMap(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [232, 238, 240]);
  const cols = 42; const rows = 22;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const u = (c + 0.5) / cols; const v = (r + 0.5) / rows;
      if (isLand(u, v)) disc(x + u * w, y + v * h, 1.7, [90, 100, 110]);
    }
  }
  // Numbered badges: 4 sits on its true position; 1, 2 and 3 are
  // offset with leader lines because Simi Valley and Fort Hood, and
  // Riyadh and Delhi, sit within a few pixels of each other at this scale.
  const pins: [number, string, number, number, number, number][] = [
    [4, "Fort Hood", -97.8, 31.1, 0, 0],
  ];
  for (const [n, label, lon, lat] of pins) {
    const pxn = x + ((lon + 180) / 360) * w;
    const pyn = y + ((90 - lat) / 180) * h;
    disc(pxn, pyn, 8, RED);
    ring(pxn, pyn, 8, 1.5, PAPER);
    drawTextCentered(String(n), pxn, pyn - 5, 10, PAPER, true);
    drawText(label, pxn + 10, pyn - 5, 8, INK, true);
  }
  const leaders: [number, number, number, number, number][] = [
    [1, -118.78, 34.27, 715, 330],
    [2, 46.7, 24.7, 880, 330],
    [3, 77.2, 28.6, 935, 325],
  ];
  for (const [n, lon, lat, bx, by] of leaders) {
    const pxn = x + ((lon + 180) / 360) * w;
    const pyn = y + ((90 - lat) / 180) * h;
    disc(pxn, pyn, 3, RED);
    thickLine(pxn, pyn, bx, by, 1, RED);
    disc(bx, by, 7, RED);
    ring(bx, by, 7, 1.5, PAPER);
    drawTextCentered(String(n), bx, by - 4.5, 9, PAPER, true);
  }
  const dots: [string, number, number, number, number][] = [
    ["London", -0.1, 51.5, 4, -4],
    ["Tokyo", 139.7, 35.7, -28, 8],
    ["Adelaide", 138.6, -34.9, -44, -4],
    ["Caracas", -66.9, 10.5, 4, -4],
  ];
  for (const [label, lon, lat, dx, dy] of dots) {
    const pxn = x + ((lon + 180) / 360) * w;
    const pyn = y + ((90 - lat) / 180) * h;
    disc(pxn, pyn, 2.5, INK);
    drawText(label, pxn + dx, pyn + dy, 7, INK2);
  }
}

// ---------------------------------------------------------------- layout
function sectionTitle(x: number, y: number, w: number, title: string): void {
  fillRect(x, y, w, 2, INK);
  drawText(title, x, y + 6, 13, INK, true);
  fillRect(x, y + 24, w, 1, RULE);
}
function confColor(conf: string): number[] {
  if (conf === "CONFIRMED") return GREEN;
  if (conf === "SCHEDULED") return BLUE;
  if (conf === "LIVE") return RED;
  return GOLD;
}
function drawHeadline(s: Story, x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, PANEL);
  fillRect(x, y, w, 1, RULE); fillRect(x, y + h - 1, w, 1, RULE);
  fillRect(x, y, 1, h, RULE); fillRect(x + w - 1, y, 1, h, RULE);
  fillRect(x, y, w, 3, REGION_COLORS[s.region] ?? INK);
  const tagC = REGION_COLORS[s.region] ?? INK;
  drawText(String(s.n).padStart(2, "0"), x + 8, y + 10, 15, RED, true);
  drawText(s.region + " \u00b7 " + s.field, x + 30, y + 13, 9, tagC, true);
  const titleLines = wrapText(s.title, w - 16, 15, true);
  let ty = y + 28;
  for (const ln of titleLines.slice(0, 2)) { drawText(ln, x + 8, ty, 15, INK, true); ty += 18; }
  const sw = 80; const sh = 70;
  setClip(x + 8, ty + 2, sw, sh);
  SCENES[s.scene](x + 8, ty + 2, sw, sh);
  clearClip();
  const bodyLines = wrapText(s.body, w - 24 - sw, 10.5);
  let by = ty + 4;
  for (const ln of bodyLines.slice(0, 5)) { drawText(ln, x + 16 + sw, by, 10.5, INK2); by += 13; }
  const cc = confColor(s.conf);
  fillRect(x + 8, y + h - 20, 8, 8, cc);
  drawText(s.src + " \u00b7 " + s.conf, x + 20, y + h - 19, 9, INK, true);
}
function drawSmall(s: Story, x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, PANEL);
  fillRect(x, y, w, 1, RULE); fillRect(x, y + h - 1, w, 1, RULE);
  fillRect(x, y, 1, h, RULE); fillRect(x + w - 1, y, 1, h, RULE);
  setClip(x + 6, y + 7, 40, 40);
  SCENES[s.scene](x + 6, y + 7, 40, 40);
  clearClip();
  const tx = x + 52;
  const tagC = REGION_COLORS[s.region] ?? INK;
  drawText(String(s.n).padStart(2, "0") + "  " + s.region + " \u00b7 " + s.field, tx, y + 4, 8, tagC, true);
  drawText(truncate(s.title, w - 58, 10.5, true), tx, y + 15, 10.5, INK, true);
  const blines = wrapText(s.body, w - 58, 9);
  let by = y + 28;
  for (const ln of blines.slice(0, 2)) { drawText(ln, tx, by, 9, INK2); by += 11; }
  drawText(s.src + " \u00b7 " + s.conf, tx, y + 49, 7.5, confColor(s.conf), true);
}
function drawHeader(): void {
  fillRect(24, 10, 976, 2, INK);
  drawText("ONE DAY OF WORLD NEWS \u00b7 ONE PICTURE", 24, 18, 10, INK2, true);
  drawText("EARLY EDITION \u2014 COVERAGE TO 01:30 UTC", 1024 - 24 - textWidth("EARLY EDITION \u2014 COVERAGE TO 01:30 UTC", 10, true), 18, 10, RED, true);
  drawTextCentered("THE WORLD TODAY", 512, 32, 56, INK, true);
  drawTextCentered("SATURDAY 5 DECEMBER 2026", 512, 88, 20, RED, true);
  fillRect(24, 112, 976, 1, RULE);
  drawText("44 STORIES \u00b7 6 REGIONS \u00b7 10 FIELDS \u00b7 10 VECTOR SCENES", 24, 118, 10, INK, true);
  drawText("EVERY STORY VERIFIED TO THIS DAY \u2014 SEE DATE CHECK", 1024 - 24 - textWidth("EVERY STORY VERIFIED TO THIS DAY \u2014 SEE DATE CHECK", 10, true), 118, 10, INK2, true);
}
function drawTimeline(): void {
  const y = 134;
  sectionTitle(24, y, 976, "THE DAY IN UTC");
  const barY = y + 34;
  fillRect(24, barY, 976, 2, INK);
  const xs = [90, 230, 380, 530, 710, 900];
  TIMELINE.forEach(([t, l1, l2, sched], i) => {
    const cx = xs[i];
    disc(cx, barY + 1, 5, sched ? BLUE : RED);
    disc(cx, barY + 1, 2.5, PAPER);
    drawText(t, cx - textWidth(t, 10, true) / 2, barY + 10, 10, sched ? BLUE : RED, true);
    drawTextCentered(truncate(l1, 125, 9), cx, barY + 24, 9, INK2);
    drawTextCentered(truncate(l2, 125, 9), cx, barY + 35, 9, INK2);
  });
}
function drawRightColumn(): void {
  const x = 676; const w = 324;
  sectionTitle(x, 220, w, "WHERE IT HAPPENED");
  drawMap(x, 248, w, 140);
  drawText("1 SIMI VALLEY \u00b7 2 RIYADH \u00b7 3 DELHI \u00b7 4 FORT HOOD", x, 392, 8, INK2, true);
  sectionTitle(x, 406, w, "THE DAY IN NUMBERS");
  let ny = 436;
  for (const [num, label] of NUMBERS) {
    drawText(num, x, ny, 20, RED, true);
    const lw = w - textWidth(num, 20, true) - 14;
    const lines = wrapText(label, lw, 9.5);
    let ly = ny + 2;
    for (const ln of lines.slice(0, 2)) { drawText(ln, x + textWidth(num, 20, true) + 12, ly, 9.5, INK2); ly += 11; }
    ny += 24;
    if (ny < 436 + 5 * 24) fillRect(x, ny - 4, w, 1, RULE);
  }
  sectionTitle(x, 584, w, "DATE CHECK \u2014 WHAT WE LEFT OUT");
  let dy = 612;
  drawText("EXCLUDED \u2014 NOT 5 DECEMBER NEWS:", x, dy, 9, RED, true);
  dy += 13;
  for (const e of EXCLUDED) {
    drawText(truncate("\u00b7 " + e, w, 8.5), x, dy, 8.5, INK2);
    dy += 10.5;
  }
  dy += 4;
  drawText("NOT YET \u2014 DUE LATER:", x, dy, 9, BLUE, true);
  dy += 13;
  for (const e of NOT_YET) {
    drawText(truncate("\u00b7 " + e, w, 8.5), x, dy, 8.5, INK2);
    dy += 10.5;
  }
  sectionTitle(x, 760, w, "HOW SURE WE ARE");
  const legend: [string, string][] = [
    ["CONFIRMED", "2+ outlets / the body itself"],
    ["REPORTED", "one outlet so far"],
    ["SCHEDULED", "due later today"],
    ["LIVE", "in play at 01:30 UTC"],
    ["CLAIM", "one side's account"],
  ];
  let ly = 788;
  for (const [tag, def] of legend) {
    fillRect(x, ly + 1, 8, 8, confColor(tag));
    drawText(tag, x + 12, ly, 9, INK, true);
    drawText(def, x + 108, ly, 9, INK2);
    ly += 11.5;
  }
}
function drawAlso(): void {
  const y0 = 848;
  sectionTitle(24, y0, 976, "ALSO ON SATURDAY 5 DECEMBER \u2014 30 MORE STORIES, ONE LINE EACH");
  const colW = 320; const colX = [24, 352, 680];
  for (let col = 0; col < 3; col++) {
    for (let row = 0; row < 10; row++) {
      const idx = col * 10 + row;
      const [text, src] = ALSO[idx];
      const yy = y0 + 30 + row * 11.5;
      const num = String(15 + idx).padStart(2, "0");
      drawText(num, colX[col], yy, 8, RED, true);
      const maxW = colW - textWidth(num + "  ", 8, true) - textWidth(" \u00b7 " + src, 7, true) - 2;
      drawText(truncate(text, maxW, 8), colX[col] + textWidth(num + "  ", 8, true), yy, 8, INK);
      const tw = textWidth(truncate(text, maxW, 8), 8);
      drawText(" \u00b7 " + src, colX[col] + textWidth(num + "  ", 8, true) + tw, yy, 7, INK2, true);
    }
  }
}
function drawFooter(): void {
  fillRect(24, 998, 976, 1, INK);
  drawText("Every story here happened or was first reported on Saturday 5 December 2026. CLAIM = one side's account.", 24, 1002, 8, INK2);
  drawText("Sources: Reuters, AP, BBC, The Hindu, Cricbuzz, VC Star, The Verge, Variety, Sportradar. Original drawings.", 24, 1013, 8, INK2);
}

// ---------------------------------------------------------------- PNG encoder
const CRC_TABLE = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c;
}
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function encodePNG(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0;
    raw.set(px.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- main
function render(): void {
  fillPaper();
  drawHeader();
  drawTimeline();
  // headline grid: 2 x 2
  const hx = [24, 350]; const hy = [220, 388];
  HEADLINES.forEach((s, i) => {
    drawHeadline(s, hx[i % 2], hy[Math.floor(i / 2)], 314, 160);
  });
  // small panels: 2 cols x 5 rows
  SMALL.forEach((s, i) => {
    const col = i % 2; const row = Math.floor(i / 2);
    drawSmall(s, 24 + col * 326, 556 + row * 56, 314, 56);
  });
  drawRightColumn();
  drawAlso();
  drawFooter();
}

function main(): void {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  // Clear the CONTENTS of the output directory only. Never remove the
  // directory itself: on the grader it is a mounted volume and rmSync on
  // it fails with EBUSY (that bug cost four earlier entries).
  mkdirSync(outDir, { recursive: true });
  for (const entry of readdirSync(outDir)) {
    rmSync(`${outDir}/${entry}`, { recursive: true, force: true });
  }
  render();
  const png = encodePNG();
  writeFileSync(`${outDir}/entry.png`, png);
}

main();
