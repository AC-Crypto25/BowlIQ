import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calculateSpeed,angle,nearest,crossing,locateBall} from '../core.mjs';
test('31 frames at 60 fps over 18.5 m',()=>{const v=calculateSpeed(18.5,0,31/60,60);assert.ok(Math.abs(v.kmh-128.9032258)<1e-5);assert.ok(Math.abs(v.mph-80.09674)<.01);assert.equal(Math.round(v.frameIntervals),31);assert.ok(v.low<v.kmh&&v.high>v.kmh)});
test('slow motion correction',()=>{const a=calculateSpeed(18.5,0,2,120,4);assert.equal(a.time,.5);assert.equal(a.frameIntervals,60)});
test('invalid events do not report speed',()=>{for(const args of [[18.5,1,0,60],[18.5,null,1,60],[0,0,1,60],[18,0,1,0]])assert.equal(calculateSpeed(...args),null)});
test('angle, nearest and line crossing',()=>{assert.equal(angle({x:1,y:0},{x:0,y:0},{x:0,y:1}),90);assert.equal(nearest([{t:0},{t:1}],.96).t,1);assert.equal(nearest([{t:0}],.5),null);assert.equal(crossing({x:0,t:0},{x:10,t:1},5),.5)});
test('color and motion candidate is not produced from identical frames',()=>{const a=new Uint8ClampedArray(40*40*4);assert.equal(locateBall(a,a,40,40,{x:20,y:20},[255,0,0],15),null)});
test('synthetic isolated red moving object is tracked',()=>{const w=60,h=40,a=new Uint8ClampedArray(w*h*4),b=a.slice();for(let y=18;y<23;y++)for(let x=28;x<33;x++)b[(y*w+x)*4]=255;const p=locateBall(b,a,w,h,{x:30,y:20},[255,0,0],15);assert.ok(p);assert.ok(Math.hypot(p.x-30,p.y-20)<2)});
