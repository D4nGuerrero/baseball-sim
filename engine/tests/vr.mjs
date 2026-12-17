import assert from 'node:assert/strict';
import { mimicRendering } from '../../src/features/simulation/vrMimic.ts';
import { Scene, Vector3, Mesh, Group, Color } from 'three';
import { createPractice, teeContact } from '../../src/features/simulation/vrPractice.ts';
import { aimedPose, teeContactPhase } from '../../src/features/simulation/batGuide.ts';
import { batRadius } from '../../src/features/simulation/batProfile.ts';
import { createVR } from '../../src/features/simulation/vr.ts';
import { box } from '../../src/features/simulation/homePlate.ts';

const labels = [];
globalThis.document = { createElement: () => ({getContext: () => ({fillText(text){labels.push(text)}, fillRect(){}})}) };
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
const right = {buttons:Array.from({length:6},()=>({pressed:false})),axes:[0,0,0,0]};
session.inputSources[1].gamepad = right;
for (const dir of [1,-1]) {
  for(let i=0;i<3;i++) {
    right.axes[2] = dir;
    step();
    assert.equal(vr.scrub,0);
    right.axes[2] = 0;
    step();
  }
  if (dir === 1) assert(Math.abs(eye().x-4)<1e-6 && Math.abs(eye().z)<1e-6);
}
assert(Math.abs(eye().z-4)<1e-6);
for (const i of [4,5]) {
  const direction = i === 4 ? 1 : -1;
  right.buttons[i].pressed=true;
  step();
  assert.equal(vr.scrub,direction);
  assert(!panel.visible);
  step();
  assert.equal(vr.scrub,0);
  for(let j=0;j<18;j++) step();
  assert.equal(Math.sign(vr.scrub),direction);
  right.buttons[i].pressed=false;
  step();
  assert.equal(vr.scrub,0);
}
press(5);
assert(panel.visible);
press(5);
assert(!panel.visible);
const bat = vr.camera.parent.parent.children.find(node=>node.isMesh);
vr.review({frames:[[[0,2,0],[2.47,2,0]],[[0,3,0],[2.47,3,0]]]},0);
assert(bat.visible && bat.position.y === 2.5);
vr.setReady(true);
step();
// Practice consumes the trigger without starting a pitch or skipping a play.
choose(10);
select(0);
press(0);
assert(!vr.watching);
choose(2);
press(5);
const zone = vr.camera.parent.parent.getObjectByName('VR strike zone');
assert(!zone.visible);
choose(8); select(1);
assert(zone.visible);
choose(8); select(2);
assert(!zone.visible);
choose(7);
assert(vr.mimic && !bat.visible && vr.practiceSwing.phase === -.4);
function verifyPlacement() {
  const view = eye();
  const center = new Vector3(-2.85,0,1.115).multiplyScalar(vr.practiceSwing.inches/76);
  right.axes[2] = 1;
  right.axes[3] = 1;
  for(let i=0;i<143;i++) step();
  right.axes[2] = right.axes[3] = 0;
  assert(center.distanceTo(center.clone().applyMatrix4(vr.placement)) < 1e-6);
  assert(new Vector3(0,1,0).transformDirection(vr.placement).y === 1);
  assert(new Vector3(0,0,1).transformDirection(vr.placement).z < -.999);
  axes[2] = 1;
  for(let i=0;i<200;i++) step();
  axes[2] = 0;
  assert(center.clone().applyMatrix4(vr.placement).x > box.inside + box.width);
  assert(view.distanceTo(eye()) < 1e-6);
  press(3);
  assert(center.distanceTo(center.clone().applyMatrix4(vr.placement)) < 1e-6);
}
verifyPlacement();
right.buttons[4].pressed = true;
step();
assert.equal(vr.practiceSwing.phase,-.395);
for (let i=0;i<180;i++) step();
assert(vr.practiceSwing.phase>0);
assert(zone.visible);
right.buttons[4].pressed = false;
right.buttons[5].pressed = true;
step();
assert(zone.visible && vr.practiceSwing.phase < .15 && !panel.visible);
right.buttons[5].pressed = false;
press(0);
assert.equal(vr.practiceSwing.phase,-.4);
choose(5);
assert(vr.practiceSwing.left);
choose(7);
assert(!vr.mimic);
choose(6);
assert(vr.watching);
vr.contact(undefined,true);
assert(zone.visible);
vr.contact(undefined,false);
assert(!zone.visible);
choose(11); select(3); press(5);
const ring = zone.getObjectByName('Pitch location');
vr.contact(undefined,false,{x:.70,z:1.6});
assert(!ring.visible);
vr.contact(undefined,true,{x:.70,z:1.6});
assert(zone.visible && ring.visible && ring.material.color.getHex() === 0x38ff86);
assert.deepEqual(ring.position.toArray(),[.70,1.6,0]);
vr.contact(undefined,true,{x:-.86,z:3});
assert.equal(ring.material.color.getHex(),0xff4747);
vr.contact();
assert(ring.visible);
choose(11); select(0);
vr.contact();
assert(!zone.visible && !ring.visible);
for (const left of [true,false]) for (const inches of [36,60,70,76,96]) for (const teeY of [1.5,2.5,3.5]) {
  const scale = inches / 76;
  const height = Math.min(teeY,Math.floor(inches*.6)/12)/scale;
  const time = teeContactPhase(height,left,undefined,scale);
  const {grip,axis} = aimedPose({x:0,y:height},left,undefined,time);
  const delta = new Vector3(0,height,0).sub(grip);
  const along = delta.dot(axis);
  assert(Math.abs(delta.addScaledVector(axis,-along).length() - .121/scale - batRadius(along)) < .003);
}
assert.equal(triggers,0);
press(0);
assert.equal(triggers,1);
session.dispatchEvent(new Event('end'));
assert(!vr.active);
console.log('Verified VR menu, camera, auto-play, mode switching, trigger isolation and both batting boxes.');

