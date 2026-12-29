import { encode } from 'uqr';

export const MAX_QR_URL_LENGTH = 1000;

const MEDIUM_ECC_MAX_BYTES = 500;
const QR_BORDER_MODULES = 2;

export type LocalQrSvgResult =
  | { ok: true; size: number; path: string }
  | { ok: false; reason: 'empty' | 'too-long' };

function matrixToSvgPath(matrix: readonly (readonly boolean[])[]): string {
  const segments: string[] = [];
  for (const [y, row] of matrix.entries()) {
    let x = 0;
    while (x < row.length) {
      if (!row[x]) {
        x += 1;
        continue;
      }
      const start = x;
      while (x < row.length && row[x]) {
        x += 1;
      }
      const run = x - start;
      segments.push(`M${start} ${y}h${run}v1h-${run}z`);
    }
  }
  return segments.join('');
}

export function buildLocalQrSvg(text: string): LocalQrSvgResult {
  const value = text.trim();
  if (!value) {
    return { ok: false, reason: 'empty' };
  }
  const byteLength = new TextEncoder().encode(value).length;
  if (byteLength > MAX_QR_URL_LENGTH) {
    return { ok: false, reason: 'too-long' };
  }
  const ecc = byteLength <= MEDIUM_ECC_MAX_BYTES ? 'M' : 'L';
  const qr = encode(value, { ecc, border: QR_BORDER_MODULES });
  return {
    ok: true,
    size: qr.size,
    path: matrixToSvgPath(qr.data),
  };
}
