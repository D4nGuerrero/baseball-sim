import * as T from 'three';

// Athlete materials are shared with other players. Only substitute them for
// the duration of the mimic render, including headset-only frames.
export function mimicRendering(scene: T.Scene, rig: T.Group) {
  const copies = new Map<T.Material,T.Material>();
  const originals = new Map<T.Mesh,T.Material | T.Material[]>();
  const hidden: T.Object3D[] = [];
  const moved: T.Group[] = [];
  function move(node:T.Group, transform:T.Matrix4) {
    node.updateMatrix();
    node.matrixAutoUpdate = false;
    node.matrix.premultiply(transform);
    node.updateMatrixWorld(true);
    moved.push(node);
  }
  let player: T.Group | undefined;
  let bat: T.Group | undefined;
  let background: T.Scene['background'];
  let isolated = false;
  function translucent(source: T.Material) {
    let copy = copies.get(source);
    if (!copy) {
      copy = source.clone();
      copy.transparent = true;
      copy.opacity = source.opacity * .36;
      copy.depthWrite = false;
      copies.set(source,copy);
    }
    return copy;
  }
  return {
    pose(body: T.Group, model: T.Group) {
      player = body;
      bat = model;
    },
    before(passthrough: boolean, transform?: T.Matrix4, practice: T.Group[] = []) {
      if (transform && player && bat) {
        move(player,transform);
        move(bat,transform);
        if (!passthrough) for (const node of practice) move(node,transform);
      }
      if (passthrough) {
        isolated = true;
        background = scene.background;
        scene.background = null;
        for (const node of scene.children) {
          if (!node.visible || node === player || node === bat || node === rig || node instanceof T.Light) continue;
          hidden.push(node);
          node.visible = false;
        }
      }
      player?.traverseVisible(node => {
        if (!(node instanceof T.Mesh)) return;
        originals.set(node,node.material);
        node.material = Array.isArray(node.material) ? node.material.map(translucent) : translucent(node.material);
      });
    },
    after() {
      for (const node of moved) {
        node.matrixAutoUpdate = true;
        node.updateMatrixWorld(true);
      }
      moved.length = 0;
      for (const [mesh,material] of originals) mesh.material = material;
      originals.clear();
      if (isolated) {
        scene.background = background;
        for (const node of hidden) node.visible = true;
        hidden.length = 0;
        isolated = false;
      }
    },
    dispose() { for (const copy of copies.values()) copy.dispose(); }
  };
}
