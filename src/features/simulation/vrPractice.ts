import * as T from 'three';
import { plateWidth } from './homePlate.ts';
import { batRadius } from './batProfile.ts';
import type { Impact } from './types';
import type { Sample } from './vr';

type Pose = Omit<Sample,'time'>;
type Contact = Pick<Impact,'grip'|'cap'|'point'|'velocity'|'bat_mph'>;
const radius = .121;
const length = 2.47;

// Feet and seconds. Sweep the whole bat between controller updates, including
// rotation, so a fast barrel cannot skip through a stationary ball.
export function teeContact(a: Pose, b: Pose, dt: number, point: T.Vector3): Contact | undefined {
  if (dt <= 0 || dt > .1 || a.axis.dot(b.axis) < -.5) return;
  const travel = b.grip.clone().sub(a.grip);
  const rotation = b.axis.clone().sub(a.axis);
  const distance = travel.length() + length * rotation.length();
  if (distance < .001 || travel.length() > 100*dt || distance > 240*dt) return;
  const grip = new T.Vector3(), axis = new T.Vector3(), normal = new T.Vector3();
  let d = 0;
  function gap(t: number) {
    grip.lerpVectors(a.grip,b.grip,t);
    axis.lerpVectors(a.axis,b.axis,t).normalize();
    normal.subVectors(point,grip);
    d = T.MathUtils.clamp(normal.dot(axis),0,length);
    return normal.addScaledVector(axis,-d).length() - radius - batRadius(d);
  }
  if (gap(0) <= 0) return;
  const steps = Math.ceil(distance/.035);
  for (let i=1; i<=steps; i++) {
    let high = i/steps, low = (i-1)/steps;
    if (gap(high) > 0) continue;
    for (let j=0; j<10; j++) {
      const mid = (low+high)/2;
      if (gap(mid) > 0) low = mid;
      else high = mid;
    }
    gap(high);
    normal.normalize();
    const speed = travel.addScaledVector(rotation,d).divideScalar(dt);
    const bat_mph = speed.length()/1.46667;
    const closing = speed.dot(normal);
    if (closing <= 0) return;
    // Stationary, spin-free case of the effective mass and friction in contact.rs.
    const quality = Math.exp(-(((d-2.05)/.44)**2));
    const impulse = (1.25+.24*quality)*closing/(1+.145/(.46+.23*quality));
    const tangent = speed.addScaledVector(normal,-closing);
    const velocity = normal.multiplyScalar(impulse)
      .addScaledVector(tangent,Math.min(.16,.23*impulse/Math.max(1e-9,tangent.length())));
    const mph = velocity.length()/1.46667;
    if (mph>106) velocity.multiplyScalar((106+16.9*Math.tanh((mph-106)/16.9))/mph);
    return {bat_mph, grip:grip.toArray(), cap:grip.addScaledVector(axis,length).toArray(),
      point:point.toArray(),velocity:velocity.toArray()};
  }
}

// A closed batting glove follows the controller grip, independent of bat calibration.
export function gloveProxy() {
  const hand = new T.Group();
  const white = new T.MeshLambertMaterial({color:0xf1f5ff});
  const blue = new T.MeshLambertMaterial({color:0x2563b5});
  // Draw the tracked glove over the translucent demonstrator.
  white.transparent = blue.transparent = true;
  white.depthTest = blue.depthTest = false;
  hand.renderOrder = 9500;
  const sphere = new T.SphereGeometry(1,10,7);
  function part(x:number,y:number,z:number,w:number,h:number,d:number, material = white) {
    const mesh = new T.Mesh(sphere,material);
    mesh.position.set(x,y,z);
    mesh.scale.set(w,h,d);
    hand.add(mesh);
    return mesh;
  }
  part(.04,0,0,.105,.15,.13);
  part(.045,-.035,.14,.115,.13,.06,blue);
  for (let i=0;i<4;i++) part(-.036,.103-i*.069,-.045,.085,.041,.089);
  part(-.09,.065,.025,.044,.057,.123).rotation.x = -.55;
  hand.visible = false;
  return hand;
}

