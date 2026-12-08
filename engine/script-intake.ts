export interface CastDesign {
    skin: string;
    hair: string;
    outfit: string;
    hairStyle: 'short' | 'long' | 'bun' | 'braid' | 'bald';
    beard: boolean;
}

export interface SceneVisualPerson {
    id: string;
    name: string;
    mood?: string;
    hold?: string;
}

export interface SceneVisualState {
    place: string;
    time: string;
    heading?: string;
    quote?: string;
    bubble?: string;
    bubble2?: string;
    transition?: string;
    ambience?: string;
    fx: string[];
    highlight: string[];
    people: SceneVisualPerson[];
}

export interface ScriptCue { speakerId: string; text: string; sourceLine: number; visual?: SceneVisualState }
export interface ScriptScene { id: string; title: string; cues: ScriptCue[]; visual?: SceneVisualState }
export interface ScriptSpeaker {
    id: string;
    name: string;
    role: 'narrator' | 'character';
    characterRef?: string;
    appearance?: string;
    autoProfile?: CastDesign;
}
export interface ScriptDraft { scenes: ScriptScene[]; speakers: ScriptSpeaker[]; lineCount: number; title?: string; format?: 'text' | 'json' }
export type PromptStyle = 'mythology' | 'paper' | 'folk';
export type PromptLanguage = 'hindi' | 'english';
export type PromptLength = 'short' | 'medium';
export interface StoryPromptOptions { style?: PromptStyle; language?: PromptLanguage; length?: PromptLength }

const SCENE = /^#{1,3}\s*(?:scene|दृश्य)(?=\s|\d|[:：–—-]|$)\s*(\d+)?\s*[:：–—-]?\s*(.*)$/iu;
const NARRATOR = /^(?:narrator|storyteller|story\s*teller|कथावाचक|सूत्रधार)$/iu;
const PRESET = `# Scene 1: The veranda
Storyteller: फिर सुधा बोलती है…
Sudha: चंदर, एक बात बोलें?
Chander: हाँ, बोलो।`;

const SKIN_MAP: Record<string, string> = {
    fair: '#e5aa83',
    light: '#dca078',
    tan: '#c18d65',
    brown: '#a86e4c',
    warm: '#b97952',
    dark: '#74472f',
    deep: '#6b412b',
};

const COLOR_MAP: Record<string, string> = {
    mustard: '#cba64d',
    yellow: '#d8b44c',
    gold: '#c89545',
    sky: '#4a89bd',
    blue: '#3d6396',
    navy: '#263b68',
    pink: '#b86b82',
    rose: '#a85a6f',
    red: '#a4434a',
    maroon: '#702b43',
    orange: '#ca743f',
    saffron: '#d97b38',
    green: '#427960',
    forest: '#275547',
    teal: '#287b83',
    purple: '#745ba1',
    ivory: '#e6d8b6',
    white: '#ede8de',
    black: '#24222c',
    grey: '#737682',
    gray: '#737682',
    brown: '#7b5e43',
};

const OUTFIT_COLORS: Record<string, string> = {
    woodcutter: '#7b5e43',
    goddess: '#4a89bd',
    merchant: '#6f4958',
    villager: '#697b61',
    frock: '#b86b82',
    sari: '#9f5452',
    kurta: '#d9d3bc',
    royal: '#b67d39',
    sage: '#ca743f',
};

export function sampleScript(): string { return PRESET; }

export function castSampleScript(): string {
    return '# Characters\nStoryteller: narrator\nSudha: builtin:sudha | Hair in a bun, warm rose sari\nChander: builtin:chander | Short dark hair, ivory kurta\n\n# Story\n' + PRESET;
}

