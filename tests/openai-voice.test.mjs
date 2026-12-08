import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createOpenAIVoiceService } from '../server/openai-voice.mjs';

function fixture(status = 'completed') {
  const seen = [], pcm = Buffer.from([64, 0, 0, 255]);
  let closed = false;
  const service = createOpenAIVoiceService('fixture-key', (url, options) => {
    assert.equal(url, 'wss://api.openai.com/v1/realtime?model=gpt-realtime-2.1-mini');
    assert.equal(options.headers.Authorization, 'Bearer fixture-key');
    assert.equal(options.followRedirects, false);
    const socket = new EventEmitter();
    const emit = (type, data) => queueMicrotask(() => socket.emit('message', Buffer.from(JSON.stringify({type, ...data}))));
    socket.send = raw => {
      const event = JSON.parse(raw);
      seen.push(event);
      if (event.type === 'session.update') emit('session.updated');
      if (event.type === 'response.create') {
        for (const part of [pcm.subarray(0,2), pcm.subarray(2)]) emit('response.output_audio.delta', {delta:part.toString('base64')});
        emit('response.done', {response:{status}});
      }
    };
    socket.close = () => { closed = true; socket.emit('close'); };
    queueMicrotask(() => socket.emit('open'));
    return socket;
  });
  return { service, seen, pcm, closed:()=>closed };
}

test('OpenAI reads the selected line in the selected voice and returns a PCM WAV', async () => {
  const {service, seen, pcm, closed} = fixture();
  const text = 'चंदर, एक बात बोलें?';
  const wav = await service.synthesize({voiceId:'coral',text});
  assert.deepEqual(seen.map(x=>x.type), ['session.update','conversation.item.create','response.create']);
  assert.equal(seen[0].session.audio.output.voice, 'coral');
  assert.deepEqual(seen[1].item.content, [{type:'input_text',text}]);
  assert.equal(wav.toString('ascii',0,4),'RIFF');
  assert.equal(wav.readUInt32LE(24),24000);
  assert.equal(wav.readUInt16LE(22),1);
  assert.equal(wav.readUInt32LE(40),pcm.length);
  assert.deepEqual(wav.subarray(44),pcm);
  assert.equal(closed(),true);
});

test('OpenAI connection test sends no dialogue or generation request', async () => {
  const {service,seen,closed} = fixture();
  await service.test();
  assert.deepEqual(seen.map(x=>x.type),['session.update']);
  assert.equal(closed(),true);
});

test('OpenAI rejects invalid voices, missing keys and partial audio', async () => {
  const never = () => assert.fail('should not connect');
  await assert.rejects(createOpenAIVoiceService('',never).test(),{status:503});
  await assert.rejects(createOpenAIVoiceService('fixture-key',never).synthesize({voiceId:'bad',text:'Hello'}),{status:400});
  await assert.rejects(fixture('incomplete').service.synthesize({voiceId:'marin',text:'Hello'}),{status:502});
});

test('OpenAI authentication failures do not expose server details', async () => {
  const service = createOpenAIVoiceService('fixture-key', () => {
    const socket = new EventEmitter();
    socket.close = () => {};
    queueMicrotask(() => socket.emit('unexpected-response',{}, {statusCode:401,resume(){}}));
    return socket;
  });
  await assert.rejects(service.test(),error=>error.status===403 && !error.message.includes('fixture-key'));
});
