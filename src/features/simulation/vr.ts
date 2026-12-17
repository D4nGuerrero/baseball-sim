import * as T from 'three';
import { batProfile } from './batProfile.ts';
import { assistance } from './difficulty.ts';
import type { BatInput, Vec3 } from './types';

export type Sample = { time: number; grip: T.Vector3; axis: T.Vector3 };
export class BatTrace {
  samples: Sample[] = [];
  swung = false;
  record(sample: Sample | null, elapsed?: number) {
    const last = this.samples.at(-1);
    if (!sample) { this.samples = []; return; }
    if (last) {
      const dt = elapsed ?? sample.time - last.time;
      if (dt <= 0 || sample.time <= last.time) return;
      const cap = (s: Sample) => s.grip.clone().addScaledVector(s.axis, 2.47);
      const speed = cap(last).distanceTo(cap(sample)) / dt;
      if (dt > .06 || speed > 200 || last.grip.distanceTo(sample.grip) > dt * 120 ||
          last.axis.dot(sample.axis) < .35) this.samples = [];
      else if (speed > 24 && cap(sample).z < last.grip.z && cap(sample).z < cap(last).z)
        this.swung = true;
    }
    this.samples.push(sample);
  }

  resolve(input: BatInput, release: Vec3): BatInput {
    const rate = input.pitchRate ?? 1;
    const scale = assistance(input.difficulty) / rate;
    const half = Math.ceil(40 * assistance(input.difficulty) / rate);
    const samples = this.samples;
    if (!samples.length || samples[0].time > -.04) return input;
    let j = 0;
    // Uniform pitch-time samples for contact.rs. Preserve rigid bat length.
    const frames: [Vec3, Vec3][] = Array.from({length: 2 * half + 1}, (_, i) => {
      const time = (i - half) * .04 / half;
      while (j + 1 < samples.length && samples[j+1].time < time) j++;
      const a = samples[j], b = samples[j+1] ?? a;
      const u = a === b ? 0 : (time - a.time) / (b.time - a.time);
      const grip = a.grip.clone().lerp(b.grip, u);
      const axis = a.axis.clone().lerp(b.axis, u).normalize();
      return [grip.toArray(), grip.addScaledVector(axis, 2.47).toArray()];
    });
    const [,b] = frames[half];
    const aim = { x: T.MathUtils.clamp(b[0], -2, 2), y: T.MathUtils.clamp(b[1], .4, 4.6),
      rate, offset: 0, checked: !this.swung,
      track: [[Math.min(.04, samples.at(-1)!.time) * scale, 0, 0, 2.5, 0] as [number,number,number,number,number]] };
    return {...input, swing: {frames, release, aim}};
  }
}

export function createVR(renderer: T.WebGLRenderer, scene: T.Scene) {
  const xr = renderer.xr;
  const rig = new T.Group();
  rig.scale.setScalar(1 / .3048);
  const camera = new T.PerspectiveCamera(75, 1, .04, 1100);
  rig.add(camera);
  scene.add(rig);
  const bat = new T.Mesh(new T.LatheGeometry(batProfile.map(([y,r]) => new T.Vector2(r,y)), 12),
    new T.MeshLambertMaterial({color: 0xdca869}));
  bat.visible = false;
  scene.add(bat);
  let center = true;
  let hand: XRHandedness = 'right';
  let active = false;
  let closed = false;
  let pressed = false;
  const up = new T.Vector3(0,1,0);
  return {
    camera,
    get active() { return active; },
    async enter(side: XRHandedness, change: (on: boolean) => void) {
      hand = side;
      if (!navigator.xr) throw Error('Open over HTTPS in a WebXR headset browser.');
      const session = await navigator.xr.requestSession('immersive-vr', {requiredFeatures:['local-floor']});
      if (closed) return session.end();
      xr.enabled = true;
      xr.setReferenceSpaceType('local-floor');
      xr.setFramebufferScaleFactor(.75);
      session.addEventListener('end', () => {
        active = bat.visible = xr.enabled = false;
        xr.setAnimationLoop(null);
        renderer.shadowMap.enabled = true;
        if (!closed) change(false);
      }, {once:true});
      try {
        await xr.setSession(session);
        xr.setFoveation(.8);
        renderer.shadowMap.enabled = false;
        active = center = true;
        pressed = true;
        change(true);
      } catch (error) { await session.end(); throw error; }
    },
    loop(callback: ((now:number, pose: Omit<Sample,'time'> | null, trigger:boolean)=>void) | null) {
      xr.setAnimationLoop(callback && ((now, frame) => {
        const space = xr.getReferenceSpace();
        if (!space) return;
        const sources = Array.from(frame.session.inputSources);
        const trigger = sources.find(s => s.gamepad?.buttons[0]?.pressed);
        const fire = !!trigger && !pressed;
        pressed = !!trigger;

        if (center || sources.some(s => s.gamepad?.buttons[3]?.pressed)) {
          const head = frame.getViewerPose(space)?.transform;
          if (!head) return;
          const forward = new T.Vector3(0,0,-1).applyQuaternion(new T.Quaternion().copy(head.orientation));
          rig.rotation.y = Math.atan2(forward.x, -forward.z);
          rig.position.set(head.position.x,0,head.position.z).multiplyScalar(-rig.scale.x)
            .applyQuaternion(rig.quaternion).add(new T.Vector3(hand === 'left' ? 2.35 : -2.35,0,1.45));
          rig.updateMatrixWorld();
          center = false;
        }
        const gripSpace = sources.find(s => s.handedness === hand)?.gripSpace;
        const pose = gripSpace && frame.getPose(gripSpace,space);
        bat.visible = !!pose;
        if (!pose) return callback(now,null,fire);
        const grip = bat.position.copy(pose.transform.position).applyMatrix4(rig.matrixWorld);
        const axis = up.clone().applyQuaternion(bat.quaternion.copy(pose.transform.orientation).premultiply(rig.quaternion));
        callback(now, grip.length() < 9 ? {grip:grip.clone(),axis} : null, fire);
      }));
    },
    dispose() { closed = true; xr.setAnimationLoop(null); void xr.getSession()?.end(); }
  };
}
