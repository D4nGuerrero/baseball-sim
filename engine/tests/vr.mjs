import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { createVR } from '../../src/features/simulation/vr.ts';
import { box } from '../../src/features/simulation/homePlate.ts';

globalThis.document = { createElement: () => ({getContext: () => ({fillText(){}, fillRect(){}})}) };
Object.defineProperty(navigator, 'xr', {value:{}});
let tick, now = 0;
const xr = {
  setReferenceSpaceType(){}, setFramebufferScaleFactor(){}, setFoveation(){},
  setSession(){}, getReferenceSpace(){return {};}, setAnimationLoop(fn){ tick = fn; },
};
const vr = createVR({xr, shadowMap:{}, render(){}}, new Scene());
const buttons = Array.from({length:6}, () => ({pressed:false}));
const axes = [0,0,0,0];
const session = new EventTarget();
session.inputSources = [{handedness:'left', gamepad:{buttons,axes}}];
const position = new Vector3(1,1.6,.5);
const frame = {session, getViewerPose:()=>({transform:{position, orientation:{x:0,y:0,z:0,w:1}}})};
await vr.enter('watch', ()=>{}, session);
let triggers = 0;
vr.loop((_,__,fire) => { if (fire) triggers++; });
function step() { tick(now += 14, frame); }
function press(i) { buttons[i].pressed=true; step(); buttons[i].pressed=false; step(); }
function choose(index) {
  press(5);
  for(let i=0;i<index;i++) { axes[3]=1; step(); axes[3]=0; step(); }
  press(0);
}
function eye() {return position.clone().applyMatrix4(vr.camera.parent.matrixWorld);}
step();
assert(vr.watching);
choose(1);
press(0);
press(5);
choose(2);
assert(vr.automatic);
choose(5);
assert(Math.abs(eye().x - 68) < 1e-6);
for (const sign of [-1,1]) {
  choose(sign === -1 ? 3 : 4);
  assert(!vr.watching && !vr.automatic);
  axes[2]=sign;
  axes[3]=1;
  for(let i=0;i<160;i++) step();
  assert(Math.abs(sign*eye().x - box.inside - box.width) < 1e-6);
  assert(Math.abs(eye().z - box.back) < 1e-6);
  axes[2]=axes[3]=0;
  position.x -= sign*3;
  position.z -= 3;
  step();
  assert(Math.abs(sign*eye().x - box.inside) < 1e-6);
  assert(Math.abs(eye().z - box.front) < 1e-6);
  choose(3);
  assert(vr.watching);
}
assert.equal(triggers,0);
press(0);
assert.equal(triggers,1);
session.dispatchEvent(new Event('end'));
assert(!vr.active);
console.log('Verified VR menu, camera, auto-play, mode switching, trigger isolation and both batting boxes.');