export function jsonSampleScript(): string {
    return JSON.stringify({
        style: 'paper',
        title: 'यमुना किनारे का दीप',
        language: 'hi',
        theme: 'calm',
        cast: {
            kavi: { name: 'कवि', outfit: 'kurta', skin: 'brown', age: 'adult', color: 'ivory' },
            meera: { name: 'मीरा', outfit: 'sari', gender: 'female', skin: 'tan', color: 'rose' },
        },
        scenes: [
            {
                say: 'साँझ ढलते ही यमुना के घाट पर सन्नाटा उतर आया था।',
                heading: 'यमुना का *दीप*',
                people: [{ who: 'kavi', mood: 'neutral' }],
                bg: { place: 'river', time: 'dusk' },
                ambience: 'river',
                fx: ['glitter'],
                actions: [{ who: 'kavi', do: 'enter', on: 'यमुना' }],
                camera: [{ shot: 'establish' }, { shot: 'medium', on: 'सन्नाटा', who: 'kavi' }],
                highlight: ['दीप'],
            },
            {
                say: 'मीरा ने पूछा, क्या एक छोटा दीप इस गहरे अँधेरे को जीत पाएगा?',
                people: [{ who: 'meera', mood: 'curious' }, { who: 'kavi', mood: 'neutral' }],
                bubble: 'क्या एक दीप काफ़ी है?',
                bg: { same: true },
                actions: [{ who: 'meera', do: 'talk', on: 'पूछा' }],
                camera: [{ shot: 'two' }],
            },
            {
                say: 'दीप पूरे आकाश को नहीं बदलता, बस अगला कदम दिखा देता है।',
                quote: 'बस *अगला कदम* काफ़ी है।',
                people: [{ who: 'meera', mood: 'happy' }, { who: 'kavi', mood: 'happy' }],
                bg: { place: 'temple', time: 'dawn' },
                transition: 'fadeblack',
                actions: [{ who: 'kavi', do: 'wave', on: 'कदम' }],
                camera: [{ shot: 'wide' }],
                highlight: ['अगला कदम'],
            },
        ],
    }, null, 2);
}

function unwrapFence(raw: string): string {
    const trimmed = raw.replace(/^\uFEFF/, '').trim();
    const match = /^```[a-z0-9_-]*\r?\n([\s\S]*?)\r?\n```$/iu.exec(trimmed);
    return match ? match[1].trim() : trimmed;
}

function mapColor(value: unknown, fallback: string): string {
    if (typeof value !== 'string' || !value.trim()) return fallback;
    const v = value.trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/i.test(v)) return v;
    for (const [token, hex] of Object.entries(COLOR_MAP)) {
        if (v.includes(token)) return hex;
    }
    return fallback;
}

function mapSkin(value: unknown): string {
    if (typeof value !== 'string' || !value.trim()) return '#b97952';
    const v = value.trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/i.test(v)) return v;
    for (const [token, hex] of Object.entries(SKIN_MAP)) {
        if (v.includes(token)) return hex;
    }
    return '#b97952';
}

function castToDesign(spec: Record<string, unknown>): { appearance: string; profile: CastDesign } {
    const skin = mapSkin(spec.skin);
    const outfitKey = typeof spec.outfit === 'string' ? spec.outfit.trim().toLowerCase() : '';
    const outfitFallback = OUTFIT_COLORS[outfitKey] ?? '#565d91';
    const outfit = mapColor(spec.color, outfitFallback);
    const age = typeof spec.age === 'string' ? spec.age.trim().toLowerCase() : 'adult';
    const gender = typeof spec.gender === 'string' ? spec.gender.trim().toLowerCase() : '';
    const facial = typeof spec.facialHair === 'string' ? spec.facialHair.trim().toLowerCase() : '';
    const beard = Boolean(facial && facial !== 'none' && facial !== 'clean');
    const hair = age === 'old' ? '#8c909c' : '#25242d';
    const hairStyle: CastDesign['hairStyle'] = gender === 'female'
        ? (age === 'child' ? 'braid' : outfitKey === 'goddess' ? 'long' : 'bun')
        : 'short';

    const parts = [
        typeof spec.skin === 'string' && spec.skin.trim() ? `${spec.skin.trim()} skin` : '',
        typeof spec.outfit === 'string' && spec.outfit.trim() ? `${spec.outfit.trim()} outfit` : '',
        typeof spec.color === 'string' && spec.color.trim() ? `${spec.color.trim()} color` : '',
        typeof spec.age === 'string' && spec.age.trim() ? spec.age.trim() : '',
        beard ? `${facial} facial hair` : '',
    ].filter(Boolean);

    return {
        appearance: parts.join(', ') || 'Custom cast design',
        profile: { skin, hair, outfit, hairStyle, beard },
    };
}

function cleanLabel(value: unknown): string {
    return typeof value === 'string' ? value.replace(/\*/gu, '').trim() : '';
}

