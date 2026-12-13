import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import ChatMarkdown from "@/components/ChatMarkdown";
import type { ChatMessage } from "./types";

const sample = `:::widget
["title","Softmax 실험","두 점수가 같으면 확률은 각각 50%입니다."]
["slider","a","A 점수",-5,5,0.1,1]
["slider","b","B 점수",-5,5,0.1,1]
["let","p",["softmax","$a","$b"]]
["let","pa",["at","$p",0]]
["bar","A","$pa","teal"]
["bar","B",["at","$p",1],"blue"]
["svg",72,"A의 확률에 따라 달라지는 선",["line",40,36,270,36,"teal",["+",1,["*",10,"$pa"]]],["label",20,40,"A"],["circle",280,36,9,"blue"]]
["text","A와 B의 점수 차이 = ",["-","$a","$b"]]
:::`;
const render = (s: string, values?: ChatMessage["visuals"], live = false) =>
  renderToStaticMarkup(
    <ChatMarkdown visuals streaming={live} store={{ values, save: () => {} }}>
      {s}
    </ChatMarkdown>,
  );

test("legacy widget renders and survives a document restore", () => {
  const html = render(sample);
  expect(html).toContain("50.00%");
  expect(html).toContain('stroke-width="6"');
  expect(html).not.toContain("두 점수가 같으면");
  const state = JSON.parse(JSON.stringify({ w0: { a: 1.1, b: 1 } }));
  const changed = render(sample, state);
  expect(changed).toContain("52.50%");
  expect(changed).toContain("47.50%");
  expect(changed).toContain("점수 차이 = 0.1");
  expect(changed).not.toContain('stroke-width="6"');
  expect(render(sample, { w0: { a: 100 } })).toBe(html);
});
test("progressive display retains completed controls while the last line is partial", () => {
  const cut = sample.indexOf('["bar","B"');
  for (const n of [cut, cut + 5, cut + 21, sample.length - 4]) {
    const html = render(sample.slice(0, n), {}, true);
    expect(html).toContain("50.00%");
    expect(html).toContain("작성 중");
    expect(html).not.toContain(":::widget");
  }
});
test("separate state by block, including legacy cards", () => {
  const legacy =
    ':::visual\n{"kind":"lookup","labels":["cat","dog"],"rows":[[1],[2]],"title":"test"}\n:::';
  const html = render(sample + "\n\n" + sample + "\n\n" + legacy, {
    w0: { a: 1.1 },
    ["v" + 2 * (sample.split("\n").length + 1)]: { index: 1 },
  });
  expect(html).toContain("52.50%");
  expect(html).toContain("50.00%");
  expect(html).toContain("dog → [2]");
});
test("invalid operations stay inert and only affect their own line", () => {
  const source =
    ':::widget\n["title","test","fallback"]\n["text","<script>alert(1)</script>"]\n["let","a",["/",1,0]]\n["svg",80,"test",["image","http://example.com"]]\n["row",1,2]\n:::\n\nnext';
  const html = render(source);
  expect(html).toContain("fallback");
  expect(html).toContain("next");
  expect(html).not.toContain("http://example.com");
  expect(html).not.toContain("<script>");
});
test("select can drive dynamic numbers and geometry", () => {
  const source =
    ':::widget\n["title","test"]\n["select","i","pick",["A","B"],0]\n["let","size",["at",["vec",5,20],"$i"]]\n["svg",80,"size",["circle",50,50,"$size","blue"]]\n:::';
  expect(render(source, { w0: { i: 1 } })).toContain('r="20"');
});
test("formula and plot use the restored state", () => {
  const s =
    ':::widget\n["title","test"]\n["slider","x","X",0,10,1,2]\n["math","x^2=",["pow","$x",2]]\n["svg",70,"curve",["polyline",[[0,0],[12,"$x"]],"teal"]]\n:::';
  const html = render(s, { w0: { x: 4 } });
  expect(html).toContain("x^2=16");
  expect(html).toContain('points="0,0 12,4"');
});
