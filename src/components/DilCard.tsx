import {
  createElement,
  Fragment,
  useContext,
  useId,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import katex from "katex";
import { type Node, parseCard } from "@/lib/dil/parse";
import {
  array,
  assert,
  number,
  runtime,
  scalar,
  type Env,
  type Inputs,
  type Value,
} from "@/lib/dil/expressions";
import { VisualContext } from "./visual-state";

const paint = (v: unknown) => {
  const name = typeof v === "string" ? v : "";
  if (
    /^#[\da-f]{3,8}$/i.test(name) ||
    name === "none" ||
    name === "currentColor" ||
    name === "transparent" ||
    name === "white" ||
    name === "black"
  )
    return name;
  return new Map([
    ["primary", "var(--primary)"],
    ["surface-secondary", "var(--muted)"],
    ["secondary", "var(--muted-foreground)"],
    ["success", "#0d9488"],
    ["danger", "#dc2626"],
  ]).get(name);
};
function length(v: Value) {
  if (typeof v === "number") return Math.max(0, Math.min(1200, v));
  if (typeof v === "string" && /^\d{1,3}(?:\.\d+)?(?:px|%)$/.test(v)) return v;
}
const sizes = new Map([
  ["xs", 10],
  ["sm", 12],
  ["md", 14],
  ["lg", 16],
  ["xl", 19],
  ["2xl", 22],
]);
const icons = new Map([
  ["arrow-right", "→"],
  ["arrow-up", "↑"],
  ["arrow-down", "↓"],
  ["file-text", "▤"],
  ["check-circle", "✓"],
  ["x-circle", "✕"],
]);
const svgNames = new Set(
  "svg rect path circle text line defs marker g ellipse polyline polygon".split(
    " ",
  ),
);
const svgKeys = new Set(
  "viewBox x y x1 x2 y1 y2 cx cy r width height d textAnchor fontWeight fontSize strokeWidth strokeOpacity fillOpacity opacity strokeDasharray transform rx ry markerWidth markerHeight refX refY orient points".split(
    " ",
  ),
);
const boxNames = new Set(
  "card box grid grid-item row col text label title caption".split(" "),
);
const buttonClass =
  "min-w-0 rounded-md border px-2 py-1 text-xs hover:bg-muted aria-pressed:bg-primary aria-pressed:text-primary-foreground";
function tex(value: string, displayMode = false) {
  assert(value.length < 3000);
  const __html = katex.renderToString(value, {
    displayMode,
    trust: false,
    throwOnError: false,
    maxSize: 8,
    maxExpand: 100,
  });
  return (
    <span
      className="max-w-full overflow-x-auto"
      dangerouslySetInnerHTML={{ __html }}
    />
  );
}
function rich(s: string) {
  return s
    .trim()
    .split(
      /(\*\*[^*]+\*\*|\x60[^\x60]+\x60|\$\$[\s\S]*?\$\$|\$[^$\n]+\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\))/,
    )
    .map((x, i) => {
      if (i % 2 === 0) return x;
      const display = x.startsWith("$$") || x.startsWith("\\[");
      const k = x.startsWith("$") && !display ? 1 : 2;
      return (
        <Fragment key={i}>
          {x.startsWith("**") ? (
            <strong>{x.slice(2, -2)}</strong>
          ) : x.startsWith("\x60") ? (
            <code>{x.slice(1, -1)}</code>
          ) : (
            tex(x.slice(k, -k), display)
          )}
        </Fragment>
      );
    });
}

