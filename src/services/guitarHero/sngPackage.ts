const decoder = new TextDecoder();

export class SngError extends Error {}

function check(valid: boolean) {
  if (!valid) throw new SngError('O pacote .sng está incompleto ou inválido.');
}

// SNGPKG v1 stores two length-prefixed tables, then individually masked files.
export async function readSng(file: Blob) {
  const header = new DataView(await file.slice(0, 34).arrayBuffer());
  check(
    header.byteLength === 34 &&
      decoder.decode(new Uint8Array(header.buffer, 0, 6)) === 'SNGPKG',
  );
  if (header.getUint32(6, true) !== 1)
    throw new SngError('Versão de .sng não suportada.');
  const mask = new Uint8Array(header.buffer, 10, 16);
  let offset = 34;
  let length = Number(header.getBigUint64(26, true));
  async function table(
    entry: (string: (short?: boolean) => string, number: () => number) => void,
  ) {
    check(
      length >= 8 && length <= 4_000_000 && offset + length + 8 <= file.size,
    );
    const view = new DataView(
      await file.slice(offset, offset + length + 8).arrayBuffer(),
    );
    let pos = 0;
    function number() {
      check(pos + 8 <= length);
      pos += 8;
      return Number(view.getBigUint64(pos - 8, true));
    }
    function string(short = false) {
      check(pos + (short ? 1 : 4) <= length);
      const size = short ? view.getUint8(pos) : view.getUint32(pos, true);
      pos += short ? 1 : 4;
      check(pos + size <= length);
      const text = decoder.decode(new Uint8Array(view.buffer, pos, size));
      pos += size;
      return text;
    }
    const count = number();
    check(count <= 10000);
    for (let i = 0; i < count; i++) entry(string, number);
    check(pos === length);
    offset += length + 8;
    length = Number(view.getBigUint64(pos, true));
  }
  const metadata = new Map<string, string>();
  await table((string) => metadata.set(string().toLowerCase(), string()));
  const files = new Map<string, () => Promise<Uint8Array<ArrayBuffer>>>();
  await table((string, number) => {
    const name = string(true).toLowerCase();
    const size = number();
    const start = number();
    check(
      !files.has(name) &&
        start >= offset + length + 8 &&
        start + size <= file.size,
    );
    files.set(name, async () => {
      const data = new Uint8Array(
        await file.slice(start, start + size).arrayBuffer(),
      );
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 16] ^ (i & 255);
      return data;
    });
  });
  check(offset + length === file.size);
  return { metadata, files };
}
