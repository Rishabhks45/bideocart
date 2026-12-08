import { execFile } from 'node:child_process';

// The companion accepts only signed little-endian PCM: mono, 24 kHz.
const maxBytes = 24_000 * 2 * 30 * 60;
const problem = (status, message) => Object.assign(new Error(message), {status});

export async function readProjectPcm(req) {
  if (req.headers['content-type'] !== 'application/octet-stream')
    throw problem(415, 'Use the Studio audio export button.');
  const declared = Number(req.headers['content-length']);
  if (declared > maxBytes) throw problem(413, 'Audio export is limited to 30 minutes per project.');
  const blocks = [];
  let size = 0;
  for await (const block of req) {
    size += block.length;
    if (size > maxBytes) throw problem(413, 'Audio export is limited to 30 minutes per project.');
    blocks.push(block);
  }
  if (!size || size % 2) throw problem(400, 'No valid project audio was provided.');
  return Buffer.concat(blocks, size);
}

export function encodeProjectMp3(pcm) {
  return new Promise((resolve, reject) => {
    const child = execFile('ffmpeg', [
      '-nostdin', '-v', 'error', '-f', 's16le', '-ar', '24000', '-ac', '1',
      '-i', 'pipe:0', '-map', '0:a:0', '-c:a', 'libmp3lame', '-b:a', '96k', '-f', 'mp3', 'pipe:1',
    ], { encoding: 'buffer', maxBuffer: 24 * 1024 * 1024, timeout: 50_000, windowsHide: true },
    (error, audio) => {
      if (error?.code === 'ENOENT') return reject(problem(503, 'Install FFmpeg and add it to PATH to download MP3.'));
      if (error || !audio.length) return reject(problem(422, 'Could not encode the MP3. Check that FFmpeg supports libmp3lame.'));
      resolve(audio);
    });
    child.stdin.on('error', () => { /* execFile reports the encoder failure. */ });
    child.stdin.end(pcm);
  });
}
