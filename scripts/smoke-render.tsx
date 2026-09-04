/**
 * scripts/smoke-render.tsx
 * Standalone engine smoke test: markdown -> parse -> ChapterAST -> takumi-pdf.
 * Verifies the 0.14.1 API + Arabic fonts + pagination BEFORE touching the app.
 *
 * Run:  npx tsx scripts/smoke-render.tsx
 */

import fs from "node:fs";
import path from "node:path";
import React from "react";
import { render } from "takumi-pdf";
import { parseMarkdown } from "../lib/markdown-parser";
import { ChapterDoc, PageHeaderBand, PageFooterBand, baseCss } from "../lib/takumi-renderer";

async function loadFonts() {
  const dir = path.resolve("fonts");
  const families: Array<[string, string]> = [
    ["Noto Naskh Arabic", "NotoNaskhArabic.ttf"],
    ["Noto Sans Arabic", "NotoSansArabic.ttf"],
    ["Noto Sans", "NotoSans.ttf"],
    ["JetBrains Mono", "JetBrainsMono.ttf"],
  ];
  return families.map(([name, file]) => ({
    name,
    data: () => new Uint8Array(fs.readFileSync(path.join(dir, file))),
  }));
}

async function verify(pdfPath: string) {
  const pdfjs: any = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const data = new Uint8Array(fs.readFileSync(pdfPath));
  const doc = await pdfjs.getDocument({ data }).promise;
  console.log("pages:", doc.numPages);
  const page1 = await doc.getPage(1);
  const tc = await page1.getTextContent();
  const text = tc.items.map((i: any) => i.str).join(" ");
  const arabicOk = /[\u0600-\u06FF]/.test(text);
  console.log("page1 has arabic glyphs:", arabicOk);
  console.log("page1 sample:", text.slice(0, 140).replace(/\s+/g, " "));
  await doc.destroy();
}

async function main() {
  const md = fs.readFileSync(path.resolve("samples/software-engineering/chapter-09.md"), "utf8");
  const { ast } = parseMarkdown(md);
  console.log("parsed:", ast.sections.length, "sections,", ast.frontmatter.title);

  const fonts = await loadFonts();
  const element = React.createElement(ChapterDoc, { ast });
  const header = React.createElement(PageHeaderBand, { ast });
  const footer = React.createElement(PageFooterBand, { ast });

  const t0 = Date.now();
  const pdf = await render(element, {
    size: "a4",
    margin: { top: "auto", bottom: "auto", left: 60, right: 60 },
    header,
    footer,
    fonts,
    fontFamilies: ["Noto Naskh Arabic", "Noto Sans Arabic", "Noto Sans", "JetBrains Mono"],
    css: baseCss,
    lang: "ar",
    outline: true,
    metadata: {
      title: ast.frontmatter.title,
      authors: ["washi"],
      creator: "washi (takumi-pdf)",
      creationDate: "2026-09-04",
    },
  });
  console.log("render:", Date.now() - t0, "ms,", (pdf.length / 1024).toFixed(1), "KB");

  fs.mkdirSync("output", { recursive: true });
  const out = path.resolve("output/washi-chapter9.pdf");
  fs.writeFileSync(out, Buffer.from(pdf));
  console.log("written:", out);

  await verify(out);
}

main().catch((e) => {
  console.error("SMOKE FAILED:", e?.message ?? e);
  console.error(e?.stack?.split("\n").slice(0, 6).join("\n"));
  process.exit(1);
});
