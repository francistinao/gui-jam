import { encodeWav } from './voice';
import type { Microphone } from './voice-session';

const CHUNK_SAMPLES = 1024;
const WHISPER_RATE = 16_000;
const PAD_MS = 400;

function levelOf(samples: Float32Array): number {
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return Math.sqrt(sum / samples.length);
}

async function resample(clip: Float32Array<ArrayBuffer>, rate: number): Promise<Float32Array> {
  const offline = new OfflineAudioContext(
    1,
    Math.max(1, Math.ceil((clip.length * WHISPER_RATE) / rate)),
    WHISPER_RATE,
  );
  const buffer = offline.createBuffer(1, Math.max(1, clip.length), rate);
  buffer.copyToChannel(clip, 0);
  const player = offline.createBufferSource();
  player.buffer = buffer;
  player.connect(offline.destination);
  player.start();
  return (await offline.startRendering()).getChannelData(0);
}

export async function openMicrophone(
  onChunk: (level: number, ms: number) => void,
): Promise<Microphone> {
  const context = new AudioContext();
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
  } catch (error) {
    void context.close();
    throw error;
  }
  const chunks: Float32Array[] = [];
  const tap = context.createScriptProcessor(CHUNK_SAMPLES, 1, 1);
  const mute = context.createGain();
  mute.gain.value = 0;
  tap.onaudioprocess = (event) => {
    const samples = event.inputBuffer.getChannelData(0).slice();
    chunks.push(samples);
    onChunk(levelOf(samples), (samples.length / context.sampleRate) * 1000);
  };
  context.createMediaStreamSource(stream).connect(tap);
  tap.connect(mute);
  mute.connect(context.destination);
  await context.resume();

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    tap.onaudioprocess = null;
    for (const track of stream.getTracks()) track.stop();
    void context.close();
  };

  return {
    close,
    async take(span) {
      close();
      const rate = context.sampleRate;
      const recorded = new Float32Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
      let at = 0;
      for (const chunk of chunks) {
        recorded.set(chunk, at);
        at += chunk.length;
      }
      const from = Math.max(0, Math.floor(((span.start - PAD_MS) / 1000) * rate));
      const to = Math.min(recorded.length, Math.ceil(((span.end + PAD_MS) / 1000) * rate));
      return encodeWav(await resample(recorded.subarray(from, to), rate), WHISPER_RATE);
    },
  };
}
