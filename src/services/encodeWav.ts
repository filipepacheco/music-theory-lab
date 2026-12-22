export function encodeWav(buffer: AudioBuffer): Blob {
  const CHANNELS = 2;
  const { sampleRate } = buffer;
  const channels = [buffer.getChannelData(0), buffer.getChannelData(1)];
  let peak = 1;
  for (const channel of channels) {
    for (const sample of channel) peak = Math.max(peak, Math.abs(sample));
  }
  const dataLength = buffer.length * CHANNELS * 2;
  const bytes = new ArrayBuffer(44 + dataLength);
  const view = new DataView(bytes);
  view.setUint32(0, 0x52494646); // RIFF
  view.setUint32(4, 36 + dataLength, true);
  view.setUint32(8, 0x57415645); // WAVE
  view.setUint32(12, 0x666d7420); // fmt
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, CHANNELS, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * CHANNELS * 2, true);
  view.setUint16(32, CHANNELS * 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(36, 0x64617461); // data
  view.setUint32(40, dataLength, true);
  const scale = 0x7fff / peak;
  for (let frame = 0; frame < buffer.length; frame++) {
    for (let channel = 0; channel < CHANNELS; channel++) {
      view.setInt16(
        44 + (frame * CHANNELS + channel) * 2,
        Math.round(channels[channel][frame] * scale),
        true,
      );
    }
  }
  return new Blob([bytes], { type: 'audio/wav' });
}
