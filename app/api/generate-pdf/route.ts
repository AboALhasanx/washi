/**
 * app/api/generate-pdf/route.ts
 * POST { markdown: string } -> parseMarkdown -> ChapterAST -> takumi-pdf -> PDF bytes
 *
 * Engine: takumi-pdf 0.14.x (Node entry is externalized via
 * experimental.serverComponentsExternalPackages, so the WASM/native binding is
 * resolved by Node at runtime, not bundled by webpack).
 *
 * Composition lives in lib/takumi-renderer.tsx (inline styles — takumi does
 * not run Tailwind). Fonts are local variable TTFs under fonts/ so builds are
 * offline-reproducible. On render failure the route degrades to returning the
 * validated AST so the UI can still preview structure.
 */

import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { parseMarkdown } from "@/lib/markdown-parser";
import { ChapterDoc, PageFooterBand, baseCss } from "@/lib/takumi-renderer";
import { buildFormulaArt } from "@/lib/formula-svg";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FONT_FAMILIES: Array<[string, string]> = [
  ["Noto Naskh Arabic", "NotoNaskhArabic.ttf"],
  ["Noto Sans Arabic", "NotoSansArabic.ttf"],
  ["Noto Sans", "NotoSans.ttf"],
  ["JetBrains Mono", "JetBrainsMono.ttf"],
];

let fontCache: Array<{ name: string; data: () => Uint8Array }> | null = null;

function loadFonts() {
  if (!fontCache) {
    const dir = path.join(process.cwd(), "fonts");
    fontCache = FONT_FAMILIES.map(([name, file]) => ({
      name,
      data: () => new Uint8Array(fs.readFileSync(path.join(dir, file))),
    }));
  }
  return fontCache;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body.markdown !== "string" || !body.markdown.trim()) {
      return NextResponse.json(
        { error: "Missing or empty 'markdown' field — expected { markdown: string }" },
        { status: 400 }
      );
    }

    let parsed;
    try {
      parsed = parseMarkdown(body.markdown);
    } catch (e: any) {
      const issues = e?.issues ?? e?.errors ?? undefined;
      return NextResponse.json(
        { error: "Markdown validation failed", message: e?.message ?? String(e), issues },
        { status: 400 }
      );
    }

    const { ast } = parsed;

    try {
      const takumi: any = await import("takumi-pdf");
      const renderFn = takumi.render ?? takumi.default?.render;
      const measureFn = takumi.measure ?? takumi.default?.measure;
      if (typeof renderFn !== "function") {
        throw new Error("takumi-pdf has no render() export");
      }

      // Page geometry (A4 = 595×1123 px @96dpi). No header band: the cover
      // already carries the title, and a running head above a full-bleed
      // cover looks wrong. The footer band is MEASURED first (testing-repo
      // pattern) so its margin fits exactly and the cover can fill page 1.
      const PAGE_H = 1123;
      const TOP = 56;
      const SIDE = 56;
      const footer = React.createElement(PageFooterBand, { ast });
      let bottom = 48;
      let coverHeight = 946;
      if (typeof measureFn === "function") {
        const m = await measureFn(footer, {
          size: "a4",
          fonts: loadFonts(),
          fontFamilies: FONT_FAMILIES.map(([name]) => name),
          css: baseCss,
        });
        bottom = Math.max(48, Math.ceil(m.height) + 20);
        // cover fills page 1's content area exactly (3px guard vs rounding)
        coverHeight = PAGE_H - TOP - bottom - 3;
      }

      // Typeset every display formula to MathJax SVG (vector in the PDF);
      // failures are simply absent and the renderer falls back to LaTeX-lite.
      const formulaArt = await buildFormulaArt(ast);

      const element = React.createElement(ChapterDoc, { ast, coverHeight, formulaArt: formulaArt.map });

      const t0 = Date.now();
      const pdfBytes: Uint8Array = await renderFn(element, {
        size: "a4",
        margin: { top: TOP, bottom, left: SIDE, right: SIDE },
        footer,
        // paints the full page (margins included) — otherwise margins stay
        // white while the content area is cream
        backgroundColor: "#FFFCF8",
        images: formulaArt.images,
        fonts: loadFonts(),
        fontFamilies: FONT_FAMILIES.map(([name]) => name),
        css: baseCss,
        lang: ast.frontmatter.language,
        outline: true,
        metadata: {
          title: ast.frontmatter.title,
          creator: "washi",
          creationDate: new Date().toISOString().slice(0, 10),
        },
      });
      console.log(
        `[generate-pdf] rendered ${ast.frontmatter.title} in ${Date.now() - t0}ms, ${(pdfBytes.length / 1024).toFixed(1)} KB`
      );

      const buf = Buffer.from(pdfBytes);
      const fileName = ast.frontmatter.title.replace(/[^\p{L}\p{N}\s_-]/gu, "").trim() || "washi";
      return new NextResponse(buf as any, {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="${encodeURIComponent(fileName)}.pdf"`,
          "Content-Length": String(buf.length),
          "X-Render-Engine": "takumi-pdf",
        },
      });
    } catch (renderErr: any) {
      console.error("[generate-pdf] takumi render failed:", renderErr?.message ?? renderErr);
      return NextResponse.json(
        {
          ast,
          frontmatter: ast.frontmatter,
          note: "AST ready — takumi render failed",
          error: renderErr?.message ?? String(renderErr),
        },
        { status: 200 }
      );
    }
  } catch (err: any) {
    console.error("[generate-pdf] unexpected error", err);
    return NextResponse.json(
      { error: "Internal error", message: err?.message ?? String(err) },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json({
    status: "ok",
    route: "/api/generate-pdf",
    method: "POST",
    expects: "{ markdown: string }",
    returns: "PDF buffer (takumi-pdf) or { ast } on failure",
  });
}
