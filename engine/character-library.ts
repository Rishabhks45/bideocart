export type HairStyle = 'short' | 'long' | 'bun' | 'braid' | 'bald';

export interface CharacterProfile {
    id: string;
    name: string;
    prompt: string;
    skin: string;
    hair: string;
    outfit: string;
    hairStyle: HairStyle;
    beard: boolean;
    builtIn: boolean;
}

const STORE = 'bideocart.character-library.v1';
const MAX_CHARACTERS = 64;
const HEX = /^#[0-9a-f]{6}$/i;
const CUSTOM_ID = /^custom-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HAIR_STYLES: readonly HairStyle[] = ['short', 'long', 'bun', 'braid', 'bald'];
const RESERVED_NAMES = new Set(['sudha', 'सुधा', 'chander', 'chandar', 'chandra', 'चंदर', 'चन्दर', 'चंद्र', 'narrator', 'storyteller', 'story teller', 'कथावाचक', 'सूत्रधार']);
const BUILT_INS: readonly CharacterProfile[] = [
    { id:'sudha', name:'Sudha', prompt:'Warm brown skin, black hair in a bun, rose outfit.', skin:'#cc906b', hair:'#29252b', outfit:'#9f5452', hairStyle:'bun', beard:false, builtIn:true },
    { id:'chander', name:'Chander', prompt:'Medium brown skin, short black hair, ivory outfit.', skin:'#bc825d', hair:'#292932', outfit:'#ddd8c2', hairStyle:'short', beard:false, builtIn:true },
];

const COLOR_NAMES: ReadonlyArray<readonly [string, string]> = [
    ['dark brown|गहरा भूरा','#593725'], ['light brown|हल्का भूरा','#bf895e'],
    ['warm brown|medium brown|brown|भूरा|सांवला|साँवला','#b97952'],
    ['deep brown|dark skin|गहरी त्वचा','#74472f'], ['tan|sandy','#c18d65'],
    ['fair|light skin|गोरा','#e5aa83'], ['deep blue|navy|गहरा नीला','#263b68'],
    ['dark green|forest green|गहरा हरा','#275547'], ['ivory|cream|क्रीम','#e6d8b6'],
    ['white|सफेद|सफ़ेद','#f3efe8'], ['black|काला|काले','#211f26'],
    ['grey|gray|स्लेटी','#7d7d89'], ['silver|चाँदी','#c4cad6'],
    ['gold|golden|सुनहरा','#c89545'], ['yellow|पीला|पीले','#cba64d'],
    ['orange|saffron|केसरिया|नारंगी','#ca743f'], ['red|लाल','#a4434a'],
    ['pink|rose|गुलाबी','#b86b82'], ['maroon|burgundy|मैरून','#702b43'],
    ['purple|lavender|बैंगनी','#745ba1'], ['green|हरा|हरे','#427960'],
    ['blue|नीला|नीले|नीली','#426598'], ['teal|फ़िरोज़ी','#287b83'],
];

const DEFAULTS = {skin:'#bf8968', hair:'#25242d', outfit:'#565d91', hairStyle:'short' as HairStyle, beard:false};
const SKIN_FIELDS = 'skin\\s*(?:tone|color|colour)?|त्वचा(?: का रंग)?|रंगत';
const HAIR_FIELDS = 'hair\\s*(?:color|colour)?|बाल(?: का रंग)?';
const OUTFIT_FIELDS = 'outfit|clothes|costume|sari|saree|kurta|dress|shirt|कपड़े|पोशाक|साड़ी|कुर्ता';
const FORMATS = [
    '[#]?[0-9a-f]{6}', ...COLOR_NAMES.flatMap(([labels]) => labels.split('|')),
].join('|');
const WORD = '\\p{L}\\p{M}\\p{N}';
const colorPattern = (names:string) => [
    new RegExp('(?:^|[^'+WORD+'])(?:'+names+')\\s*[:=]?\\s*('+FORMATS+')(?=$|[^'+WORD+'])','iu'),
    new RegExp('(?:^|[^'+WORD+'])('+FORMATS+')\\s+(?:'+names+')(?=$|[^'+WORD+'])','iu'),
];
const hairPatterns: ReadonlyArray<readonly [HairStyle, RegExp]> = [
    ['bald', /\bbald\b|गंजा|गंजे/iu],
    ['braid', /\bbraids?\b|\bbraided\b|चोटी/iu],
    ['bun', /\bhair bun\b|\bbun\b|जूड़ा|जुड़ा/iu],
    ['long', /\blong(?:[ -]hair)?\b|लंबे बाल|लम्बे बाल|लंबी केश/iu],
    ['short', /\bshort(?:[ -]hair)?\b|छोटे बाल/iu],
];
const hairStyleField = /(?:hair[ -]?style|केश शैली)\s*[:=]\s*(short|long|bun|braid|bald)\b/iu;
const noBeard = /\b(?:no beard|clean[ -]shaven|without (?:a )?beard)\b|बिना दाढ़ी|दाढ़ी नहीं/iu;
const withBeard = /\b(?:beard|bearded)\b|दाढ़ी|दाढ़ी/iu;

