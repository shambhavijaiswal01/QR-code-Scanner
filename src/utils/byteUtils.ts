export function base10ToBytes(value: string): Uint8Array {
  let bigInt = BigInt(value.trim());
  if (bigInt === 0n) return new Uint8Array([0]);

  const bytes: number[] = [];
  while (bigInt > 0n) {
    bytes.unshift(Number(bigInt & 0xffn));
    bigInt >>= 8n;
  }
  return new Uint8Array(bytes);
}

export function bytesToHex(bytes: Uint8Array, maxLength = 512): string {
  const slice = bytes.slice(0, maxLength);
  const hex = Array.from(slice, (b) => b.toString(16).padStart(2, '0')).join(' ');
  return bytes.length > maxLength ? `${hex} … (${bytes.length} bytes total)` : hex;
}

export function bytesToIso88591(bytes: Uint8Array): string {
  return new TextDecoder('iso-8859-1').decode(bytes);
}

export function splitOnDelimiter(bytes: Uint8Array, delimiter = 255): Uint8Array[] {
  const segments: Uint8Array[] = [];
  let start = 0;

  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === delimiter) {
      if (i > start) {
        segments.push(bytes.subarray(start, i));
      }
      start = i + 1;
    }
  }

  if (start < bytes.length) {
    segments.push(bytes.subarray(start));
  }

  return segments;
}
