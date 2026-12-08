import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { readProjectPcm } from '../server/audio-mp3.mjs';

function req(blocks, headers = {}) {
    return Object.assign(Readable.from(blocks), {headers: {'content-type':'application/octet-stream', ...headers}});
}

test('project PCM reader accepts raw s16le only and enforces size and sample alignment', async () => {
    assert.deepEqual(await readProjectPcm(req([Buffer.from([1]), Buffer.from([2,3,4])])), Buffer.from([1,2,3,4]));
    await assert.rejects(readProjectPcm(req([Buffer.from([1])])), {status:400});
    await assert.rejects(readProjectPcm(req([])), {status:400});
    await assert.rejects(readProjectPcm(req([], {'content-length':'86400001'})), {status:413});
    await assert.rejects(readProjectPcm(req([], {'content-type':'video/webm'})), {status:415});
});
