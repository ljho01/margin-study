import katex from "katex";
import type { ReactNode } from "react";
import { softmax } from "@/lib/visual";
import { useCardState } from "./visual-state";

const palette = new Map([
  ["teal", "#0d9488"],
  ["blue", "#3b82f6"],
  ["amber", "#d97706"],
  ["violet", "#8b5cf6"],
  ["ink", "currentColor"],
]);
function check(valid: unknown): asserts valid {
  if (!valid) throw new Error("Invalid card");
}
function label(x: unknown) {
  check(typeof x === "string" && x.length <= 300);
  return x;
}
function finite(x: unknown) {
  check(typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= 1e12);
  return x;
}
function list(x: unknown, limit = 24): unknown[] {
  check(Array.isArray(x) && x.length && x.length <= limit);
  return x;
}
const format = (x: number) => String(+x.toFixed(3));
type State = Record<string, number>;
type Value = number | number[];

// Each line contributes one complete element. References only point backwards;
// model strings are never evaluated as JavaScript or passed through as markup.
function renderLines(
  lines: string[],
  saved: State,
  change: (name: string, n: number) => void,
) {
  const env = new Map<string, Value>();
  const nodes: ReactNode[] = [];
  let interactive = false,
    invalid = false;
  function bind(id: unknown, v: Value) {
    check(
      typeof id === "string" &&
        /^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(id) &&
        !env.has(id),
    );
    env.set(id, v);
    return id;
  }
  function evaluate(expr: unknown, depth = 0): Value {
    check(depth < 12);
    if (typeof expr === "number") return finite(expr);
    if (typeof expr === "string" && expr.startsWith("$")) {
      const v = env.get(expr.slice(1));
      check(v !== undefined);
      return v;
    }
    const [op, ...args] = list(expr);
    const nums = args.map((x) => evaluate(x, depth + 1));
    if (op === "at") {
      const [arr, i] = nums;
      check(Array.isArray(arr) && typeof i === "number" && Number.isInteger(i));
      return finite(arr[i]);
    }
    const v = nums.map(finite);
    check(v.length > 0);
    if (op === "softmax") return softmax(v);
    if (op === "vec") return v;
    if (op === "+") return finite(v.reduce((a, b) => a + b));
    if (op === "*") return finite(v.reduce((a, b) => a * b));
    const [a, b] = v;
    if (v.length === 1) {
      if (op === "sqrt") return finite(Math.sqrt(a));
      if (op === "exp") return finite(Math.exp(a));
      if (op === "log") return finite(Math.log(a));
      if (op === "sin") return Math.sin(a);
      if (op === "cos") return Math.cos(a);
    }
    check(v.length === 2);
    if (op === "-") return finite(a - b);
    if (op === "/") return finite(a / b);
    if (op === "pow") return finite(Math.pow(a, b));
    throw new Error("Unsupported operation");
  }
  const num = (x: unknown) => finite(evaluate(x));
  const color = (x: unknown) =>
    palette.get(String(x ?? "teal")) ?? "currentColor";
  function text(parts: unknown[]) {
    return parts
      .map((x) =>
        typeof x === "string" && !x.startsWith("$") ? label(x) : format(num(x)),
      )
      .join("");
  }
  function shape(raw: unknown, i: number) {
    const [kind, x, y, a, b, c, w] = list(raw);

    if (kind === "polyline") {
      const points = list(x, 120)
        .map((pt) => {
          const [px, py] = list(pt, 2);
          return num(px) + "," + num(py);
        })
        .join(" ");
      return (
        <polyline
          key={i}
          fill="none"
          stroke={color(y)}
          strokeWidth={2}
          points={points}
        />
      );
    }
    const X = num(x),
      Y = num(y);
    if (kind === "label")
      return (
        <text
          key={i}
          x={X}
          y={Y}
          fontSize={12}
          fill={color(b ?? "ink")}
          textAnchor="middle"
        >
          {text([a])}
        </text>
      );
    if (kind === "circle")
      return (
        <circle key={i} cx={X} cy={Y} r={Math.max(0, num(a))} fill={color(b)} />
      );
    if (kind === "rect")
      return (
        <rect
          key={i}
          x={X}
          y={Y}
          width={Math.max(0, num(a))}
          height={Math.max(0, num(b))}
          rx={4}
          fill={color(c)}
        />
      );
    if (kind === "line")
      return (
        <line
          key={i}
          x1={X}
          y1={Y}
          x2={num(a)}
          y2={num(b)}
          stroke={color(c)}
          strokeLinecap="round"
          strokeWidth={Math.max(0, Math.min(24, num(w ?? 2)))}
        />
      );
    throw new Error("Unsupported shape");
  }
  for (const [i, line] of lines.entries()) {
    try {
      const [kind, ...args] = list(JSON.parse(line), 65);
      const [a, b, c, d, e, f] = args;
      if (kind === "let") {
        bind(a, evaluate(b));
        continue;
      }
      if (kind === "slider" || kind === "select") {
        const name = label(a),
          title = label(b);
        const options = kind === "select" ? list(c, 12).map(label) : null;
        const min = options ? 0 : finite(c),
          max = options ? options.length - 1 : finite(d);
        const step = options ? 1 : finite(e),
          initial = finite(options ? d : f);
        check(
          min < max &&
            step > 0 &&
            initial >= min &&
            initial <= max &&
            (!options || Number.isInteger(initial)),
        );
        const old = saved[name];
        const value =
          Number.isFinite(old) &&
          old >= min &&
          old <= max &&
          (!options || Number.isInteger(old))
            ? old
            : initial;
        bind(name, value);
        interactive = true;
        nodes.push(
          options ? (
            <div key={i} className="space-y-1">
              <strong>{title}</strong>
              <div className="flex flex-wrap gap-1">
                {options.map((item, j) => (
                  <button
                    type="button"
                    key={j}
                    aria-pressed={value === j}
                    className="rounded-md border px-2 py-1 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                    onClick={() => change(name, j)}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <label
              key={i}
              className="grid grid-cols-[minmax(0,1fr)_2fr_auto] items-center gap-3"
            >
              {title}
              <input
                type="range"
                className="min-w-0 w-full accent-teal-600"
                min={min}
                max={max}
                step={step}
                value={value}
                onChange={(ev) => change(name, ev.target.valueAsNumber)}
              />
              <span className="min-w-10 text-right">{format(value)}</span>
            </label>
          ),
        );
      } else if (kind === "text" || kind === "heading") {
        nodes.push(
          <div
            key={i}
            className={
              kind === "heading"
                ? "border-t pt-2 font-semibold"
                : "text-muted-foreground"
            }
          >
            {text(args)}
          </div>,
        );
      } else if (kind === "math") {
        const formula = text(args);
        check(formula.length <= 500);
        // KaTeX escapes input and forbids trusted HTML/URL commands.
        const html = katex.renderToString(formula, {
          displayMode: true,
          trust: false,
          maxExpand: 100,
          maxSize: 8,
        });
        nodes.push(
          <div
            key={i}
            className="overflow-x-auto"
            dangerouslySetInnerHTML={{ __html: html }}
          />,
        );
      } else if (kind === "bar") {
        const ratio = num(b);
        nodes.push(
          <div
            key={i}
            className="grid grid-cols-[minmax(0,1fr)_2fr_4rem] items-center gap-2"
          >
            <span>{label(a)}</span>
            <div className="h-2 rounded-full bg-muted">
              <div
                className="h-full rounded-full motion-safe:transition-[width]"
                style={{
                  backgroundColor: color(c),
                  width: Math.min(100, Math.max(0, ratio * 100)) + "%",
                }}
              />
            </div>
            <span className="text-right">{(ratio * 100).toFixed(2)}%</span>
          </div>,
        );
      } else if (kind === "svg") {
        const height = finite(a);
        check(height >= 24 && height <= 400);
        nodes.push(
          <svg
            key={i}
            role="img"
            aria-label={label(b)}
            viewBox={"0 0 320 " + height}
            className="block w-full"
          >
            {args.slice(2).map(shape)}
          </svg>,
        );
      } else if (kind === "row") {
        nodes.push(
          <div key={i} className="flex flex-wrap gap-1">
            {args.map((x, j) => (
              <span
                key={j}
                className="flex-1 rounded-md bg-muted px-2 py-1 text-center"
              >
                {text([x])}
              </span>
            ))}
          </div>,
        );
      } else invalid = true;
    } catch {
      invalid = true;
    }
  }
  return { nodes, interactive, invalid };
}

export default function LiveCard({
  "data-spec": raw,
  "data-slot": slot,
  "data-live": live,
}: {
  "data-spec": string;
  "data-slot": string;
  "data-live": string;
}) {
  const [state, save] = useCardState(slot);
  const lines = raw.split("\n");
  let title = "",
    fallback = "";
  try {
    const [kind, name, alt] = list(JSON.parse(lines.shift()!));
    check(kind === "title");
    title = label(name);
    fallback = label(alt ?? "");
  } catch {
    title = "";
  }
  const pending = live === "yes";
  if (!title || raw.length > 16000 || lines.length > 64)
    return (
      <div role="status">
        {pending
          ? "시각화 준비 중…"
          : fallback || "시각화를 표시할 수 없습니다."}
      </div>
    );
  const { nodes, invalid, interactive } = renderLines(
    lines,
    state,
    (id, value) => save({ ...state, [id]: value }),
  );
  return (
    <figure
      role="group"
      aria-label={title}
      className="space-y-3 rounded-xl border bg-card p-3 text-xs leading-5 text-card-foreground tabular-nums"
    >
      <figcaption className="flex items-center justify-between gap-2">
        <strong className="text-sm">{title}</strong>
        {interactive && (
          <button
            type="button"
            className="shrink-0 rounded-md border px-2 py-1 hover:bg-muted"
            onClick={() => save({})}
          >
            초기화
          </button>
        )}
      </figcaption>
      {nodes}
      {pending ? (
        <div role="status" className="text-muted-foreground">
          시각화 작성 중…
        </div>
      ) : (
        (invalid || !nodes.length) && (
          <div role="status">
            {fallback || "일부 요소를 표시할 수 없습니다."}
          </div>
        )
      )}
    </figure>
  );
}