export function createPractice(scene: T.Scene) {
  const tee = new T.Group(), guides = new T.Group();
  tee.visible = guides.visible = false;
  scene.add(tee,guides);
  const zone = new T.Group();
  zone.name = 'VR strike zone';
  zone.position.z = plateWidth/2;
  const frame = new T.Group();
  zone.add(frame);
  let bottom = 0, top = 0;
  function setHeight(inches:number) {
    bottom = .27*inches/12;
    top = .535*inches/12;
    frame.scale.y = (top-bottom)/2;
    frame.position.y = (top+bottom)/2 - 2.5*frame.scale.y;
  }
  setHeight(70);
  zone.visible = false;
  scene.add(zone);
  const outline = new T.MeshBasicMaterial({color:0xeaffab,transparent:true,opacity:.76,depthWrite:false});
  for (const sign of [-1,1]) {
    const side = new T.Mesh(new T.BoxGeometry(.017,2,.017),outline);
    side.position.set(sign*plateWidth/2,2.5,0);
    const edge = new T.Mesh(new T.BoxGeometry(plateWidth,.017,.017),outline);
    edge.position.set(0,2.5+sign,0);
    frame.add(side,edge);
  }
  const ring = new T.Mesh(new T.RingGeometry(.094,radius,40),
    new T.MeshBasicMaterial({side:T.DoubleSide,toneMapped:false,depthTest:false,depthWrite:false,transparent:true}));
  ring.name = 'Pitch location';
  ring.renderOrder = 9001;
  ring.visible = false;
  zone.add(ring);
  const rubber = new T.MeshLambertMaterial({color:0x272b33});
  const base = new T.Mesh(new T.CylinderGeometry(.42,.5,.08,16),rubber);
  base.position.y = .04;
  const stem = new T.Mesh(new T.CylinderGeometry(.044,.07,1,12),rubber);
  const cup = new T.Mesh(new T.CylinderGeometry(.09,.04,.16,12),rubber);
  const ball = new T.Mesh(new T.SphereGeometry(radius,16,12),new T.MeshLambertMaterial({color:0xfff9eb}));
  tee.add(base,stem,cup,ball);
  const up = new T.Vector3(0,1,0);
  function line(color:number, size:number) {
    const mesh = new T.Mesh(new T.CylinderGeometry(.018,.018,size,6),
      new T.MeshBasicMaterial({color,toneMapped:false}));
    guides.add(mesh);
    return mesh;
  }
  const angle = line(0x00eaff,18), exit = line(0xffa326,40);
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = T.LinearFilter;
  const label = new T.Sprite(new T.SpriteMaterial({map:texture, toneMapped:false, depthWrite:false}));
  label.position.set(0,65,-300);
  label.scale.set(138,34.5,1);
  label.material.fog = false;
  label.material.depthTest = false;
  label.renderOrder = 9000;
  guides.add(label);
  let displayed: Contact | undefined;
  const elevation = (v:T.Vector3) => T.MathUtils.radToDeg(Math.atan2(v.y,Math.hypot(v.x,v.z))).toFixed(1)+'°';
  const axis = new T.Vector3(), velocity = new T.Vector3();
  let previous: Pose | null = null, hit: Contact | undefined;
  let height = 0;
  function show(contact?: Contact) {
    guides.visible = !!contact;
    if (!contact || displayed === contact) return;
    displayed = contact;
    angle.position.fromArray(contact.point);
    axis.fromArray(contact.cap).sub(new T.Vector3().fromArray(contact.grip)).normalize();
    angle.quaternion.setFromUnitVectors(up,axis);

    ctx.fillStyle = '#071825';
    ctx.fillRect(0,0,768,192);
    ctx.font = 'bold 44px sans-serif';
    ctx.fillStyle = '#00eaff';
    ctx.fillText('Bat angle '+elevation(axis)+'    Swing '+contact.bat_mph.toFixed(1)+' mph',22,70,724);
    axis.fromArray(contact.velocity);
    ctx.fillStyle = '#ffa326';
    ctx.fillText('Launch '+elevation(axis)+'    EV '+(axis.length()/1.46667).toFixed(1)+' mph',22,149,724);
    texture.needsUpdate = true;
    axis.normalize();
    exit.position.copy(angle.position).addScaledVector(axis,20);
    exit.quaternion.setFromUnitVectors(up,axis);
  }
  return {
    show,
    tee, zone, setHeight,
    location(pitch?: {x:number; z:number}) {
      ring.visible = !!pitch;
      if (!pitch) return;
      ring.position.set(pitch.x,pitch.z,0);
      // Match the engine's called-strike test, including the edges.
      const dx = Math.max(0,Math.abs(pitch.x)-plateWidth/2);
      const dy = pitch.z - T.MathUtils.clamp(pitch.z,bottom,top);
      const strike = dx*dx + dy*dy <= radius*radius;
      ring.material.color.setHex(strike ? 0x38ff86 : 0xff4747);
    },
    get struck() { return !!hit; },
    pause() { previous = null; },
    disable() {
      tee.visible = guides.visible = zone.visible = ring.visible = false;
      previous = null;
      hit = undefined;
    },
    step(y:number, pose:Pose|null, dt:number, reset:boolean, dev:boolean) {
      if (reset || !tee.visible || y !== height) {
        height = y;
        tee.visible = true;
        stem.scale.y = y-radius-.12;
        stem.position.y = stem.scale.y/2;
        cup.position.y = y-radius-.06;
        ball.position.set(0,y,0);
        previous = null;
        hit = undefined;
      }
      if (!hit && previous && pose) {
        hit = teeContact(previous,pose,dt,ball.position);
        if (hit) velocity.fromArray(hit.velocity);
      }
      previous = pose;
      if (hit && (ball.position.y > radius || velocity.y > 0)) {
        velocity.multiplyScalar(Math.exp(-.0012*velocity.length()*dt));
        velocity.y -= 32.174*dt;
        ball.position.addScaledVector(velocity,dt);
        ball.position.y = Math.max(radius,ball.position.y);
      }
      show(dev ? hit : undefined);
    }
  };
}
