import { expect, it } from 'vitest';
import { unencryptedOggOffset } from './moggAudio';

function mogg(version: number, offset: number) {
  const bytes = new Uint8Array(24);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, version, true);
  view.setUint32(4, offset, true);
  bytes.set(new TextEncoder().encode('OggS'), 16);
  return bytes;
}

it('recognizes the declared Ogg offset in an unencrypted MOGG', () => {
  expect(unencryptedOggOffset(mogg(10, 16))).toBe(16);
});

it('ignores other versions and invalid Ogg offsets', () => {
  expect(unencryptedOggOffset(mogg(11, 16))).toBeNull();
  expect(unencryptedOggOffset(mogg(10, 0))).toBeNull();
  expect(unencryptedOggOffset(mogg(10, 12))).toBeNull();
  expect(unencryptedOggOffset(mogg(10, 200))).toBeNull();
});
