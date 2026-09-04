/**
 * app/api/generate-pdf/route.ts
 * POST { markdown: string } -> parseMarkdown -> (takumi if available else AST note)
 *
 * Spec: lib/markdown-parser.ts deterministic mapping, lib/pdf-renderer.tsx composition,
 * pagination via KeepTogether. If takumi installed render to PDF buffer, else return AST.
 */

import { NextRequest, NextResponse } from "next/server";
import { parseMarkdown } from "@/lib/markdown-parser";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body.markdown !== "string" || !body.markdown.trim()) {
      return NextResponse.json(
        { error: "Missing or empty 'markdown' field — expected { markdown: string }" },
        { status: 400 }
      );
    }

    const markdown: string = body.markdown;

    let parsed;
    try {
      parsed = parseMarkdown(markdown);
    } catch (e: any) {
      const message = e?.message ?? String(e);
      // Zod validation errors have issues
      const issues = e?.issues ?? e?.errors ?? undefined;
      return NextResponse.json(
        {
          error: "Markdown validation failed",
          message,
          issues,
        },
        { status: 400 }
      );
    }

    const { ast } = parsed;

    // Try to render via takumi if available
    try {
      // Dynamic import — takumi-pdf is optional; package.json lists "takumi-pdf": "^0.11.2"
      // Takumi API (per docs https://takumi.kane.tw/docs/pdf/pagination) renders React/JSX to PDF buffer.
      // We attempt import; if not installed or API mismatched, fall back gracefully.
      // Resolve to a string so TypeScript's static module resolution does not
      // require the optional subpath export to exist as a type declaration.
      // `takumi-pdf/node` is the Node bundle that reads the WASM via fs at
      // runtime (no webpack `?module` import).
      const takumi: any = await (Function('p', 'return import(p)') as any)("takumi-pdf/node").catch(
        async () => await (Function('p', 'return import(p)') as any)("takumi-pdf").catch(() => null)
      );

      if (takumi) {
        // Attempt to locate render function — support multiple possible exports
        const renderFn =
          takumi.renderToPdf ??
          takumi.render ??
          takumi.default?.renderToPdf ??
          takumi.default?.render ??
          takumi.default ??
          null;

        if (typeof renderFn === "function") {
          // Dynamically import ChapterPdf to avoid circular
          const { ChapterPdf } = await import("@/lib/pdf-renderer");
          const React = await import("react");

          // Create element — takumi expects JSX/React node
          const element = React.createElement(ChapterPdf, { ast });

          const pdfBuffer: Buffer | Uint8Array = await renderFn(element, {
            // Pass through options if supported
            format: "A4",
            margin: "20mm",
          });

          // Ensure Buffer
          const buf = Buffer.isBuffer(pdfBuffer) ? pdfBuffer : Buffer.from(pdfBuffer as Uint8Array);

          // Return PDF binary
          return new NextResponse(buf as any, {
            status: 200,
            headers: {
              "Content-Type": "application/pdf",
              "Content-Disposition": `inline; filename="${ast.frontmatter.title.replace(/[^a-z0-9\u0600-\u06FF_-]/gi, "_")}.pdf"`,
              "Content-Length": String(buf.length),
              "X-AST-Note": "rendered via takumi",
            },
          });
        }

        // takumi installed but no render function — return AST with note
        return NextResponse.json(
          {
            ast,
            note: "takumi installed but renderToPdf API not found — AST ready (check takumi version / docs)",
            frontmatter: ast.frontmatter,
          },
          { status: 200 }
        );
      }
    } catch (takumiErr: any) {
      // Takumi render failed — fall through to AST fallback, but include error for debugging
      console.warn("[generate-pdf] takumi render failed, falling back to AST:", takumiErr?.message ?? takumiErr);
    }

    // Fallback: takumi not installed — return AST ready
    return NextResponse.json(
      {
        ast,
        note: "takumi not installed - AST ready",
        frontmatter: ast.frontmatter,
      },
      { status: 200 }
    );
  } catch (err: any) {
    console.error("[generate-pdf] unexpected error", err);
    return NextResponse.json(
      {
        error: "Internal error",
        message: err?.message ?? String(err),
      },
      { status: 500 }
    );
  }
}

// Optional GET for health check
export async function GET() {
  return NextResponse.json({
    status: "ok",
    route: "/api/generate-pdf",
    method: "POST",
    expects: "{ markdown: string }",
    returns: "{ ast } or PDF buffer if takumi available",
  });
}
