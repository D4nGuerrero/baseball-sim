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

export function vrMenu(rig: T.Group) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 768;
  const c = canvas.getContext('2d')!;
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const panel = new T.Mesh(new T.PlaneGeometry(1.05,1.05),
    new T.MeshBasicMaterial({map, depthTest:false, depthWrite:false, transparent:true, toneMapped:false}));
  panel.renderOrder = 10000;
  panel.visible = false;
  rig.add(panel);
  let stance = 0, selected = 0, help = false, held = false, stick = false, key = '';
  let mode: VRMode = 'watch', seat = 0, auto = false, recenter = true;
  return {
    get mode() { return mode; },
    get stance() { return stances[stance]; },
    get seat() { return seats[seat]; },
    get auto() { return auto; },
    get open() { return panel.visible; },
    reset(value: VRMode) {
      mode = value;
      auto = panel.visible = help = false;
      recenter = true;
      selected = stance = seat = 0;
    },
    centered() { const value = recenter; recenter = false; return value; },
    update(pads: Gamepad[], head: XRRigidTransform, fire: boolean, ready: boolean, session: XRSession) {
      const button = pads.some(p => p.buttons[5]?.pressed || p.buttons[4]?.pressed);
      const toggle = button && !held;
      held = button;
      if (toggle) {
        panel.visible = !panel.visible;
        help = false;
        selected = 0;
      }
      if (!panel.visible) return toggle;
      panel.quaternion.copy(head.orientation);
      panel.position.set(0,0,-1.35).applyQuaternion(panel.quaternion).add(head.position);
      const rows = ['Resume','Show controls', 'Auto-play   ' + (auto ? 'ON' : 'OFF'),
        ...(ready ? (mode === 'watch' ? ['Step up to bat · Right','Step up to bat · Left'] : ['Watch game']) : ['Change mode after pitch']),
        mode === 'watch' ? 'Camera   ›   ' + seats[seat].name : 'Camera   ›   ' + stances[stance].name + ' stance', 'Exit VR'];
      const axis = pads.map(p => p.axes[3]).find(y => Math.abs(y) > .6) ?? 0;
      if (axis && !stick && !help) selected = (selected + Math.sign(axis) + rows.length) % rows.length;
      stick = !!axis;
      selected = Math.min(selected, rows.length - 1);
      if (fire && !toggle) {
        const row = rows[selected];
        if (help) help = false;
        else if (selected === 1) help = true;
        else if (row === 'Exit VR') void session.end();
        else if (row !== 'Change mode after pitch') {
          if (selected === 2) auto = !auto;
          if (row.startsWith('Camera')) {
            if (mode === 'watch') seat = (seat + 1) % seats.length;
            else stance = (stance + 1) % stances.length;
            recenter = true;
          } else if (selected >= 3) {
            mode = row === 'Watch game' ? 'watch' : row.endsWith('Left') ? 'left' : 'right';
            recenter = true;
            auto = false;
          }
          panel.visible = false;
        }
      }
      const next = JSON.stringify([rows, selected, help]);
      if (key !== next) {
        key = next;
        c.fillStyle = '#081727';
        c.fillRect(0,0,768,768);
        c.fillStyle = '#7ceac5';
        c.font = 'bold 40px sans-serif';
        c.fillText(help ? 'CONTROLS' : 'GAME MENU',48,72);
        const lines = help ? ['A / B / X / Y   ·   Menu','Trigger   ·   Pitch or skip','Stick click   ·   Recenter','Left stick   ·   Move inside box','Swing the selected controller','Auto-play starts each pitch','Trigger   ·   Back'] : rows;
        lines.forEach((line,i) => {
          c.fillStyle = !help && selected === i ? '#116c59' : '#142b40';
          c.fillRect(38,105+i*81,692,70);
          c.fillStyle = 'white';
          c.font = '32px sans-serif';
          c.fillText(line,62,151+i*81);
        });
        c.font = '26px sans-serif';
        c.fillText('Stick ↑ ↓   Move      Trigger   Select      B   Close',48,730);
        map.needsUpdate = true;
      }
      return true;
    }
  };
}
