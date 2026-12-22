const BLOCK_SIZE = 0x1000;
const ENTRIES_PER_TABLE = 0xaa;
const LEVEL_ONE_SPAN = ENTRIES_PER_TABLE ** 2;
const ENTRY_SIZE = 0x40;

interface Entry {
  name: string;
  parent: number;
  directory: boolean;
  consecutive: boolean;
  start: number;
  size: number;
}

export function readConPackage(bytes: Uint8Array) {
  if (bytes.byteLength < 0x39d || ascii(bytes.subarray(0, 4)) !== 'CON ') {
    throw new Error('not-con');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerEnd = Math.ceil(view.getUint32(0x340) / BLOCK_SIZE) * BLOCK_SIZE;
  const flags = bytes[0x37b];
  const copies = flags & 1 ? 1 : 2;
  const blockCount = view.getUint32(0x395);
  const tableCount = view.getUint16(0x37c, true);
  if (
    bytes[0x379] !== 0x24 ||
    headerEnd < BLOCK_SIZE ||
    !tableCount ||
    tableCount > blockCount ||
    blockCount > ENTRIES_PER_TABLE ** 3 ||
    blockCount > (bytes.length - headerEnd) / BLOCK_SIZE
  ) {
    throw new Error('corrupt-con');
  }

  function blockData(block: number): Uint8Array {
    const group = Math.floor(block / ENTRIES_PER_TABLE);
    const region = Math.floor(block / LEVEL_ONE_SPAN);
    const tables =
      group + 1 + (group > 0 ? region + 1 : 0) + (region > 0 ? 1 : 0);
    const offset = headerEnd + (block + tables * copies) * BLOCK_SIZE;
    if (block >= blockCount || offset + BLOCK_SIZE > bytes.length) {
      throw new Error('corrupt-con');
    }
    return bytes.subarray(offset, offset + BLOCK_SIZE);
  }

  // STFS stores block-chain pointers in its allocation tables.
  function nextBlock(block: number): number {
    const group = Math.floor(block / ENTRIES_PER_TABLE);
    const region = Math.floor(block / LEVEL_ONE_SPAN);
    const groupStride = ENTRIES_PER_TABLE + copies;
    const regionStride = ENTRIES_PER_TABLE * groupStride + copies;
    const levelZero =
      group === 0
        ? 0
        : group * groupStride + (region + 1 + Number(region > 0)) * copies;
    let active = (flags >> 1) & 1;
    const record = (table: number, index: number) =>
      headerEnd + (table + active) * BLOCK_SIZE + index * 0x18;
    if (blockCount > LEVEL_ONE_SPAN) {
      active = (view.getUint8(record(regionStride, region) + 0x14) >> 6) & 1;
    }
    if (blockCount > ENTRIES_PER_TABLE) {
      const levelOne =
        region === 0 ? groupStride : region * regionStride + copies;
      active =
        (view.getUint8(record(levelOne, group % ENTRIES_PER_TABLE) + 0x14) >>
          6) &
        1;
    }
    const offset = record(levelZero, block % ENTRIES_PER_TABLE);
    return view.getUint16(offset + 0x15) * 256 + view.getUint8(offset + 0x17);
  }

  function* blocks(start: number, count: number, consecutive = false) {
    const seen = new Set<number>();
    let block = start;
    for (let i = 0; i < count; i++) {
      if (seen.has(block)) throw new Error('corrupt-con');
      seen.add(block);
      yield blockData(block);
      if (i + 1 < count) block = consecutive ? block + 1 : nextBlock(block);
    }
  }

  const entries: (Entry | undefined)[] = [];
  for (const data of blocks(uint24le(bytes, 0x37e), tableCount)) {
    const table = new DataView(data.buffer, data.byteOffset, data.byteLength);
    for (let offset = 0; offset < BLOCK_SIZE; offset += ENTRY_SIZE) {
      const attributes = data[offset + 0x28];
      const length = attributes & 0x3f;
      if (length > 40) throw new Error('corrupt-con');
      entries.push(
        length === 0
          ? undefined
          : {
              name: ascii(data.subarray(offset, offset + length)).toLowerCase(),
              parent: table.getUint16(offset + 0x32),
              directory: Boolean(attributes & 0x80),
              consecutive: Boolean(attributes & 0x40),
              start: uint24le(data, offset + 0x2f),
              size: table.getUint32(offset + 0x34),
            },
      );
    }
  }

  const songs = entries.findIndex(
    (entry) =>
      entry?.directory && entry.parent === 0xffff && entry.name === 'songs',
  );
  const files =
    songs < 0
      ? []
      : entries.filter(
          (entry): entry is Entry =>
            !!entry &&
            !entry.directory &&
            (entry.parent === songs ||
              (entries[entry.parent]?.directory === true &&
                entries[entry.parent]?.parent === songs)),
        );

  return {
    files,
    read(entry: Entry): Uint8Array {
      const count = Math.ceil(entry.size / BLOCK_SIZE);
      if (count > blockCount) throw new Error('corrupt-con');
      const result = new Uint8Array(entry.size);
      let offset = 0;
      for (const data of blocks(entry.start, count, entry.consecutive)) {
        result.set(data.subarray(0, result.length - offset), offset);
        offset += BLOCK_SIZE;
      }
      return result;
    },
  };
}

function uint24le(bytes: Uint8Array, offset: number): number {
  return bytes[offset] + bytes[offset + 1] * 256 + bytes[offset + 2] * 65536;
}

function ascii(bytes: Uint8Array): string {
  return String.fromCharCode(...bytes);
}
