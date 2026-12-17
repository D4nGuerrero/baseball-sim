import {Vector3} from 'three';

// Camera coordinates in feet. The 186 cm hitter spans about 330 px.
// Depth keys are estimates for this shot, not measured joint positions.
export function trackedSwing({index,points:p}) {
  const point = (k,z=0) => new Vector3((p[k][0]-760)/54,(707-p[k][1])/54,z);
  function curve(keys) {
    for(let i=1;i<keys.length;i++) {
      const [end,b]=keys[i], [start,a]=keys[i-1];
      if(index<=end) {
        const t=Math.max(0,(index-start)/(end-start));
        return a+(b-a)*t*t*(3-2*t);
      }
    }
    return keys.at(-1)[1];
  }
  const center = name => point('rear'+name).lerp(point('lead'+name),.5);
  const hip=center('Hip'), shoulders=center('Shoulder');
  shoulders.z=curve([[0,.15],[188,.32],[292,.76],[325,.52],[370,.08]]);
  const turn=(name,width,depth)=>Math.atan2(depth,(p['lead'+name][0]-p['rear'+name][0])/width);
  let yaw=turn('Shoulder',80,curve([[0,-.48],[200,-.14],[265,.1],[315,1],[350,.12],[397,-1]]));
  if(index>350 && yaw<0) yaw += 2*Math.PI;
  const pelvisYaw=turn('Hip',48,curve([[0,-.1],[250,0],[325,1],[370,.25],[397,.2]]));
  const grip=point('handle',curve([[0,.66],[188,.95],[283,1.42],[310,2.04],[322,1.9],[350,.68],[397,.26]]));
  const axis=point('batTip').sub(point('handle'));
  // Preserve bat length and choose a depth branch at each broadside pass.
  axis.z=2.47*curve([[0,-.4],[195,-.7],[294,0],[312,.88],[322,0],[333,-.94],[354,0],[397,.55]]);
  axis.normalize();
  const feet=[point('rearAnkle',.28),point('leadAnkle',-.28)];
  feet[0].y=.21+(697-p.rearAnkle[1])/54;
  feet[1].y=.21+Math.max(0,(676-p.leadAnkle[1])/54);
  const pose={
    hip, shoulders, yaw, pelvisYaw, fitted:true,
    look:curve([[0,1.3],[240,1.27],[322,.56],[397,1.36]]),
    tilt:curve([[0,.02],[290,.35],[322,.55],[397,.07]]),
    feet, shoes:[curve([[260,0],[340,1.3]]),curve([[190,.24],[255,.92]])],
    knees:[point('rearKnee',.66),point('leadKnee',.2)],
    elbows:[point('rearElbow',grip.z*.52+.42),point('leadElbow',grip.z*.68-.29)],
    hands:[.16,-.16].map(d=>grip.clone().addScaledVector(axis,d)), gripAxis:axis,
  };
  return {pose,grip,axis,head:point('head',shoulders.z+.15)};
}