const target = new Vector3(0,2.5,0);
const swing = (z, y=2.5) => ({grip:new Vector3(-2,y,z),axis:new Vector3(1,0,0)});
const contact = teeContact(swing(2),swing(-2),1/18,target);
assert(contact && contact.velocity[2] < -70);
assert(teeContact(swing(2,2.4),swing(-2,2.4),1/18,target).velocity[1] > 0);
assert(!teeContact(swing(2,3),swing(-2,3),1/18,target));
assert(!teeContact(swing(2),swing(-2),.3,target));
const scene = new Scene();
const practice = createPractice(scene);
const [tee, guides] = scene.children;
const ball = tee.children.at(-1);
practice.step(2.5,swing(2),1/18,false,true);
practice.step(2.5,swing(-2),1/18,false,true);
assert(ball.position.z < 0 && guides.visible);
assert(labels.at(-2).includes('Bat angle 0.0°') && labels.at(-2).includes('Swing 49.1 mph'));
assert(labels.at(-1).includes('Launch 0.0°') && labels.at(-1).includes('EV 60.3 mph'));
assert(guides.children[0].position.equals(target));
assert(guides.children[2].position.z < -200);
assert(guides.children[1].position.z < -19);
practice.step(2.5,null,1/18,true,true);
assert(!guides.visible && ball.position.equals(target));
practice.step(3,swing(2,3),1/18,false,true);
practice.pause();
practice.step(3,swing(-2,3),1/18,false,true);
assert.equal(ball.position.y,3);
assert.equal(ball.position.z,0);
practice.disable();
assert(!tee.visible && !guides.visible);
console.log('Verified swept tee hits, launch angle, misses, guides, reset, height and tracking gaps.');

const ar = new EventTarget();
ar.inputSources = session.inputSources;
ar.environmentBlendMode = 'alpha-blend';
await vr.enter('right',()=>{},ar,true);
vr.loop(()=>{});
frame.session = ar;
step();
assert(vr.passthrough && vr.mimic);
verifyPlacement();
assert.equal(vr.practiceSwing.inches,70);
assert.equal(vr.userHeight,70);
function adjust(index) {
  press(5);
  for(let i=0;i<index;i++) {axes[3]=1;step();axes[3]=0;step();}
  axes[2]=1;step();axes[2]=0;step();
  press(5);
}
adjust(3);
assert.equal(vr.practiceSwing.inches,71);
assert.equal(vr.userHeight,70);
adjust(5);
assert.equal(vr.userHeight,71);
choose(4);
for(let i=0;i<100;i++) step();
assert.equal(vr.practiceSwing.phase,.78);
press(0);
assert.equal(vr.practiceSwing.phase,-.4);
ar.dispatchEvent(new Event('end'));
assert(!vr.passthrough && !vr.mimic);
const body = new Group(), model = new Group(), rig = new Group(), jersey = new Mesh();
body.add(jersey);
const original = jersey.material;
const sky = new Color(0x222222);
scene.background = sky;
scene.add(body,model,rig);
tee.visible = true;
const filter = mimicRendering(scene,rig);
filter.pose(body,model);
const movement = body.matrix.clone().makeTranslation(8,0,-4);
filter.before(false,movement,[tee]);
for (const node of [body,model,tee]) assert(node.matrixWorld.equals(movement));
filter.after();
for (const node of [body,model,tee]) assert.equal(node.matrixWorld.elements[12],0);
filter.before(true);
assert(body.visible && model.visible && rig.visible && !tee.visible);
assert.equal(scene.background,null);
assert.equal(jersey.material.opacity,.36);
assert.equal(original.opacity,1);
filter.after();
assert(tee.visible && scene.background === sky && jersey.material === original);
filter.dispose();
console.log('Verified pitch markers, AR mode, mimic opacity and restoration.');
