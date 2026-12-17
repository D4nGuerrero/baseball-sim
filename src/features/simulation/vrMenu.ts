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

import { hitterLenses, type HitterLens } from './hitting.ts';
import { cameras, type Camera } from './cameraNames.ts';

import { difficulties, type Difficulty } from './difficulty.ts';
export type BatOptions = {
  inspect?: () => void;
  inspecting?: boolean;
  pivot?: [number,number,number];
  inspectionLabel?: () => string;
  speed: number; difficulty: Difficulty;
  setSpeed: (speed: number) => void;
  setDifficulty: (level: Difficulty) => void;
};
const speeds = [.2,.3,.5,.75,1];
function savedHeight(key:string) {
  try {
    const inches = Number(localStorage.getItem(key));
    if (Number.isInteger(inches) && inches >= 36 && inches <= 96) return inches;
  } catch {}
  return 70;
}
const feet = (inches:number) => Math.floor(inches/12)+' ft '+inches%12+' in';
const zones = ['Off','Always','After contact or plate crossing'] as const;
type Page = 'Strike zone' | 'Batting tee' | 'Batting views' | 'Graphics' | 'Stance' | 'Manager' | 'Pitch speed' | 'Difficulty' | 'Game menu' | 'VR controls' | 'Camera' | 'Follow player' | 'Bat settings' | 'Spectator';
export type Player = {key:string; label:string};
const fields = ['Right','Up','Forward','Pitch','Yaw','Roll'];
const storage = 'underground.vrGrip';
export function vrMenu(rig: T.Group, players: Player[]) {
  const graphics = {Crowd:true, 'Stand details':true, Sidelines:true, 'Light towers':true, 'Detailed stadium':true, 'Idle fielders':true};
  const features = Object.keys(graphics) as (keyof typeof graphics)[];
  const graphicsKey = 'underground.vrGraphics';
  try {
    const saved = JSON.parse(localStorage.getItem(graphicsKey) ?? '{}');
    for (const name of features) if (typeof saved[name] === 'boolean') graphics[name] = saved[name];
  } catch {}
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
  let lens: HitterLens | undefined;
  let beforeTee: VRMode = 'watch';
  let mimic = false, passthrough = false, location = false;
  try { location = localStorage.getItem('underground.vrLocation') === 'true'; } catch {}
  let zone: typeof zones[number] = 'Off';
  try { zone = zones.find(z => z === localStorage.getItem('underground.vrZone')) ?? 'Off'; } catch {}
  let userHeight = savedHeight('underground.vrHeight');
  let playerHeight = savedHeight('underground.mimicHeight');
  let playback = false;
  // Keep the tee within the scaled hitter's reach, even for short models.
  const teeLimit = () => mimic ? Math.min(42,Math.floor(playerHeight*.6))/12 : 3.5;
  const teeHeight = () => Math.min(height,teeLimit());
  let tee = false, dev = false, height = 2.5;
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
    shift, rotation, graphics,
    get location() { return location; },
    get zone() { return zone; },
    get mimic() { return tee && mimic; },
    get tee() { return tee; },
    get playerHeight() { return playerHeight; },
    get userHeight() { return userHeight; },
    get playing() { return playback; },
    pause() { playback = false; },
    get height() { return teeHeight(); },
    get dev() { return dev; },
    get lens() { return lens; },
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
    reset(value: VRMode, ar = false) {
      mode = value;
      passthrough = mimic = tee = ar;
      dev = playback = false;
      auto = panel.visible = held = stick = false;
      recenter = true;
      view = 'Spectator';
      lens = undefined;
      selected = stance = seat = 0;
    },
    centered() { const value = recenter; recenter = false; return value; },
    update(pads: Gamepad[], head: XRRigidTransform, fire: boolean, ready: boolean, session: XRSession, fps: number, options?: BatOptions, menuPads = pads) {
      const button = menuPads.some(p => p.buttons[5]?.pressed || p.buttons[4]?.pressed);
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
      const debugRow = 'Dev mode    '+(dev?'On':'Off');
      const locationRow = 'Ball location    '+(location?'On':'Off');
      const zoneRow = 'Strike zone    ›    '+zone;
      const mimicRow = 'Mimic swing    '+(mimic?'On':'Off');
      const userRow = 'Your height    ‹  '+feet(userHeight)+'  ›';
      const playerRow = 'Mimic height    ‹  '+feet(playerHeight)+'  ›';
      const playRow = playback ? 'Pause swing' : 'Play full swing';
      const rows: string[] = page === 'Strike zone' ? [...zones,locationRow,userRow,'Back']
        : page === 'Batting tee' ? ['Practice · Right','Practice · Left','Back']
        : page === 'Graphics' ? ['Performance preset','Full detail',...features.map(k=>k+'    '+(graphics[k]?'On':'Off')),'Back']
        : page === 'Stance' ? [...stances.map(s=>s.name+' stance'),'Back']
        : page === 'Manager' ? ['Away dugout','Home dugout','Back']
        : page === 'Pitch speed' ? [...speeds.map(n => n+'×'), 'Back']
        : page === 'Difficulty' ? [...difficulties,'Back']
        : page === 'Camera' ? [...cameras, 'Batting views', 'Back']
        : page === 'Batting views' ? [...hitterLenses, 'Back']
        : page === 'Spectator' ? [...seats.map(s=>s.name),'Back']
        : page === 'Follow player' ? [...players.map(p=>p.label),'Back']
        : page === 'Bat settings' ? [...fields.map((f,i)=>f+'    ‹  '+values[i]+(i<3?' cm':'°')+'  ›'),'Reset bat','Back']
        : page === 'VR controls' ? [options?.inspecting ? 'X / Y    Menu · A forward · B back' : 'A / B / X / Y    Menu',options?.inspecting ? 'Trigger    Exit inspector or select' : 'Trigger    Pitch, skip or select','Stick click    Recenter','Left stick    Walk or fly',options?.inspecting ? 'Right stick    Orbit / height' : 'Right stick    Turn / rise in free camera','Grip    Fly faster','Swing the selected controller','Trigger to return']
        : options?.inspecting ? ['Resume','Exit swing inspector','Graphics','VR controls',debugRow,zoneRow,'Exit VR']
        : passthrough ? ['Resume','Tee height    ‹  '+Math.round(teeHeight()*12)+' in  ›','Switch hands',playerRow,playRow,userRow,'Exit passthrough']
        : tee ? ['Resume','Tee height    ‹  '+Math.round(teeHeight()*12)+' in  ›',debugRow,'Bat settings','Graphics','Switch hands','Exit tee practice',mimicRow,zoneRow,...(mimic ? [playerRow,playRow] : []),userRow,'Exit VR']
        : ['Resume','VR controls', 'Auto-play    ' + (auto ? 'On' : 'Off'),
          ...(ready ? (watch ? ['Step up to bat · Right','Step up to bat · Left'] : ['Watch game']) : ['Change mode after pitch']),
          'Camera    ›    '+(watch ? lens ?? view : 'All views'), 'Bat settings',
          'Graphics', 'Swing inspector', debugRow, ...(ready ? ['Batting tee'] : []), zoneRow, userRow,
          ...(!watch ? ['Stance    ›    '+stances[stance].name] : []),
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
      if (!stick && x && !y && rows[selected].startsWith('Tee height'))
        height = T.MathUtils.clamp(teeHeight() + Math.sign(x)/12,1.5,teeLimit());
      if (!stick && x && !y && (rows[selected] === playerRow || rows[selected] === userRow)) {
        const player = rows[selected] === playerRow;
        const inches = T.MathUtils.clamp((player ? playerHeight : userHeight)+Math.sign(x),36,96);
        if (player) playerHeight = inches;
        else userHeight = inches;
        try { localStorage.setItem(player ? 'underground.mimicHeight' : 'underground.vrHeight',String(inches)); } catch {}
      }
      stick = !!(x || y);
      if (fire && !toggle) {
        const row = rows[selected];
        if (page === 'VR controls' || row === 'Back') open(page === 'Batting views' || page === 'Manager' || page === 'Follow player' || page === 'Spectator' ? 'Camera' : 'Game menu');
        else if (row === userRow || row === playerRow) return true;
        else if (row === playRow) { playback = !playback; panel.visible = false; }
        else if (row === zoneRow) open('Strike zone');
        else if (row === locationRow) {
          location = !location;
          try { localStorage.setItem('underground.vrLocation',String(location)); } catch {}
        }
        else if (page === 'Strike zone') {
          zone = zones[selected];
          try { localStorage.setItem('underground.vrZone',zone); } catch {}
          panel.visible = false;
        }
        else if (row === mimicRow) { playback = false; mimic = !mimic; panel.visible = false; }
        else if (row === debugRow) dev = !dev;
        else if (row === 'Batting tee') open('Batting tee');
        else if (page === 'Batting tee') {
          beforeTee = mode;
          tee = true;
          auto = false;
          mode = selected === 0 ? 'right' : 'left';
          close();
        }
        else if (row === 'Exit tee practice') { playback = mimic = tee = false; mode = beforeTee; close(); }
        else if (row === 'Switch hands') { mode = mode === 'left' ? 'right' : 'left'; close(); }
        else if (row.startsWith('Tee height')) return true;
        else if (page === 'Graphics') {
          if (selected < 2) for (const name of features) graphics[name] = selected === 1;
          else {
            const name = features[selected-2];
            graphics[name] = !graphics[name];
          }
          try { localStorage.setItem(graphicsKey, JSON.stringify(graphics)); } catch {}
        }
        else if (row === 'Graphics') open('Graphics');
        else if (row === 'Swing inspector' || row === 'Exit swing inspector') {
          if (options?.inspect) { auto = false; panel.visible = false; options.inspect(); recenter = true; }
        }
        else if (page === 'Stance') { stance = selected; close(); }
        else if (row.startsWith('Stance')) open('Stance');
        else if (page === 'Pitch speed') { options?.setSpeed(speeds[selected]); open('Game menu'); }
        else if (page === 'Difficulty') { options?.setDifficulty(difficulties[selected]); open('Game menu'); }
        else if (row.startsWith('Pitch speed')) open('Pitch speed');
        else if (row.startsWith('Difficulty')) open('Difficulty');
        else if (page === 'Bat settings') {
          if (row === 'Reset bat') { values.fill(0); calibrate(true); }
        } else if (page === 'Camera') {
          if (row === 'Batting views') open(row);
          else if (row === 'Manager' || row === 'Follow player' || row === 'Spectator') open(row);
          else { lens = undefined; mode = 'watch'; view = cameras[selected]; close(); }
        } else if (page === 'Batting views') {
          mode = 'watch'; lens = hitterLenses[selected]; view = 'Behind plate'; close();
        } else if (page === 'Manager') {
          lens = undefined; mode = 'watch'; manager = selected; view = page; close();
        } else if (row.startsWith('First person')) {
          firstPerson = !firstPerson; close();
        } else if (page === 'Follow player' || page === 'Spectator') {
          lens = undefined; mode = 'watch'; view = page;
          if (page === 'Follow player') player = selected;
          else seat = selected;
          close();
        } else if (row === 'VR controls' || row === 'Bat settings') open(row);
        else if (row.startsWith('Camera') && (ready || watch) && !options?.inspecting) open('Camera');
        else if (row.startsWith('Camera')) return true;
        else if (row === 'Exit VR' || row === 'Exit passthrough') void session.end();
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
        c.fillText(page === 'Game menu' && options?.inspecting ? 'Swing inspector' : page,48,68);
        if (page === 'Game menu' && options?.inspecting) {
          c.font = '28px sans-serif';
          c.fillText(options.inspectionLabel?.() ?? '',48,532,680);
          c.fillText('A   Forward     B   Back     X / Y   Menu',48,588);
          c.fillText('Left stick   Move     Right stick   Orbit / height',48,644);
        }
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
        const hint = rows[selected] === userRow ? '← → Adjust strike-zone height · One inch per step'
          : rows[selected] === playerRow ? '← → Resize the demonstration player'
          : rows[selected] === playRow ? 'Full swing · A / B to pause and step · Trigger resets'
          : rows[selected] === locationRow ? 'Zone on · Green = strike · Red = ball'
          : rows[selected] === debugRow ? 'Cyan = bat angle     Orange = ball direction'
          : rows[selected].startsWith('Tee height') ? '← → Adjust height by one inch'
          : mimic && rows[selected] === 'Resume' ? 'Left stick moves · Right turns · Click to reset'
          : rows[selected] === mimicRow || mimic && page === 'Game menu' ? 'A forward · B back · Trigger reset · X / Y menu'
          : page === 'Batting tee' || tee && page === 'Game menu' ? 'Swing to hit · Trigger sets a fresh ball'
          : rows[selected] === 'Swing inspector' && !options?.inspect ? 'Available after a recorded swing'
          : rows[selected] === 'Swing inspector' ? 'A forward · B back · Right stick orbits · X / Y menu'
          : page === 'Camera' && !watch ? 'Select to watch · Step up to bat to return'
          : rows[selected].startsWith('Camera') && (!ready && !watch || options?.inspecting) ? 'Finish the pitch or inspection first'
          : page === 'Graphics' ? 'Trigger toggles · Y closes and saves'
          : page === 'Bat settings' ? '↑ ↓ Choose     ← → Adjust     Y Close & save' : options?.inspecting || mimic ? '↑ ↓ Move      Trigger Select      X / Y Close' : '↑ ↓ Move      Trigger Select      B Close';
        c.fillText(hint,48,732);
        map.needsUpdate = true;
      }
      return true;
    }
  };
}
