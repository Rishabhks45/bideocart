import test from 'node:test';
import assert from 'node:assert/strict';
import {
    buildStoryPrompt, jsonSampleScript, reviewScript, sampleScript, updateJsonSceneSay
} from '../src/Bideocart.Web/wwwroot/js/script-intake.js';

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

test('buildStoryPrompt outputs a single JSON storyboard prompt with IDEAS mode', () => {
 const hindiPrompt = buildStoryPrompt({ style: 'mythology', language: 'hindi', length: 'short' });
 assert.match(hindiPrompt, /STEP 1 — ASK FIRST/);
 assert.match(hindiPrompt, /STEP 2 — IDEAS MODE/);
 assert.match(hindiPrompt, /STEP 3 — SINGLE JSON STORYBOARD OUTPUT/);
 assert.match(hindiPrompt, /do NOT split into multiple parts/i);
 assert.match(hindiPrompt, /"cast":/);
 assert.match(hindiPrompt, /"scenes":/);
 assert.match(hindiPrompt, /pure Devanagari Hindi/i);

 const englishPrompt = buildStoryPrompt({ style: 'paper', language: 'english', length: 'medium' });
 assert.match(englishPrompt, /12 to 16 scenes/);
 assert.match(englishPrompt, /crisp spoken English/i);
});

test('single JSON storyboard keeps one unified chapter with per-shot cast, bg inheritance, and cue editing', () => {
 const raw = jsonSampleScript();
 const draft = reviewScript(raw);
 assert.equal(draft.format, 'json');
 assert.equal(draft.title, 'यमुना किनारे का दीप');
 assert.equal(draft.scenes.length, 1);
 assert.equal(draft.scenes[0].cues.length, 3);
 assert.equal(draft.speakers.length, 3);
 assert.equal(draft.scenes[0].cues[1].visual.place, 'river');
 assert.equal(draft.scenes[0].cues[1].visual.time, 'dusk');
 assert.equal(draft.scenes[0].cues[1].visual.bubble, 'क्या एक दीप काफ़ी है?');
 assert.equal(draft.scenes[0].cues[2].visual.place, 'temple');

 const updated = updateJsonSceneSay(raw, 2, 'मीरा ने दीप जलाया।');
 const after = reviewScript(updated);
 assert.equal(after.scenes[0].cues[1].text, 'मीरा ने दीप जलाया।');
});
