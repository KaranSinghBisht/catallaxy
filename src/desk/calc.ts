/**
 * The `calc` tool's arithmetic: numbers, + - * / ^, parentheses, unary minus, and the functions
 * min, max, sqrt, floor and abs. A small recursive-descent parser over the text; nothing is ever
 * run as code. Numbers are doubles, which is plenty for the desk's ratios and sizes.
 */

export class CalcError extends Error {
  override readonly name = "CalcError";
}

type Token = { readonly kind: "number"; readonly value: number } | { readonly kind: "op" | "name"; readonly value: string };

const SPACE = /^\s+/;
const NUMBER = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/;
const NAME = /^[a-z]+/;
const OPERATORS = "+-*/^(),";

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  for (let at = 0; at < text.length; ) {
    const rest = text.slice(at);
    const space = SPACE.exec(rest)?.[0];
    const number = NUMBER.exec(rest)?.[0];
    const name = NAME.exec(rest)?.[0];
    const char = rest.charAt(0);
    if (space !== undefined) at += space.length;
    else if (number !== undefined) (tokens.push({ kind: "number", value: Number(number) }), (at += number.length));
    else if (name !== undefined) (tokens.push({ kind: "name", value: name }), (at += name.length));
    else if (OPERATORS.includes(char)) (tokens.push({ kind: "op", value: char }), (at += 1));
    else throw new CalcError(`unexpected "${char}" at position ${at + 1}`);
  }
  return tokens;
}

const FUNCTIONS: Readonly<Record<string, (args: readonly number[]) => number>> = {
  min: (args) => Math.min(...args),
  max: (args) => Math.max(...args),
  sqrt: ([x = Number.NaN]) => Math.sqrt(x),
  floor: ([x = Number.NaN]) => Math.floor(x),
  abs: ([x = Number.NaN]) => Math.abs(x),
};
const ARITY: Readonly<Record<string, number | null>> = { min: null, max: null, sqrt: 1, floor: 1, abs: 1 };

class Parser {
  private at = 0;
  constructor(private readonly tokens: readonly Token[]) {}

  parse(): number {
    const value = this.sum();
    if (this.at < this.tokens.length) throw new CalcError("unexpected text after the end of the expression");
    return value;
  }

  private peek(): Token | undefined {
    return this.tokens[this.at];
  }

  private take(op: string): boolean {
    const next = this.peek();
    if (next?.kind !== "op" || next.value !== op) return false;
    this.at += 1;
    return true;
  }

  private sum(): number {
    let value = this.product();
    for (;;) {
      if (this.take("+")) value += this.product();
      else if (this.take("-")) value -= this.product();
      else return value;
    }
  }

  private product(): number {
    let value = this.unary();
    for (;;) {
      if (this.take("*")) value *= this.unary();
      else if (this.take("/")) {
        const divisor = this.unary();
        if (divisor === 0) throw new CalcError("division by zero");
        value /= divisor;
      } else return value;
    }
  }

  /** Unary minus binds looser than ^, so -2^2 is -4 and 2^-1 is 0.5. */
  private unary(): number {
    if (this.take("-")) return -this.unary();
    if (this.take("+")) return this.unary();
    const base = this.primary();
    return this.take("^") ? base ** this.unary() : base;
  }

  private primary(): number {
    const next = this.peek();
    if (next === undefined) throw new CalcError("the expression ends too early");
    this.at += 1;
    if (next.kind === "number") return next.value;
    if (next.kind === "name") return this.call(next.value);
    if (next.value !== "(") throw new CalcError(`unexpected "${next.value}"`);
    const value = this.sum();
    if (!this.take(")")) throw new CalcError('a "(" is never closed');
    return value;
  }

  private call(name: string): number {
    const fn = FUNCTIONS[name];
    if (fn === undefined) throw new CalcError(`unknown function "${name}"; use min, max, sqrt, floor or abs`);
    if (!this.take("(")) throw new CalcError(`${name} needs its arguments in parentheses`);
    const args = [this.sum()];
    while (this.take(",")) args.push(this.sum());
    if (!this.take(")")) throw new CalcError(`${name}( is never closed`);
    const arity = ARITY[name];
    if (arity !== null && arity !== undefined && args.length !== arity) throw new CalcError(`${name} takes ${arity} argument`);
    return fn(args);
  }
}

/** The value of `expression`; throws a CalcError that says what is wrong with it. */
export function evaluate(expression: string): number {
  const value = new Parser(tokenize(expression)).parse();
  if (!Number.isFinite(value)) throw new CalcError("the result is not a finite number");
  return value;
}

/** A result as plain digits where it can be: 15 significant digits, no exponent below 1e21. */
export function showNumber(value: number): string {
  const rounded = Number(value.toPrecision(15));
  if (Math.abs(rounded) >= 1e21) return String(rounded);
  return rounded.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 15 });
}