function parseJsonStoryboard(raw: string): ScriptDraft {
    let doc: unknown;
    try {
        doc = JSON.parse(unwrapFence(raw));
    } catch {
        throw new Error('Invalid JSON storyboard. Check commas, quotes, and brackets.');
    }
    if (!doc || typeof doc !== 'object' || Array.isArray(doc))
        throw new Error('Storyboard JSON must be an object with "cast" and "scenes".');

    const root = doc as Record<string, unknown>;
    if (!Array.isArray(root.scenes) || !root.scenes.length)
        throw new Error('Add at least one item in "scenes".');
    if (root.scenes.length > 60)
        throw new Error('Use at most 60 scenes per project.');

    const narrator: ScriptSpeaker = { id: 'narrator', name: 'Storyteller', role: 'narrator' };
    const speakers: ScriptSpeaker[] = [narrator];
    const castById = new Map<string, ScriptSpeaker>();

    if (root.cast !== undefined) {
        if (!root.cast || typeof root.cast !== 'object' || Array.isArray(root.cast))
            throw new Error('"cast" must be an object mapping character IDs to details.');
        for (const [rawId, rawSpec] of Object.entries(root.cast as Record<string, unknown>)) {
            const id = rawId.trim();
            if (!id || id.length > 48) throw new Error(`Invalid cast ID "${rawId}".`);
            if (speakers.length >= 24) throw new Error('Use at most 24 speakers per project.');
            const spec = rawSpec && typeof rawSpec === 'object' && !Array.isArray(rawSpec)
                ? rawSpec as Record<string, unknown> : {};
            const name = typeof spec.name === 'string' && spec.name.trim() ? spec.name.trim().slice(0, 48) : id;
            const { appearance, profile } = castToDesign(spec);
            const speaker: ScriptSpeaker = {
                id: `speaker-${id}`,
                name,
                role: 'character',
                characterRef: 'auto',
                appearance,
                autoProfile: profile,
            };
            castById.set(id, speaker);
            speakers.push(speaker);
        }
    }

    let prevPlace = 'river';
    let prevTime = 'day';
    const cues: ScriptCue[] = [];

    for (const [index, rawScene] of root.scenes.entries()) {
        const n = index + 1;
        if (!rawScene || typeof rawScene !== 'object' || Array.isArray(rawScene))
            throw new Error(`Scene ${n}: Expected a scene object.`);
        const scene = rawScene as Record<string, unknown>;
        const say = typeof scene.say === 'string' ? scene.say.trim() : '';
        if (!say || say.length > 500)
            throw new Error(`Scene ${n}: Provide "say" narration between 1 and 500 characters.`);

        const bgObj = scene.bg && typeof scene.bg === 'object' && !Array.isArray(scene.bg)
            ? scene.bg as Record<string, unknown> : undefined;
        let place = prevPlace;
        let time = prevTime;
        if (bgObj && bgObj.same !== true) {
            if (typeof bgObj.place === 'string' && bgObj.place.trim()) place = bgObj.place.trim().toLowerCase();
            if (typeof bgObj.time === 'string' && bgObj.time.trim()) time = bgObj.time.trim().toLowerCase();
        }
        prevPlace = place;
        prevTime = time;

        const people: SceneVisualPerson[] = [];
        if (Array.isArray(scene.people)) {
            for (const rawPerson of scene.people.slice(0, 4)) {
                if (!rawPerson || typeof rawPerson !== 'object') continue;
                const p = rawPerson as Record<string, unknown>;
                const who = typeof p.who === 'string' ? p.who.trim() : '';
                if (!who) continue;
                let speaker = castById.get(who);
                if (!speaker) {
                    if (speakers.length >= 24) throw new Error('Use at most 24 speakers per project.');
                    const { appearance, profile } = castToDesign({});
                    speaker = {
                        id: `speaker-${who}`,
                        name: who,
                        role: 'character',
                        characterRef: 'auto',
                        appearance,
                        autoProfile: profile,
                    };
                    castById.set(who, speaker);
                    speakers.push(speaker);
                }
                people.push({
                    id: speaker.id,
                    name: speaker.name,
                    mood: typeof p.mood === 'string' ? p.mood.trim().toLowerCase() : undefined,
                    hold: typeof p.hold === 'string' ? p.hold.trim().toLowerCase() : undefined,
                });
            }
        }

        cues.push({
            speakerId: narrator.id,
            text: say,
            sourceLine: n,
            visual: {
                place,
                time,
                heading: typeof scene.heading === 'string' ? scene.heading.trim() : undefined,
                quote: typeof scene.quote === 'string' ? scene.quote.trim() : undefined,
                bubble: typeof scene.bubble === 'string' ? scene.bubble.trim() : undefined,
                bubble2: typeof scene.bubble2 === 'string' ? scene.bubble2.trim() : undefined,
                transition: typeof scene.transition === 'string' ? scene.transition.trim().toLowerCase() : undefined,
                ambience: typeof scene.ambience === 'string' ? scene.ambience.trim().toLowerCase() : undefined,
                fx: Array.isArray(scene.fx) ? scene.fx.filter((x): x is string => typeof x === 'string') : [],
                highlight: Array.isArray(scene.highlight) ? scene.highlight.filter((x): x is string => typeof x === 'string') : [],
                people,
            },
        });
    }

    const title = typeof root.title === 'string' && root.title.trim() ? root.title.trim().slice(0, 120) : undefined;
    const firstVisual = cues[0]?.visual;
    const storyTitle = title || cleanLabel(firstVisual?.heading) || cleanLabel(firstVisual?.quote) || 'Story';
    const scenes: ScriptScene[] = [{
        id: 'scene-1',
        title: storyTitle,
        cues,
        visual: firstVisual,
    }];
    return { scenes, speakers, lineCount: cues.length, title: storyTitle, format: 'json' };
}

