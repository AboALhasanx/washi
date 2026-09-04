import { z } from "zod";

/**
 * Schemas for Washi — validates structured Markdown frontmatter
 * and ChapterAST per specs/markdown-schema-spec.md (Source of Truth).
 *
 * Frontmatter required: subject, theme, title, language, sources[]
 * ChapterAST: finite vocabulary mapped to pdfcn components via KeepTogether etc.
 */

// ── Frontmatter ──────────────────────────────────────────────────────────────

export const sourceEntrySchema = z.object({
  document: z.string().min(1, "document filename required, e.g., Computer Networks.pdf"),
  pages: z
    .array(z.number().int().positive())
    .min(1, "at least one page number required")
    .max(20, "pages array too long — use a range instead"),
  chapter: z.string().optional(),
});

export type SourceEntry = z.infer<typeof sourceEntrySchema>;

export const frontmatterSchema = z.object({
  subject: z
    .string()
    .min(1)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "subject must be lowercase-hyphenated slug, e.g., computer-networks"),
  theme: z.literal("default").describe('MVP1 always "default" — multi-theme deferred'),
  title: z.string().min(1, "chapter title required"),
  language: z.enum(["ar", "en"], {
    errorMap: () => ({ message: "language must be ar or en" }),
  }),
  sources: z.array(sourceEntrySchema).min(1, "at least one source entry required"),
});

export type Frontmatter = z.infer<typeof frontmatterSchema>;

// ── ChapterAST — finite vocabulary → pdfcn composition ────────────────────
// See specs/pdfcn-components-catalog.md (corrected) and markdown-schema-spec.md

export const calloutVariantSchema = z.enum(["NOTE", "IMPORTANT", "WARNING", "EXAMPLE"]);

export const headingNodeSchema = z.object({
  type: z.literal("heading"),
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  text: z.string().min(1),
  // optional source traceability comment attached to section
  source: z.string().optional(),
});

export const paragraphNodeSchema = z.object({
  type: z.literal("paragraph"),
  text: z.string().min(1),
  source: z.string().optional(),
});

export const calloutNodeSchema = z.object({
  type: z.literal("callout"),
  variant: calloutVariantSchema,
  // markdown: > [!IMPORTANT] ... → Alert variant
  title: z.string().optional(),
  content: z.string().min(1),
  source: z.string().optional(),
});

export const definitionNodeSchema = z.object({
  type: z.literal("definition"),
  term: z.string().min(1),
  definition: z.string().min(1),
  variant: z.literal("NOTE").default("NOTE"),
  source: z.string().optional(),
});

export const formulaNodeSchema = z.object({
  type: z.literal("formula"),
  // LaTeX preserved exactly — inline $...$ or block $$...$$
  latex: z.string().min(1),
  displayMode: z.boolean().default(true).describe("true = $$ block, false = $ inline"),
  caption: z.string().optional().describe("Arabic explanation after LaTeX when language=ar"),
  source: z.string().optional(),
});

export const tableNodeSchema = z.object({
  type: z.literal("table"),
  // Standard Markdown | pipes → DataTable / Table
  headers: z.array(z.string()).min(1),
  rows: z.array(z.array(z.string())).min(1),
  caption: z.string().optional(),
  source: z.string().optional(),
});

export const figureNodeSchema = z.object({
  type: z.literal("figure"),
  // ![alt](src) + *caption* — binary extraction deferred for MVP1
  src: z.string().min(1),
  alt: z.string().min(1, "alt required"),
  caption: z.string().min(1, "caption required"),
  source: z.string().optional(),
});

export const codeBlockNodeSchema = z.object({
  type: z.literal("code"),
  language: z.string().optional(),
  code: z.string().min(1),
  source: z.string().optional(),
});

export const listNodeSchema = z.object({
  type: z.literal("list"),
  ordered: z.boolean().default(false),
  items: z.array(z.string().min(1)).min(1),
  source: z.string().optional(),
});

