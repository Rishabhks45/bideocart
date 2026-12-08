export interface ScriptCue { speakerId: string; text: string; sourceLine: number }
export interface ScriptScene { id: string; title: string; cues: ScriptCue[] }
export interface ScriptSpeaker { id: string; name: string; role: 'narrator' | 'character' }
export interface ScriptDraft { scenes: ScriptScene[]; speakers: ScriptSpeaker[]; lineCount: number }

const SCENE = /^#{1,3}\s*(?:scene|दृश्य)(?=\s|\d|[:：–—-]|$)\s*(\d+)?\s*[:：–—-]?\s*(.*)$/iu;
const NARRATOR = /^(?:narrator|storyteller|story\s*teller|कथावाचक|सूत्रधार)$/iu;
const PRESET = `# Scene 1: The veranda
Storyteller: फिर सुधा बोलती है…
Sudha: चंदर, एक बात बोलें?
Chander: हाँ, बोलो।`;
export function sampleScript(): string { return PRESET; }

export function reviewScript(raw: string): ScriptDraft {
    if (typeof raw !== 'string' || raw.length > 250_000) throw new Error('Script must be at most 250,000 characters.');
    const scenes: ScriptScene[] = [];
    const roster = new Map<string, ScriptSpeaker>();
    let scene: ScriptScene | undefined;
    let lineCount = 0;
    const lines = raw.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/u);
    const fail = (i: number, message: string): never => { throw new Error(`Line ${i}: ${message}`); };
    for (const [index, rawLine] of lines.entries()) {
        const line = rawLine.trim();
        if (!line) continue;
        const i = index + 1;
        const heading = SCENE.exec(line);
        if (heading) {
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
        const name = match![1].trim().normalize('NFKC').replace(/\s+/gu, ' ');
        const content = match![2].trim();
        if (!name || name.length > 48 || !content || content.length > 500) fail(i, 'Use a speaker name up to 48 characters and dialogue up to 500 characters.');
        if (active.cues.length >= 60) fail(i, 'Use at most 60 lines per scene.');
        const role = NARRATOR.test(name) ? 'narrator' : 'character';
        const key = role === 'narrator' ? '#narrator' : name.toLowerCase();
        let speaker = roster.get(key);
        if (!speaker) {
            if (roster.size >= 24) fail(i, 'Use at most 24 speakers per project.');
            speaker = { id: role === 'narrator' ? 'narrator' : `speaker-${roster.size + 1}`, name, role };
            roster.set(key, speaker);
        }
        active.cues.push({ speakerId: speaker.id, text: content, sourceLine: i });
        lineCount++;
    }
    if (!scenes.length) throw new Error('Add a scene and at least one dialogue line.');
    if (!scene?.cues.length) throw new Error(`“${scene?.title}” has no dialogue.`);
    return { scenes, speakers: [...roster.values()], lineCount };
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
