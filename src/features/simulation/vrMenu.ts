import * as T from 'three';

export const seats = [
  {name:'Behind home', x:0, y:6, z:22},
  {name:'First base', x:68, y:4, z:-24},
  {name:'Third base', x:-68, y:4, z:-24},
  {name:'Upper deck', x:0, y:48, z:75},
];
const stances = [
  {name:'Center', z:1.45}, {name:'Front', z:-.6}, {name:'Deep', z:2.8},
];
export type VRMode = 'watch' | 'right' | 'left';

import { cameras, type Camera } from './cameraNames.ts';

import { difficulties, type Difficulty } from './difficulty.ts';
export type BatOptions = {
  speed: number; difficulty: Difficulty;
  setSpeed: (speed: number) => void;
  setDifficulty: (level: Difficulty) => void;
};
const speeds = [.2,.3,.5,.75,1];
type Page = 'Manager' | 'Pitch speed' | 'Difficulty' | 'Game menu' | 'VR controls' | 'Camera' | 'Follow player' | 'Bat settings' | 'Spectator';
export type Player = {key:string; label:string};
const fields = ['Right','Up','Forward','Pitch','Yaw','Roll'];
const storage = 'underground.vrGrip';
export function vrMenu(rig: T.Group, players: Player[]) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 768;
  const c = canvas.getContext('2d')!;
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.generateMipmaps = false;
  map.minFilter = T.LinearFilter;
  const panel = new T.Mesh(new T.PlaneGeometry(1.05,1.05),
    new T.MeshBasicMaterial({map, depthTest:false, depthWrite:false, transparent:true, toneMapped:false}));
  panel.renderOrder = 10000;
  panel.visible = false;
  rig.add(panel);
  let stance = 0, selected = 0, held = false, stick = false, key = '';
  let mode: VRMode = 'watch', seat = 0, auto = false, recenter = true;
  let manager = 0, firstPerson = false;
  let page: Page = 'Game menu', view: Camera = 'Spectator', player = 0;
  const values = fields.map(() => 0);
  const shift = new T.Vector3(), rotation = new T.Quaternion();
  function calibrate(save = false) {
    const [x,y,z,pitch,yaw,roll] = values;
    shift.set(x,y,-z).multiplyScalar(.01);
    const rad = Math.PI / 180;
    rotation.setFromEuler(new T.Euler(pitch*rad,yaw*rad,roll*rad,'YXZ'));
    if (save) try { localStorage.setItem(storage, JSON.stringify(values)); } catch {}
  }
  try {
    const saved = JSON.parse(localStorage.getItem(storage) ?? 'null');
    if (Array.isArray(saved) && saved.length === 6 && saved.every(Number.isFinite))
      saved.forEach((n,i) => values[i] = T.MathUtils.clamp(n,i<3?-30:-180,i<3?30:180));
  } catch {}
  calibrate();
  function open(next: Page) { page = next; selected = 0; key = ''; }
  function close() { panel.visible = false; recenter = true; }
  return {
    shift, rotation,
    get view() { return view; },
    get manager() { return manager; },
    get firstPerson() { return firstPerson; },
    get subject() { return players[player]?.key; },
    get mode() { return mode; },
    get stance() { return stances[stance]; },
    get seat() { return seats[seat]; },
    get auto() { return auto; },
    get open() { return panel.visible; },
    get preview() { return panel.visible && page === 'Bat settings'; },
    reset(value: VRMode) {
      mode = value;
      auto = panel.visible = held = stick = false;
      recenter = true;
      view = 'Spectator';
      selected = stance = seat = 0;
    },
    centered() { const value = recenter; recenter = false; return value; },
    update(pads: Gamepad[], head: XRRigidTransform, fire: boolean, ready: boolean, session: XRSession, fps: number, options?: BatOptions) {
      const button = pads.some(p => p.buttons[5]?.pressed || p.buttons[4]?.pressed);
      const toggle = button && !held;
      held = button;
      if (toggle) {
        panel.visible = !panel.visible;
        if (panel.visible) {
          open('Game menu');
          panel.quaternion.copy(head.orientation);
          panel.position.set(0,0,-1.35).applyQuaternion(panel.quaternion).add(head.position);
        }
      }
      if (!panel.visible) return toggle;
      const watch = mode === 'watch';
      const rows: string[] = page === 'Manager' ? ['Away dugout','Home dugout','Back']
        : page === 'Pitch speed' ? [...speeds.map(n => n+'×'), 'Back']
        : page === 'Difficulty' ? [...difficulties,'Back']
        : page === 'Camera' ? [...(watch ? cameras : stances.map(s=>s.name + ' stance')), 'Back']
        : page === 'Spectator' ? [...seats.map(s=>s.name),'Back']
        : page === 'Follow player' ? [...players.map(p=>p.label),'Back']
        : page === 'Bat settings' ? [...fields.map((f,i)=>f+'    ‹  '+values[i]+(i<3?' cm':'°')+'  ›'),'Reset bat','Back']
        : page === 'VR controls' ? ['A / B / X / Y    Menu','Trigger    Pitch, skip or select','Stick click    Recenter','Left stick    Walk or fly','Right stick    Turn / rise in free camera','Grip    Fly faster','Swing the selected controller','Trigger to return']
        : ['Resume','VR controls', 'Auto-play    ' + (auto ? 'On' : 'Off'),
          ...(ready ? (watch ? ['Step up to bat · Right','Step up to bat · Left'] : ['Watch game']) : ['Change mode after pitch']),
          'Camera    ›    '+(watch ? view : stances[stance].name), 'Bat settings',
          ...(watch && ['Umpire','Catcher','Follow player'].includes(view) ? ['First person    '+(firstPerson?'On':'Off')] : []),
          ...(!watch && ready && options ? ['Pitch speed    ›    '+options.speed+'×','Difficulty    ›    '+options.difficulty] : []),'Exit VR'];
      const axis = (i:number) => pads.map(p=>p.axes[i]).find(n=>Math.abs(n)>.6) ?? 0;
      const y = axis(3), x = axis(2);
      if (!stick && y) selected = (selected + Math.sign(y) + rows.length) % rows.length;
      selected = Math.min(selected, rows.length-1);
      if (!stick && x && !y && page === 'Bat settings' && selected < 6) {
        const limit = selected < 3 ? 30 : 180;
        values[selected] = T.MathUtils.clamp(values[selected]+Math.sign(x)*(selected<3?1:5),-limit,limit);
        calibrate(true);
      }
      stick = !!(x || y);
      if (fire && !toggle) {
        const row = rows[selected];
        if (page === 'VR controls' || row === 'Back') open(page === 'Manager' || page === 'Follow player' || page === 'Spectator' ? 'Camera' : 'Game menu');
        else if (page === 'Pitch speed') { options?.setSpeed(speeds[selected]); open('Game menu'); }
        else if (page === 'Difficulty') { options?.setDifficulty(difficulties[selected]); open('Game menu'); }
        else if (row.startsWith('Pitch speed')) open('Pitch speed');
        else if (row.startsWith('Difficulty')) open('Difficulty');
        else if (page === 'Bat settings') {
          if (row === 'Reset bat') { values.fill(0); calibrate(true); }
        } else if (page === 'Camera') {
          if (!watch) { stance = selected; close(); }
          else if (row === 'Manager' || row === 'Follow player' || row === 'Spectator') open(row);
          else { view = cameras[selected]; close(); }
        } else if (page === 'Manager') {
          manager = selected; view = page; close();
        } else if (row.startsWith('First person')) {
          firstPerson = !firstPerson; close();
        } else if (page === 'Follow player' || page === 'Spectator') {
          view = page;
          if (page === 'Follow player') player = selected;
          else seat = selected;
          close();
        } else if (row === 'VR controls' || row === 'Bat settings') open(row);
        else if (row.startsWith('Camera')) open('Camera');
        else if (row === 'Exit VR') void session.end();
        else if (row !== 'Change mode after pitch') {
          if (selected === 2) auto = !auto;
          if (selected >= 3) {
            mode = row === 'Watch game' ? 'watch' : row.endsWith('Left') ? 'left' : 'right';
            recenter = true;
            auto = false;
          }
          panel.visible = false;
        }
        return true;
      }
      const next = JSON.stringify([rows,selected,page,fps]);
      if (key !== next) {
        key = next;
        c.fillStyle = '#081727'; c.fillRect(0,0,768,768);
        c.fillStyle = '#7ceac5'; c.font = 'bold 40px sans-serif';
        c.fillText(page,48,68);
        c.font = '25px sans-serif';
        c.fillText((selected+1)+' / '+rows.length+'     '+fps+' FPS',510,65);
        const start = Math.max(0,Math.min(selected-4,rows.length-8));
        rows.slice(start,start+8).forEach((line,i)=>{
          c.fillStyle = selected === start+i ? '#116c59' : '#142b40';
          c.fillRect(38,94+i*74,692,65);
          c.fillStyle = 'white'; c.font = '31px sans-serif';
          c.fillText(line,62,138+i*74,650);
        });
        c.font = '25px sans-serif';
        c.fillText(page === 'Bat settings' ? '↑ ↓ Choose     ← → Adjust     B Close & save' : '↑ ↓ Move      Trigger Select      B Close',48,732);
        map.needsUpdate = true;
      }
      return true;
    }
  };
}
