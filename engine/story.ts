import type { Config } from './character.js';

export interface StoryCharacter { id: string; name: string; appearance: Config }
export interface StoryActor { characterId: string; x: number; y: number; scale?: number; facing?: 'left' | 'right' }
export interface StoryLine { speakerId: string; text: string; start: number; duration: number }
export interface StoryScene {
  id: string; title: string; background: string; duration: number;
  actors: StoryActor[]; dialogue: StoryLine[]; transition?: 'cut' | 'fade';
}
export interface StoryDocument { title: string; characters: StoryCharacter[]; scenes: StoryScene[] }
export interface StoryWarning { path: string; message: string }
export interface CompiledScene extends StoryScene { start: number; end: number }
export interface CompiledStory extends StoryDocument { scenes: CompiledScene[]; duration: number; warnings: StoryWarning[] }

export class StoryValidationError extends Error {
  readonly path: string;
  constructor(path: string, message: string) {
    super(`${path}: ${message}`);
    this.name = 'StoryValidationError';
    this.path = path;
  }
}

type Fields = Record<string, unknown>;
const EPSILON = 1e-8;
function reject(path: string, message: string): never { throw new StoryValidationError(path, message); }
function object(input: unknown, path: string): Fields {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) reject(path, 'Expected an object.');
  return input as Fields;
}
function array(input: unknown, path: string, min: number, max: number): unknown[] {
  if (!Array.isArray(input) || input.length < min || input.length > max) {
    reject(path, `Expected a list with ${min}–${max} items.`);
  }
  return Array.from(input);
}
function label(input: unknown, path: string, max = 120): string {
  if (typeof input !== 'string' || !input.trim() || input.trim().length > max) {
    reject(path, `Enter a nonempty string of at most ${max} characters.`);
  }
  return input.trim();
}
function identifier(input: unknown, path: string): string {
  const value = label(input, path, 48);
  if (!/^[a-z][a-z0-9_-]*$/i.test(value)) reject(path, 'Use an identifier like scene-1.');
  return value;
}
function numeric(input: unknown, path: string, min: number, max: number): number {
  if (typeof input !== 'number' || !Number.isFinite(input) || input < min || input > max) {
    reject(path, `Expected a number from ${min} to ${max}.`);
  }
  return input;
}
function option<T extends string>(input: unknown, path: string, allowed: readonly T[]): T {
  if (typeof input !== 'string' || !(allowed as readonly string[]).includes(input)) {
    reject(path, `Choose ${allowed.join(', ')}.`);
  }
  return input as T;
}
function color(input: unknown, path: string): string {
  const value = label(input, path, 7);
  if (!/^#[0-9a-f]{6}$/i.test(value)) reject(path, 'Use a color like #3266A8.');
  return value;
}
function claim(ids: Set<string>, id: string, path: string): void {
  if (ids.has(id)) reject(path, `Duplicate identifier "${id}".`);
  ids.add(id);
}

function parseAppearance(input: unknown, path: string): Config {
  const value = object(input, path);
  return {
    preset: option(value.preset, path + '.preset', ['krishna', 'rama', 'shiva']),
    skin: color(value.skin, path + '.skin'),
    cloth: color(value.cloth, path + '.cloth'),
    motion: option(value.motion, path + '.motion', ['idle', 'talk', 'gesture']),
    expression: option(value.expression, path + '.expression', ['calm', 'smile', 'focused']),
  };
}

export function parseStory(input: unknown): StoryDocument {
  if (typeof input === 'string') {
    try {
      const typed=input.trim();
      const fenced=typed.match(/^```(?:json)?\s*([\s\S]+?)\s*```$/i);
      input = JSON.parse(fenced?.[1] ?? typed) as unknown;
    }
    catch { reject('$', 'Invalid JSON. Check quotes, commas and brackets.'); }
  }
  const value = object(input, '$');
  const title = label(value.title, 'title');
  const characterIds = new Set<string>();
  const characters = array(value.characters, 'characters', 1, 24).map((raw, index): StoryCharacter => {
    const path = `characters[${index}]`;
    const character = object(raw, path);
    const id = identifier(character.id, path + '.id');
    claim(characterIds, id, path + '.id');
    return { id, name: label(character.name, path + '.name'), appearance: parseAppearance(character.appearance, path + '.appearance') };
  });
  const sceneIds = new Set<string>();
  const scenes = array(value.scenes, 'scenes', 1, 60).map((raw, index): StoryScene => {
    const path = `scenes[${index}]`;
    const scene = object(raw, path);
    const id = identifier(scene.id, path + '.id');
    claim(sceneIds, id, path + '.id');
    const duration = numeric(scene.duration, path + '.duration', 0.25, 120);
    const onStage = new Set<string>();
    const actors = array(scene.actors, path + '.actors', 0, 12).map((rawActor, i): StoryActor => {
      const actorPath = `${path}.actors[${i}]`;
      const actor = object(rawActor, actorPath);
      const characterId = identifier(actor.characterId, actorPath + '.characterId');
      if (!characterIds.has(characterId)) reject(actorPath + '.characterId', `Unknown character "${characterId}".`);
      claim(onStage, characterId, actorPath + '.characterId');
      const result: StoryActor = {
        characterId, x: numeric(actor.x, actorPath + '.x', 0, 1), y: numeric(actor.y, actorPath + '.y', 0, 1),
      };
      if (actor.scale !== undefined) result.scale = numeric(actor.scale, actorPath + '.scale', 0.25, 2);
      if (actor.facing !== undefined) result.facing = option(actor.facing, actorPath + '.facing', ['left', 'right'] as const);
      return result;
    });
    let previousEnd = 0;
    const dialogue = array(scene.dialogue, path + '.dialogue', 0, 60).map((rawLine, i): StoryLine => {
      const linePath = `${path}.dialogue[${i}]`;
      const line = object(rawLine, linePath);
      const speakerId = identifier(line.speakerId, linePath + '.speakerId');
      if (!onStage.has(speakerId)) reject(linePath + '.speakerId', `Speaker "${speakerId}" must be on stage.`);
      const start = numeric(line.start, linePath + '.start', 0, duration);
      const lineDuration = numeric(line.duration, linePath + '.duration', 0.1, duration);
      if (start + EPSILON < previousEnd) reject(linePath + '.start', 'Dialogue must be ordered and must not overlap.');
      if (start + lineDuration - EPSILON > duration) reject(linePath + '.duration', 'Dialogue ends after the scene.');
      previousEnd = start + lineDuration;
      return { speakerId, text: label(line.text, linePath + '.text', 500), start, duration: lineDuration };
    });
    const result: StoryScene = {
      id, title: label(scene.title, path + '.title'), background: label(scene.background, path + '.background', 48),
      duration, actors, dialogue,
    };
    if (scene.transition !== undefined) result.transition = option(scene.transition, path + '.transition', ['cut', 'fade'] as const);
    return result;
  });
  return { title, characters, scenes };
}

export function compileStory(input: unknown): CompiledStory {
  const document = parseStory(input);
  const warnings: StoryWarning[] = [];
  let duration = 0;
  const scenes = document.scenes.map((scene, index): CompiledScene => {
    const previous = document.scenes[index - 1];
    const path = `scenes[${index}]`;
    if (previous?.background === scene.background && scene.transition !== 'fade') {
      const anchors = new Map(previous.actors.map(actor => [actor.characterId, actor]));
      for (const [i, actor] of scene.actors.entries()) {
        const prior = anchors.get(actor.characterId);
        if (prior && Math.hypot(actor.x - prior.x, actor.y - prior.y) > 0.35) {
          warnings.push({ path: `${path}.actors[${i}]`, message: `${actor.characterId} jumps across the frame without a location change or fade.` });
        }
      }
    }
    for (const [i, actor] of scene.actors.entries()) {
      if (actor.x < 0.05 || actor.x > 0.95 || actor.y < 0.15) {
        warnings.push({ path: `${path}.actors[${i}]`, message: 'This anchor may clip the character at the edge of the frame.' });
      }
    }
    const start = duration;
    duration += scene.duration;
    return { ...scene, start, end: duration };
  });
  return { ...document, scenes, duration, warnings };
}

export function locateStory(story: CompiledStory, seconds: number) {
  if (!Number.isFinite(seconds)) reject('seconds', 'Expected a finite playback position.');
  const clamped = Math.min(story.duration, Math.max(0, seconds));
  let low = 0, high = story.scenes.length - 1;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (clamped + EPSILON < story.scenes[mid].end) high = mid;
    else low = mid + 1;
  }
  const scene = story.scenes[low];
  const localTime = clamped === story.duration ? scene.duration : Math.max(0, clamped - scene.start);
  const dialogue = scene.dialogue.find(line => localTime + EPSILON >= line.start && localTime + EPSILON < line.start + line.duration);
  return { scene, index: low, localTime, dialogue };
}

