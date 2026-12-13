import type { MarkdownExtension } from "@tanstack/markdown";

type Chart =
  | { kind: "flow" }
  | { kind: "bars"; values: number[] }
  | { kind: "lookup" | "matrix"; rows: number[][] }
  | { kind: "attention"; scores: number[]; rows?: number[][] }
  | { kind: "logits"; vector: number[]; rows: number[][] };

export type Visual = Chart & {
  title: string;
  labels: string[];
  caption?: string;
};

const short = (x: unknown): x is string =>
  typeof x === "string" && !!x.trim() && x.length <= 120;

function numbers(x: unknown, length: number, limit = 1000000): x is number[] {
  return (
    Array.isArray(x) &&
    x.length === length &&
    x.every((n) => Number.isFinite(n) && Math.abs(n) <= limit)
  );
}

function matrix(x: unknown, count: number): x is number[][] {
  if (!Array.isArray(x) || x.length !== count || !Array.isArray(x[0]))
    return false;
  const width = x[0].length;
  return width > 0 && width <= 12 && x.every((row) => numbers(row, width));
}

export function parseVisual(raw: string): Visual | undefined {
  if (raw.length > 8192) return;
  try {
    const { kind, title, labels, caption, rows, values, scores, vector } =
      JSON.parse(raw);
    if (
      !short(title) ||
      (caption !== undefined && !short(caption)) ||
      !Array.isArray(labels) ||
      !labels.length ||
      labels.length > 12 ||
      !labels.every(short)
    )
      return;
    const base = { title, labels, caption };
    const n = labels.length;
    if (kind === "flow") return { ...base, kind };
    if (kind === "bars" && numbers(values, n) && values.every((v) => v >= 0))
      return { ...base, kind, values };
    if (
      kind === "attention" &&
      numbers(scores, n, 10) &&
      (rows === undefined || matrix(rows, n))
    )
      return { ...base, kind, scores, rows };
    if (!matrix(rows, n)) return;
    if (kind === "lookup" || kind === "matrix") return { ...base, kind, rows };
    if (kind === "logits" && numbers(vector, rows[0].length, 10))
      return { ...base, kind, vector, rows };
  } catch {
    return;
  }
}

export function softmax(scores: number[]) {
  const max = Math.max(...scores);
  const weights = scores.map((x) => Math.exp(x - max));
  const total = weights.reduce((a, b) => a + b, 0);
  return weights.map((x) => x / total);
}

export const project = (rows: number[][], vector: number[]) =>
  rows.map((row) => row.reduce((sum, x, i) => sum + x * vector[i], 0));

export const weightedSum = (rows: number[][], weights: number[]) =>
  rows[0].map((_, j) =>
    rows.reduce((sum, row, i) => sum + row[j] * weights[i], 0),
  );

export function visualExtension(streaming: boolean): MarkdownExtension {
  return {
    name: "visual",
    parseBlock(ctx) {
      const start = ctx.index;
      const marker = ctx.lines[start]?.trim();
      const widget = marker === ":::widget";
      if (!widget && marker !== ":::visual") return;
      let end = start + 1;
      // A missing terminator must not swallow the next paragraph or card.
      while (
        end < ctx.lines.length &&
        ctx.lines[end].trim() &&
        ![":::", ":::visual", ":::widget"].includes(ctx.lines[end].trim())
      )
        end++;
      const closed = ctx.lines[end]?.trim() === ":::";
      const pending = !closed && streaming && end >= ctx.lines.length - 1;
      const raw =
        closed || widget ? ctx.lines.slice(start + 1, end).join("\n") : "";
      ctx.consume(end - start + Number(closed));
      return {
        type: "component",
        name: "visual",
        attributes: {},
        tagName: widget ? "tm-live-card" : "tm-visual",
        properties: {
          "data-slot": (widget ? "w" : "v") + start,
          "data-live": pending ? "yes" : "no",
          "data-spec": !widget && pending ? "pending" : raw,
        },
        children: [],
      };
    },
  };
}
