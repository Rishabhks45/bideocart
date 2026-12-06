import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseStory, compileStory, locateStory, StoryValidationError, sampleStory
} from '../src/Bideocart.Web/wwwroot/js/story.js';

const hero = { id: 'hero', name: 'कृष्ण', appearance: {
  preset: 'krishna', skin: '#609dc9', cloth: '#eab34d', motion: 'idle', expression: 'calm'
}};
const companion = { id: 'friend', name: 'राम', appearance: {
  preset: 'rama', skin: '#926143', cloth: '#b8623c', motion: 'idle', expression: 'focused'
}};

function fixture() {
  return {
    title: 'नदी का किनारा',
    characters: structuredClone([hero, companion]),
    scenes: [
      {
        id: 'arrival', title: 'पहला दृश्य', background: 'river', duration: 3.5,
        actors: [{ characterId: 'hero', x: 0.29, y: 0.79, scale: 1, facing: 'right' }],
        dialogue: [
          { speakerId: 'hero', text: 'यह नदी शांत है।', start: 0.25, duration: 1.25 },
          { speakerId: 'hero', text: 'चलो आगे चलें।', start: 1.5, duration: 0.5 }
        ],
        transition: 'cut'
      },
      {
        id: 'meeting', title: 'दूसरा दृश्य', background: 'forest', duration: 2.5,
        actors: [
          { characterId: 'hero', x: 0.45, y: 0.85, scale: 0.9, facing: 'right' },
          { characterId: 'friend', x: 0.75, y: 0.82, scale: 1, facing: 'left' }
        ],
        dialogue: [{ speakerId: 'friend', text: 'मैं तैयार हूँ।', start: 0, duration: 1 }],
        transition: 'fade'
      }
    ]
  };
}

test('compilation is deterministic and keeps recurring character identity across shot changes', () => {
  const story = fixture();
  const json = JSON.stringify(story);
  const first = compileStory(story);
  assert.deepEqual(first, compileStory(json));
  assert.equal(JSON.stringify(story), json, 'compilation must not mutate input');
  assert.equal(first.title, story.title);
  assert.deepEqual(first.characters.map(({ id }) => id), ['hero', 'friend']);
  assert.deepEqual(first.characters.find(({ id }) => id === 'hero').appearance, hero.appearance);
  assert.equal(first.scenes[0].actors[0].characterId, first.scenes[1].actors[0].characterId);
  assert.notEqual(first.scenes[0].actors[0].x, first.scenes[1].actors[0].x);
  assert.deepEqual(first.scenes.map(({ id, start, end }) => [id, start, end]), [
    ['arrival', 0, 3.5], ['meeting', 3.5, 6]
  ]);
  assert.equal(first.duration, 6);
});

test('seek respects exact scene cuts, dialogue boundaries, silence and clamping', () => {
  const timeline = compileStory(fixture());
  const at = (seconds) => locateStory(timeline, seconds);
  assert.equal(at(-5).localTime, 0);
  assert.equal(at(0).dialogue, undefined);
  assert.equal(at(.25).dialogue.text, 'यह नदी शांत है।');
  assert.equal(at(1.499).dialogue.text, 'यह नदी शांत है।');
  assert.equal(at(1.5).dialogue.text, 'चलो आगे चलें।');
  assert.equal(at(2).dialogue, undefined);
  assert.equal(at(3.499).scene.id, 'arrival');
  assert.equal(at(3.5).scene.id, 'meeting');
  assert.equal(at(3.5).index, 1);
  assert.equal(at(3.5).localTime, 0);
  assert.equal(at(3.5).dialogue.speakerId, 'friend');
  assert.equal(at(4.5).dialogue, undefined);
  assert.equal(at(timeline.duration + 10).scene.id, 'meeting');
  assert.equal(at(timeline.duration + 10).localTime, 2.5);
});

for (const [description, mutate, diagnostic] of [
  ['duplicate character identity', s => {s.characters[1].id = 'hero';}, /characters/],
  ['duplicate scene identity', s => {s.scenes[1].id = 'arrival';}, /scenes/],
  ['unknown onstage character', s => {s.scenes[0].actors[0].characterId = 'missing';}, /actors/],
  ['offstage speaker', s => {s.scenes[0].dialogue[0].speakerId = 'friend';}, /dialogue/],
  ['overlapping dialogue', s => {s.scenes[0].dialogue[1].start = 1.4;}, /dialogue/],
  ['out-of-order dialogue', s => {s.scenes[0].dialogue.reverse();}, /dialogue/],
  ['line extending beyond the scene', s => {s.scenes[0].dialogue[1].duration = 3;}, /dialogue/],
  ['invalid scene duration', s => {s.scenes[0].duration = -1;}, /duration/],
  ['invalid stage coordinate', s => {s.scenes[0].actors[0].x = 1.1;}, /actors/],
  ['invalid appearance preset', s => {s.characters[0].appearance.preset = 'unknown';}, /appearance/]
]) {
  test('validation identifies ' + description, () => {
    const story = fixture();
    mutate(story);
    assert.throws(() => parseStory(story), error =>
      error instanceof StoryValidationError && typeof error.path === 'string' && diagnostic.test(error.path));
  });
}

test('bundled story has playable scenes using only registered characters', () => {
  const story = compileStory(sampleStory);
  assert.ok(story.duration > 0);
  assert.ok(story.scenes.length > 1);
  const ids = new Set(story.characters.map(({ id }) => id));
  for (const scene of story.scenes) {
    assert.ok(scene.start < scene.end);
    for (const actor of scene.actors) assert.ok(ids.has(actor.characterId));
    for (const line of scene.dialogue) {
      assert.ok(scene.actors.some(actor => actor.characterId === line.speakerId));
    }
  }
});

test('decimal timing boundaries choose the next cue or shot rather than the previous', () => {
  const story = fixture();
  story.scenes[0].duration = 0.5;
  story.scenes[0].dialogue = [
    { speakerId: 'hero', text: 'first', start: 0.1, duration: 0.2 },
    { speakerId: 'hero', text: 'second', start: 0.3, duration: 0.2 }
  ];
  assert.equal(locateStory(compileStory(story), 0.3).dialogue.text, 'second');

  story.scenes[0].duration = 0.7;
  story.scenes[0].dialogue = [];
  story.scenes[1].duration = 0.4;
  story.scenes[1].dialogue = [];
  const third = structuredClone(story.scenes[1]);
  third.id = 'ending';
  story.scenes.push(third);
  const at = locateStory(compileStory(story), 1.1);
  assert.equal(at.scene.id, 'ending');
  assert.equal(at.localTime, 0);
});