/** An original, mythology-inspired studio demo; not a quotation from a scripture. */
export const sampleStory: StoryDocument = {
  title: 'यमुना किनारे का दीप',
  characters: [{
    id: 'krishna', name: 'श्रीकृष्ण',
    appearance: { preset: 'krishna', skin: '#5185AD', cloth: '#F6BD43', motion: 'idle', expression: 'calm' },
  }, {
    id: 'shiva', name: 'महादेव',
    appearance: { preset: 'shiva', skin: '#A7B7C5', cloth: '#A66B49', motion: 'idle', expression: 'calm' },
  }],
  scenes: [
    {
      id: 'riverbank', title: 'साँझ की प्रतीक्षा', background: 'river', duration: 6,
      actors: [{ characterId: 'krishna', x: 0.3, y: 0.77, facing: 'right' }, { characterId: 'shiva', x: 0.7, y: 0.78, facing: 'left' }],
      dialogue: [{ speakerId: 'krishna', text: 'आज यमुना इतनी शांत है कि दीप की लौ भी अपनी परछाईं देख सकेगी।', start: 0.65, duration: 4.8 }],
    },
    {
      id: 'lantern', title: 'लौ और अँधेरा', background: 'river', duration: 7,
      actors: [{ characterId: 'shiva', x: 0.52, y: 0.78, facing: 'left', scale: 1.32 }],
      dialogue: [{ speakerId: 'shiva', text: 'दीप पूरे आकाश को नहीं जगाता। बस अगला कदम दिखाता है। अभी उतना ही काफ़ी है।', start: 0.7, duration: 5.8 }],
    },
    {
      id: 'first-light', title: 'भोर का पहला कदम', background: 'temple', duration: 6, transition: 'fade',
      actors: [{ characterId: 'krishna', x: 0.35, y: 0.79, facing: 'right', scale: 1.16 }, { characterId: 'shiva', x: 0.72, y: 0.8, facing: 'left' }],
      dialogue: [{ speakerId: 'krishna', text: 'अब सूरज निकल आया। पर रास्ता तो हमने रात में ही शुरू कर दिया था।', start: 0.6, duration: 4.9 }],
    },
  ],
};

export function sampleJson(): string { return JSON.stringify(sampleStory, null, 2); }
