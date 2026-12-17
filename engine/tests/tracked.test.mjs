// node --experimental-strip-types engine/tests/tracked.test.mjs
import assert from 'node:assert/strict';
import {Scene} from 'three';
import {athlete} from '../../src/features/simulation/athlete.ts';
import {models} from '../../src/features/simulation/diamond3d.ts';
import {trackedSwing} from './trackedPose.mjs';
import frames from './trackedFrames.json' with {type:'json'};

// The mesh only needs canvas for uniform and shadow textures.
const ctx = new Proxy({}, {get:()=>()=>ctx});
globalThis.document={createElement:()=>({getContext:()=>ctx})};
globalThis.Path2D=globalThis.Image=class {};
const scene=new Scene();
const player=athlete(scene,models(),{id:140,code:'TEX'},true,'hitter',false);
assert.equal(frames.length,398);
let last;
for(const [i,f] of frames.entries()) {
  assert.equal(f.index,i);
  const swing=trackedSwing(f);
  const {pose,axis,grip,head}=swing;
  assert(Math.abs(axis.length()-1)<1e-8);
  for(const hand of pose.hands) assert(hand.clone().sub(grip).cross(axis).length()<1e-8);
  assert(Math.abs(grip.x*54+760-f.points.handle[0])<1e-6);
  assert(Math.abs(707-grip.y*54-f.points.handle[1])<1e-6);
  if(last) {
    assert(f.elapsedPlaybackMs>frames[i-1].elapsedPlaybackMs);
    assert(axis.distanceTo(last.axis)<.3);
    assert(grip.distanceTo(last.grip)<.25);
    assert(Math.abs(pose.yaw-last.pose.yaw)<.2);
  }
  player.pose(pose);
  player.head.position.copy(head);
  scene.updateMatrixWorld();
  scene.traverse(node=>assert(node.matrixWorld.elements.every(Number.isFinite)));
  last=swing;
}
console.log('Verified all 398 tracked poses, timestamps, grip alignment and mesh transforms.');
