import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import ChatMarkdown from "@/components/ChatMarkdown";
import { chatPrompt } from "../ai";
import { dilPrompt } from "./prompt";
import { expression, runtime } from "./expressions";
import { parseCard } from "./parse";

const example = dilPrompt.slice(
  dilPrompt.indexOf("{@body"),
  dilPrompt.indexOf("</card>") + 7,
);
function render(source: string, streaming = false, visuals = true) {
  return renderToStaticMarkup(
    <ChatMarkdown streaming={streaming} visuals={visuals}>
      {source}
    </ChatMarkdown>,
  );
}
test("chat prompt produces a working dynamic SVG and complete controls", () => {
  expect(chatPrompt("sample", 1, 1, [], "test")).toContain(example);
  const html = render(example);
  expect(html.match(/type="range"/g)).toHaveLength(2);
  expect(html.match(/50.0%/g)).toHaveLength(2);
  expect(html).toContain('width="122.5"');
  expect(render("```dil\n" + example + "\n```")).toContain("data-study-card");
  expect(html).not.toContain("DIL.useState");
  expect(render(example, false, false)).not.toContain("data-study-card");
  expect(render("```text\n" + example + "\n```")).not.toContain(
    "data-study-card",
  );
});
test("an incomplete SVG keeps earlier slider controls during streaming", () => {
  const s = example.slice(0, example.indexOf('height="20"') + 4);
  const html = render(s, true);
  expect(html).toContain('type="range"');
  expect(html).toContain("작성 중");
  expect(render(s + "\n\n## 다음\n\ntext")).toContain("다음");
});
test("segmented controls can update two fields and restore a selection", () => {
  const r = runtime({ mode: "old", index: 2 });
  const env = new Map();
  r.bind(env, "mode", expression('"default"'), "setMode");
  r.bind(env, "index", expression("0"), "setIndex");
  const click = r.handler(expression("v=>{setMode(v);setIndex(0)}"), env);
  expect(click("next", { mode: "old", index: 2 })).toEqual({
    mode: "next",
    index: 0,
  });
});
test("vector updates stay local and functional", () => {
  const vm = runtime({});
  const env = new Map();
  vm.bind(env, "v", expression("[0,2,1]"), "setV");
  const slide = vm.handler(
    expression("n=>setV(old=>old.map((x,i)=>i===1?n:x))"),
    env,
  );
  expect(slide(4, {})).toEqual({ v: [0, 4, 1] });
  expect(vm.ev(expression("Math.max(...v)"), env)).toBe(2);
});
test("conditional nested grids, scoped markers and generated curves", () => {
  const input =
    '<grid columns={2}>\n{#each [1,2] as n,i}<grid-item>{#if i===1}<card><svg viewBox="0 0 30 30"><defs><marker id="tip"/></defs><path markerEnd="url(#tip)" d={Array.from({length:3},(_,i)=>{const x=i*2;return `L${x} ${x*n}`}).join(" ")}/></svg></card>{:else}<text>first</text>{/if}</grid-item>{/each}\n</grid>';
  const html = render(input);
  expect(html).toContain('d="L0 0 L2 4 L4 8"');
  expect(html).toContain("first");
  expect(html).toContain("url(#study");
});
test("unsupported markup, excessive loops and arbitrary calls are inert", () => {
  for (const bad of [
    "<script>bad</script>",
    '<svg><image href="https://example.com"/></svg>',
    "{window.alert(1)}",
    "{#each Array.from({length:1000000}) as i}{i}{/each}",
    "{Object.keys({})}",
    "{new Date()}",
  ]) {
    const html = render("<card>" + bad + "</card>\n\nnext");
    expect(html).toContain("표시할 수 없습니다");
    expect(html).toContain("next");
    expect(html).not.toContain("<script");
  }
  expect(() => parseCard("<card>".repeat(60))).toThrow();
  const html = render(
    '<card><svg><path fill="url(https://example.com)" onclick="x" d="M0 0"/></svg></card>',
  );
  expect(html).not.toContain("example.com");
  expect(html).not.toContain("onclick");
});