export function updateJsonSceneSay(raw: string, sceneNumber: number, nextSay: string): string {
    const trimmed = nextSay.trim();
    if (!trimmed || trimmed.length > 500)
        throw new Error('Narration must be between 1 and 500 characters.');
    const doc = JSON.parse(unwrapFence(raw)) as Record<string, unknown>;
    if (!Array.isArray(doc.scenes) || sceneNumber < 1 || sceneNumber > doc.scenes.length)
        throw new Error('Could not find that scene in the JSON storyboard.');
    const target = doc.scenes[sceneNumber - 1] as Record<string, unknown>;
    target.say = trimmed;
    return JSON.stringify(doc, null, 2);
}

export function buildStoryPrompt(options: StoryPromptOptions = {}): string {
    const style: PromptStyle = options.style === 'paper' || options.style === 'folk' ? options.style : 'mythology';
    const language: PromptLanguage = options.language === 'english' ? 'english' : 'hindi';
    const length: PromptLength = options.length === 'medium' ? 'medium' : 'short';

    const langCode = language === 'hindi' ? 'hi' : 'en';
    const langLabel = language === 'hindi' ? 'Hindi (pure Devanagari script)' : 'English';
    const sceneTarget = length === 'medium' ? '12 to 16 scenes' : '6 to 10 scenes';

    const genreNote = style === 'mythology'
        ? 'Retell an Indian mythology episode or sacred Puranic/Itihasa lesson respectfully and faithfully (no invented non-scriptural events, no comic portrayal of deities).'
        : style === 'paper'
            ? 'Tell an emotional, dramatic Indian moral tale or untold-twist story with strong character contrast and a thought-provoking ending.'
            : 'Tell a vivid Indian folklore or classic wisdom tale with clear character arcs and a memorable takeaway.';

    const speechNote = language === 'hindi'
        ? 'Write every "say", "heading", "quote", "bubble", and "highlight" in pure Devanagari Hindi. Write numbers as words ("दस दिन", not "10 दिन"). Never mix Roman letters, emojis, or [stage directions] into "say".'
        : 'Write every "say", "heading", "quote", "bubble", and "highlight" in crisp spoken English. Write numbers as words ("ten days", not "10 days"). Never include emojis or [stage directions] in "say".';

    return [
        'You are a Video Storyboard Director creating a SINGLE complete JSON storyboard for Bideocart Studio.',
        `Defaults: style="${style}", language="${langCode}" (${langLabel}), length=${sceneTarget}.`,
        '',
        'STEP 1 — ASK FIRST (do not output JSON yet):',
        'Before generating the JSON, ask up to 3 short questions (skip any already answered):',
        `1. Language: Hindi or English? (Default: ${langLabel})`,
        '2. Story topic or twist? (Or reply IDEAS to see 6 viral story hooks first)',
        `3. Length: Short (6-10 scenes) or Medium (12-16 scenes)? (Default: ${sceneTarget})`,
        '',
        'STEP 2 — IDEAS MODE:',
        'If the user replies "IDEAS" (or asks you to pick), pitch 6 numbered story ideas with a 2-second opening curiosity hook and a sharp twist, then ask them to choose one number.',
        '',
        'STEP 3 — SINGLE JSON STORYBOARD OUTPUT (STRICT):',
        'Once chosen, output ONLY ONE single valid JSON object inside one ```json block (do NOT split into multiple parts). Follow this exact schema:',
        '```json',
        '{',
        `  "style": "${style === 'mythology' ? 'paper' : style}",`,
        '  "title": "Story title",',
        `  "language": "${langCode}",`,
        '  "theme": "dramatic",',
        '  "cast": {',
        '    "hero": { "name": "रामू", "outfit": "woodcutter", "skin": "brown", "age": "adult", "color": "mustard" },',
        '    "devi": { "name": "जल देवी", "outfit": "goddess", "skin": "fair", "gender": "female", "color": "sky" }',
        '  },',
        '  "scenes": [',
        '    {',
        '      "say": "One spoken narration sentence (10-18 words).",',
        '      "heading": "*Hook* title?",',
        '      "people": [{ "who": "hero", "mood": "sad", "hold": "axe" }],',
        '      "bubble": "Short speech bubble",',
        '      "bg": { "place": "river", "time": "dawn" },',
        '      "ambience": "river",',
        '      "fx": ["glitter"],',
        '      "transition": "fadeblack",',
        '      "actions": [{ "who": "hero", "do": "drop", "on": "exact_word_in_say" }],',
        '      "camera": [{ "shot": "establish" }, { "shot": "medium", "on": "exact_word_in_say", "who": "hero" }],',
        '      "sfx": [{ "sound": "splash", "on": "exact_word_in_say" }],',
        '      "highlight": ["Hook"]',
        '    }',
        '  ]',
        '}',
        '```',
        'Rules:',
        `- ${genreNote}`,
        `- Produce ${sceneTarget} in one single JSON object. Use "bg": { "same": true } when staying in the same location, or vary "place" (forest, river, hut, hut-inside, village, road, temple, palace) and "time" (dawn, day, dusk, night).`,
        '- Every "on" value in "actions", "camera", and "sfx" must be an exact single word present in that scene\'s "say" string.',
        '- Wrap emphasized words in "heading" or "quote" with *asterisks* (e.g., "*लालची* लकड़हारा?").',
        `- ${speechNote}`,
    ].join('\n');
}

