import {
  Circle,
  CircleCheck,
  Eye,
  EyeOff,
  Frame,
  ImagePlus,
  Link2,
  LoaderCircle,
  Mic,
  Pencil,
  Redo2,
  Undo2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AnswerPanel } from './AnswerPanel';
import { ACCEPTED_TYPES, type Attachment, imageFiles, MAX_ATTACHMENTS } from './attachments';
import { ContentEditor, hasTextContent } from './ContentEditor';
import type { Controller, ProgressStep, Selection, WidgetState } from './controller';
import { DelayedTip } from './DelayedTip';
import { Button } from './figui/button';
import { cn } from './figui/cn';
import { INPUT_BASE_CLASS } from './figui/text-input';
import {
  formatElapsed,
  linksIn,
  MAX_FRAMES,
  MAX_LINKS,
  showsSketchToggle,
  stillWorking,
} from './model';
import { Popover, PopoverHeader, SKETCH_LABEL } from './Popover';
import { type Store, useStore } from './store';
import { TicketField } from './TicketField';
import { VariantsPanel } from './VariantsPanel';
import type { VoiceState } from './voice-session';

interface PanelProps {
  store: Store<WidgetState>;
  controller: Controller;
}

function StepIcon({ state }: { state: ProgressStep['state'] }) {
  if (state === 'done') {
    return <CircleCheck aria-hidden="true" className="size-4 flex-none text-green-600" />;
  }
  if (state === 'active') {
    return (
      <LoaderCircle
        aria-hidden="true"
        data-spinner=""
        className="size-4 flex-none animate-spin text-blue-500"
      />
    );
  }
  return <Circle aria-hidden="true" className="size-4 flex-none text-grey-300" />;
}

function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return now;
}

