import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import ChatMarkdown from "@/components/ChatMarkdown";
import { parseVisual, project, softmax, weightedSum } from "./visual";

const render = (text: string, streaming = false, visuals = true) =>
  renderToStaticMarkup(
    <ChatMarkdown streaming={streaming} visuals={visuals}>
      {text}
    </ChatMarkdown>,
  );
const block = (data: object) =>
  ":::visual\n" +
  JSON.stringify({ title: "예시", labels: ["가", "나"], ...data }) +
  "\n:::";
const lookup = block({
  kind: "lookup",
  rows: [
    [1, 2],
    [3, 4],
  ],
});

test("lookup and attention coexist with prose and math", () => {
  const source =
    "앞 $x$\n\n" +
    lookup +
    "\n\n" +
    block({ kind: "attention", scores: [1, 0] }) +
    "\n\n뒤";
  for (const live of [true, false]) {
    const html = render(source, live);
    expect(html).toContain("원핫 벡터");
    expect(html).toContain("73.1%");
    expect(html).toContain("katex");
    expect(html).toContain("뒤");
    expect(html).not.toContain(":::visual");
  }
});
test("partial, invalid, user and quoted blocks", () => {
  expect(render(lookup.slice(0, -3), true)).toContain("준비 중");
  expect(render(lookup.slice(0, -3))).toContain("불완전");
  expect(render(lookup, false, false)).not.toContain("<figure");
  expect(render("```text\n" + lookup + "\n```")).not.toContain("<figure");
  expect(render(":::visual\n{bad}\n:::\n\nrest")).toContain("rest");
});
test("supported views and validation", () => {
  for (const item of [
    { kind: "bars", values: [0, 0] },
    { kind: "flow" },
    { kind: "matrix", rows: [[1], [2]] },
    { kind: "logits", rows: [[1], [2]], vector: [1] },
  ])
    expect(render(block(item))).toContain("<figure");
  for (const item of [
    { kind: "matrix", rows: [[1], [2, 3]] },
    { kind: "logits", rows: [[1], [2]], vector: [1, 2] },
    { kind: "html" },
    { kind: "attention", scores: [0, 11] },
    { kind: "bars", values: [1, -1] },
  ])
    expect(render(block(item))).not.toContain("<figure");
  expect(parseVisual(" ".repeat(8193))).toBeUndefined();
  expect(
    render(block({ kind: "flow", title: "<script>alert(1)</script>" })),
  ).not.toContain("<script>");
});
test("weight tying and attention calculations", () => {
  const rows = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 1, 1],
    [1, 0, 1],
  ];
  for (const [x, p] of [
    [2, 51.8],
    [1.9, 50.4],
  ])
    expect(softmax(project(rows, [x, 0.9, 0.8]))[3] * 100).toBeCloseTo(p, 1);
  expect(
    weightedSum(
      [
        [1, 2],
        [3, 4],
      ],
      softmax([1000, 1000]),
    ),
  ).toEqual([2, 3]);
});

test("an unclosed block leaves subsequent paragraphs and cards intact", () => {
  const html = render(":::visual\n{bad}\n\n다음 문단\n\n" + lookup);
  expect(html).toContain("다음 문단");
  expect(html).toContain("원핫 벡터");
});
