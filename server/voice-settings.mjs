import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';

const providers = ['elevenlabs', 'openai'];
const localDirectory = process.platform === 'win32' && process.env.LOCALAPPDATA
  ? join(process.env.LOCALAPPDATA, 'Bideocart') : join(homedir(), '.bideocart');
export const defaultVoiceSettingsFile = join(localDirectory, 'voice-settings.json');
export const defaultAppSettingsFiles = [
  'appsettings.json',
  'appsettings.Development.json',
  'appsettings.Local.json',
  'src/Bideocart.Server/appsettings.json',
  'src/Bideocart.Server/appsettings.Development.json',
  'src/Bideocart.Server/appsettings.Local.json',
];

function fail(status, message) { return Object.assign(new Error(message),{status}); }
function validKey(key) { return typeof key === 'string' && /^[\x21-\x7e]{8,512}$/.test(key); }

async function loadAppSettingsKeys(files) {
  const result = {};
  for (const file of files) {
    try {
      const data = JSON.parse(await readFile(file, 'utf8'));
      if (!data || typeof data !== 'object' || Array.isArray(data)) continue;
      const eleven = data.VoiceProviders?.ElevenLabs?.ApiKey ?? data.ElevenLabs?.ApiKey ?? data.ELEVENLABS_API_KEY;
      const openai = data.VoiceProviders?.OpenAI?.ApiKey ?? data.OpenAI?.ApiKey ?? data.OPENAI_API_KEY;
      if (typeof eleven === 'string' && eleven.trim()) result.elevenlabs = eleven.trim();
      if (typeof openai === 'string' && openai.trim()) result.openai = openai.trim();
    } catch (error) {
      if (error.code !== 'ENOENT') continue;
    }
  }
  return result;
}

export async function openVoiceSettings(file, env = process.env, appSettingsFiles = defaultAppSettingsFiles) {
  let saved = {};
  let pending = false;
  try {
    const loaded = JSON.parse(await readFile(file,'utf8'));
    if (!loaded || typeof loaded !== 'object' || Array.isArray(loaded))
      throw new Error('Invalid voice settings file.');
    saved = Object.fromEntries(providers.filter(p=>validKey(loaded[p])).map(p=>[p,loaded[p]]));
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error('Could not read the local voice settings file.');
  }
  const appKeys = await loadAppSettingsKeys(appSettingsFiles);
  const envKey = provider => ((provider === 'openai' ? env.OPENAI_API_KEY : env.ELEVENLABS_API_KEY)?.trim() || appKeys[provider]);
  const key = provider => saved[provider] ?? envKey(provider);
  const state = () => ({
    configured: Boolean(key('elevenlabs')),
    providers: Object.fromEntries(providers.map(p=>[p,Boolean(key(p))])),
    saved: Object.fromEntries(providers.map(p=>[p,Boolean(saved[p])])),
  });
  async function update(provider, value, remove = false) {
    if (!providers.includes(provider)) throw fail(400,'Choose a supported voice provider.');
    if (!remove) {
      value = typeof value === 'string' ? value.trim() : value;
      if (!validKey(value)) throw fail(400,'Enter a valid API key without spaces.');
    }
    if (pending) throw fail(409,'Another key update is in progress. Try again.');
    pending = true;
    const temp = file + '.' + randomUUID() + '.tmp';
    try {
      const next = {...saved};
      if (remove) delete next[provider];
      else next[provider] = value;
      await mkdir(dirname(file), {recursive:true,mode:0o700});
      await writeFile(temp, JSON.stringify(next), {mode:0o600,flag:'wx'});
      await rename(temp,file);
      saved = next;
      return state();
    } catch {
      throw fail(500,'Could not save the key on this computer.');
    } finally {
      await unlink(temp).catch(()=>{});
      pending = false;
    }
  }
  return {key,state,update};
}
