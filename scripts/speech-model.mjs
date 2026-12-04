import { createHash } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const SPEECH_MODEL = {
  name: 'ggml-base-q5_1.bin',
  url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-base-q5_1.bin',
  sha256: '422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898',
};

async function sha256(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

export async function speechModel(
  dir = process.env.GUIJAM_MODEL_CACHE || join(homedir(), '.cache', 'guijam'),
) {
  const file = join(dir, SPEECH_MODEL.name);
  if (existsSync(file) && (await sha256(file)) === SPEECH_MODEL.sha256) return file;
  await mkdir(dir, { recursive: true });
  const response = await fetch(SPEECH_MODEL.url);
  if (!response.ok) {
    throw new Error(`could not download the speech model: HTTP ${response.status}`);
  }
  const part = `${file}.${process.pid}.part`;
  await writeFile(part, Buffer.from(await response.arrayBuffer()));
  if ((await sha256(part)) !== SPEECH_MODEL.sha256) {
    await rm(part, { force: true });
    throw new Error(`the downloaded ${SPEECH_MODEL.name} does not match its SHA-256`);
  }
  await rename(part, file);
  return file;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  console.log(await speechModel());
}
