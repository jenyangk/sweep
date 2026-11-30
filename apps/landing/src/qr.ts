/** Deterministic 21x21 pattern with the finder squares and timing lines of a version 1 QR code. Not scannable. */
export function qrPath(): string {
  const on = (x: number, y: number): boolean => {
    for (const [ox, oy] of [[0, 0], [14, 0], [0, 14]]) {
      const a = x - ox, b = y - oy;
      if (a < -1 || a > 7 || b < -1 || b > 7) continue;
      if (a < 0 || a > 6 || b < 0 || b > 6) return false;
      return a === 0 || a === 6 || b === 0 || b === 6 || (a >= 2 && a <= 4 && b >= 2 && b <= 4);
    }
    if (x === 6 || y === 6) return (x + y) % 2 === 0;
    if (x === 8 && y === 13) return true;
    return [0, 2, 5].includes(((x * 7 + y * 13 + x * y * 3) ^ (x + y * 5)) & 7);
  };
  let d = "";
  for (let y = 0; y < 21; y++) for (let x = 0; x < 21; x++) if (on(x, y)) d += `M${x} ${y}h1v1h-1z`;
  return d;
}
