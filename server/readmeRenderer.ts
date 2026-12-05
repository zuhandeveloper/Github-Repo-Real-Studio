import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import { marked } from "marked";
import fs from "fs";
import path from "path";
import type { RepoFacts } from "./types.ts";

let fontsRegistered = false;
export function ensureFontsRegistered() {
  if (fontsRegistered) return;
  const fontCandidates: Array<[string, string]> = [
    ["/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf", "NotoSans"],
    ["/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf", "NotoSansBold"],
    ["/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "DejaVuSans"],
    ["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "DejaVuSansBold"],
    ["/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Regular.ttf", "JetBrainsMono"],
    ["/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Medium.ttf", "JetBrainsMonoMedium"],
    ["/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Bold.ttf", "JetBrainsMonoBold"],
    ["/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-ExtraBold.ttf", "JetBrainsMonoExtraBold"],
    ["/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf", "NotoColorEmoji"],
  ];
  for (const [filePath, alias] of fontCandidates) {
    if (fs.existsSync(filePath)) {
      try {
        GlobalFonts.registerFromPath(filePath, alias);
      } catch {
        // Ignore duplicate or unsupported registration
      }
    }
  }
  fontsRegistered = true;
}

const SANS_REG = "NotoSansBold, NotoSans, DejaVuSans, sans-serif";
const SANS_BODY = "DejaVuSans, NotoSans, Liberation Sans, sans-serif";
const SANS_BOLD = "NotoSansBold, DejaVuSansBold, sans-serif";
const MONO_REG = "JetBrainsMono, DejaVuSansMono, monospace";
const MONO_BOLD = "JetBrainsMonoBold, JetBrainsMono, monospace";

interface DrawCommand {
  height: number;
  draw: (ctx: any, y: number) => void;
}

function stripMarkdownInline(text: string): string {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/&mdash;/g, "—")
    .replace(/&rarr;/g, "→")
    .replace(/&amp;/g, "&")
    .trim();
}

interface InlineRun {
  text: string;
  kind: "text" | "bold" | "code" | "link";
}

function parseInlineRuns(raw: string): InlineRun[] {
  const cleaned = raw
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/<[^>]+>/g, "");
  const runs: InlineRun[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(cleaned)) !== null) {
    if (match.index > lastIndex) {
      runs.push({ text: cleaned.slice(lastIndex, match.index), kind: "text" });
    }
    const token = match[0];
    if (token.startsWith("**")) {
      runs.push({ text: token.slice(2, -2), kind: "bold" });
    } else if (token.startsWith("`")) {
      runs.push({ text: token.slice(1, -1), kind: "code" });
    } else if (token.startsWith("[")) {
      const m = /^\[([^\]]+)\]/.exec(token);
      runs.push({ text: m ? m[1] : token, kind: "link" });
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < cleaned.length) {
    runs.push({ text: cleaned.slice(lastIndex), kind: "text" });
  }
  return runs;
}

function wrapWords(
  ctx: any,
  text: string,
  maxWidth: number,
  font: string
): string[] {
  ctx.font = font;
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      if (line) lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

function renderRichRuns(
  ctx: any,
  runs: InlineRun[],
  startX: number,
  startY: number,
  maxWidth: number,
  fontSize: number,
  lineHeight: number,
  dryRun: boolean
): number {
  let x = startX;
  let y = startY;
  const rightLimit = startX + maxWidth;

  for (const run of runs) {
    const isCode = run.kind === "code";
    const font =
      run.kind === "bold"
        ? `700 ${fontSize}px ${SANS_BOLD}`
        : isCode
          ? `500 ${Math.round(fontSize * 0.88)}px ${MONO_REG}`
          : `400 ${fontSize}px ${SANS_BODY}`;

    ctx.font = font;
    const parts = run.text.split(/(\s+)/);
    for (const part of parts) {
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        const spaceW = ctx.measureText(" ").width;
        if (x > startX) x += spaceW;
        continue;
      }
      const padX = isCode ? 10 : 0;
      const w = ctx.measureText(part).width + padX * 2;
      if (x + w > rightLimit && x > startX) {
        x = startX;
        y += lineHeight;
      }
      if (!dryRun) {
        if (isCode) {
          ctx.fillStyle = "#21262D";
          ctx.beginPath();
          ctx.roundRect(x, y - fontSize + 2, w, fontSize + 10, 6);
          ctx.fill();
          ctx.fillStyle = "#E6EDF3";
          ctx.fillText(part, x + padX, y);
        } else if (run.kind === "link") {
          ctx.fillStyle = "#58A6FF";
          ctx.fillText(part, x, y);
        } else if (run.kind === "bold") {
          ctx.fillStyle = "#F0F6FC";
          ctx.fillText(part, x, y);
        } else {
          ctx.fillStyle = "#C9D1D9";
          ctx.fillText(part, x, y);
        }
      }
      x += w;
    }
  }
  return y - startY + lineHeight;
}

