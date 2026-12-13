import { useCardState } from "./visual-state";
import {
  parseVisual,
  project,
  softmax,
  weightedSum,
  type Visual,
} from "@/lib/visual";

const fmt = (n: number) => String(Number(n.toFixed(3)));
const vectorText = (v: number[]) => "[" + v.map(fmt).join(", ") + "]";
const button =
  "rounded-md border px-2 py-1 hover:bg-muted aria-pressed:bg-primary aria-pressed:text-primary-foreground";

function Bars({
  labels,
  values,
  percent = false,
}: {
  labels: string[];
  values: number[];
  percent?: boolean;
}) {
  const max = percent ? 1 : Math.max(...values) || 1;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_2fr_auto] items-center gap-x-2 gap-y-1">
      {labels.map((label, i) => (
        <div className="contents" key={i}>
          <span>{label}</span>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-teal-600 motion-safe:transition-[width]"
              style={{ width: (100 * values[i]) / max + "%" }}
            />
          </div>
          <span className="text-right">
            {percent ? (100 * values[i]).toFixed(1) + "%" : values[i]}
          </span>
        </div>
      ))}
    </div>
  );
}

function Matrix({
  labels,
  rows,
  active,
}: {
  labels: string[];
  rows: number[][];
  active?: number;
}) {
  const peak = Math.max(...rows.flat().map(Math.abs)) || 1;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-1 text-center">
        <tbody>
          {rows.map((row, i) => (
            <tr
              key={i}
              className={
                active === i ? "font-semibold outline outline-teal-600" : ""
              }
            >
              <th scope="row" className="px-1 text-left font-medium">
                {labels[i]}
              </th>
              {row.map((x, j) => (
                <td
                  key={j}
                  className="rounded px-1"
                  style={{
                    backgroundColor:
                      (x < 0 ? "rgb(245 158 11 / " : "rgb(13 148 136 / ") +
                      (0.05 + (0.28 * Math.abs(x)) / peak) +
                      ")",
                  }}
                >
                  {x}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Content({ spec, slot }: { spec: Visual; slot: string }) {
  const { labels } = spec;
  const initial =
    spec.kind === "attention"
      ? spec.scores
      : spec.kind === "logits"
        ? spec.vector
        : [];
  const [state, save] = useCardState(slot);
  const inputs = initial.map((x, i) =>
    Number.isFinite(state[i]) ? state[i] : x,
  );
  const index =
    Number.isInteger(state.index) &&
    state.index >= 0 &&
    state.index < labels.length
      ? state.index
      : 0;
  switch (spec.kind) {
    case "flow":
      return (
        <ol className="text-center">
          {labels.map((label, i) => (
            <li key={i}>
              {i > 0 && (
                <div aria-hidden="true" className="text-muted-foreground">
                  ↓
                </div>
              )}
              <div className="rounded-md bg-muted px-3 py-2">{label}</div>
            </li>
          ))}
        </ol>
      );
    case "bars":
      return <Bars labels={labels} values={spec.values} />;
    case "matrix":
      return <Matrix labels={labels} rows={spec.rows} />;
    case "lookup":
      return (
        <>
          <div className="flex flex-wrap gap-1">
            {labels.map((label, i) => (
              <button
                key={i}
                type="button"
                className={button}
                aria-pressed={index === i}
                onClick={() => save({ index: i })}
              >
                {label}
              </button>
            ))}
          </div>
          <div>
            원핫 벡터 {vectorText(labels.map((_, i) => Number(i === index)))}
          </div>
          <Matrix labels={labels} rows={spec.rows} active={index} />
          <output className="block rounded-md bg-muted p-2">
            {labels[index]} → {vectorText(spec.rows[index])}
          </output>
        </>
      );
    case "attention":
    case "logits": {
      const scores =
        spec.kind === "attention" ? inputs : project(spec.rows, inputs);
      const weights = softmax(scores);
      const range = Math.max(2, Math.ceil(Math.max(...initial.map(Math.abs))));
      return (
        <>
          <div className="flex items-center justify-between">
            <strong>
              {spec.kind === "attention"
                ? "스케일링한 내적 점수"
                : "출력 벡터 h"}
            </strong>
            <button type="button" className={button} onClick={() => save({})}>
              초기화
            </button>
          </div>
          {inputs.map((x, i) => (
            <label
              key={i}
              className="grid grid-cols-[1fr_2fr_3rem] items-center gap-2"
            >
              {spec.kind === "attention" ? labels[i] : "h" + (i + 1)}
              <input
                type="range"
                className="w-full min-w-0 accent-teal-600"
                min={-range}
                max={range}
                step="any"
                value={x}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  save({ ...state, [i]: Number(next.toFixed(2)) });
                }}
              />
              <span className="text-right">{fmt(x)}</span>
            </label>
          ))}
          {spec.kind === "logits" && (
            <>
              <strong>가중치 행렬 × h</strong>
              <Matrix labels={labels} rows={spec.rows} />
              <div>Logit {vectorText(scores)}</div>
            </>
          )}
          <strong className="block border-t pt-2">Softmax</strong>
          <Bars labels={labels} values={weights} percent />
          {spec.kind === "attention" && (
            <output className="block rounded-md bg-muted p-2">
              z ={" "}
              {weights.map((w, i) => w.toFixed(3) + " v" + (i + 1)).join(" + ")}
              {spec.rows && (
                <> ≈ {vectorText(weightedSum(spec.rows, weights))}</>
              )}
            </output>
          )}
        </>
      );
    }
  }
}

export default function StudyVisual({
  "data-spec": raw,
  "data-slot": slot,
}: {
  "data-spec": string;
  "data-slot": string;
}) {
  if (raw === "pending") return <div role="status">시각화 준비 중…</div>;
  const spec = parseVisual(raw);
  if (!spec)
    return (
      <div className="text-xs text-muted-foreground">
        시각화 데이터가 불완전해 표시할 수 없습니다.
      </div>
    );
  return (
    <figure
      role="group"
      aria-label={spec.title}
      className="min-w-0 space-y-3 rounded-xl border bg-card p-3 text-xs leading-5 break-words text-card-foreground tabular-nums"
    >
      <figcaption className="text-sm font-semibold">{spec.title}</figcaption>
      <Content key={raw} spec={spec} slot={slot} />
      {spec.caption && (
        <div className="text-muted-foreground">{spec.caption}</div>
      )}
    </figure>
  );
}
