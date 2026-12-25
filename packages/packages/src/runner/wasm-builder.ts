/**
 * A tiny WebAssembly encoder for the runner's tests: types, imports, functions, exports and code, enough to build
 * the small modules the tests need without a toolchain. Not part of the package's API.
 */
type ValType = "i32";
export interface FuncType {
  params: ValType[];
  results: ValType[];
}
export interface Import {
  module: string;
  name: string;
  kind: "func" | "memory";
  type?: FuncType;
  memory?: { min: number; max?: number };
}
export interface Func {
  type: FuncType;
  locals?: number;
  /** Body bytes without the final `end`. */
  body: number[];
  export?: string;
}

export const uleb = (n: number): number[] => {
  const out: number[] = [];
  do {
    let b = n & 0x7f;
    n >>>= 7;
    if (n) b |= 0x80;
    out.push(b);
  } while (n);
  return out;
};
export const sleb = (n: number): number[] => {
  const out: number[] = [];
  for (;;) {
    const b = n & 0x7f;
    n >>= 7;
    if ((n === 0 && !(b & 0x40)) || (n === -1 && b & 0x40)) {
      out.push(b);
      return out;
    }
    out.push(b | 0x80);
  }
};
const str = (s: string) => {
  const b = [...new TextEncoder().encode(s)];
  return [...uleb(b.length), ...b];
};
const vec = (items: number[][]) => [...uleb(items.length), ...items.flat()];
const section = (id: number, body: number[]) => [id, ...uleb(body.length), ...body];
const typeBytes = (t: FuncType) => [
  0x60,
  ...vec(t.params.map(() => [0x7f])),
  ...vec(t.results.map(() => [0x7f])),
];
const limits = (m: { min: number; max?: number }) =>
  m.max === undefined ? [0x00, ...uleb(m.min)] : [0x01, ...uleb(m.min), ...uleb(m.max)];

/** Instructions used by the tests. */
export const op = {
  get: (i: number) => [0x20, ...uleb(i)],
  i32: (n: number) => [0x41, ...sleb(n)],
  call: (i: number) => [0x10, ...uleb(i)],
  drop: [0x1a],
  store: [0x36, 0x02, 0x00],
  loopForever: [0x03, 0x40, 0x0c, 0x00, 0x0b],
  grow: [0x40, 0x00],
};

export function buildModule(o: {
  imports?: Import[];
  funcs: Func[];
  ownMemory?: { min: number };
  /** Tables of functions. */
  tables?: Array<{ min: number; max?: number }>;
  /** More types as raw bytes, and per exception (C++) the index of its type counted from the first of them. */
  extraTypes?: number[][];
  exceptions?: number[];
  /** Section 9 (lists of functions) as raw bytes. */
  lists?: number[];
  data?: Array<{ at: number; bytes: number[] }>;
}): Uint8Array<ArrayBuffer> {
  const types: string[] = [];
  const typeIndex = (t: FuncType) => {
    const k = JSON.stringify(t);
    let i = types.indexOf(k);
    if (i < 0) i = types.push(k) - 1;
    return i;
  };
  const imports = o.imports ?? [];
  const importBytes = imports.map((im) => [
    ...str(im.module),
    ...str(im.name),
    ...(im.kind === "func" ? [0x00, ...uleb(typeIndex(im.type!))] : [0x02, ...limits(im.memory!)]),
  ]);
  const funcImports = imports.filter((i) => i.kind === "func").length;
  const funcTypes = o.funcs.map((f) => uleb(typeIndex(f.type)));
  const exports: number[][] = [];
  o.funcs.forEach((f, i) => {
    if (f.export) exports.push([...str(f.export), 0x00, ...uleb(funcImports + i)]);
  });
  if (o.ownMemory) exports.push([...str("memory"), 0x02, 0x00]);
  const code = o.funcs.map((f) => {
    const locals = f.locals ? [0x01, ...uleb(f.locals), 0x7f] : [0x00];
    const body = [...locals, ...f.body, 0x0b];
    return [...uleb(body.length), ...body];
  });
  const bytes = [
    0x00,
    0x61,
    0x73,
    0x6d,
    0x01,
    0x00,
    0x00,
    0x00,
    ...section(
      1,
      vec([...types.map((t) => typeBytes(JSON.parse(t) as FuncType)), ...(o.extraTypes ?? [])]),
    ),
    ...(imports.length ? section(2, vec(importBytes)) : []),
    ...section(3, vec(funcTypes)),
    ...(o.tables ? section(4, vec(o.tables.map((t) => [0x70, ...limits(t)]))) : []),
    ...(o.ownMemory ? section(5, vec([limits(o.ownMemory)])) : []),
    ...(o.exceptions
      ? section(13, vec(o.exceptions.map((n) => [0, ...uleb(types.length + n)])))
      : []),
    ...section(7, vec(exports)),
    ...(o.lists ? section(9, o.lists) : []),
    ...section(10, vec(code)),
    ...(o.data?.length
      ? section(
          11,
          vec(
            o.data.map((d) => [
              0x00,
              0x41,
              ...sleb(d.at),
              0x0b,
              ...uleb(d.bytes.length),
              ...d.bytes,
            ]),
          ),
        )
      : []),
  ];
  return new Uint8Array(bytes);
}

export const I = (n: number): FuncType => ({ params: Array(n).fill("i32"), results: ["i32"] });
export const memoryImport = (min = 1, max?: number): Import => ({
  module: "env",
  name: "memory",
  kind: "memory",
  memory: max === undefined ? { min } : { min, max },
});
