/** Solve A x = b by Gaussian elimination with partial pivoting. Returns null if singular. */
export function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r;
    if (Math.abs(m[pivot][col]) < 1e-10) return null;
    [m[col], m[pivot]] = [m[pivot], m[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = m[r][col] / m[col][col];
      for (let c = col; c <= n; c++) m[r][c] -= f * m[col][c];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

/** Least squares solution of an overdetermined system through the normal equations. */
export function leastSquares(A: number[][], b: number[]): number[] | null {
  const n = A[0]?.length ?? 0;
  const AtA = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => A.reduce((sum, row) => sum + row[i] * row[j], 0)),
  );
  const Atb = Array.from({ length: n }, (_, i) => A.reduce((sum, row, r) => sum + row[i] * b[r], 0));
  return solve(AtA, Atb);
}
