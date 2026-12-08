import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateCharacter, listCharacters, saveCharacter } from '../src/Bideocart.Web/wwwroot/js/character-library.js';

function storage() {
    const contents=new Map();
    globalThis.localStorage = {
        getItem:key=>contents.get(key) ?? null,
        setItem:(key,value)=>contents.set(key,value),
    };
    return contents;
}

test('prompts define color, hair silhouette and beard without a third-party service',()=>{
    const a=generateCharacter('Pammi','warm brown skin, black hair, braid, forest green outfit, clean-shaven');
    assert.deepEqual([a.skin,a.hair,a.outfit,a.hairStyle,a.beard],['#b97952','#211f26','#275547','braid',false]);
    const b=generateCharacter('Berti','skin tone: #ab8964, hair color: grey, outfit: deep blue, hairstyle: short, beard');
    assert.deepEqual([b.skin,b.hair,b.outfit,b.hairStyle,b.beard],['#ab8964','#7d7d89','#263b68','short',true]);
    const c=generateCharacter('बिनती','काले बाल, जूड़ा, लाल साड़ी, बिना दाढ़ी');
    assert.deepEqual([c.hair,c.outfit,c.hairStyle,c.beard],['#211f26','#a4434a','bun',false]);
});

test('built-ins survive reload and custom designs can be saved and reused by stable ID',async()=>{
    storage();
    const initial=await listCharacters();
    assert.deepEqual(initial.map(x=>[x.id,x.builtIn]),[['sudha',true],['chander',true]]);
    initial[0].name='Wrong';
    assert.equal((await listCharacters())[0].name,'Sudha');
    const generated=generateCharacter('Binati','ivory dress, long black hair');
    const saved=await saveCharacter(generated);
    assert.deepEqual((await listCharacters()).find(p=>p.id===saved.id),generated);
    await assert.rejects(saveCharacter(generateCharacter('BINATI','short hair')), /already in the library/);
    await assert.rejects(saveCharacter({...generated,id:'space id'}),/valid character/);
    assert.throws(()=>generateCharacter('Storyteller','blue clothes'),/reserved/);
    assert.throws(()=>generateCharacter('Chandar','blue clothes'),/reserved/);
    assert.throws(()=>generateCharacter('Unknown','standing under a tree'),/supported feature/);
});

test('generates valid custom IDs when crypto.randomUUID is unavailable on plain HTTP origins', async () => {
    storage();
    const realCrypto = globalThis.crypto;
    const getRandomValues = realCrypto.getRandomValues.bind(realCrypto);
    Object.defineProperty(globalThis, 'crypto', {
        configurable: true,
        value: { getRandomValues },
    });
    try {
        const created = generateCharacter('HTTP Hero', 'short black hair, blue outfit');
        assert.match(created.id, /^custom-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
        const saved = await saveCharacter(created);
        assert.equal(saved.id, created.id);
    } finally {
        delete globalThis.crypto;
    }
});