function Progress({
  steps,
  stepSince,
  now,
}: {
  steps: readonly ProgressStep[];
  stepSince: number | null;
  now: number;
}) {
  return (
    <ol aria-label="Progress" className="flex flex-col gap-1.5">
      {steps.map((step) => (
        <li
          key={step.label}
          data-state={step.state}
          className={cn(
            'typography-body-small flex items-start gap-2',
            step.state === 'pending' ? 'text-grey-400' : 'text-grey-800',
          )}
        >
          <StepIcon state={step.state} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="flex items-baseline justify-between gap-2">
              <span data-step-label="">{step.label}</span>
              {step.state === 'active' && stepSince !== null ? (
                <span data-step-elapsed="" className="flex-none text-grey-500 tabular-nums">
                  {formatElapsed(now - stepSince)}
                </span>
              ) : null}
            </span>
            {step.state === 'active' && step.detail ? (
              <span data-step-detail="" className="text-grey-500">
                {step.detail}
              </span>
            ) : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

const ARRIVING = ['first', 'second', 'third', 'fourth'] as const;

const VOICE_STATUS: Record<VoiceState['phase'], string> = {
  starting: 'Waiting for the microphone',
  listening: 'Listening',
  countdown: 'Sending in 1s',
  transcribing: 'Transcribing',
};

const VOICE_LABEL: Record<VoiceState['phase'] | 'idle', string> = {
  idle: 'Speak your prompt',
  starting: 'Cancel voice input',
  listening: 'Stop and send',
  countdown: 'Stop and send',
  transcribing: 'Transcribing',
};

function ImagesArriving({ count }: { count: number }) {
  return (
    <ul aria-label="Adding the ticket's images" className="m-0 flex list-none gap-1.5 p-0">
      {ARRIVING.slice(0, count).map((slot) => (
        <li
          key={slot}
          className="grid size-11 place-items-center rounded-md bg-grey-100 ring-1 ring-black-100"
        >
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin text-blue-500" />
        </li>
      ))}
    </ul>
  );
}

function Thumbnails({
  attachments,
  disabled,
  controller,
}: {
  attachments: readonly Attachment[];
  disabled: boolean;
  controller: Controller;
}) {
  if (attachments.length === 0) return null;
  return (
    <ul aria-label="Attached images" className="m-0 flex list-none flex-wrap gap-1.5 p-0">
      {attachments.map((attachment, index) => (
        <li key={attachment.id} className="relative">
          <img
            src={`data:${attachment.mediaType};base64,${attachment.base64}`}
            alt={`Attachment ${index + 1}: ${attachment.name}`}
            className="size-11 rounded-md object-cover ring-1 ring-black-100"
          />
          <button
            type="button"
            aria-label={`Remove image ${index + 1}`}
            disabled={disabled}
            onClick={() => controller.removeAttachment(attachment.id)}
            className="absolute -top-1.5 -right-1.5 grid size-4 cursor-pointer place-items-center rounded-full border-0 bg-grey-900 p-0 text-white-1000 disabled:hidden"
          >
            <X aria-hidden="true" className="size-3" />
          </button>
        </li>
      ))}
    </ul>
  );
}

function TargetList({
  targets,
  editable,
  controller,
}: {
  targets: readonly Selection[];
  editable: boolean;
  controller: Controller;
}) {
  return (
    <section aria-label="Selected components" className="mb-2 flex flex-col gap-1">
      <p className="typography-body-small m-0 text-grey-500">{`${targets.length} components`}</p>
      <ul className="m-0 flex list-none flex-wrap gap-1 p-0">
        {targets.map((target) => {
          const place = `${target.file.split('/').at(-1)}:${target.line}`;
          return (
            <li
              key={target.src}
              title={target.src}
              className="typography-body-small flex max-w-full items-center gap-1 rounded-full bg-blue-100 py-0.5 pr-1 pl-2 text-blue-800"
            >
              <span className="truncate">{place}</span>
              {editable ? (
                <button
                  type="button"
                  aria-label={`Remove ${place}`}
                  onClick={() => controller.removeTarget(target.src)}
                  className="grid size-4 cursor-pointer place-items-center rounded-full border-0 bg-transparent p-0 text-blue-800 hover:bg-blue-200"
                >
                  <X aria-hidden="true" className="size-3" />
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function LinkChips({ prompt }: { prompt: string }) {
  const { links, skipped, frames, framesSkipped } = linksIn(prompt);
  if (links.length === 0 && frames.length === 0) return null;
  const notes = [
    ...frames.flatMap((frame) => (frame.problem ? [frame.problem] : [])),
    ...(framesSkipped > 0 ? [`Only the first ${MAX_FRAMES} Figma frames are read.`] : []),
    ...(skipped > 0 ? [`Only the first ${MAX_LINKS} links are read.`] : []),
  ];
  return (
    <div className="flex flex-col gap-1">
      <ul aria-label="Links GUIJam will read" className="m-0 flex list-none flex-wrap gap-1 p-0">
        {[...frames, ...links].map((link) => {
          const Icon = frames.includes(link) ? Frame : Link2;
          return (
            <li
              key={link.href}
              title={link.href}
              className="typography-body-small flex max-w-full items-center gap-1 rounded-full bg-grey-100 px-2 py-0.5 text-grey-600"
            >
              <Icon aria-hidden="true" className="size-3 shrink-0" />
              <span className="truncate">{link.label}</span>
            </li>
          );
        })}
      </ul>
      {notes.map((note) => (
        <p key={note} role="note" className="typography-body-small m-0 text-grey-500">
          {note}
        </p>
      ))}
    </div>
  );
}

export function PromptPanel({ store, controller }: PanelProps) {
  const selection = useStore(store, (state) => state.selection);
  const anchor = useStore(store, (state) => state.anchor);
  const style = useStore(store, (state) => state.style);
  const job = useStore(store, (state) => state.jobs.find((entry) => entry.id === state.focus));
  const busy = useStore(store, (state) => state.busy);
  const gone = useStore(store, (state) => state.selectionGone);
  const draft = useStore(store, (state) => state.draft);
  const finetuned = useStore(store, (state) => state.preview);
  const filling = useStore(store, (state) =>
    state.ticketLoading?.fills ? state.ticketLoading : null,
  );
  const voice = useStore(store, (state) => state.voice);
  const voiceNote = useStore(store, (state) => state.voiceNote);
  const now = useNow(job?.generation.status === 'running');
  const picker = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  if (!selection || !anchor || !job) return null;
  const { generation, sketch } = job;
  const sketched = sketch !== null;
  const over = sketch?.element !== undefined;
  const strokes = sketch?.strokes.length ?? 0;
  const undone = sketch?.undone.length ?? 0;
  const { prompt, status, steps, error } = generation;
  const targets = [job.target, ...job.also];
  const grouped = targets.length > 1;
  const reused = targets.filter((target) => target.instances > 1);
  const answered =
    status === 'ready' && generation.answer !== null && generation.variants.length === 0;
  const arriving = status === 'running' && generation.variants.length > 0;
  const sketchToggleLabel = job.sketchHidden ? 'Show sketch' : 'Hide sketch';
  const spoken = voice?.jobId === job.id ? voice : null;
  const recording = spoken?.phase === 'listening' || spoken?.phase === 'countdown';
  const transcribing = spoken?.phase === 'transcribing';
  const badge = answered
    ? 'Answer'
    : status === 'ready'
      ? 'Variants'
      : status === 'running'
        ? 'Generating'
        : sketched
          ? 'Sketch'
          : 'Ask AI';

  return (
    <Popover
      label={`Ask AI ${selection.file}`}
      anchor={anchor}
      at={job.panelAt}
      onMove={controller.movePanel}
    >
      <PopoverHeader
        tag={style?.tag}
        badge={badge}
        number={job.number}
        selection={selection}
        controller={controller}
      >
        {showsSketchToggle(job) ? (
          <DelayedTip text={sketchToggleLabel}>
            <Button
              variant="ghost"
              size="icon"
              aria-label={sketchToggleLabel}
              onClick={controller.toggleSketch}
            >
              {job.sketchHidden ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
            </Button>
          </DelayedTip>
        ) : null}
      </PopoverHeader>
      {grouped ? (
        <TargetList
          targets={targets}
          editable={status === 'idle' && generation.variants.length === 0}
          controller={controller}
        />
      ) : null}
      {reused.length > 0 ? (
        <p
          role="note"
          className="typography-body-small mb-2 rounded-md bg-blue-100 p-2 text-blue-800"
        >
          {grouped
            ? `${reused.length === 1 ? 'One of these is' : 'Some of these are'} used more than once on this page. Changes apply to every instance.`
            : `Used ${selection.instances}× on this page. Style changes apply to every copy. Content changes apply to this one.`}
        </p>
      ) : null}
      {status === 'idle' || job.ticket ? (
        <TicketField
          store={store}
          controller={controller}
          ticket={job.ticket}
          prompt={status === 'idle' && generation.variants.length === 0}
          report={false}
        />
      ) : null}
      {answered ? (
        <AnswerPanel generation={generation} controller={controller} />
      ) : status === 'ready' || arriving ? (
        <VariantsPanel
          generation={generation}
          gone={gone}
          busy={busy}
          installing={job.installing}
          installError={job.installError}
          controller={controller}
        />
      ) : (
        <form
          className={cn(
            'flex flex-col gap-2 rounded-md',
            dragging && 'outline-2 outline-offset-2 outline-blue-500 outline-dashed',
          )}
          onSubmit={(event) => {
            event.preventDefault();
            if (recording) controller.finishVoice();
            else void controller.generate();
          }}
          onDragOver={(event) => {
            if (status === 'running' || !event.dataTransfer.types.includes('Files')) return;
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            if (status === 'running' || event.dataTransfer.files.length === 0) return;
            event.preventDefault();
            setDragging(false);
            void controller.attach([...event.dataTransfer.files]);
          }}
        >
          {!sketched &&
          !grouped &&
          status === 'idle' &&
          style?.content &&
          hasTextContent(style.content) ? (
            <div className="flex flex-col gap-1 rounded-md px-2 pb-2 ring-1 ring-grey-100">
              <ContentEditor parts={style.content} draft={draft} controller={controller} />
              {draft.content || draft.source ? (
                <div className="flex items-center justify-end gap-2">
                  <span className="typography-body-small mr-auto text-orange-600">Unsaved</span>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void controller.revert()}
                  >
                    Revert
                  </Button>
                  <Button
                    type="button"
                    disabled={finetuned === null || busy}
                    onClick={() => void controller.apply()}
                  >
                    Apply text
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
          {over && status === 'idle' ? (
            <p
              role="note"
              className="typography-body-small m-0 rounded-md bg-blue-100 p-2 text-blue-800"
            >
              Sketch anywhere on the page now, then describe it below.
            </p>
          ) : null}
          <div className="relative">
            <textarea
              aria-label="Describe the change"
              aria-busy={filling !== null}
              placeholder={
                recording
                  ? 'Listening'
                  : sketched
                    ? 'Describe what you sketched'
                    : 'Make it pill-shaped and darker'
              }
              rows={3}
              value={prompt}
              disabled={status === 'running' || filling !== null || transcribing}
              className={cn(INPUT_BASE_CLASS, 'h-auto resize-none py-1.5')}
              onChange={(event) => controller.setPrompt(event.target.value)}
              onPaste={(event) => {
                const images = imageFiles(event.clipboardData.files);
                if (images.length === 0) return;
                event.preventDefault();
                void controller.attach(images);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
            />
            {filling ? (
              <div
                aria-hidden="true"
                className="typography-body-small absolute inset-0 flex items-center justify-center gap-2 rounded-md bg-grey-100/90 text-blue-900"
              >
                <LoaderCircle className="size-4 animate-spin text-blue-500" />
                {`Filling in from ${filling.key}…`}
              </div>
            ) : null}
          </div>
          {spoken ? (
            <p
              role="status"
              data-voice={spoken.phase}
              className={cn(
                'typography-body-small m-0 text-grey-500',
                spoken.phase === 'countdown' && 'animate-pulse text-red-700',
              )}
            >
              {VOICE_STATUS[spoken.phase]}
            </p>
          ) : null}
          {voiceNote ? (
            <p role="alert" className="typography-body-small m-0 text-red-700">
              {voiceNote.message}
              {voiceNote.action ? (
                <span className="block text-grey-600">{voiceNote.action}</span>
              ) : null}
            </p>
          ) : null}
          <LinkChips prompt={prompt} />
          <Thumbnails
            attachments={job.attachments}
            disabled={status === 'running'}
            controller={controller}
          />
          {filling && filling.images > 0 ? <ImagesArriving count={filling.images} /> : null}
          {job.attachError ? (
            <p role="alert" className="typography-body-small m-0 text-red-700">
              {job.attachError}
            </p>
          ) : null}
          <input
            ref={picker}
            type="file"
            accept={ACCEPTED_TYPES.join(',')}
            multiple
            hidden
            aria-label="Choose images"
            onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              event.target.value = '';
              void controller.attach(files);
            }}
          />
          {status === 'running' && steps.length > 0 ? (
            <Progress steps={steps} stepSince={generation.stepSince} now={now} />
          ) : null}
          {error ? (
            <div
              role="alert"
              className="typography-body-small rounded-md bg-red-100 p-2 text-red-800"
            >
              {error.message}
              {error.action ? <span className="block text-red-700">{error.action}</span> : null}
            </div>
          ) : null}
          <footer className="flex items-center justify-end gap-2">
            {status === 'running' ? (
              <>
                <span
                  role="status"
                  className="typography-body-small mr-auto min-w-0 flex-1 text-grey-500"
                >
                  {stillWorking(now - (generation.startedAt ?? now), generation.timeoutMs, {
                    sketch: strokes > 0,
                    images: job.attachments.length,
                    links: linksIn(prompt).links.length,
                    expectedMs: generation.expectedMs,
                  })}
                </span>
                <Button
                  key="cancel"
                  type="button"
                  variant="secondary"
                  onClick={() => void controller.cancelGeneration()}
                >
                  Cancel
                </Button>
              </>
            ) : (
              <>
                <span className="mr-auto flex items-center gap-1">
                  {strokes > 0 || undone > 0 ? (
                    <>
                      <Button
                        key="undo"
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Undo stroke"
                        title="Undo stroke (Ctrl+Z)"
                        disabled={strokes === 0}
                        onClick={() => controller.undoSketch()}
                      >
                        <Undo2 aria-hidden="true" />
                      </Button>
                      <Button
                        key="redo"
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Redo stroke"
                        title="Redo stroke (Ctrl+Y)"
                        disabled={undone === 0}
                        onClick={() => controller.redoSketch()}
                      >
                        <Redo2 aria-hidden="true" />
                      </Button>
                    </>
                  ) : null}
                  {sketched && (!over || strokes > 0) ? (
                    <Button
                      key="clear"
                      type="button"
                      variant="secondary"
                      onClick={() =>
                        over ? controller.clearSketch() : void controller.discardJob()
                      }
                    >
                      Clear sketch
                    </Button>
                  ) : null}
                  {!sketched && job.strokes.length === 0 && !grouped ? (
                    <Button
                      key="sketch"
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={SKETCH_LABEL}
                      title={SKETCH_LABEL}
                      onClick={() => void controller.startSketch()}
                    >
                      <Pencil aria-hidden="true" />
                    </Button>
                  ) : null}
                  <Button
                    key="attach"
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Add image"
                    title={`Add inspiration images (up to ${MAX_ATTACHMENTS}). You can also paste or drop them.`}
                    disabled={job.attachments.length >= MAX_ATTACHMENTS}
                    onClick={() => picker.current?.click()}
                  >
                    <ImagePlus aria-hidden="true" />
                  </Button>
                  <Button
                    key="voice"
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={VOICE_LABEL[spoken?.phase ?? 'idle']}
                    title={
                      spoken
                        ? VOICE_LABEL[spoken.phase]
                        : 'Speak your prompt. It sends when you stop talking.'
                    }
                    aria-pressed={spoken !== null}
                    disabled={
                      filling !== null || transcribing || (voice !== null && spoken === null)
                    }
                    className={cn(spoken && 'text-red-700')}
                    style={
                      spoken
                        ? { boxShadow: `0 0 0 ${spoken.level}px rgb(220 38 38 / 0.3)` }
                        : undefined
                    }
                    onClick={controller.toggleVoice}
                  >
                    {transcribing ? (
                      <LoaderCircle aria-hidden="true" className="animate-spin" />
                    ) : (
                      <Mic aria-hidden="true" />
                    )}
                  </Button>
                </span>
                <Button
                  key="generate"
                  type="submit"
                  disabled={(prompt.trim() === '' && !recording) || transcribing}
                >
                  {error ? 'Retry' : 'Generate'}
                </Button>
              </>
            )}
          </footer>
        </form>
      )}
    </Popover>
  );
}
