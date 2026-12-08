export interface ScriptCue { speakerId: string; text: string; sourceLine: number }
export interface ScriptScene { id: string; title: string; cues: ScriptCue[] }
export interface ScriptSpeaker { id: string; name: string; role: 'narrator' | 'character'; characterRef?: string; appearance?: string }
export interface ScriptDraft { scenes: ScriptScene[]; speakers: ScriptSpeaker[]; lineCount: number }

const SCENE = /^#{1,3}\s*(?:scene|दृश्य)(?=\s|\d|[:：–—-]|$)\s*(\d+)?\s*[:：–—-]?\s*(.*)$/iu;
const NARRATOR = /^(?:narrator|storyteller|story\s*teller|कथावाचक|सूत्रधार)$/iu;
const PRESET = `# Scene 1: The veranda
Storyteller: फिर सुधा बोलती है…
Sudha: चंदर, एक बात बोलें?
Chander: हाँ, बोलो।`;
export function sampleScript(): string { return PRESET; }

export function castSampleScript(): string {
    return '# Characters\nStoryteller: narrator\nSudha: builtin:sudha | Hair in a bun, warm rose sari\nChander: builtin:chander | Short dark hair, ivory kurta\n\n# Story\n' + PRESET;
}

export function reviewScript(raw: string): ScriptDraft {
    if (typeof raw !== 'string' || raw.length > 250_000) throw new Error('Script must be at most 250,000 characters.');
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
