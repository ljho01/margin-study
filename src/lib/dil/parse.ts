import { tokenizer, type Expression } from "acorn";
import type { MarkdownExtension } from "@tanstack/markdown";
import { expression, assert } from "./expressions";

export type Node =
  | {
      type: "element";
      name: string;
      props: Map<string, string | true | Expression>;
      children: Node[];
    }
  | {
      type: "each";
      expr: Expression;
      item: string;
      index?: string;
      children: Node[];
    }
  | { type: "if"; expr: Expression; children: Node[]; other: Node[] }
  | { type: "bind"; name: string; setter?: string; expr: Expression }
  | { type: "expr"; expr: Expression }
  | { type: "literal"; value: string };
const ident = "[A-Za-z_$][\\w$]*";
const decl = new RegExp(
  "^@body\\s+const\\s+(" + ident + ")\\s*=\\s*([\\s\\S]+)$",
);
const state = new RegExp(
  "^@body\\s+const\\s*\\[\\s*(" +
    ident +
    ")\\s*,\\s*(" +
    ident +
    ")\\s*\\]\\s*=\\s*DIL\\.useState\\(([\\s\\S]*)\\)\\s*;?$",
);
const each = new RegExp(
  "^#each\\s+([\\s\\S]+)\\s+as\\s+(" +
    ident +
    ")(?:\\s*,\\s*(" +
    ident +
    "))?$",
);

// Use token boundaries so nested object literals and template substitutions
// do not terminate a binding. Only the expression interpreter reads the AST.
export function parseCard(source: string, partial = false) {
  assert(source.length <= 48000, "card too large");
  let i = 0,
    count = 0;
  function take(re: RegExp) {
    const s = re.exec(source.slice(i))?.[0];
    if (!s) throw Error("syntax near " + source.slice(i, i + 32));
    i += s.length;
    return s;
  }
  function skip() {
    i += /^\s*/.exec(source.slice(i))![0].length;
  }
  function braced() {
    const start = ++i;
    const prefix =
      /^(?:#each\b|#if\b|@body\b)/.exec(source.slice(i))?.[0] ?? "";
    i += prefix.length;
    let depth = 0;
    for (const t of tokenizer(source.slice(i), { ecmaVersion: 2022 })) {
      const label = t.type.label;
      if (label === "{" || label === "${") depth++;
      if (label === "}" && depth-- === 0) {
        i += t.end;
        return source.slice(start, i - 1).trim();
      }
    }
    throw Error("missing brace");
  }
  function children(depth: number, end = ""): Node[] {
    assert(depth < 40, "too deep");
    const out: Node[] = [];
    while (i < source.length) {
      if (end && source.startsWith(end, i)) {
        i += end.length;
        return out;
      }
      if (end === "{/if}" && source.startsWith("{:else}", i)) return out;
      assert(++count <= 3000, "too many nodes");
      try {
        if (source[i] === "<" && /^<[A-Za-z/]/.test(source.slice(i))) {
          i++;
          const name = take(/^[\w-]+/);
          const props = new Map<string, string | true | Expression>();
          skip();
          while (
            i < source.length &&
            !source.startsWith("/>", i) &&
            source[i] !== ">"
          ) {
            const key = take(/^[\w-]+/);
            skip();
            if (source[i] !== "=") props.set(key, true);
            else {
              i++;
              skip();
              if (source[i] === "{") props.set(key, expression(braced()));
              else props.set(key, take(/^(?:"[^"]*"|'[^']*')/).slice(1, -1));
            }
            skip();
          }
          const empty = take(/^(?:\/>|>)/) === "/>";
          out.push({
            type: "element",
            name,
            props,
            children: empty ? [] : children(depth + 1, "</" + name + ">"),
          });
        } else if (source[i] === "{") {
          const body = braced(),
            init = state.exec(body),
            variable = decl.exec(body),
            loop = each.exec(body);
          if (init)
            out.push({
              type: "bind",
              name: init[1],
              setter: init[2],
              expr: expression(init[3]),
            });
          else if (variable)
            out.push({
              type: "bind",
              name: variable[1],
              expr: expression(variable[2].replace(/;$/, "")),
            });
          else if (loop)
            out.push({
              type: "each",
              expr: expression(loop[1]),
              item: loop[2],
              index: loop[3],
              children: children(depth + 1, "{/each}"),
            });
          else if (body.startsWith("#if ")) {
            const expr = expression(body.slice(4)),
              yes = children(depth + 1, "{/if}");
            const alt = source.startsWith("{:else}", i);
            if (alt) i += 7;
            out.push({
              type: "if",
              expr,
              children: yes,
              other: alt ? children(depth + 1, "{/if}") : [],
            });
          } else out.push({ type: "expr", expr: expression(body) });
        } else {
          const start = i;
          do {
            const m =
              /^(?:\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$|\$[^$\n]+\$)/.exec(
                source.slice(i),
              );
            i += m?.[0].length ?? 1;
          } while (
            i < source.length &&
            source[i] !== "{" &&
            !(source[i] === "<" && /[A-Za-z/]/.test(source[i + 1] ?? ""))
          );
          const value = source.slice(start, i);
          if (value.trim()) out.push({ type: "literal", value });
        }
      } catch (err) {
        if (!partial) throw err;
        i = source.length;
        return out;
      }
    }
    if (end && !partial) throw Error("missing " + end);
    return out;
  }
  return children(0);
}

export function dilExtension(streaming: boolean): MarkdownExtension {
  return {
    name: "study-dil",
    parseBlock(ctx) {
      const start = ctx.index,
        first = ctx.lines[start]?.trimStart() ?? "";
      if (!/^(?:\{@body\b|<(?:card|grid|svg)\b)/.test(first)) return;
      let cursor = start,
        root = "",
        closed = false,
        depth = 0;
      for (; cursor < ctx.lines.length; cursor++) {
        const line = ctx.lines[cursor].trim();
        if (!root) {
          if (!line || line.startsWith("{@body")) continue;
          root = /^<(card|grid|svg)\b/.exec(line)?.[1] ?? "";
          if (!root) break;
        }
        for (const match of line.matchAll(/<(\/?)(card|grid|svg)(?=[\s>])/g)) {
          if (match[2] === root) depth += match[1] ? -1 : 1;
        }
        if (depth === 0 && line.endsWith("</" + root + ">")) {
          closed = true;
          cursor++;
          break;
        }
        if (!ctx.lines[cursor].startsWith(" ") && /^#{1,6} /.test(line)) break;
      }
      const length = Math.max(1, cursor - start);
      const raw = ctx.lines.slice(start, start + length).join("\n");
      ctx.consume(length);
      return {
        type: "component",
        name: "dil",
        attributes: {},
        tagName: "tm-dil",
        properties: {
          "data-source": raw,
          "data-slot": "d" + start,
          "data-partial": streaming && !closed ? "yes" : "no",
        },
        children: [],
      };
    },
  };
}
