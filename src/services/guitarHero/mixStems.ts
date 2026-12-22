import { encodeWav } from '@/services/encodeWav';

const SAMPLE_RATE = 44_100;
const CHANNELS = 2;

export async function mixStems(stems: File[]): Promise<Blob> {
  const decoder = new OfflineAudioContext(CHANNELS, 1, SAMPLE_RATE);
  const buffers: AudioBuffer[] = [];
  for (const stem of stems) {
    buffers.push(await decoder.decodeAudioData(await stem.arrayBuffer()));
  }

  const frames = Math.max(...buffers.map(({ length }) => length));
  const mixer = new OfflineAudioContext(CHANNELS, frames, SAMPLE_RATE);
  for (const buffer of buffers) {
    const source = mixer.createBufferSource();
    source.buffer = buffer;
    source.connect(mixer.destination);
    source.start();
  }
  return encodeWav(await mixer.startRendering());
}
