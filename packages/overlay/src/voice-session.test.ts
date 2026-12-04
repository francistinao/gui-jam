import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createVoice,
  type Microphone,
  NO_SOUND,
  type Spoken,
  type VoiceDeps,
} from './voice-session';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

function harness(
  options: { reply?: () => Promise<Spoken>; take?: () => Promise<Uint8Array> } = {},
) {
  let chunk: (level: number, ms: number) => void = () => {};
  const opened = deferred<Microphone>();
  const mic: Microphone = {
    take: vi.fn(() => options.take?.() ?? Promise.resolve(new Uint8Array([1, 2]))),
    close: vi.fn(),
  };
  const deps = {
    open: vi.fn((onChunk: (level: number, ms: number) => void) => {
      chunk = onChunk;
      return opened.promise;
    }),
    transcribe: vi.fn(
      () => options.reply?.() ?? Promise.resolve<Spoken>({ text: 'Make it darker.' }),
    ),
    write: vi.fn(),
    send: vi.fn(),
    show: vi.fn(),
  } satisfies VoiceDeps;
  const voice = createVoice(deps);
  const speak = (ms: number, level = 0.2) => {
    for (let at = 0; at < ms; at += 20) chunk(level, 20);
  };
  return { voice, deps, mic, opened, speak, lastShown: () => deps.show.mock.lastCall };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

async function listening(h: ReturnType<typeof harness>) {
  h.voice.toggle('job-1');
  h.opened.resolve(h.mic);
  await flush();
  h.speak(300, 0.001);
}

describe('createVoice', () => {
  it('records, waits for the silence countdown, then writes and sends once', async () => {
    const h = harness();
    await listening(h);
    expect(h.lastShown()).toEqual([{ jobId: 'job-1', phase: 'listening', level: 0 }, null]);

    h.speak(600);
    h.speak(1_500, 0.001);
    expect(h.lastShown()?.[0]).toMatchObject({ phase: 'countdown' });
    h.speak(1_000, 0.001);
    h.speak(500, 0.001);
    await flush();

    expect(h.mic.take).toHaveBeenCalledTimes(1);
    expect(h.deps.transcribe).toHaveBeenCalledTimes(1);
    expect(h.deps.transcribe).toHaveBeenCalledWith('job-1', new Uint8Array([1, 2]));
    expect(h.deps.write).toHaveBeenCalledWith('job-1', 'Make it darker.');
    expect(h.deps.send).toHaveBeenCalledTimes(1);
    expect(h.deps.send).toHaveBeenCalledWith('job-1');
    expect(h.lastShown()).toEqual([null, null]);
  });

  it('sends at once when the mic is clicked while listening', async () => {
    const h = harness();
    await listening(h);
    h.speak(600);

    h.voice.toggle('job-1');
    expect(h.lastShown()?.[0]).toMatchObject({ phase: 'transcribing' });
    h.voice.toggle('job-1');
    h.voice.finish();
    h.speak(3_000, 0.001);
    await flush();

    expect(h.mic.take).toHaveBeenCalledTimes(1);
    expect(h.deps.send).toHaveBeenCalledTimes(1);
  });

  it('starts only one session at a time', async () => {
    const h = harness();
    h.voice.toggle('job-1');
    h.voice.start('job-2');
    expect(h.deps.open).toHaveBeenCalledTimes(1);
  });

  it('closes a microphone that opens after the session was cancelled', async () => {
    const h = harness();
    h.voice.toggle('job-1');
    h.voice.toggle('job-1');
    h.opened.resolve(h.mic);
    await flush();

    expect(h.mic.close).toHaveBeenCalled();
    expect(h.lastShown()).toEqual([null, null]);
    h.speak(3_000);
    expect(h.deps.transcribe).not.toHaveBeenCalled();
  });

  it('drops a transcription that arrives after a cancel', async () => {
    const reply = deferred<Spoken>();
    const h = harness({ reply: () => reply.promise });
    await listening(h);
    h.speak(600);
    h.voice.finish();
    await flush();

    h.voice.cancel();
    reply.resolve({ text: 'Too late.' });
    await flush();

    expect(h.deps.write).not.toHaveBeenCalled();
    expect(h.deps.send).not.toHaveBeenCalled();
    expect(h.lastShown()).toEqual([null, null]);
  });

  it('lets a new session start while a cancelled one is still transcribing', async () => {
    const first = deferred<Spoken>();
    const h = harness({ reply: () => first.promise });
    await listening(h);
    h.speak(600);
    h.voice.finish();
    await flush();
    h.voice.cancel();

    h.voice.toggle('job-1');
    expect(h.deps.open).toHaveBeenCalledTimes(2);
    first.resolve({ text: 'Old words.' });
    await flush();
    expect(h.deps.write).not.toHaveBeenCalled();
    expect(h.lastShown()?.[0]).toMatchObject({ jobId: 'job-1', phase: 'listening' });
  });

  it('says so when nothing was heard', async () => {
    const h = harness();
    await listening(h);
    h.speak(8_000, 0.001);

    expect(h.mic.close).toHaveBeenCalled();
    expect(h.lastShown()).toEqual([null, { message: "Didn't hear anything. Try again." }]);
    expect(h.deps.transcribe).not.toHaveBeenCalled();
  });

  it('does not send when stopped before any speech', async () => {
    const h = harness();
    await listening(h);
    h.voice.finish();

    expect(h.mic.close).toHaveBeenCalled();
    expect(h.deps.transcribe).not.toHaveBeenCalled();
    expect(h.lastShown()).toEqual([null, { message: "Didn't hear anything. Try again." }]);
  });

  it('does not write or send when Whisper heard no words', async () => {
    const h = harness({ reply: () => Promise.resolve({ text: '' }) });
    await listening(h);
    h.speak(600);
    h.voice.finish();
    await flush();

    expect(h.deps.write).not.toHaveBeenCalled();
    expect(h.deps.send).not.toHaveBeenCalled();
    expect(h.lastShown()).toEqual([null, { message: "Didn't catch that. Try again." }]);
  });

  it('shows what the daemon said when transcription fails', async () => {
    const failed = { message: 'whisper.cpp is not installed.', action: 'brew install whisper-cpp' };
    const h = harness({ reply: () => Promise.resolve(failed) });
    await listening(h);
    h.speak(600);
    h.voice.finish();
    await flush();

    expect(h.deps.write).not.toHaveBeenCalled();
    expect(h.lastShown()).toEqual([null, failed]);
  });

  it('explains a blocked or missing microphone', async () => {
    const blocked = harness();
    blocked.voice.toggle('job-1');
    blocked.opened.reject(new DOMException('denied', 'NotAllowedError'));
    await flush();
    expect(blocked.lastShown()).toEqual([
      null,
      { message: 'Microphone access is blocked. Allow it for this site, then try again.' },
    ]);

    const missing = harness();
    missing.voice.toggle('job-1');
    missing.opened.reject(new DOMException('none', 'NotFoundError'));
    await flush();
    expect(missing.lastShown()).toEqual([null, { message: 'No microphone found.' }]);
  });

  it('reports a recording that could not be prepared', async () => {
    const h = harness({ take: () => Promise.reject(new Error('decode failed')) });
    await listening(h);
    h.speak(600);
    h.voice.finish();
    await flush();

    expect(h.deps.transcribe).not.toHaveBeenCalled();
    expect(h.lastShown()).toEqual([null, { message: 'GUIJam could not prepare the recording.' }]);
  });

  it('never stays stuck transcribing when the request throws', async () => {
    const h = harness({ reply: () => Promise.reject(new Error('socket closed')) });
    await listening(h);
    h.speak(600);
    h.voice.finish();
    await flush();

    expect(h.lastShown()).toEqual([null, { message: 'GUIJam could not transcribe that.' }]);
    h.voice.toggle('job-1');
    expect(h.deps.open).toHaveBeenCalledTimes(2);
  });

  it('shows the mic level in a few steps', async () => {
    const h = harness();
    await listening(h);
    const before = h.deps.show.mock.calls.length;
    h.speak(200, 0.2);

    expect(h.lastShown()?.[0]).toMatchObject({ phase: 'listening', level: 4 });
    expect(h.deps.show.mock.calls.length - before).toBe(1);
  });
});

describe('createVoice when the microphone goes quiet', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  async function opened() {
    vi.useFakeTimers();
    const h = harness();
    h.voice.toggle('job-1');
    h.opened.resolve(h.mic);
    await vi.advanceTimersByTimeAsync(0);
    return h;
  }

  it('stops and says so when no sound arrives at all', async () => {
    const h = await opened();

    await vi.advanceTimersByTimeAsync(2_000);

    expect(h.mic.close).toHaveBeenCalled();
    expect(h.lastShown()).toEqual([null, NO_SOUND]);
    expect(h.deps.transcribe).not.toHaveBeenCalled();
    expect(h.deps.send).not.toHaveBeenCalled();
  });

  it('stops without sending when sound stops arriving partway', async () => {
    const h = await opened();
    h.speak(300, 0.001);
    h.speak(600);

    await vi.advanceTimersByTimeAsync(2_000);

    expect(h.lastShown()).toEqual([null, NO_SOUND]);
    expect(h.deps.transcribe).not.toHaveBeenCalled();
  });

  it('keeps listening while sound keeps arriving', async () => {
    const h = await opened();

    for (let step = 0; step < 4; step++) {
      await vi.advanceTimersByTimeAsync(1_500);
      h.speak(20, 0.001);
    }

    expect(h.mic.close).not.toHaveBeenCalled();
    expect(h.lastShown()?.[0]).toMatchObject({ phase: 'listening' });
  });

  it('does not fire after the session ends', async () => {
    const h = await opened();
    h.voice.cancel();

    await vi.advanceTimersByTimeAsync(5_000);

    expect(h.lastShown()).toEqual([null, null]);
  });
});
