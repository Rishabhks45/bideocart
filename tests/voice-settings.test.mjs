import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openVoiceSettings } from '../server/voice-settings.mjs';

test('saved keys persist on disk but never enter public status; removal restores env fallback', async t=>{
  const dir = await mkdtemp(join(tmpdir(),'bideocart-key-test-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file = join(dir,'profile','keys.json');
  const env = {OPENAI_API_KEY:'fixture-env-key'};
  const settings = await openVoiceSettings(file,env);
  assert.equal(settings.state().providers.openai,true);
  assert.equal(settings.state().saved.openai,false);
  const state = await settings.update('openai','fixture-saved-key');
  assert.deepEqual(state.saved,{elevenlabs:false,openai:true});
  assert.ok(!JSON.stringify(state).includes('fixture'));
  if (process.platform !== 'win32') assert.equal((await stat(file)).mode & 0o777,0o600);
  const restarted = await openVoiceSettings(file,env);
  assert.equal(restarted.key('openai'),'fixture-saved-key');
  await restarted.update('elevenlabs','fixture-second-secret');
  await restarted.update('openai',undefined,true);
  assert.equal(restarted.key('openai'),'fixture-env-key');
  assert.equal(restarted.key('elevenlabs'),'fixture-second-secret');
  assert.ok(!(await readFile(file,'utf8')).includes('fixture-saved-key'));
  await assert.rejects(restarted.update('unknown','fixture-saved-key'),{status:400});
  await assert.rejects(restarted.update('openai','key\nwith\nlines'),{status:400});
});

test('reads voice provider keys from appsettings.json when env and saved keys are absent', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'bideocart-appsettings-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const { writeFile } = await import('node:fs/promises');
  const appFile = join(dir, 'appsettings.json');
  await writeFile(appFile, JSON.stringify({
    VoiceProviders: {
      ElevenLabs: { ApiKey: 'sk_test_from_appsettings' },
      OpenAI: { ApiKey: 'sk-proj-openai-appsettings' },
    },
  }));
  const settings = await openVoiceSettings(join(dir, 'missing.json'), {}, [appFile]);
  assert.equal(settings.key('elevenlabs'), 'sk_test_from_appsettings');
  assert.equal(settings.key('openai'), 'sk-proj-openai-appsettings');
  assert.deepEqual(settings.state().providers, { elevenlabs: true, openai: true });
  assert.deepEqual(settings.state().saved, { elevenlabs: false, openai: false });
});
