import { parseExpressionAt, type Expression } from "acorn";

export const assert = (ok: unknown, reason = "invalid value") => {
  if (!ok) throw Error(reason);
};
export type Scalar = number | string | boolean | null | undefined;
export type Value = Scalar | Value[] | { [key: string]: Value };
export type Env = Map<string, Value>;
export type Inputs = Record<string, number | string | number[]>;
type Handler = (arg: Value, saved: Inputs) => Inputs;

export function expression(s: string) {
  const node = parseExpressionAt(s, 0, {
    ecmaVersion: 2022,
    preserveParens: true,
  });
  assert(!s.slice(node.end).trim(), "unexpected expression suffix");
  return node;
}
export function scalar(x: Value) {
  if (x != null && typeof x === "object") throw Error("expected scalar");
  return x;
}
export function number(x: Value) {
  const n = Number(scalar(x));
  assert(Number.isFinite(n), "invalid number");
  return n;
}
function string(x: Value) {
  const s = String(scalar(x));
  assert(s.length <= 16000);
  return s;
}
export function array(x: Value) {
  if (!Array.isArray(x) || x.length > 512) throw Error("invalid array");
  return x;
}
function property(v: Value, k: string): Value {
  if (Array.isArray(v) || typeof v === "string") {
    if (k === "length") return v.length;
    assert(/^\d+$/.test(k), "invalid index");
    return v[Number(k)];
  }
  if (!v || typeof v !== "object" || !Object.hasOwn(v, k))
    throw Error("unknown property " + k);
  return v[k];
}
function keyOf(node: Expression, computed: boolean, env: Env, ev: Evaluate) {
  return !computed && node.type === "Identifier"
    ? node.name
    : string(ev(node, env));
}
type Evaluate = (n: Expression, env: Env) => Value;
const math = new Map<string, (...args: number[]) => number>([
  ["exp", Math.exp],
  ["tanh", Math.tanh],
  ["sqrt", Math.sqrt],
  ["pow", Math.pow],
  ["min", Math.min],
  ["max", Math.max],
  ["round", Math.round],
  ["floor", Math.floor],
  ["abs", Math.abs],
  ["log", Math.log],
  ["sin", Math.sin],
  ["cos", Math.cos],
]);
export function runtime(saved: Inputs) {
  let budget = 65000,
    characters = 300000;
  const setters = new Map<string, string>();
  const tick = () => assert(--budget >= 0, "card too complex");
  function bounded(x: Value) {
    if (typeof x === "string") {
      characters -= x.length;
      assert(characters >= 0 && x.length <= 16000, "text too long");
    }
    return x;
  }
  function callback(
    fn: Expression,
    env: Env,
    args: Value[],
    updates?: Inputs,
  ): Value {
    if (fn.type !== "ArrowFunctionExpression" || fn.async)
      throw Error("expected arrow");
    const scope = new Map(env);
    fn.params.forEach((p, i) => {
      if (p.type !== "Identifier") throw Error("invalid parameter");
      scope.set(p.name, args[i]);
    });
    if (fn.body.type !== "BlockStatement")
      return updates ? action(fn.body, scope, updates) : ev(fn.body, scope);
    for (const st of fn.body.body) {
      if (st.type === "ReturnStatement" && st.argument)
        return ev(st.argument, scope);
      if (st.type === "ExpressionStatement" && updates) {
        action(st.expression, scope, updates);
        continue;
      }
      if (st.type === "VariableDeclaration" && st.kind === "const") {
        for (const d of st.declarations) {
          if (d.id.type !== "Identifier" || !d.init)
            throw Error("invalid binding");
          scope.set(d.id.name, ev(d.init, scope));
        }
      } else throw Error("unsupported statement");
    }
  }
  const ev: Evaluate = (n, env) => {
    tick();
    switch (n.type) {
      case "Literal":
        if (
          n.value === null ||
          typeof n.value === "number" ||
          typeof n.value === "string" ||
          typeof n.value === "boolean"
        )
          return bounded(n.value);
        break;
      case "Identifier":
        if (!env.has(n.name)) throw Error("unknown " + n.name);
        return env.get(n.name);
      case "ParenthesizedExpression":
        return ev(n.expression, env);
      case "ArrayExpression":
        assert(n.elements.length <= 512);
        return n.elements.map((x) => {
          if (!x || x.type === "SpreadElement") throw Error("array element");
          return ev(x, env);
        });
      case "ObjectExpression": {
        const out: Record<string, Value> = Object.create(null);
        for (const p of n.properties) {
          if (p.type !== "Property" || p.kind !== "init" || p.method)
            throw Error("invalid object");
          out[keyOf(p.key as Expression, p.computed, env, ev)] = ev(
            p.value as Expression,
            env,
          );
        }
        return out;
      }
      case "TemplateLiteral": {
        let s = n.quasis[0].value.cooked ?? "";
        n.expressions.forEach((x, i) => {
          s += string(ev(x, env)) + (n.quasis[i + 1].value.cooked ?? "");
          assert(s.length <= 16000);
        });
        return bounded(s);
      }
      case "MemberExpression":
        return property(
          ev(n.object as Expression, env),
          keyOf(n.property as Expression, n.computed, env, ev),
        );
      case "UnaryExpression": {
        const x = ev(n.argument, env);
        if (n.operator === "!") return !x;
        if (n.operator === "-") return -number(x);
        if (n.operator === "+") return number(x);
        break;
      }
      case "LogicalExpression": {
        const a = ev(n.left, env);
        return n.operator === "&&"
          ? a && ev(n.right, env)
          : n.operator === "||"
            ? a || ev(n.right, env)
            : (a ?? ev(n.right, env));
      }
      case "ConditionalExpression":
        return ev(ev(n.test, env) ? n.consequent : n.alternate, env);
      case "BinaryExpression": {
        const a = ev(n.left as Expression, env),
          b = ev(n.right, env);
        switch (n.operator) {
          case "===":
          case "==":
            return a === b;
          case "!==":
          case "!=":
            return a !== b;
          case "+":
            return typeof a === "string" || typeof b === "string"
              ? bounded(string(a) + string(b))
              : number(a) + number(b);
          case "-":
            return number(a) - number(b);
          case "*":
            return number(a) * number(b);
          case "/":
            return number(a) / number(b);
          case "%":
            return number(a) % number(b);
          case "**":
            return number(a) ** number(b);
          case "<":
            return number(a) < number(b);
          case ">":
            return number(a) > number(b);
          case "<=":
            return number(a) <= number(b);
          case ">=":
            return number(a) >= number(b);
        }
        break;
      }
      case "CallExpression": {
        if (
          n.callee.type === "MemberExpression" &&
          n.callee.object.type === "Identifier" &&
          n.callee.object.name === "Math" &&
          n.callee.property.type === "Identifier" &&
          ["max", "min"].includes(n.callee.property.name) &&
          n.arguments.length === 1 &&
          n.arguments[0].type === "SpreadElement"
        ) {
          return number(
            math.get(n.callee.property.name)!(
              ...array(ev(n.arguments[0].argument, env)).map(number),
            ),
          );
        }
        const args = n.arguments.map((x) => {
          if (x.type === "SpreadElement") throw Error("spread");
          return x;
        });
        const c = n.callee;
        if (c.type === "Identifier" && args.length === 1) {
          if (c.name === "Number") return number(ev(args[0], env));
          if (c.name === "String") return string(ev(args[0], env));
        }
        if (
          c.type !== "MemberExpression" ||
          c.computed ||
          c.property.type !== "Identifier"
        )
          break;
        const m = c.property.name;
        if (c.object.type === "Identifier") {
          if (c.object.name === "Math" && math.has(m))
            return math.get(m)!(...args.map((x) => number(ev(x, env))));
          if (c.object.name === "Array" && m === "from") {
            const length = number(property(ev(args[0], env), "length"));
            assert(Number.isInteger(length) && length >= 0 && length <= 512);
            return Array.from({ length }, (_, i) => {
              tick();
              return args[1]
                ? callback(args[1], env, [undefined, i])
                : undefined;
            });
          }
        }
        const v = ev(c.object as Expression, env);
        if (m === "map")
          return array(v).map((item, i) => callback(args[0], env, [item, i]));
        if (m === "reduce") {
          const values = array(v);
          let sum = args[1] ? ev(args[1], env) : values[0];
          for (let i = args[1] ? 0 : 1; i < values.length; i++)
            sum = callback(args[0], env, [sum, values[i], i]);
          return sum;
        }
        if (m === "join") {
          const sep = args[0] ? string(ev(args[0], env)) : ",";
          const parts = array(v).map(string);
          assert(parts.reduce((s, p) => s + p.length + sep.length, 0) <= 16000);
          return bounded(parts.join(sep));
        }
        if (m === "toLowerCase") return bounded(string(v).toLowerCase());
        if (m === "toFixed" || m === "toExponential") {
          const digits = args[0] ? number(ev(args[0], env)) : 0;
          assert(digits >= 0 && digits <= 20);
          return bounded(number(v)[m](digits));
        }
        throw Error("unsupported method " + m);
      }
    }
    throw Error("unsupported " + n.type);
  };
  function put(id: string, value: Value, updates: Inputs) {
    const name = setters.get(id);
    if (!name) throw Error("unknown setter");
    if (Array.isArray(value)) updates[name] = value.map(number);
    else
      updates[name] = typeof value === "string" ? string(value) : number(value);
  }
  function action(node: Expression, env: Env, updates: Inputs) {
    if (
      node.type !== "CallExpression" ||
      node.callee.type !== "Identifier" ||
      node.arguments.length !== 1
    )
      throw Error("invalid action");
    const arg = node.arguments[0],
      id = node.callee.name,
      name = setters.get(id);
    if (!name || arg.type === "SpreadElement") throw Error("invalid setter");
    put(
      id,
      arg.type === "ArrowFunctionExpression"
        ? callback(arg, env, [updates[name] ?? env.get(name)])
        : ev(arg, env),
      updates,
    );
    return undefined;
  }
  function handler(node: Expression, env: Env): Handler {
    return (arg, prev) => {
      const next = { ...prev };
      budget = 65000;
      characters = 300000;
      if (node.type === "Identifier") put(node.name, arg, next);
      else callback(node, env, [arg], next);
      return next;
    };
  }
  function bind(env: Env, name: string, expr: Expression, setter?: string) {
    const initial = ev(expr, env);
    if (setter) setters.set(setter, name);
    env.set(name, setter && Object.hasOwn(saved, name) ? saved[name] : initial);
  }
  return { ev, bind, handler, tick };
}