function layout(name: string, p: Record<string, Value>): CSSProperties {
  const border = p.border;
  const borderColor =
    typeof border === "object" && border && !Array.isArray(border)
      ? paint(border.color)
      : undefined;
  const flexBox = !["title", "label", "caption", "text"].includes(name);
  const isRow = name === "row";
  const style: CSSProperties = {
    minWidth: 0,
    display: name === "grid" ? "grid" : flexBox ? "flex" : undefined,
    flexDirection: isRow ? "row" : "column",
    flexWrap: p.wrap === "wrap" ? "wrap" : undefined,
    gridTemplateColumns:
      name === "grid"
        ? "repeat(" +
          Math.max(1, Math.min(16, Math.floor(number(p.columns ?? 2)))) +
          ", minmax(0, 1fr))"
        : undefined,
    flex: typeof p.flex === "number" ? p.flex : undefined,
    gap:
      Math.max(0, Math.min(12, number(p.gap ?? (name === "card" ? 3 : 2)))) * 4,
    alignItems:
      p.align === "center"
        ? "center"
        : p.align === "end"
          ? "flex-end"
          : undefined,
    justifyContent: p.justify === "center" ? "center" : undefined,
    textAlign:
      p.textAlign === "center"
        ? "center"
        : p.textAlign === "end"
          ? "right"
          : undefined,
    width: length(p.width ?? (name === "box" ? p.size : undefined)),
    height: length(p.height ?? (name === "box" ? p.size : undefined)),
    padding:
      p.padding != null ? Math.min(40, number(p.padding) * 4) : undefined,
    color: paint(p.color),
    backgroundColor: paint(p.background),
    border: border
      ? "1px solid " + (borderColor ?? "var(--border)")
      : undefined,
    borderRadius:
      p.radius === "sm"
        ? 5
        : p.radius === "md"
          ? 8
          : p.radius === "lg"
            ? 12
            : undefined,
    fontSize:
      sizes.get(String(scalar(p.size))) ??
      (name === "caption" ? 11 : undefined),
    fontWeight:
      name === "title" || p.weight === "semibold"
        ? 600
        : p.weight === "medium"
          ? 500
          : undefined,
    fontVariantNumeric: p.tabularNums ? "tabular-nums" : undefined,
  };
  return style;
}
function svgElement(
  name: string,
  p: Record<string, Value>,
  children: ReactNode[],
  ns: string,
) {
  assert(svgNames.has(name), "unknown SVG " + name);
  const props: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(p)) {
    if (typeof v !== "number" && typeof v !== "string") continue;
    if (svgKeys.has(k)) props[k] = v;
    if (k === "stroke" || k === "fill") props[k] = paint(v) ?? "currentColor";
    if (k === "id" && /^[\w-]+$/.test(String(v))) props.id = ns + v;
    if (k === "markerEnd") {
      const id = /^url\(#([\w-]+)\)$/.exec(String(v))?.[1];
      if (id) props.markerEnd = "url(#" + ns + id + ")";
    }
  }
  if (name === "svg") props.className = "block h-auto max-w-full shrink-0";
  return createElement(name, props, ...children);
}
function photo(query: string) {
  const cat = /\bcat\b/i.test(query),
    dog = /\bdog\b/i.test(query),
    snow = /snow/i.test(query);
  if ((!cat && !dog) || (!snow && !/grass/i.test(query)))
    return <span>{query}</span>;
  return (
    <div
      role="img"
      aria-label={query}
      className="aspect-[4/3] w-full rounded-md bg-cover"
      style={{
        backgroundImage: "url(/study-animals.png)",
        backgroundSize: "201% 201%",
        backgroundPosition:
          (snow ? "100%" : "0%") + " " + (cat === snow ? "100%" : "0%"),
      }}
    />
  );
}

