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

test('character-first prompt preserves cast references and original source lines', () => {
 const draft=reviewScript('# Characters\nGuide: narrator\nसुधा: builtin:sudha | Rose sari\nRavi: saved:Ravi Winter\n\n# Story\n# Scene 1: Courtyard\nGuide: शाम हुई।\nसुधा: नमस्ते।\nRavi: जी।');
 assert.deepEqual(draft.speakers.map(s=>[s.name,s.role,s.characterRef,s.appearance]), [
  ['Guide','narrator',undefined,undefined],['सुधा','character','builtin:sudha','Rose sari'],['Ravi','character','saved:Ravi Winter',undefined]]);
 assert.deepEqual(draft.scenes[0].cues.map(c=>c.sourceLine),[8,9,10]);
 assert.equal(draft.scenes[0].cues[2].speakerId,draft.speakers[2].id);
});

test('character-first prompt reports unknown speakers instead of guessing', () => {
 assert.throws(()=>reviewScript('# Characters\nSudha: auto | Red sari\n# Story\n# Scene 1: Room\nRavi: Hello.'),/Line 5: .*not in # Characters/);
 assert.throws(()=>reviewScript('# Characters\nSudha: auto\n# Scene 1: Room\nSudha: Hello.'),/Line 3: Add # Story/);
});