function keyOf(name:string): string { return name.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase(); }
function nameOf(value:string): string {
    if (typeof value !== 'string') throw new Error('Enter a character name.');
    const name = value.normalize('NFKC').trim().replace(/\s+/gu,' ');
    if (!name || name.length > 48 || /[\u0000-\u001f\u007f<>:|#]/u.test(name))
        throw new Error('Enter a name of up to 48 characters, without : | # < or >.');
    if (RESERVED_NAMES.has(keyOf(name))) throw new Error('That name is reserved for a built-in character or the narrator.');
    return name;
}
function promptOf(value:string): string {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > 800)
        throw new Error('Enter a look prompt between 1 and 800 characters.');
    return value.trim();
}
function colorOf(prompt:string, fields:string): string | undefined {
    for (const pattern of colorPattern(fields)) {
        const match = pattern.exec(prompt)?.[1];
        if (!match) continue;
        const candidate = match.startsWith('#') ? match : '#'+match;
        if (HEX.test(candidate) && /^#[0-9a-f]{6}$/i.test(candidate)) return candidate.toLowerCase();
        const named = COLOR_NAMES.find(([labels])=> labels.split('|').includes(match.toLowerCase()));
        if (named) return named[1];
    }
    return undefined;
}
function designFromPrompt(prompt:string) {
    const skin = colorOf(prompt,SKIN_FIELDS);
    const hair = colorOf(prompt,HAIR_FIELDS);
    const outfit = colorOf(prompt,OUTFIT_FIELDS);
    const style = hairStyleField.exec(prompt)?.[1]?.toLowerCase() as HairStyle | undefined;
    const hairStyle = style ?? hairPatterns.find(([,pattern])=>pattern.test(prompt))?.[0];
    const clean = noBeard.test(prompt);
    const bearded = withBeard.test(prompt);
    if (!skin && !hair && !outfit && !hairStyle && !clean && !bearded)
        throw new Error('Describe a supported feature, such as black hair, a green outfit, a braid, or a beard.');
    return {
        skin:skin ?? DEFAULTS.skin, hair:hair ?? DEFAULTS.hair, outfit:outfit ?? DEFAULTS.outfit,
        hairStyle:hairStyle ?? DEFAULTS.hairStyle, beard: !clean && bearded,
    };
}

function customId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return 'custom-' + crypto.randomUUID();
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    return `custom-${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}

export function generateCharacter(nameInput:string, promptInput:string): CharacterProfile {
    const name = nameOf(nameInput);
    const prompt = promptOf(promptInput);
    return {id:customId(), name, prompt, ...designFromPrompt(prompt), builtIn:false};
}
function isStored(value:unknown): value is CharacterProfile {
    if (!value || typeof value !== 'object') return false;
    const p=value as Partial<CharacterProfile>;
    if (typeof p.id !== 'string' || !CUSTOM_ID.test(p.id) || p.builtIn !== false
        || typeof p.beard !== 'boolean' || !HAIR_STYLES.includes(p.hairStyle as HairStyle)
        || ![p.skin,p.hair,p.outfit].every(c=>typeof c === 'string' && HEX.test(c))) return false;
    try { return nameOf(p.name as string)===p.name && promptOf(p.prompt as string)===p.prompt; }
    catch { return false; }
}
function customCharacters(): CharacterProfile[] {
    try {
        const raw=localStorage.getItem(STORE);
        if (!raw) return [];
        const data:unknown=JSON.parse(raw);
        if (!Array.isArray(data) || data.length>MAX_CHARACTERS || !data.every(isStored)) throw new Error();
        if (new Set(data.map(p=>p.id)).size!==data.length || new Set(data.map(p=>keyOf(p.name))).size!==data.length) throw new Error();
        return data;
    } catch { throw new Error('The character library could not be opened in this browser.'); }
}
export async function listCharacters(): Promise<CharacterProfile[]> {
    return [...BUILT_INS.map(p=>({...p})), ...customCharacters()];
}
export async function saveCharacter(profile:CharacterProfile): Promise<CharacterProfile> {
    if (!isStored(profile)) throw new Error('Generate a valid character before saving.');
    const characters=customCharacters();
    if (characters.length>=MAX_CHARACTERS) throw new Error('This browser library already has 64 custom characters.');
    if (characters.some(p=>p.id===profile.id || keyOf(p.name)===keyOf(profile.name)))
        throw new Error('This name is already in the library. Use another name.');
    const {id,name,prompt,skin,hair,outfit,hairStyle,beard,builtIn}=profile;
    const character = {id,name,prompt,skin,hair,outfit,hairStyle,beard,builtIn};
    try { localStorage.setItem(STORE, JSON.stringify([...characters,character])); }
    catch { throw new Error('This browser could not save the character. Check storage permissions.'); }
    return character;
}

