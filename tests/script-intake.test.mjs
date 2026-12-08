import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewScript, sampleScript } from '../src/Bideocart.Web/wwwroot/js/script-intake.js';
test('sample parses three separate cues and an off-screen narrator role', () => {
 const d=reviewScript(sampleScript());
 assert.equal(d.lineCount,3);
 assert.deepEqual(d.speakers.map(({name,role})=>[name,role]),[['Storyteller','narrator'],['Sudha','character'],['Chander','character']]);
 assert.deepEqual(d.scenes[0].cues.map(c=>c.sourceLine),[2,3,4]);
});
test('Hindi headers, UTF-8 BOM, CRLF, alias and repeated character preserve IDs', () => {
 const d=reviewScript('\uFEFF# दृश्य 1: आँगन\r\nकथावाचक: शुरू करते हैं।\r\nSudha：एक : दो\r\n# Scene 2: Return\r\nNarrator: Back.\r\nsudha: हाँ।');
 assert.equal(d.speakers.length,2);
 assert.equal(d.scenes[0].cues[1].text,'एक : दो');
 assert.deepEqual(d.scenes[0].cues.map(c=>c.speakerId),d.scenes[1].cues.map(c=>c.speakerId));
});
test('malformed dialogue identifies the source line; empty scenes are rejected', () => {
 assert.throws(()=>reviewScript('# Scene 1: Start\n\nMissing colon'),/Line 3: Use Speaker/);
 assert.throws(()=>reviewScript('# Scene 1: Empty\n# Scene 2: Next\nSudha: Hi'),/has no dialogue/);
 assert.throws(()=>reviewScript('Sudha: Hi'),/Line 1: Start with a heading/);
});