export async function copyPromptText(value: string): Promise<void> {
    if (!navigator.clipboard?.writeText)
        throw new Error('Clipboard is unavailable; open View AI prompt to copy it manually.');
    await navigator.clipboard.writeText(value);
}

export function reviewScript(raw: string): ScriptDraft {
    if (typeof raw !== 'string' || raw.length > 250_000) throw new Error('Script must be at most 250,000 characters.');
    const maybeJson = unwrapFence(raw);
    if (maybeJson.startsWith('{')) return parseJsonStoryboard(raw);

    const scenes: ScriptScene[] = [];
    const roster = new Map<string, ScriptSpeaker>();
    let scene: ScriptScene | undefined;
    let lineCount = 0;
    let phase: 'start' | 'cast' | 'story' = 'start';
    let explicitCast = false;
    const declared = new Map<string, ScriptSpeaker>();
    const nameKey = (name: string) => name.toLowerCase();
    const cleanName = (name: string) => name.trim().normalize('NFKC').replace(/\s+/gu, ' ');

    const lines = raw.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/u);
    const fail = (i: number, message: string): never => { throw new Error(`Line ${i}: ${message}`); };
    for (const [index, rawLine] of lines.entries()) {
        const line = rawLine.trim();
        if (!line) continue;
        const i = index + 1;
        if (/^#{1,3}\s*(?:characters|cast|पात्र)\s*$/iu.test(line)) {
            if (phase !== 'start') fail(i, 'Put # Characters before the story and list it only once.');
            phase = 'cast';
            explicitCast = true;
            continue;
        }
        if (/^#{1,3}\s*(?:story|कहानी)\s*$/iu.test(line)) {
            if (phase === 'story') fail(i, 'Use # Story just once before the scenes.');
            if (phase === 'cast' && !declared.size) fail(i, 'List at least one character or narrator.');
            phase = 'story';
            continue;
        }
        if (phase === 'cast') {
            if (SCENE.test(line)) fail(i, "Add # Story between the character list and the first scene.");
            const entry = /^([^:：]+)[:：]\s*(.+)$/u.exec(line);
            if (!entry) fail(i, 'Use Name: narrator, Name: builtin:sudha, Name: saved:Name, or Name: auto | Appearance.');
            const name = cleanName(entry![1]);
            const [rawRef, ...look] = entry![2].split('|');
            const ref = rawRef.trim();
            const appearance = look.join('|').trim();
            const role = /^narrator$/iu.test(ref) ? 'narrator' : 'character';
            if (!name || name.length > 48 || appearance.length > 500 || ref.length > 80)
                fail(i, 'Use a name up to 48 characters and an appearance up to 500 characters.');
            if (role === 'character' && !/^(?:auto|builtin:(?:sudha|chander)|saved:[^|]+)$/iu.test(ref))
                fail(i, 'Choose builtin:sudha, builtin:chander, saved:Name, or auto for this character.');
            if (role !== 'narrator' && NARRATOR.test(name)) fail(i, 'Use narrator for the Storyteller.');
            if (declared.has(nameKey(name)) || (role === 'narrator' && [...declared.values()].some(s => s.role === 'narrator')))
                fail(i, 'List each speaker once and use at most one narrator.');
            if (declared.size >= 24) fail(i, 'Use at most 24 speakers per project.');
            declared.set(nameKey(name), { id: role === 'narrator' ? 'narrator' : `speaker-${declared.size + 1}`,
                name, role, characterRef: role === 'character' ? ref : undefined, appearance: appearance || undefined });
            continue;
        }
        const heading = SCENE.exec(line);
        if (heading) {
            phase = 'story';
            if (scene && !scene.cues.length) fail(i, `“${scene.title}” has no dialogue.`);
            if (scenes.length >= 60) fail(i, 'Use at most 60 scenes per project.');
            const title = heading[2].trim() || `Scene ${heading[1] ?? scenes.length + 1}`;
            if (title.length > 120) fail(i, 'Scene title must be at most 120 characters.');
            scene = { id: `scene-${scenes.length + 1}`, title, cues: [] };
            scenes.push(scene);
            continue;
        }
        if (!scene) fail(i, 'Start with a heading such as # Scene 1: The veranda.');
        const active = scene!;
        const match = /^([^:：]+)[:：]\s*(.+)$/u.exec(line);
        if (!match) fail(i, 'Use Speaker: dialogue.');
        const name = cleanName(match![1]);
        const content = match![2].trim();
        if (!name || name.length > 48 || !content || content.length > 500) fail(i, 'Use a speaker name up to 48 characters and dialogue up to 500 characters.');
        if (active.cues.length >= 60) fail(i, 'Use at most 60 lines per scene.');
        const castEntry = declared.get(nameKey(name)) ?? (NARRATOR.test(name)
            ? [...declared.values()].find(s => s.role === 'narrator') : undefined);
        if (explicitCast && !castEntry) fail(i, `“${name}” is not in # Characters.`);
        const role = castEntry?.role ?? (NARRATOR.test(name) ? 'narrator' : 'character');
        const key = role === 'narrator' ? '#narrator' : nameKey(name);
        let speaker = roster.get(key);
        if (!speaker) {
            if (roster.size >= 24) fail(i, 'Use at most 24 speakers per project.');
            speaker = castEntry ?? { id: role === 'narrator' ? 'narrator' : `speaker-${roster.size + 1}`, name, role };
            roster.set(key, speaker);
        }
        active.cues.push({ speakerId: speaker.id, text: content, sourceLine: i });
        lineCount++;
    }
    if (!scenes.length) throw new Error('Add a scene and at least one dialogue line.');
    if (!scene?.cues.length) throw new Error(`“${scene?.title}” has no dialogue.`);
    return { scenes, speakers: explicitCast ? [...declared.values()] : [...roster.values()], lineCount };
}

export async function readDialogueFile(input: HTMLInputElement): Promise<string | null> {
    const file = input.files?.[0];
    if (!file) return null;
    try {
        if (!file.name.toLowerCase().endsWith('.txt')) throw new Error('Choose a .txt script file.');
        if (file.size > 1_000_000) throw new Error('Choose a script file smaller than 1 MB.');
        return await file.text();
    } finally {
        input.value = '';
    }
}
