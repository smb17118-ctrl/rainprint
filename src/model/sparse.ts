/** Lossless run coding before gzip for paired and time-difference maps.
 * The header and time stamps are unchanged except for RNS in place of RNP.
 * Symbols 1..16 are positive centimetres, 17..32 are -1..-16 modulo 256.
 * 33..255 skip 1..223 unchanged cells. Zero escapes a literal byte.
 */
export function sparseBytes(data: Uint8Array, offset: number) {
  const out = new Uint8Array(offset + 2 * (data.length - offset))
  out.set(data.subarray(0, offset))
  out[2] = 83 // S
  let j = offset
  let zeros = 0
  for (let i = offset; i < data.length; i++) {
    const value = data[i]
    if (!value) {
      if (++zeros === 223) {
        out[j++] = 255
        zeros = 0
      }
      continue
    }
    if (zeros) {
      out[j++] = zeros + 32
      zeros = 0
    }
    if (value <= 16) out[j++] = value
    else if (value >= 240) out[j++] = 272 - value
    else {
      out[j++] = 0
      out[j++] = value
    }
  }
  if (zeros) out[j++] = zeros + 32
  return out.subarray(0, j)
}

export function expandSparse(data: Uint8Array, count: number) {
  // Check the declared size before allocating a display stack.
  if (count > 256 * 1024 * 1024 || count > 223 * data.length) throw new Error('Invalid replay size')
  const values = new Uint8Array(count)
  let j = 0
  for (let i = 0; i < data.length; i++) {
    const v = data[i]
    if (v > 32) j += v - 32
    else if (v === 0) {
      if (++i === data.length) throw new Error('Missing replay byte')
      values[j++] = data[i]
    } else values[j++] = v <= 16 ? v : 272 - v
  }
  if (j !== count) throw new Error('Replay length mismatch')
  return values
}