export function renderCard(
  nodes: Node[],
  saved: Inputs,
  save: (s: Inputs) => void,
  ns: string,
) {
  const vm = runtime(saved);
  let size = 0,
    remaining = 250000,
    formulas = 0;
  function draw(nodes: Node[], env: Env, svg = false): ReactNode[] {
    const output: ReactNode[] = [];
    function push(child: ReactNode) {
      output.push(<Fragment key={output.length}>{child}</Fragment>);
    }
    for (const node of nodes) {
      vm.tick();
      assert(++size <= 4000, "card too large");
      switch (node.type) {
        case "bind":
          vm.bind(env, node.name, node.expr, node.setter);
          continue;
        case "literal":
          remaining -= node.value.length;
          assert(remaining >= 0);
          push(node.value);
          continue;
        case "expr":
          {
            const value = String(scalar(vm.ev(node.expr, env)) ?? "");
            remaining -= value.length;
            assert(remaining >= 0);
            push(value);
          }
          continue;
        case "each": {
          const items = array(vm.ev(node.expr, env));
          items.forEach((v, i) => {
            vm.tick();
            const scope = new Map(env);
            scope.set(node.item, v);
            if (node.index) scope.set(node.index, i);
            push(draw(node.children, scope, svg));
          });
          continue;
        }
        case "if":
          push(
            draw(vm.ev(node.expr, env) ? node.children : node.other, env, svg),
          );
          continue;
      }
      const { name, props } = node;
      const p: Record<string, Value> = Object.create(null);
      for (const [k, v] of props) {
        if (k.startsWith("on")) continue;
        p[k] = typeof v === "object" ? vm.ev(v, env) : v;
        if (typeof p[k] === "string") {
          remaining -= p[k].length;
          assert(remaining >= 0);
        }
      }
      function fire(key: string, arg?: Value) {
        const fn = props.get(key);
        if (typeof fn === "object") {
          try {
            save(vm.handler(fn, env)(arg, saved));
          } catch {
            /* Ignore a malformed generated event. */
          }
        }
      }
      if (svg || name === "svg") {
        push(svgElement(name, p, draw(node.children, env, true), ns));
        continue;
      }
      // Keep inline emphasis, formulas and interpolated numbers together inside flex parents.
      const content: ReactNode[] = [];
      let run = "";
      function flush() {
        remaining -= run.length;
        assert(remaining >= 0);
        if (run.trim())
          content.push(
            <span key={content.length} className="min-w-0 whitespace-pre-line">
              {rich(run)}
            </span>,
          );
        run = "";
      }
      for (const child of node.children) {
        if (child.type === "literal") run += child.value;
        else if (child.type === "expr")
          run += String(scalar(vm.ev(child.expr, env)) ?? "");
        else {
          flush();
          content.push(
            <Fragment key={content.length}>{draw([child], env)}</Fragment>,
          );
        }
      }
      flush();
      if (boxNames.has(name)) {
        push(
          <div
            data-study-node={name}
            className={
              name === "card"
                ? "overflow-x-auto rounded-xl border bg-card p-3 text-card-foreground"
                : name === "caption"
                  ? "text-muted-foreground"
                  : undefined
            }
            style={layout(name, p)}
          >
            {content}
          </div>,
        );
        continue;
      }
      switch (name) {
        case "icon":
          push(
            <span
              aria-hidden="true"
              style={{ color: paint(p.color), fontSize: length(p.size) ?? 16 }}
            >
              {icons.get(String(scalar(p.name))) ?? "•"}
            </span>,
          );
          break;
        case "divider":
          push(<hr />);
          break;
        case "spacer":
          push(<div className="flex-1" />);
          break;
        case "math":
          assert(++formulas <= 64);
          push(tex(String(scalar(p.value)), !!p.block));
          break;
        case "AsyncImage":
          push(photo(String(scalar(p.query))));
          break;
        case "table":
          push(
            <div className="overflow-x-auto">
              <table className="w-full">
                <tbody>{content}</tbody>
              </table>
            </div>,
          );
          break;
        case "table-row":
          push(<tr className="border-b last:border-0">{content}</tr>);
          break;
        case "table-cell":
          push(<td className="p-1">{content}</td>);
          break;
        case "button":
          push(
            <button
              type="button"
              className={buttonClass}
              style={{ flex: p.block ? 1 : undefined }}
              aria-pressed={p.variant === "solid" || p.color === "primary"}
              onClick={() => fire("onClick")}
            >
              {content}
            </button>,
          );
          break;
        case "segmented-control":
          push(
            <div className="flex gap-1">
              {array(p.options).map((opt, i) => {
                if (!opt || Array.isArray(opt) || typeof opt !== "object")
                  throw Error("option");
                return (
                  <button
                    type="button"
                    key={i}
                    className={buttonClass + " flex-1"}
                    aria-pressed={p.value === opt.value}
                    onClick={() => fire("onChange", opt.value)}
                  >
                    {String(scalar(opt.label))}
                  </button>
                );
              })}
            </div>,
          );
          break;
        case "slider":
          push(
            <input
              aria-label={"값 조절 " + size}
              className="min-w-0 w-full accent-teal-600"
              type="range"
              min={number(p.min)}
              max={number(p.max)}
              step={number(p.step ?? 1)}
              value={number(p.value)}
              onChange={(e) => fire("onChange", e.target.valueAsNumber)}
            />,
          );
          break;
        case "input":
          push(
            <input
              aria-label={"숫자 입력 " + size}
              type="number"
              className="min-w-0 w-full rounded-md border p-1"
              value={String(scalar(p.value))}
              onChange={(e) => fire("onChange", e.target.value)}
            />,
          );
          break;
        default:
          throw Error("unknown element " + name);
      }
    }
    return output;
  }
  return draw(nodes, new Map());
}

export default function DilCard(props: {
  "data-source": string;
  "data-slot": string;
  "data-partial": string;
}) {
  const raw = props["data-source"],
    slot = props["data-slot"],
    partial = props["data-partial"] === "yes";
  const store = useContext(VisualContext);
  const [local, setLocal] = useState<Inputs>({});
  const ns = "study" + useId().replace(/[^A-Za-z0-9]/g, "");
  const tree = useMemo(() => {
    try {
      return parseCard(raw, partial);
    } catch {
      return null;
    }
  }, [raw, partial]);
  const saved = store?.values?.[slot] ?? local;
  const save = (s: Inputs) => (store ? store.save(slot, s) : setLocal(s));
  try {
    if (!tree) throw Error();
    const result = renderCard(tree, saved, save, ns);
    return (
      <div
        role="group"
        data-study-card={slot}
        className="min-w-0 space-y-2 text-xs leading-5 tabular-nums"
      >
        {result}
        {partial && <div role="status">시각화 작성 중…</div>}
      </div>
    );
  } catch {
    return (
      <div role="status" className="text-xs text-muted-foreground">
        {partial ? "시각화 작성 중…" : "시각화를 표시할 수 없습니다."}
        {Object.keys(saved).length > 0 && (
          <button type="button" onClick={() => save({})}>
            초기화
          </button>
        )}
      </div>
    );
  }
}
