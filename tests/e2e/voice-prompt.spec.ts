import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Locator, type Page, test } from '@playwright/test';
import {
  GJD_BINARY,
  requireDaemonBinary,
  stopDaemon,
  waitForDaemon,
  widgetRequests,
} from './support/daemon.js';
import {
  FIXTURE_DIR,
  type FixtureServer,
  fixturePath,
  openFixture,
  startFixtureServer,
} from './support/fixture.js';
import { searchPath } from './support/process.js';

const FAKE_CLI_DIR = fileURLToPath(new URL('../fake-cli/', import.meta.url));
const ORDER_BUTTON = fixturePath('src/components/OrderButton.tsx');
const ORDER_BUTTON_REF = { file: 'src/components/OrderButton.tsx', line: 3, column: 5 };
const SPOKEN = /^make it .+ more premium\.?$/i;
const SPOKEN_CLIP = fileURLToPath(new URL('./fixtures/spoken-prompt.wav', import.meta.url));
const MODEL_SCRIPT = fileURLToPath(new URL('../../scripts/speech-model.mjs', import.meta.url));
const AUDIO_DONE_MS = 6_000;
const CLIP_RATE = 16_000;
const RATE = 48_000;

function spokenWav(): string {
  const clip = readFileSync(SPOKEN_CLIP).subarray(44);
  const step = RATE / CLIP_RATE;
  const speech = Buffer.alloc(clip.length * step);
  for (let index = 0; index < speech.length / 2; index++) {
    const at = Math.floor(index / step);
    const next = Math.min(at + 1, clip.length / 2 - 1);
    const mix = (index % step) / step;
    const sample = clip.readInt16LE(at * 2) * (1 - mix) + clip.readInt16LE(next * 2) * mix;
    speech.writeInt16LE(Math.round(sample), index * 2);
  }
  const data = Buffer.concat([Buffer.alloc(RATE * 0.6 * 2), speech, Buffer.alloc(RATE * 5 * 2)]);
  const wav = Buffer.alloc(44);
  wav.write('RIFF', 0, 'latin1');
  wav.writeUInt32LE(36 + data.length, 4);
  wav.write('WAVEfmt ', 8, 'latin1');
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(RATE, 24);
  wav.writeUInt32LE(RATE * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36, 'latin1');
  wav.writeUInt32LE(data.length, 40);
  const file = join(tmpdir(), `guijam-e2e-voice-${process.pid}.wav`);
  writeFileSync(file, Buffer.concat([wav, data]));
  return file;
}

