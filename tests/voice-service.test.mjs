import test from 'node:test';
import assert from 'node:assert/strict';
import { createVoiceService } from '../server/voice.mjs';

test('forwards only the requested line to the assigned provider voice', async () => {
    const seen = [];
    const v = createVoiceService('fixture-key', async (url, options) => {
        seen.push([url, options]);
        return new Response(new Uint8Array([1, 2, 3]), {headers: {'content-type':'audio/mpeg'}});
    });
    await v.test();
    const bytes = await v.synthesize({voiceId:'sudha-id', text:'चंदर, एक बात बोलें?'});
    assert.equal(seen[0][0], 'https://api.elevenlabs.io/v1/models');
    assert.equal(seen[1][0], 'https://api.elevenlabs.io/v1/text-to-speech/sudha-id?output_format=mp3_44100_128');
    assert.equal(seen[1][1].headers['xi-api-key'], 'fixture-key');
    assert.equal(seen[1][1].redirect, 'error');
    assert.deepEqual(JSON.parse(seen[1][1].body), {text:'चंदर, एक बात बोलें?',model_id:'eleven_multilingual_v2'});
    assert.deepEqual([...bytes],[1, 2, 3]);
});
test('missing, rejected and throttled keys are reported without credentials', async () => {
    await assert.rejects(createVoiceService('', async()=>assert.fail()).test(), {status:503});
    for (const [status,expected] of [[401,403],[429,429],[500,502]]) {
        const v=createVoiceService('fixture-key', async()=>new Response('fixture-key',{status}));
        await assert.rejects(v.test(), error=>error.status===expected && !error.message.includes('fixture-key'));
    }
});
test('rejects invalid voice and empty/oversize lines without hitting provider', async () => {
    const v=createVoiceService('fixture-key', async()=>assert.fail());
    for (const input of [{voiceId:'bad/id',text:'hello'},{voiceId:'voice',text:' '},{voiceId:'voice',text:'x'.repeat(501)}])
        await assert.rejects(v.synthesize(input),{status:400});
});
