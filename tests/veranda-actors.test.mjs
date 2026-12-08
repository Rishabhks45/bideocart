import test from 'node:test';
import assert from 'node:assert/strict';
import {actorFor, mouthAmount, stageMouths} from '../src/Bideocart.Web/wwwroot/js/veranda-actors.js';
test('only mapped character lines select an actor, never off-screen narrator',()=>{
 assert.equal(actorFor(' Sudha ', 'character'),'sudha');
 assert.equal(actorFor('चंदर','character'),'chander');
 assert.equal(actorFor('Sudha','narrator'), null);
 assert.equal(actorFor('Doctor','character'),null);
});
test('explicit cast identities win over actor names; the narrator is always off screen',()=>{
 assert.equal(actorFor('Doctor','character','speaker-4'),'speaker-4');
 assert.equal(actorFor('Sudha','character','another-sudha'),'another-sudha');
 assert.equal(actorFor('Sudha','character',null),null);
 assert.equal(actorFor('Storyteller','narrator','speaker-4'),null);
});
test('custom SVG mouths provide the exact video geometry while legacy art still renders',()=>{
 const stage={querySelectorAll:()=>[
   {dataset:{mouth:'sudha'}},
   {dataset:{mouth:'speaker-4',x:'120',y:'338',rx:'5.5',fill:'#661133',scale:'0.7'}},
   {dataset:{mouth:'bad',x:'453',y:'170',rx:'8'}},
 ]};
 const geometry=stageMouths(stage);
 assert.equal(geometry.get('sudha').x,137);
 assert.deepEqual(geometry.get('speaker-4'),{x:120,y:338,rx:5.5,fill:'#661133',scale:.7});
 assert.equal(geometry.has('bad'),false);
});
test('silence and out-of-clip time keep the mouth closed',()=>{
 const sound=(level)=>({numberOfChannels:1,sampleRate:8000,getChannelData:()=>new Float32Array(8000).fill(level)});
 assert.equal(mouthAmount(sound(0),.25),0);
 assert.equal(mouthAmount(sound(.3),-.5),0);
 assert.equal(mouthAmount(sound(.3),2),0);
 assert.ok(mouthAmount(sound(.06),.25)>0);
 assert.equal(mouthAmount(sound(.5),.25),1);
});
