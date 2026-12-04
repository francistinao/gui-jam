import type { ElementStyle } from '@guijam/contracts-ts';

export const SILENCE_MS = 1_500;
export const COUNTDOWN_MS = 1_000;
const MIN_SPEECH_MS = 200;
const NO_SPEECH_MS = 8_000;
const MAX_RECORDING_MS = 60_000;
const CALIBRATE_MS = 300;
const MIN_LEVEL = 0.015;
const FLOOR_RATIO = 3;
const FLOOR_RISE_MS = 5_000;
const HINT_CHARS = 600;
const BASE64_CHUNK = 0x8000;

export type VoicePhase = 'listening' | 'countdown' | 'done' | 'nothing';

export interface VoiceGate {
  push(level: number, ms: number): VoicePhase;
  span(): { start: number; end: number } | null;
}

export function createVoiceGate(): VoiceGate {
  let elapsed = 0;
  let floor = Number.POSITIVE_INFINITY;
  let voicedMs = 0;
  let quietMs = 0;
  let start: number | null = null;
  let end = 0;
  return {
    push(level, ms) {
      if (elapsed < CALIBRATE_MS) {
        floor = Math.min(floor, level);
        elapsed += ms;
        return 'listening';
      }
      const voiced = level >= Math.max(MIN_LEVEL, floor * FLOOR_RATIO);
      floor = level < floor ? level : floor + (level - floor) * (1 - Math.exp(-ms / FLOOR_RISE_MS));
      if (voiced) {
        start ??= elapsed;
        end = elapsed + ms;
        voicedMs += ms;
        quietMs = 0;
      } else {
        quietMs += ms;
      }
      elapsed += ms;
      if (voicedMs < MIN_SPEECH_MS) return elapsed >= NO_SPEECH_MS ? 'nothing' : 'listening';
      if (elapsed >= MAX_RECORDING_MS || quietMs >= SILENCE_MS + COUNTDOWN_MS) return 'done';
      return quietMs >= SILENCE_MS ? 'countdown' : 'listening';
    },
    span: () => (start === null ? null : { start, end }),
  };
}

export function encodeWav(samples: Float32Array, rate: number): Uint8Array {
  const wav = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(wav.buffer);
  const text = (at: number, value: string) => {
    for (let index = 0; index < value.length; index++) wav[at + index] = value.charCodeAt(index);
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, index) => {
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + index * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  });
  return wav;
}

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let at = 0; at < bytes.length; at += BASE64_CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(at, at + BASE64_CHUNK));
  }
  return btoa(binary);
}

export function whisperLanguage(tag: string): string {
  const primary = tag.split('-')[0]?.toLowerCase() ?? '';
  return /^[a-z]{2,3}$/.test(primary) ? primary : 'auto';
}

export function speechHint(file: string, style: ElementStyle | null): string {
  const stem = (file.split('/').at(-1) ?? file).replace(/\.[^.]+$/, '');
  const tokens = [...new Set(style?.tokens.map((token) => token.token))];
  const colors = [...new Set(style?.theme.colors.map((color) => color.name))];
  const hint = [
    style?.tag ? `${stem}, ${style.tag}.` : `${stem}.`,
    tokens.length > 0 ? `${tokens.join(' ')}.` : '',
    colors.length > 0 ? `${colors.join(' ')}.` : '',
  ]
    .filter((part) => part !== '')
    .join(' ');
  if (hint.length <= HINT_CHARS) return hint;
  const cut = hint.slice(0, HINT_CHARS + 1);
  return cut.slice(0, cut.lastIndexOf(' '));
}

export function appendSpoken(prompt: string, spoken: string): string {
  const kept = prompt.replace(/[ \t]+$/, '');
  if (kept.trim() === '') return spoken;
  return kept.endsWith('\n') ? `${kept}${spoken}` : `${kept} ${spoken}`;
}
