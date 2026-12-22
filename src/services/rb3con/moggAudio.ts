import { encodeWav } from '@/services/encodeWav';

const SAMPLE_RATE = 44_100;

export function unencryptedOggOffset(bytes: Uint8Array): number | null {
  if (bytes.length < 12) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== 10) return null;
  const offset = view.getUint32(4, true);
  return offset >= 8 &&
    offset <= bytes.length - 4 &&
    view.getUint32(offset) === 0x4f676753
    ? offset
    : null;
}

export async function moggPlaybackAudio(
  bytes: Uint8Array,
  dta: string,
): Promise<Blob | null> {
  const offset = unencryptedOggOffset(bytes);
  if (offset === null || typeof OfflineAudioContext === 'undefined')
    return null;
  const decoder = new OfflineAudioContext(2, 1, SAMPLE_RATE);
  const decoded = await decoder.decodeAudioData(
    new Uint8Array(bytes.subarray(offset)).buffer,
  );
  const count = decoded.numberOfChannels;
  const pans = numberList(dta, 'pans');
  const volumes = numberList(dta, 'vols');
  const mix = decoder.createBuffer(2, decoded.length, decoded.sampleRate);
  const left = mix.getChannelData(0);
  const right = mix.getChannelData(1);
  for (let channel = 0; channel < count; channel++) {
    const fallbackPan = count === 1 ? 0 : channel % 2 === 0 ? -1 : 1;
    const pan =
      pans.length === count
        ? Math.max(-1, Math.min(1, pans[channel]))
        : fallbackPan;
    const gain =
      volumes.length === count
        ? 10 ** (Math.min(24, volumes[channel]) / 20)
        : 1;
    const angle = ((pan + 1) * Math.PI) / 4;
    const leftGain = gain * Math.cos(angle);
    const rightGain = gain * Math.sin(angle);
    const samples = decoded.getChannelData(channel);
    for (let i = 0; i < samples.length; i++) {
      left[i] += samples[i] * leftGain;
      right[i] += samples[i] * rightGain;
    }
  }
  return encodeWav(mix);
}

function numberList(dta: string, field: string): number[] {
  const match = new RegExp(`\\(\\s*'?${field}'?\\s*\\(([^()]*)\\)`).exec(dta);
  if (!match?.[1].trim()) return [];
  const values = match[1].trim().split(/\s+/).map(Number);
  return values.every(Number.isFinite) ? values : [];
}
