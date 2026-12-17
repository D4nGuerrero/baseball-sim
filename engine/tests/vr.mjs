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
function choose(index) { press(5); select(index); }
function select(index) {
  for(let i=0;i<index;i++) { axes[3]=1; step(); axes[3]=0; step(); }
  press(0);
}
function eye() {return position.clone().applyMatrix4(vr.camera.parent.matrixWorld);}
step();
assert(vr.watching);
choose(7);
select(0);
assert(Object.values(vr.graphics).every(v=>!v));
select(2);
assert(vr.graphics.Crowd && !vr.graphics.Sidelines);
press(5);
choose(7);
select(1);
assert(Object.values(vr.graphics).every(Boolean));
press(5);
choose(1);
press(0);
press(5);
choose(2);
assert(vr.automatic);
press(5);
const panel = vr.camera.parent.children.find(child => child.isMesh);
const anchor = panel.position.clone();
position.x += .4;
step();
assert(panel.position.equals(anchor));
press(5);
press(5);
assert(!panel.position.equals(anchor));
press(5);
choose(5);
select(1);
assert.equal(vr.view,'Free camera');
const start = eye().z;
axes[3] = -1;
step();
axes[3] = 0;
assert(eye().z < start);
choose(5);
select(3);
select(1);
assert(Math.abs(eye().x - 68) < 1e-6);
for (const sign of [-1,1]) {
  choose(sign === -1 ? 3 : 4);
  assert(!vr.watching && !vr.automatic);
  if (sign === -1) {
    session.inputSources.push({handedness:'right',gripSpace:{}});
    frame.getPose = () => ({transform:{position,orientation:{x:0,y:0,z:0,w:1}}});
    let sample;
    vr.loop((_,pose,fire) => { sample = pose; if (fire) triggers++; });
    step();
    const before = sample.grip.clone();
    choose(5);
    axes[2] = 1; step(); axes[2] = 0; step();
    for (let i=0;i<3;i++) {axes[3]=1; step(); axes[3]=0; step();}
    axes[2] = 1; step(); axes[2] = 0; step();
    press(5);
    assert(Math.abs(sample.grip.x-before.x-.01/.3048)<1e-6);
    assert(Math.abs(sample.axis.z-Math.sin(Math.PI/36))<1e-6);
  }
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
choose(3);
choose(4);
select(1);
assert(vr.watching && vr.view === 'Free camera');
let inspecting = false;
vr.setReady(true, {inspect:()=>{ inspecting = true; }});
choose(8);
assert(inspecting);
vr.setReady(false, {inspecting:true});
step();
assert(vr.inspecting);
session.inputSources[1].gamepad = {buttons:[],axes:[0,0,-1,0]};
step();
assert(vr.scrub < 0);
session.inputSources[1].gamepad.axes[2] = 1;
step();
assert(vr.scrub > 0);
session.inputSources[1].gamepad.axes[2] = 0;
assert(Math.abs(eye().z-4)<1e-6);
const bat = vr.camera.parent.parent.children.find(node=>node.isMesh);
vr.review({frames:[[[0,2,0],[2.47,2,0]],[[0,3,0],[2.47,3,0]]]},0);
assert(bat.visible && bat.position.y === 2.5);
vr.setReady(true);
step();
assert.equal(triggers,0);
press(0);
assert.equal(triggers,1);
session.dispatchEvent(new Event('end'));
assert(!vr.active);
console.log('Verified VR menu, camera, auto-play, mode switching, trigger isolation and both batting boxes.');