export async function renderReadmePng(
  markdown: string,
  facts: RepoFacts,
  outPath: string,
  width = 1332
): Promise<{ width: number; height: number }> {
  ensureFontsRegistered();

  const padX = 72;
  const contentW = width - padX * 2;
  const measureCanvas = createCanvas(width, 200);
  const mctx = measureCanvas.getContext("2d");

  const commands: DrawCommand[] = [];

  // 1. Top Project Banner Card (matching Edge0 dark README banner style)
  const bannerH = 420;
  commands.push({
    height: bannerH + 34,
    draw: (ctx, y) => {
      const grad = ctx.createLinearGradient(padX, y, padX + contentW, y + bannerH);
      grad.addColorStop(0, "#0B1522");
      grad.addColorStop(0.55, "#111C2D");
      grad.addColorStop(1, "#0B1920");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(padX, y, contentW, bannerH, 18);
      ctx.fill();
      ctx.strokeStyle = "#263445";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Subtle decorative grid lines inside banner
      ctx.strokeStyle = "rgba(56, 189, 248, 0.06)";
      ctx.lineWidth = 1;
      for (let gx = padX + 40; gx < padX + contentW; gx += 60) {
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx, y + bannerH);
        ctx.stroke();
      }
      for (let gy = y + 40; gy < y + bannerH; gy += 60) {
        ctx.beginPath();
        ctx.moveTo(padX, gy);
        ctx.lineTo(padX + contentW, gy);
        ctx.stroke();
      }

      // Centered repo title
      ctx.textAlign = "center";
      ctx.fillStyle = "#F8FAFC";
      ctx.font = `800 68px ${SANS_BOLD}`;
      ctx.fillText(facts.name.toLowerCase(), padX + contentW / 2, y + 125);

      ctx.fillStyle = "#5EEAD4";
      ctx.font = `600 28px ${SANS_BOLD}`;
      const cleanSubtitle =
        facts.name.toLowerCase() === "sendcms"
          ? "Contact-form backend for any website"
          : (facts.description.split(/[.—]/)[0] || facts.description).trim().slice(0, 58);
      ctx.fillText(cleanSubtitle, padX + contentW / 2, y + 180);

      // Feature strip inside banner
      const pills = [
        "7 KB Vanilla-TS SDK",
        "Origin Allowlist + Turnstile",
        "Next.js 16 + Prisma 7",
        "Resend / SMTP Outbox",
        `${facts.license || "MIT"} Open Source`,
      ];
      ctx.font = `600 18px ${MONO_BOLD}`;
      const pillGap = 14;
      const pillWidths = pills.map((p) => ctx.measureText(p).width + 32);
      const row1 = pills.slice(0, 3);
      const row2 = pills.slice(3);

      const drawPillRow = (items: string[], widths: number[], ry: number) => {
        const totalW = widths.reduce((a, b) => a + b, 0) + pillGap * (items.length - 1);
        let px = padX + (contentW - totalW) / 2;
        items.forEach((label, idx) => {
          const pw = widths[idx];
          ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
          ctx.beginPath();
          ctx.roundRect(px, ry, pw, 40, 8);
          ctx.fill();
          ctx.strokeStyle = "rgba(94, 234, 212, 0.35)";
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.fillStyle = "#CBD5E1";
          ctx.textAlign = "center";
          ctx.fillText(label, px + pw / 2, ry + 26);
          px += pw + pillGap;
        });
      };

      drawPillRow(row1, pillWidths.slice(0, 3), y + 235);
      drawPillRow(row2, pillWidths.slice(3), y + 292);

      // Bottom divider badges inside banner
      ctx.fillStyle = "#94A3B8";
      ctx.font = `500 18px ${MONO_REG}`;
      ctx.fillText(
        `${facts.fullName}  ·  ${facts.language || "TypeScript"}  ·  ${facts.stars} GitHub Stars`,
        padX + contentW / 2,
        y + 382
      );
      ctx.textAlign = "left";
    },
  });

  // 2. Parse Markdown tokens into deterministic canvas draw blocks
  const tokens = marked.lexer(markdown);

  for (const tok of tokens) {
    if (tok.type === "space") continue;

    if (tok.type === "heading") {
      const text = stripMarkdownInline(tok.text);
      const size = tok.depth === 1 ? 42 : tok.depth === 2 ? 32 : 25;
      const topPad = tok.depth === 1 ? 24 : 30;
      const lines = wrapWords(mctx, text, contentW, `700 ${size}px ${SANS_BOLD}`);
      const lineH = size + 14;
      const hasRule = tok.depth <= 2;
      const totalH = topPad + lines.length * lineH + (hasRule ? 22 : 12);

      commands.push({
        height: totalH,
        draw: (ctx, y) => {
          ctx.textAlign = "left";
          ctx.fillStyle = "#F0F6FC";
          ctx.font = `700 ${size}px ${SANS_BOLD}`;
          let cy = y + topPad + size;
          for (const line of lines) {
            ctx.fillText(line, padX, cy);
            cy += lineH;
          }
          if (hasRule) {
            ctx.strokeStyle = "#21262D";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(padX, y + totalH - 12);
            ctx.lineTo(padX + contentW, y + totalH - 12);
            ctx.stroke();
          }
        },
      });
    } else if (tok.type === "paragraph") {
      // Render badges row cleanly if paragraph contains shield badges
      const raw = tok.raw || tok.text || "";
      if (raw.includes("img.shields.io/badge")) {
        commands.push({
          height: 54,
          draw: (ctx, y) => {
            const badges = [
              { label: "version", val: "0.0.1", color: "#2563EB" },
              { label: "license", val: facts.license || "MIT", color: "#16A34A" },
              { label: "sdk", val: "7 KB", color: "#0D9488" },
            ];
            let bx = padX;
            ctx.font = `600 17px ${MONO_BOLD}`;
            for (const b of badges) {
              const w1 = ctx.measureText(b.label).width + 20;
              const w2 = ctx.measureText(b.val).width + 20;
              ctx.fillStyle = "#334155";
              ctx.beginPath();
              ctx.roundRect(bx, y + 6, w1, 32, [6, 0, 0, 6]);
              ctx.fill();
              ctx.fillStyle = b.color;
              ctx.beginPath();
              ctx.roundRect(bx + w1, y + 6, w2, 32, [0, 6, 6, 0]);
              ctx.fill();
              ctx.fillStyle = "#FFFFFF";
              ctx.fillText(b.label, bx + 10, y + 27);
              ctx.fillText(b.val, bx + w1 + 10, y + 27);
              bx += w1 + w2 + 14;
            }
          },
        });
        continue;
      }

      const runs = parseInlineRuns(tok.text);
      const h = renderRichRuns(mctx, runs, padX, 0, contentW, 24, 38, true);
      const totalH = h + 16;
      commands.push({
        height: totalH,
        draw: (ctx, y) => {
          renderRichRuns(ctx, runs, padX, y + 26, contentW, 24, 38, false);
        },
      });
    } else if (tok.type === "list") {
      const items = tok.items || [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const prefix = tok.ordered ? `${i + 1}.` : "•";
        const runs = parseInlineRuns(item.text || "");
        const h = renderRichRuns(mctx, runs, padX + 34, 0, contentW - 34, 23, 36, true);
        const totalH = h + 10;
        commands.push({
          height: totalH,
          draw: (ctx, y) => {
            ctx.fillStyle = "#7D8590";
            ctx.font = `700 23px ${SANS_BOLD}`;
            ctx.fillText(prefix, padX + 8, y + 24);
            renderRichRuns(ctx, runs, padX + 34, y + 24, contentW - 34, 23, 36, false);
          },
        });
      }
      commands.push({ height: 12, draw: () => {} });
    } else if (tok.type === "code") {
      const codeLines = (tok.text || "").split("\n");
      const lineH = 31;
      const boxPad = 24;
      const boxH = boxPad * 2 + codeLines.length * lineH;
      const totalH = boxH + 22;

      commands.push({
        height: totalH,
        draw: (ctx, y) => {
          ctx.fillStyle = "#161B22";
          ctx.beginPath();
          ctx.roundRect(padX, y + 4, contentW, boxH, 12);
          ctx.fill();
          ctx.strokeStyle = "#30363D";
          ctx.lineWidth = 1.5;
          ctx.stroke();

          // Subtle copy square in top right like GitHub
          ctx.strokeStyle = "#484F58";
          ctx.lineWidth = 1.5;
          ctx.strokeRect(padX + contentW - 38, y + 20, 18, 18);

          ctx.font = `400 20px ${MONO_REG}`;
          let cy = y + 4 + boxPad + 20;
          for (const line of codeLines) {
            const trimmed = line.trimStart();
            if (trimmed.startsWith("#")) {
              ctx.fillStyle = "#8B949E";
            } else if (trimmed.startsWith("<")) {
              ctx.fillStyle = "#7EE787";
            } else if (trimmed.includes("=")) {
              ctx.fillStyle = "#79C0FF";
            } else {
              ctx.fillStyle = "#E6EDF3";
            }
            ctx.fillText(line.slice(0, 92), padX + 26, cy);
            cy += lineH;
          }
        },
      });
    } else if (tok.type === "table") {
      const headerCells = (tok.header || []).map((c: any) => stripMarkdownInline(c.text || ""));
      const rows = (tok.rows || []).map((r: any[]) =>
        r.map((c: any) => stripMarkdownInline(c.text || ""))
      );
      const colCount = headerCells.length || 2;
      const colWidths =
        colCount === 2
          ? [Math.round(contentW * 0.3), Math.round(contentW * 0.7)]
          : Array.from({ length: colCount }, () => Math.floor(contentW / colCount));

      const rowHeights: number[] = [];
      const rowWrapped: string[][][] = [];
      const allRows = [headerCells, ...rows];

      for (let r = 0; r < allRows.length; r++) {
        const font = r === 0 ? `700 20px ${SANS_BOLD}` : `400 19px ${SANS_BODY}`;
        const wrappedRow = allRows[r].map((cell: string, ci: number) =>
          wrapWords(mctx, cell, colWidths[ci] - 32, font)
        );
        const maxLines = Math.max(...wrappedRow.map((w: string[]) => w.length));
        rowWrapped.push(wrappedRow);
        rowHeights.push(24 + maxLines * 28);
      }

      const tableH = rowHeights.reduce((a, b) => a + b, 0);
      const totalH = tableH + 26;

      commands.push({
        height: totalH,
        draw: (ctx, y) => {
          let ry = y + 4;
          for (let r = 0; r < allRows.length; r++) {
            const rh = rowHeights[r];
            ctx.fillStyle = r === 0 ? "#161B22" : r % 2 === 1 ? "#0D1117" : "#11161E";
            ctx.fillRect(padX, ry, contentW, rh);
            ctx.strokeStyle = "#30363D";
            ctx.lineWidth = 1.5;
            ctx.strokeRect(padX, ry, contentW, rh);

            let cx = padX;
            for (let ci = 0; ci < colCount; ci++) {
              if (ci > 0) {
                ctx.beginPath();
                ctx.moveTo(cx, ry);
                ctx.lineTo(cx, ry + rh);
                ctx.stroke();
              }
              const isCodeCol = r > 0 && ci === 0 && allRows[r][ci].includes("_");
              ctx.font =
                r === 0
                  ? `700 20px ${SANS_BOLD}`
                  : isCodeCol
                    ? `500 18px ${MONO_REG}`
                    : `400 19px ${SANS_BODY}`;
              ctx.fillStyle = r === 0 ? "#F0F6FC" : isCodeCol ? "#79C0FF" : "#C9D1D9";
              let ly = ry + 32;
              for (const line of rowWrapped[r][ci]) {
                ctx.fillText(line, cx + 16, ly);
                ly += 28;
              }
              cx += colWidths[ci];
            }
            ry += rh;
          }
        },
      });
    }
  }

  // Ensure minimum height of at least 4600px so linear scroll has plenty of content without running out
  const contentHeight = commands.reduce((sum, c) => sum + c.height, 0) + 140;
  const rawHeight = Math.max(contentHeight, 4400);
  const totalHeight = rawHeight % 2 === 0 ? rawHeight : rawHeight + 1;

  const canvas = createCanvas(width, totalHeight);
  const ctx = canvas.getContext("2d");

  // GitHub Dark Mode canvas fill
  ctx.fillStyle = "#090D13";
  ctx.fillRect(0, 0, width, totalHeight);

  let yCursor = 44;
  for (const cmd of commands) {
    cmd.draw(ctx, yCursor);
    yCursor += cmd.height;
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, canvas.toBuffer("image/png"));
  return { width, height: totalHeight };
}
