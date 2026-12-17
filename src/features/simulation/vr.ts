import { createPractice, gloveProxy } from './vrPractice.ts';
import { box } from './homePlate.ts';
import { vrMenu, type BatOptions, type Player, type VRMode } from './vrMenu.ts';
import * as T from 'three';
import { batProfile, batRadius } from './batProfile.ts';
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

  // Only wake the worker early when the latest segment crosses the ball.
  // Rust still verifies the sweep and owns the result.
  overlaps(ballAt: (time:number) => T.Vector3, difficulty: BatInput['difficulty']) {
    const a = this.samples.at(-2), b = this.samples.at(-1);
    if (!a || !b || b.time < -.04 || this.samples[0].time > -.04) return false;
    const axis = new T.Vector3(), grip = new T.Vector3();
    for (let t = Math.max(a.time,-.04); t <= b.time; t += .0005) {
      const u = (t-a.time)/(b.time-a.time);
      axis.lerpVectors(a.axis,b.axis,u).normalize();
      const diff = ballAt(t).sub(grip.lerpVectors(a.grip,b.grip,u));
      const d = T.MathUtils.clamp(diff.dot(axis),0,2.47);
      if (diff.addScaledVector(axis,-d).lengthSq() <= (.121 + batRadius(d,difficulty)) ** 2) return true;
    }
    return false;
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

export function createVR(renderer: T.WebGLRenderer, scene: T.Scene, players: Player[] = []) {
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
  let practice: ReturnType<typeof createPractice> | undefined;
  let practicing = false, mimic = false, phase = -400;
  const glove = gloveProxy();
  scene.add(glove);
  function zone(crossed:boolean) {
    practice?.setHeight(menu?.userHeight ?? 70);
    if (practice) practice.zone.visible = active && (menu?.zone === 'Always' ||
      menu?.zone === 'After contact or plate crossing' && crossed);
  }
  const placement = new T.Matrix4();
  const displacement = new T.Vector3();
  const stanceCenter = new T.Vector3();
  let yaw = 0;
  let lastPoseTime = 0;
  let menu: ReturnType<typeof vrMenu> | undefined;
  let previous = 0, fps = 0, count = 0, since = 0;
  let headYaw = 0, baseYaw = 0, snap = false;
  const anchor = new T.Vector3();
  const delta = new T.Vector3();
  const quat = new T.Quaternion();
  const place = () => {
    origin.copy(anchor).multiplyScalar(-rig.scale.x).applyQuaternion(rig.quaternion);
    rig.position.copy(offset).add(origin);
    rig.updateMatrixWorld();
  };
  let stickDown = false;
  let ready = true;
  let scrub = 0, resetView = false, heldDirection = 0, heldSince = 0;
  const pivot = new T.Vector3();
  const cap = new T.Vector3();
  let options: BatOptions | undefined;
  const origin = new T.Vector3();
  const offset = new T.Vector3();
  let active = false, passthrough = false;
  let lastPitch: {x:number;z:number} | undefined;
  let closed = false;
  let pressed = false;
  const up = new T.Vector3(0,1,0);
  return {
    camera,
    get passthrough() { return active && passthrough; },
    rig,
    get active() { return active; },
    placement,
    get practiceObjects() { return practice ? [practice.tee,practice.zone] : []; },
    get mimic() { return active && mimic; },
    get userHeight() { return menu?.userHeight ?? 70; },
    get practiceSwing() {
      return active && mimic && menu ? {left:menu.mode === 'left',height:menu.height,inches:menu.playerHeight,phase:phase/1000} : null;
    },
    contact(hit?: import('./types').Impact, crossed = false, pitch?: {x:number;z:number}) {
      if (!practicing) {
        if (pitch) lastPitch = crossed ? pitch : undefined;
        zone(crossed || !!lastPitch);
        practice?.location(menu?.location && menu.zone !== 'Off' ? lastPitch : undefined);
      }
      if (!practicing) practice?.show(active && menu?.dev ? hit : undefined);
    },
    get graphics() { return active ? menu?.graphics : undefined; },
    get inspecting() { return active && !!options?.inspecting; },
    get scrub() { return scrub; },
    review(swing: BatInput['swing'], time: number) {
      bat.visible = !!swing && time >= -.04 && time <= .04;
      if (!swing || !bat.visible) return;
      const frames = swing.frames;
      const index = T.MathUtils.clamp((time + .04) / .08, 0, 1) * (frames.length - 1);
      const i = Math.floor(index), a = frames[i], b = frames[i+1] ?? a;
      bat.position.fromArray(a[0]).lerp(delta.fromArray(b[0]), index-i);
      cap.fromArray(a[1]).lerp(delta.fromArray(b[1]), index-i);
      bat.quaternion.setFromUnitVectors(up, cap.sub(bat.position).normalize());
    },
    get watching() { return active && !options?.inspecting && menu?.mode === 'watch'; },
    get lens() { return menu?.lens; },
    get view() { return menu?.view ?? 'Spectator'; },
    get manager() { return menu?.manager ?? 0; },
    get firstPerson() { return !!menu?.firstPerson; },
    get subject() { return menu?.subject; },
    get seat(): [number,number,number] {
      const s = menu!.seat;
      return [s.x, s.y + 5.5, s.z];
    },
    align(eye: T.Vector3, aim: T.Vector3) {
      if (!menu || menu.open || menu.view === 'Free camera' || menu.view === 'Spectator') return;
      offset.copy(eye);
      rig.rotation.y = headYaw + Math.atan2(eye.x - aim.x, eye.z - aim.z);
      place();
    },
    get automatic() { return menu?.auto; },
    setReady(value: boolean, settings?: BatOptions) {
      if (!!options?.inspecting !== !!settings?.inspecting) {
        resetView = true;
        snap = false;
        heldDirection = scrub = 0;
        pivot.fromArray(settings?.pivot ?? [0,2.5,0]);
      }
      ready = value;
      options = settings;
    },
    async enter(side: VRMode, change: (on: boolean) => void, existing?: XRSession, ar = false) {
      practice ??= createPractice(scene);
      menu ??= vrMenu(rig, players);
      menu.reset(side,ar);
      if (!navigator.xr) throw Error('Open over HTTPS in a WebXR headset browser.');
      const session = existing ?? await navigator.xr.requestSession(ar ? 'immersive-ar' : 'immersive-vr', {requiredFeatures:['local-floor']});
      if (closed) return session.end();
      if (ar && session.environmentBlendMode !== 'alpha-blend') {
        await session.end();
        throw Error('This headset browser does not provide camera passthrough.');
      }
      passthrough = ar;
      lastPitch = undefined;
      xr.enabled = true;
      xr.setReferenceSpaceType('local-floor');
      xr.setFramebufferScaleFactor(.68);
      session.addEventListener('end', () => {
        active = bat.visible = xr.enabled = false;
        practice?.disable();
        practicing = mimic = glove.visible = false;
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
        if (!menu.open) {
          if (!since) since = now;
          count++;
          if (now - since >= 1000) {
            fps = Math.round(count * 1000 / (now - since));
            since = now;
            count = 0;
          }
        } else { since = count = 0; }
        // Reserve A/B for replay. X/Y on the left controller still toggle the menu.
        const menuPads = options?.inspecting || mimic
          ? sources.flatMap(s => s.handedness === 'left' && s.gamepad ? [s.gamepad] : [])
          : pads;
        const consumed = menu.update(pads, head, fire, ready, frame.session, fps, options, menuPads);
        if (consumed) heldDirection = scrub = 0;
        if (menu.tee !== practicing) {
          practice?.disable();
          practicing = menu.tee;
          lastPitch = undefined;
        }
        if (mimic !== menu.mimic) {
          mimic = menu.mimic;
          phase = -400;
          resetView = true;
          practice?.disable();
        }
        glove.visible = false;
        if (consumed) practice?.pause();
        const hand = menu.mode;
        const inspecting = !!options?.inspecting;
        const watching = inspecting || hand === 'watch';
        const click = pads.some(p => p.buttons[3]?.pressed);
        const sign = hand === 'left' ? 1 : -1;
        const seat = menu.seat;
        if (menu.centered() || resetView || (click && !stickDown && !menu.open)) {
          resetView = false;
          yaw = 0;
          displacement.set(0,0,0);
          placement.identity();
          const forward = new T.Vector3(0,0,-1).applyQuaternion(new T.Quaternion().copy(head.orientation));
          headYaw = Math.atan2(forward.x, -forward.z);
          baseYaw = watching && !inspecting ? Math.atan2(seat.x, seat.z + 30) : 0;
          rig.rotation.y = headYaw + baseYaw;
          anchor.copy(head.position);
          if (!inspecting && (!watching || menu.view === 'Spectator' || menu.view === 'Free camera')) anchor.y = 0;
          origin.copy(anchor).multiplyScalar(-rig.scale.x).applyQuaternion(rig.quaternion);
          offset.copy(inspecting ? delta.set(0,.8,4).add(pivot) : watching ? new T.Vector3(seat.x,seat.y,seat.z)
              : new T.Vector3(sign * 2.35,0,menu.stance.z));
        }
        stickDown = click;
        if ((inspecting || mimic) && !consumed) {
          const pad = sources.find(s => s.handedness === 'right')?.gamepad;
          const direction = Number(!!pad?.buttons[4]?.pressed) - Number(!!pad?.buttons[5]?.pressed);
          if (direction !== heldDirection) {
            heldDirection = direction;
            heldSince = now;
            scrub = direction;
          } else scrub = now - heldSince > 220 ? direction * dt * 40 : 0;
          if (mimic) {
            if (fire || direction) menu.pause();
            if (fire) phase = -400;
            else if (menu.playing) {
              if (phase >= 780) phase = -400;
              phase = Math.min(780,phase + dt*1000);
              if (phase >= 780) menu.pause();
            } else phase = T.MathUtils.clamp(phase + scrub*5,-400,780);
          }
        }
        if ((inspecting || watching && menu.view === 'Free camera') && !consumed) {
          const left = sources.find(s => s.handedness === 'left')?.gamepad;
          const right = sources.find(s => s.handedness === 'right')?.gamepad;
          const axis = (n = 0) => Math.abs(n) > .18 ? n : 0;
          const turn = axis(right?.axes[2]);
          if (Math.abs(turn) > .65 && !snap) {
            const rotation = (inspecting ? 1 : -1) * Math.sign(turn) * Math.PI / 6;
            if (inspecting) offset.sub(pivot).applyAxisAngle(up,rotation).add(pivot);
            baseYaw += rotation;
            rig.rotation.y = headYaw + baseYaw;
            origin.copy(anchor).multiplyScalar(-rig.scale.x).applyQuaternion(rig.quaternion);
          }
          snap = Math.abs(turn) > .45;
          const speed = inspecting ? 2 : pads.some(p=>p.buttons[1]?.pressed) ? 55 : 12;
          delta.set(axis(left?.axes[2]),0,axis(left?.axes[3]))
            .applyQuaternion(quat.copy(head.orientation)).applyQuaternion(rig.quaternion);
          delta.y = -axis(right?.axes[3]);
          offset.addScaledVector(delta, speed * dt);
          offset.y = T.MathUtils.clamp(offset.y, -3, 300);
        }
        if (mimic && !consumed) {
          const left = sources.find(s => s.handedness === 'left')?.gamepad?.axes;
          const right = sources.find(s => s.handedness === 'right')?.gamepad?.axes;
          const axis = (n = 0) => Math.abs(n) > .18 ? n : 0;
          yaw += axis(right?.[2]) * dt * Math.PI / 2;
          // Use horizontal headset heading for placement. Never rotate the viewer.
          const forward = delta.set(0,0,-1).applyQuaternion(quat.copy(head.orientation))
            .applyQuaternion(rig.quaternion);
          const heading = Math.atan2(-forward.x,-forward.z);
          delta.set(axis(left?.[2]),0,axis(left?.[3])).applyAxisAngle(up,heading);
          displacement.addScaledVector(delta,dt*3);
          // Pivot through the stance, keeping the bat, ball and tee together.
          stanceCenter.set(sign*2.85,0,1.115).multiplyScalar(menu.playerHeight/76);
          placement.makeRotationY(yaw);
          delta.copy(stanceCenter).applyMatrix4(placement);
          placement.setPosition(delta.negate().add(stanceCenter).add(displacement));
        }
        if (!watching && !mimic && !consumed) {
          const axes = sources.find(s => s.handedness === 'left')?.gamepad?.axes;
          const move = (n = 0) => Math.abs(n) > .18 ? n * dt * 3 : 0;
          offset.x += move(axes?.[2]);
          offset.z += move(axes?.[3]);
          offset.x = sign * T.MathUtils.clamp(sign * offset.x, box.inside, box.inside + box.width);
          offset.z = T.MathUtils.clamp(offset.z, box.front, box.back);
        }
        rig.position.copy(offset).add(origin);
        if (!watching && !mimic && !passthrough) {
          const eye = new T.Vector3().copy(head.position).multiplyScalar(rig.scale.x)
            .applyQuaternion(rig.quaternion).add(rig.position);
          rig.position.x += sign * T.MathUtils.clamp(sign * eye.x, box.inside, box.inside + box.width) - eye.x;
          rig.position.z += T.MathUtils.clamp(eye.z, box.front, box.back) - eye.z;
        }
        rig.updateMatrixWorld();
        if (consumed && (!menu.preview || watching)) {
          bat.visible = false;
          renderer.render(scene,camera);
          return;
        }
        if (watching) {
          bat.visible = false;
          return callback(now,null,fire);
        }
        function track(pose: Omit<Sample,'time'> | null) {
          const elapsed = (now-lastPoseTime)/1000;
          lastPoseTime = now;
          if (practicing) {
            practice?.step(menu!.height,mimic ? null : pose,elapsed,fire,menu!.dev);
            zone(mimic ? phase >= 0 : !!practice?.struck);
          }
          callback!(now,pose,fire && !practicing);
        }
        const gripSpace = sources.find(s => s.handedness === hand)?.gripSpace;
        const pose = gripSpace && frame.getPose(gripSpace,space);
        bat.visible = !!pose && !mimic;
        if (mimic && pose) {
          glove.visible = !passthrough;
          glove.scale.x = hand === 'left' ? -1 : 1;
          glove.position.copy(pose.transform.position).applyMatrix4(rig.matrixWorld);
          glove.quaternion.copy(pose.transform.orientation).premultiply(rig.quaternion);
          if (!consumed) track(null);
          else renderer.render(scene,camera);
          return;
        }
        if (!pose) {
          if (consumed) return renderer.render(scene,camera);
          return track(null);
        }
        const grip = bat.position.copy(menu.shift).applyQuaternion(quat.copy(pose.transform.orientation))
          .add(pose.transform.position).applyMatrix4(rig.matrixWorld);
        const axis = up.clone().applyQuaternion(bat.quaternion.copy(quat).multiply(menu.rotation).premultiply(rig.quaternion));
        if (consumed) return renderer.render(scene,camera);
        track(grip.length() < 9 ? {grip:grip.clone(),axis} : null);
      }));
    },
    dispose() { closed = true; xr.setAnimationLoop(null); void xr.getSession()?.end(); }
  };
}
