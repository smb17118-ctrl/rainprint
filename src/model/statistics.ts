export function sum(xs: ArrayLike<number>) {
  let s = 0
  for (let i = 0; i < xs.length; i++) s += xs[i]
  return s
}

export function nse(observed: ArrayLike<number>, model: ArrayLike<number>) {
  if (observed.length !== model.length || !observed.length) throw new Error('Unpaired samples')
  const mean = sum(observed) / observed.length
  let ss = 0,
    error = 0
  for (let k = 0; k < observed.length; k++) {
    ss += (observed[k] - mean) ** 2
    error += (model[k] - observed[k]) ** 2
  }
  return ss === 0 ? null : 1 - error / ss
}

export function regression(x: ArrayLike<number>, y: ArrayLike<number>) {
  if (!x.length || x.length !== y.length) throw new Error('Unpaired samples')
  const mx = sum(x) / x.length,
    my = sum(y) / x.length
  let xx = 0,
    yy = 0,
    xy = 0
  for (let i = 0; i < x.length; i++) {
    xx += (x[i] - mx) ** 2
    yy += (y[i] - my) ** 2
    xy += (x[i] - mx) * (y[i] - my)
  }
  return {
    r2: xx && yy ? (xy * xy) / (xx * yy) : null,
    slope: xx ? xy / xx : null,
    intercept: xx ? my - (xy * mx) / xx : null,
  }
}
