import { createVoiceGate, type VoiceGate } from './voice';

export interface Microphone {
  take(span: { start: number; end: number }): Promise<Uint8Array>;
  close(): void;
}

export interface VoiceState {
  jobId: string;
  phase: 'starting' | 'listening' | 'countdown' | 'transcribing';
  level: number;
}

export interface VoiceNote {
  message: string;
  action?: string;
}

export type Spoken = { text: string } | VoiceNote;

export interface VoiceDeps {
  open(onChunk: (level: number, ms: number) => void): Promise<Microphone>;
  transcribe(jobId: string, wav: Uint8Array): Promise<Spoken>;
  write(jobId: string, text: string): void;
  send(jobId: string): void;
  show(state: VoiceState | null, note: VoiceNote | null): void;
}

const NOTHING_HEARD: VoiceNote = { message: "Didn't hear anything. Try again." };
const NO_WORDS: VoiceNote = { message: "Didn't catch that. Try again." };
export const NO_SOUND: VoiceNote = {
  message: "GUIJam isn't getting any sound from the microphone.",
  action: 'Check your sound settings, then try again.',
};
const LEVEL_STEPS = 4;
const NO_SOUND_MS = 2_000;

function micProblem(error: unknown): VoiceNote {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return { message: 'Microphone access is blocked. Allow it for this site, then try again.' };
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return { message: 'No microphone found.' };
  }
  if (name === 'NotReadableError') return { message: 'The microphone is in use by another app.' };
  return {
    message: 'GUIJam could not open the microphone.',
    action: 'Voice input needs the page on localhost or https.',
  };
}

interface Session {
  state: VoiceState;
  gate: VoiceGate;
  mic: Microphone | null;
  quiet: ReturnType<typeof setTimeout> | undefined;
}

export function createVoice(deps: VoiceDeps) {
  let session: Session | null = null;

  function update(mine: Session, change: Partial<VoiceState>): void {
    mine.state = { ...mine.state, ...change };
    deps.show(mine.state, null);
  }

  function end(mine: Session, note: VoiceNote | null): void {
    if (session !== mine) return;
    session = null;
    clearTimeout(mine.quiet);
    mine.mic?.close();
    deps.show(null, note);
  }

  function watch(mine: Session): void {
    clearTimeout(mine.quiet);
    mine.quiet = setTimeout(() => end(mine, NO_SOUND), NO_SOUND_MS);
  }

  function hear(mine: Session, level: number, ms: number): void {
    if (session !== mine || mine.state.phase === 'transcribing') return;
    watch(mine);
    const phase = mine.gate.push(level, ms);
    if (phase === 'done') {
      void finish();
      return;
    }
    if (phase === 'nothing') {
      end(mine, NOTHING_HEARD);
      return;
    }
    const meter = Math.min(LEVEL_STEPS, Math.round(level * 20));
    if (phase !== mine.state.phase || meter !== mine.state.level) {
      update(mine, { phase, level: meter });
    }
  }

  async function start(jobId: string): Promise<void> {
    if (session) return;
    const mine: Session = {
      state: { jobId, phase: 'starting', level: 0 },
      gate: createVoiceGate(),
      mic: null,
      quiet: undefined,
    };
    session = mine;
    deps.show(mine.state, null);
    let mic: Microphone;
    try {
      mic = await deps.open((level, ms) => hear(mine, level, ms));
    } catch (error) {
      end(mine, micProblem(error));
      return;
    }
    if (session !== mine) {
      mic.close();
      return;
    }
    mine.mic = mic;
    watch(mine);
    update(mine, { phase: 'listening' });
  }

  async function finish(): Promise<void> {
    const mine = session;
    if (!mine?.mic || mine.state.phase === 'transcribing') return;
    const span = mine.gate.span();
    if (!span) {
      end(mine, NOTHING_HEARD);
      return;
    }
    clearTimeout(mine.quiet);
    update(mine, { phase: 'transcribing', level: 0 });
    let wav: Uint8Array;
    try {
      wav = await mine.mic.take(span);
    } catch {
      end(mine, { message: 'GUIJam could not prepare the recording.' });
      return;
    }
    if (session !== mine) return;
    let spoken: Spoken;
    try {
      spoken = await deps.transcribe(mine.state.jobId, wav);
    } catch {
      spoken = { message: 'GUIJam could not transcribe that.' };
    }
    if (session !== mine) return;
    if (!('text' in spoken)) {
      end(mine, spoken);
      return;
    }
    if (spoken.text === '') {
      end(mine, NO_WORDS);
      return;
    }
    end(mine, null);
    deps.write(mine.state.jobId, spoken.text);
    deps.send(mine.state.jobId);
  }

  return {
    start: (jobId: string) => void start(jobId),
    finish: () => void finish(),
    cancel(): void {
      if (session) end(session, null);
    },
    toggle(jobId: string): void {
      if (!session) void start(jobId);
      else if (session.state.phase === 'starting') end(session, null);
      else void finish();
    },
  };
}
