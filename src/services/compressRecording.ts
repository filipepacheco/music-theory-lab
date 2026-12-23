const SAMPLE_RATE = 44_100;
const BITRATE = 192;
const STEP_FRAMES = SAMPLE_RATE * 2;
/**
 * LAME and the decoders put this many frames of silence before the music.
 * The encoder writes no header that says so, so the same count is cut from
 * the start, and the MP3 stays in time with the chart.
 */
const MP3_DELAY_FRAMES = 1105;

/** Lets the page run. Unlike setTimeout, a hidden tab does not slow it. */
function yieldToPage(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

async function wavToMp3(wav: Blob): Promise<Blob> {
  const { createMp3Encoder } = await import('wasm-media-encoders');
  const decoded = await new OfflineAudioContext(
    2,
    1,
    SAMPLE_RATE,
  ).decodeAudioData(await wav.arrayBuffer());
  const left = decoded.getChannelData(0);
  const right = decoded.getChannelData(decoded.numberOfChannels > 1 ? 1 : 0);
  const encoder = await createMp3Encoder();
  encoder.configure({ sampleRate: SAMPLE_RATE, channels: 2, bitrate: BITRATE });
  const parts: BlobPart[] = [];
  for (let at = MP3_DELAY_FRAMES; at < decoded.length; at += STEP_FRAMES) {
    const end = at + STEP_FRAMES;
    // The encoder reuses its output memory, so each part is copied.
    parts.push(
      new Uint8Array(
        encoder.encode([left.subarray(at, end), right.subarray(at, end)]),
      ),
    );
    await yieldToPage();
  }
  parts.push(new Uint8Array(encoder.finalize()));
  return new Blob(parts, { type: 'audio/mpeg' });
}

/** Makes a WAV about 7 times smaller. Other formats stay as they are. */
export async function compressRecording(recording: {
  blob: Blob;
  fileName: string;
}): Promise<{ blob: Blob; fileName: string }> {
  const { blob, fileName } = recording;
  if (!/^audio\/(x-|vnd\.)?wave?$/.test(blob.type)) return { blob, fileName };
  try {
    return {
      blob: await wavToMp3(blob),
      fileName: fileName.replace(/\.wav$/i, '.mp3'),
    };
  } catch {
    return { blob, fileName };
  }
}