test.use({
  launchOptions: {
    args: [
      '--disable-audio-output',
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-audio-capture=${spokenWav()}%noloop`,
    ],
  },
});

let fixture: FixtureServer;
let original: string;
let configHome: string;
let cachedModel: string;
let model: string;
let cliLog: string;
const savedEnv = { PATH: process.env.PATH, XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME };

async function lines<T>(file: string): Promise<T[]> {
  const text = await readFile(file, 'utf8').catch(() => '');
  return text
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as T);
}

async function circle(page: Page, element: Locator): Promise<void> {
  const box = await element.boundingBox();
  if (!box) throw new Error('the element is not visible');
  const left = box.x - 18;
  const right = box.x + box.width + 18;
  const top = box.y - 14;
  const bottom = box.y + box.height + 14;
  await page.mouse.move(left, top + 10);
  await page.mouse.down();
  for (const [x, y] of [
    [left + 30, top],
    [right, top + 6],
    [right - 4, bottom],
    [left + 6, bottom - 2],
    [left, top + 14],
  ] as const) {
    await page.mouse.move(x, y, { steps: 6 });
  }
  await page.mouse.up();
}

async function openPrompt(page: Page): Promise<Locator> {
  await openFixture(page, fixture.url);
  const draw = page.getByRole('toolbar', { name: 'GUIJam' }).getByRole('button', { name: 'Draw' });
  await draw.click();
  await circle(page, page.getByRole('button', { name: 'Order now' }));
  return page.getByRole('dialog', { name: 'Ask AI src/components/OrderButton.tsx' });
}

async function installModel(): Promise<void> {
  await copyFile(cachedModel, model);
}

test.beforeAll(async () => {
  await requireDaemonBinary();
  await stopDaemon(FIXTURE_DIR);
  cachedModel = execFileSync(process.execPath, [MODEL_SCRIPT], { encoding: 'utf8' }).trim();
  configHome = await mkdtemp(join(tmpdir(), 'guijam-voice-'));
  model = join(configHome, 'speech-model.bin');
  cliLog = join(configHome, 'runs.jsonl');
  process.env.GUIJAM_GJD_BIN = GJD_BINARY;
  process.env.GUIJAM_SPEECH_MODEL = model;
  process.env.GUIJAM_FAKE_CLAUDE_LOG = cliLog;
  process.env.XDG_CONFIG_HOME = configHome;
  process.env.PATH = searchPath(FAKE_CLI_DIR, savedEnv.PATH);
  fixture = await startFixtureServer();
  original = await readFile(ORDER_BUTTON, 'utf8');
  await waitForDaemon(widgetRequests(fixture.api), ORDER_BUTTON_REF);
});

test.afterEach(async () => {
  if ((await readFile(ORDER_BUTTON, 'utf8')) !== original) await writeFile(ORDER_BUTTON, original);
  await rm(model, { force: true });
  await rm(cliLog, { force: true });
});

test.afterAll(async () => {
  await fixture?.server.close();
  await stopDaemon(FIXTURE_DIR);
  for (const name of ['GUIJAM_GJD_BIN', 'GUIJAM_SPEECH_MODEL', 'GUIJAM_FAKE_CLAUDE_LOG']) {
    delete process.env[name];
  }
  process.env.PATH = savedEnv.PATH;
  process.env.XDG_CONFIG_HOME = savedEnv.XDG_CONFIG_HOME;
  await rm(configHome, { recursive: true, force: true });
});

test('a spoken prompt is transcribed and sent once the developer stops talking', async ({
  page,
}) => {
  await installModel();
  const prompt = await openPrompt(page);

  await prompt.getByRole('button', { name: 'Speak your prompt' }).click();
  const status = prompt.getByRole('status');
  await expect(status).toHaveText('Listening');
  await expect(prompt.getByRole('button', { name: 'Stop and send' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(status).toHaveText('Sending in 1s', { timeout: 8_000 });

  const variants = prompt.getByRole('region', { name: 'Variants' });
  await expect(variants.getByRole('group', { name: 'Pick a variant' })).toBeVisible({
    timeout: 20_000,
  });

  const generated = await lines<{ request?: string }>(cliLog);
  expect(generated).toHaveLength(3);
  for (const run of generated) expect(run.request).toMatch(SPOKEN);
});

test('Esc stops listening without sending and keeps the panel open', async ({ page }) => {
  await installModel();
  const prompt = await openPrompt(page);
  await prompt.getByRole('textbox', { name: 'Describe the change' }).fill('Darker');

  await prompt.getByRole('button', { name: 'Speak your prompt' }).click();
  await expect(prompt.getByRole('status')).toHaveText('Listening');
  await page.keyboard.press('Escape');

  await expect(prompt.getByRole('status')).toHaveCount(0);
  await page.waitForTimeout(AUDIO_DONE_MS);
  await expect(prompt).toBeVisible();
  await expect(prompt.getByRole('textbox', { name: 'Describe the change' })).toHaveValue('Darker');
  expect(await lines(cliLog)).toEqual([]);
});

test('typing while listening hands the prompt back without sending', async ({ page }) => {
  await installModel();
  const prompt = await openPrompt(page);

  await prompt.getByRole('button', { name: 'Speak your prompt' }).click();
  await expect(prompt.getByRole('status')).toHaveText('Listening');
  await prompt.getByRole('textbox', { name: 'Describe the change' }).pressSequentially('Rounder');

  await expect(prompt.getByRole('status')).toHaveCount(0);
  await page.waitForTimeout(AUDIO_DONE_MS);
  await expect(prompt.getByRole('textbox', { name: 'Describe the change' })).toHaveValue('Rounder');
  expect(await lines(cliLog)).toEqual([]);
});

test('without the speech model the panel says how to get it', async ({ page }) => {
  const prompt = await openPrompt(page);

  await prompt.getByRole('button', { name: 'Speak your prompt' }).click();

  const alert = prompt.getByRole('alert');
  await expect(alert).toContainText("GUIJam's speech model is missing.", { timeout: 15_000 });
  await expect(alert).toContainText('Reinstall guijam, or run: npx guijam speech setup');
  await expect(prompt.getByRole('button', { name: 'Speak your prompt' })).toBeEnabled();
  expect(await lines(cliLog)).toEqual([]);
});
