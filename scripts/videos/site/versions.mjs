const parts = (version) => version.split(".").map((n) => Number.parseInt(n, 10) || 0);

/** Below 0 when `a` is the older version. */
export function compare(a, b) {
  const [x, y] = [parts(a), parts(b)];
  return x[0] - y[0] || (x[1] ?? 0) - (y[1] ?? 0) || (x[2] ?? 0) - (y[2] ?? 0);
}
