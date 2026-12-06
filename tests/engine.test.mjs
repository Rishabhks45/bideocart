import test from 'node:test';
import assert from 'node:assert/strict';
import {validateJson,renderSvg,poseAt} from '../src/Bideocart.Web/wwwroot/js/character.js';
const c=validateJson('{}');
test('valid presets render distinct SVG rigs without raster assets',()=>{const variants=['krishna','rama','shiva'].map(preset=>renderSvg({...c,preset}));assert.equal(new Set(variants).size,3);for(const svg of variants){assert.match(svg,/<svg/);assert.match(svg,/data-rig="eyes"/);assert.doesNotMatch(svg,/<image|https?:\/\/(?!www\.w3\.org)/);}});
test('invalid and injection colors are rejected',()=>{for(const raw of ['null','[]','{"skin":"<script>"}','{"motion":"bad"}','{"preset":"unknown"}'])assert.throws(()=>validateJson(raw));});
test('animation is deterministic with blink, talk and gesture variation',()=>{assert.deepEqual(poseAt(1,'idle'),poseAt(1,'idle'));assert.ok(poseAt(4.1,'idle').blink<1);assert.ok(poseAt(.2,'talk').mouth>1);assert.ok(Math.abs(poseAt(.6,'gesture').arm)>8);});