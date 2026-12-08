import test from 'node:test';
import assert from 'node:assert/strict';
import {actorFor, mouthAmount} from '../src/Bideocart.Web/wwwroot/js/veranda-actors.js';
test('only mapped character lines select an actor, never off-screen narrator',()=>{
 assert.equal(actorFor(' Sudha ', 'character'),'sudha');
 assert.equal(actorFor('चंदर','character'),'chander');
 assert.equal(actorFor('Sudha','narrator'), null);
 assert.equal(actorFor('Doctor','character'),null);
});
test('silence and out-of-clip time keep the mouth closed',()=>{
 const sound=(level)=>({numberOfChannels:1,sampleRate:8000,getChannelData:()=>new Float32Array(8000).fill(level)});
 assert.equal(mouthAmount(sound(0),.25),0);
 assert.equal(mouthAmount(sound(.3),-.5),0);
 assert.equal(mouthAmount(sound(.3),2),0);
 assert.ok(mouthAmount(sound(.06),.25)>0);
 assert.equal(mouthAmount(sound(.5),.25),1);
});
