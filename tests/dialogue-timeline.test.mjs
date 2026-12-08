import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateCueDuration, estimateTimeline, planTimeline } from '../src/Bideocart.Web/wwwroot/js/dialogue-timeline.js';
const line = (number, lane, duration) => ({line:number,lane,speaker:lane,duration});
const round = n => Number(n.toFixed(3));
test('decoded duration drives both lanes on a shared axis with no trailing gap',()=>{
 const result = planTimeline([line(2,'narrator',1.2),line(3,'character',.8),line(4,'character',2)]);
 assert.deepEqual(result.cues.map(x=>[x.lane,round(x.start),round(x.end)]),[
   ['narrator',0,1.2],['character',1.35,2.15],['character',2.3,4.3],
 ]);
 assert.equal(round(result.duration),4.3);
 assert.equal(result.pendingCount,0);
});
test('missing or invalid duration does not guess downstream positions',()=>{
 const result=planTimeline([line(2,'narrator',1),line(3,'character',null),line(4,'character',2),line(5,'character',Infinity)]);
 assert.equal(result.duration,null);
 assert.equal(result.pendingCount,2);
 assert.deepEqual(result.cues.map(x=>x.start),[0,null,null,null]);
 assert.equal(result.cues[2].duration,2);
});
test('a single clip has its exact duration; an empty scene is not playable',()=>{
 assert.equal(planTimeline([line(2,'narrator',1.848)]).duration,1.848);
 assert.equal(planTimeline([]).duration,null);
});
test('estimateTimeline computes immediate playable visual durations before audio is generated',()=>{
 assert.ok(estimateCueDuration('Hi') >= 2.2);
 const plan = estimateTimeline([
  {line:1,lane:'narrator',speaker:'Storyteller',text:'साँझ ढलते ही यमुना के घाट पर सन्नाटा उतर आया था।'},
  {line:2,lane:'character',speaker:'Sudha',text:'चंदर, एक बात बोलें?'},
 ]);
 assert.equal(plan.pendingCount,0);
 assert.ok(plan.duration > 4.5);
});
