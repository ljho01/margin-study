// Local-only replay. The input file contains no account data or executable code
// from the web runtime, just an array of {src, state?} final answer records.
import { renderToStaticMarkup } from "react-dom/server";
import ChatMarkdown from "../src/components/ChatMarkdown";
import { dilExtension, parseCard } from "../src/lib/dil/parse";
import { renderCard } from "../src/components/DilCard";
import type { Inputs } from "../src/lib/dil/expressions";
import type { MarkdownExtension } from "@tanstack/markdown";

const filename = Bun.argv[2];
if (!filename)
  throw Error("Usage: bun scripts/check-cards.tsx output/answers.json");
const data: { src: string; state?: Inputs }[] = await Bun.file(filename).json();
let failures = 0,
  blocks = 0;
const parse = dilExtension(false).parseBlock!;
for (const [i, { src, state }] of data.entries()) {
  const lines = src.split("\n");
  let expected = 0;
  try {
    for (let index = 0; index < lines.length; index++) {
      let consumed = 0;
      const block = parse({
        lines,
        index,
        consume: (n: number) => {
          consumed = n;
        },
      } as Parameters<NonNullable<MarkdownExtension["parseBlock"]>>[0]);
      if (!block) continue;
      const tree = parseCard(lines.slice(index, index + consumed).join("\n"));
      for (const input of state ? [{}, state] : [{}]) {
        renderToStaticMarkup(<>{renderCard(tree, input, () => {}, "test")}</>);
      }
      index += consumed - 1;
      expected++;
    }
    for (const streaming of [false, true]) {
      const html = renderToStaticMarkup(
        <ChatMarkdown streaming={streaming} visuals>
          {src}
        </ChatMarkdown>,
      );
      const actual = html.match(/data-study-card=/g)?.length ?? 0;
      if (actual !== expected || html.includes("시각화를 표시할 수 없습니다"))
        throw Error("incomplete");
    }
    blocks += expected;
    console.log(i + 1, expected, "OK");
  } catch {
    failures++;
    console.error(i + 1, "FAIL");
  }
}
console.log({ answers: data.length, blocks, failures });
if (failures) process.exitCode = 1;
