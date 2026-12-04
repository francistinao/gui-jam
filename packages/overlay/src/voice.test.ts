import type { ElementStyle } from '@guijam/contracts-ts';
import { describe, expect, it } from 'vitest';
import {
  appendSpoken,
  createVoiceGate,
  encodeWav,
  speechHint,
  toBase64,
  type VoicePhase,
  whisperLanguage,
} from './voice';

const CHUNK_MS = 20;

function feed(levels: Array<[number, number]>) {
  const gate = createVoiceGate();
  const phases: VoicePhase[] = [];
  for (const [level, ms] of levels) {
    for (let at = 0; at < ms; at += CHUNK_MS) phases.push(gate.push(level, CHUNK_MS));
  }
  return { gate, phases, last: phases.at(-1) };
}

describe('createVoiceGate', () => {
  it('listens until 1.5 s of quiet, counts down 1 s, then is done', () => {
    const speech = feed([
      [0.001, 300],
      [0.2, 600],
      [0.001, 1_480],
    ]);
    expect(speech.last).toBe('listening');

    const countdown = feed([
      [0.001, 300],
      [0.2, 600],
      [0.001, 1_500],
    ]);
    expect(countdown.last).toBe('countdown');

    const almost = feed([
      [0.001, 300],
      [0.2, 600],
      [0.001, 2_480],
    ]);
    expect(almost.last).toBe('countdown');

    const done = feed([
      [0.001, 300],
      [0.2, 600],
      [0.001, 2_500],
    ]);
    expect(done.last).toBe('done');
  });

  it('goes back to listening when the developer speaks during the countdown', () => {
    const { last, gate } = feed([
      [0.001, 300],
      [0.2, 600],
      [0.001, 2_000],
      [0.3, 100],
    ]);
    expect(last).toBe('listening');
    expect(gate.push(0.001, 1_400)).toBe('listening');
    expect(gate.push(0.001, 100)).toBe('countdown');
  });

  it('never counts down on a click shorter than real speech', () => {
    const { phases } = feed([
      [0.3, 100],
      [0.001, 4_000],
    ]);
    expect(phases).not.toContain('countdown');
  });

  it('gives up after 8 s with nothing heard', () => {
    const quiet = feed([[0.001, 7_980]]);
    expect(quiet.last).toBe('listening');
    const nothing = feed([[0.001, 8_000]]);
    expect(nothing.last).toBe('nothing');
  });

  it('keeps listening while the developer is still talking at 8 s', () => {
    const { last } = feed([
      [0.001, 7_000],
      [0.2, 2_000],
    ]);
    expect(last).toBe('listening');
  });

  it('learns a noisy room so the countdown still starts', () => {
    const { last } = feed([
      [0.03, 3_000],
      [0.3, 1_000],
      [0.03, 2_500],
    ]);
    expect(last).toBe('done');
  });

  it('stops at 60 s of recording', () => {
    const talking = Array.from(
      { length: 120 },
      (): Array<[number, number]> => [
        [0.2, 400],
        [0.01, 100],
      ],
    ).flat();
    const { last, phases } = feed(talking);
    expect(phases.at(-2)).toBe('listening');
    expect(last).toBe('done');
  });

  it('does not take speech during the first 300 ms as the room noise', () => {
    const { last } = feed([
      [0.25, 300],
      [0.01, 60],
      [0.25, 600],
      [0.001, 2_500],
    ]);
    expect(last).toBe('done');
  });

  it('reports where the speech started and ended', () => {
    const { gate } = feed([
      [0.001, 1_000],
      [0.2, 500],
      [0.001, 200],
      [0.2, 300],
      [0.001, 1_000],
    ]);
    expect(gate.span()).toEqual({ start: 1_000, end: 2_000 });
  });

  it('has no span before anything is heard', () => {
    expect(feed([[0.001, 500]]).gate.span()).toBeNull();
  });
});

describe('encodeWav', () => {
  it('writes a 16 kHz mono 16-bit PCM file', () => {
    const wav = encodeWav(new Float32Array([0, 1, -1, 2, -2]), 16_000);
    const view = new DataView(wav.buffer);
    const text = (at: number) => String.fromCharCode(...wav.slice(at, at + 4));

    expect(wav.byteLength).toBe(44 + 10);
    expect(text(0)).toBe('RIFF');
    expect(view.getUint32(4, true)).toBe(36 + 10);
    expect(text(8)).toBe('WAVE');
    expect(text(12)).toBe('fmt ');
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(16_000);
    expect(view.getUint32(28, true)).toBe(32_000);
    expect(view.getUint16(32, true)).toBe(2);
    expect(view.getUint16(34, true)).toBe(16);
    expect(text(36)).toBe('data');
    expect(view.getUint32(40, true)).toBe(10);
    expect([0, 1, 2, 3, 4].map((index) => view.getInt16(44 + index * 2, true))).toEqual([
      0, 32_767, -32_768, 32_767, -32_768,
    ]);
  });
});

describe('toBase64', () => {
  it('matches btoa for bytes past one chunk', () => {
    const bytes = Uint8Array.from({ length: 70_000 }, (_, index) => (index * 7) % 256);
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    expect(toBase64(bytes)).toBe(btoa(binary));
  });
});

describe('whisperLanguage', () => {
  it.each([
    ['en-US', 'en'],
    ['fil-PH', 'fil'],
    ['zh-Hant-TW', 'zh'],
    ['KO', 'ko'],
    ['', 'auto'],
    ['x-klingon', 'auto'],
  ])('%s is %s', (tag, code) => {
    expect(whisperLanguage(tag)).toBe(code);
  });
});

describe('speechHint', () => {
  const style = {
    tag: 'button',
    tokens: [
      {
        token: 'rounded-full',
        group: 'radius',
        property: 'border-radius',
        variants: [],
        editable: true,
      },
      {
        token: 'bg-blue-600',
        group: 'fill',
        property: 'background-color',
        variants: [],
        editable: true,
      },
      {
        token: 'rounded-full',
        group: 'radius',
        property: 'border-radius',
        variants: ['md'],
        editable: true,
      },
    ],
    theme: { colors: [{ name: 'espresso', value: '#3b2f2f' }], radii: [], fonts: [] },
  } as unknown as ElementStyle;

  it('names the file, the element, its classes and theme colors once each', () => {
    expect(speechHint('src/components/PricingCard.tsx', style)).toBe(
      'PricingCard, button. rounded-full bg-blue-600. espresso.',
    );
  });

  it('works before the style arrives', () => {
    expect(speechHint('src/App.vue', null)).toBe('App.');
  });

  it('stays within 600 characters', () => {
    const many = {
      ...style,
      tokens: Array.from({ length: 200 }, (_, index) => ({
        ...style.tokens[0],
        token: `p-${index}`,
      })),
    } as ElementStyle;
    const hint = speechHint('src/A.tsx', many);
    expect(hint.length).toBeLessThanOrEqual(600);
    expect(hint.endsWith(' ')).toBe(false);
  });
});

describe('appendSpoken', () => {
  it.each([
    ['', 'Make it red.', 'Make it red.'],
    ['Make it pop', 'And darker.', 'Make it pop And darker.'],
    ['Make it pop ', 'And darker.', 'Make it pop And darker.'],
    ['Make it pop\n', 'And darker.', 'Make it pop\nAnd darker.'],
  ])('%j + %j', (prompt, spoken, expected) => {
    expect(appendSpoken(prompt, spoken)).toBe(expected);
  });
});
