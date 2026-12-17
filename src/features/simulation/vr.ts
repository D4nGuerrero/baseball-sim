import { box } from './homePlate.ts';
import { vrMenu, type VRMode } from './vrMenu.ts';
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
  let menu: ReturnType<typeof vrMenu> | undefined;
  let previous = 0;
  let stickDown = false;
  let ready = true;
  const origin = new T.Vector3();
  const offset = new T.Vector3();
  let active = false;
  let closed = false;
  let pressed = false;
  const up = new T.Vector3(0,1,0);
  return {
    camera,
    get active() { return active; },
    get watching() { return active && menu?.mode === 'watch'; },
    get automatic() { return menu?.auto; },
    setReady(value: boolean) { ready = value; },
    async enter(side: VRMode, change: (on: boolean) => void, existing?: XRSession) {
      menu ??= vrMenu(rig);
      menu.reset(side);
      if (!navigator.xr) throw Error('Open over HTTPS in a WebXR headset browser.');
      const session = existing ?? await navigator.xr.requestSession('immersive-vr', {requiredFeatures:['local-floor']});
      if (closed) return session.end();
      xr.enabled = true;
      xr.setReferenceSpaceType('local-floor');
      xr.setFramebufferScaleFactor(.75);
      session.addEventListener('end', () => {
        active = bat.visible = xr.enabled = false;
        menu?.reset('watch');
        xr.setAnimationLoop(null);
        renderer.shadowMap.enabled = true;
        if (!closed) change(false);
      }, {once:true});
      try {
        await xr.setSession(session);
        xr.setFoveation(.8);
        renderer.shadowMap.enabled = false;
        active = true;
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

        const head = frame.getViewerPose(space)?.transform;
        if (!head || !menu) return;
        const dt = Math.min(.05, (now - previous) / 1000);
        previous = now;
        const pads = sources.flatMap(s => s.gamepad ? [s.gamepad] : []);
        const consumed = menu.update(pads, head, fire, ready, frame.session);
        const hand = menu.mode;
        const watching = hand === 'watch';
        const click = pads.some(p => p.buttons[3]?.pressed);
        const sign = hand === 'left' ? 1 : -1;
        const seat = menu.seat;
        if (menu.centered() || (click && !stickDown && !menu.open)) {
          const forward = new T.Vector3(0,0,-1).applyQuaternion(new T.Quaternion().copy(head.orientation));
          rig.rotation.y = Math.atan2(forward.x, -forward.z) +
            (watching ? Math.atan2(seat.x, seat.z + 30) : 0);
          origin.set(head.position.x,0,head.position.z).multiplyScalar(-rig.scale.x)
            .applyQuaternion(rig.quaternion);
          offset.copy(watching ? new T.Vector3(seat.x,seat.y,seat.z)
              : new T.Vector3(sign * 2.35,0,menu.stance.z));
        }
        stickDown = click;
        if (!watching && !consumed) {
          const axes = sources.find(s => s.handedness === 'left')?.gamepad?.axes;
          const move = (n = 0) => Math.abs(n) > .18 ? n * dt * 3 : 0;
          offset.x += move(axes?.[2]);
          offset.z += move(axes?.[3]);
          offset.x = sign * T.MathUtils.clamp(sign * offset.x, box.inside, box.inside + box.width);
          offset.z = T.MathUtils.clamp(offset.z, box.front, box.back);
        }
        rig.position.copy(offset).add(origin);
        if (!watching) {
          const eye = new T.Vector3().copy(head.position).multiplyScalar(rig.scale.x)
            .applyQuaternion(rig.quaternion).add(rig.position);
          rig.position.x += sign * T.MathUtils.clamp(sign * eye.x, box.inside, box.inside + box.width) - eye.x;
          rig.position.z += T.MathUtils.clamp(eye.z, box.front, box.back) - eye.z;
        }
        rig.updateMatrixWorld();
        if (consumed) {
          bat.visible = false;
          renderer.render(scene,camera);
          return;
        }
        if (watching) {
          bat.visible = false;
          return callback(now,null,fire);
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