export const sourceCommentNodeSchema = z.object({
  type: z.literal("source"),
  // <!-- source: Textbook.pdf p.142 -->
  raw: z.string().min(1),
  document: z.string().optional(),
  pages: z.array(z.number().int().positive()).optional(),
});

export const astNodeSchema = z.discriminatedUnion("type", [
  headingNodeSchema,
  paragraphNodeSchema,
  calloutNodeSchema,
  definitionNodeSchema,
  formulaNodeSchema,
  tableNodeSchema,
  figureNodeSchema,
  codeBlockNodeSchema,
  listNodeSchema,
  sourceCommentNodeSchema,
]);

export type AstNode = z.infer<typeof astNodeSchema>;
export type HeadingNode = z.infer<typeof headingNodeSchema>;
export type CalloutNode = z.infer<typeof calloutNodeSchema>;
export type FormulaNode = z.infer<typeof formulaNodeSchema>;
export type TableNode = z.infer<typeof tableNodeSchema>;
export type FigureNode = z.infer<typeof figureNodeSchema>;

// Section — ordered 7-section structure (Review optional)
export const sectionNameSchema = z.enum([
  "overview", // 1. Overview / نظرة عامة
  "core-concepts", // 2. Core Concepts / المفاهيم الأساسية
  "definitions", // 3. Definitions / التعاريف
  "formulas", // 4. Formulas / المعادلات
  "worked-examples", // 5. Worked Examples / أمثلة محلولة
  "key-points", // 6. Important Callouts / نقاط مهمة
  "review", // 7. Review Questions / أسئلة مراجعة (optional)
  "custom", // fallback for additional ## sections (e.g., comparison tables)
]);

export const chapterSectionSchema = z.object({
  name: sectionNameSchema,
  heading: z.string().min(1).describe("Section heading text, e.g., نظرة عامة / Overview"),
  nodes: z.array(astNodeSchema).min(1),
  source: z.string().optional(),
});

export type ChapterSection = z.infer<typeof chapterSectionSchema>;

// Root AST
export const chapterASTSchema = z.object({
  frontmatter: frontmatterSchema,
  // Raw markdown preserved for regenerability (PDF is artifact)
  rawMarkdown: z.string().min(1),
  sections: z.array(chapterSectionSchema).min(1).describe("At least 1 section; ideally 6-7 per spec"),
  // Flat node list for mapper convenience (alternative view)
  nodes: z.array(astNodeSchema).optional(),
  // File path convention: content/<subject>/chapter-XX.md
  filePath: z.string().optional(),
});

export type ChapterAST = z.infer<typeof chapterASTSchema>;

// ── Validation helpers ─────────────────────────────────────────────────────

export function parseFrontmatter(data: unknown): Frontmatter {
  return frontmatterSchema.parse(data);
}

export function safeParseFrontmatter(data: unknown) {
  return frontmatterSchema.safeParse(data);
}

export function parseChapterAST(data: unknown): ChapterAST {
  return chapterASTSchema.parse(data);
}

export function safeParseChapterAST(data: unknown) {
  return chapterASTSchema.safeParse(data);
}

// Allowed pdfcn compositions — mapper must reject invented types
export const ALLOWED_NODE_TYPES = [
  "heading",
  "paragraph",
  "callout",
  "definition",
  "formula",
  "table",
  "figure",
  "code",
  "list",
  "source",
] as const;

export const MAP_MARKDOWN_TO_PDFCN: Record<AstNode["type"], string> = {
  heading: "Heading (L1→Section+PageBreak, L2/L3→Heading)",
  paragraph: "Text",
  callout: "KeepTogether(Alert variant)",
  definition: "KeepTogether(Card(Heading+Text))",
  formula: "KeepTogether(Card(PdfImage))",
  table: "DataTable / Table (ComparisonTable)",
  figure: "KeepTogether(PdfImage+Text caption)",
  code: "KeepTogether(Card(Text monospace))",
  list: "List",
  source: "Text (small, muted) / KeyValue",
};
