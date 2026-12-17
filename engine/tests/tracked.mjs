import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {athlete} from '../../src/features/simulation/athlete.ts';
import {models} from '../../src/features/simulation/diamond3d.ts';
import {createBat} from '../../src/features/simulation/batModel.ts';
import {trackedSwing} from './trackedPose.mjs';
import frames from './trackedFrames.json';

const $=id=>document.getElementById(id);
function setup3D() {
  const scene=new T.Scene(), camera=new T.OrthographicCamera(-5,5,7,-1,.01,100);
  scene.background=new T.Color(0x0e1724);
  const renderer=new T.WebGLRenderer({antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  $('stage').append(renderer.domElement);
  camera.position.set(0,3.5,16);
  const orbit=new OrbitControls(camera,renderer.domElement);
  orbit.target.set(0,3.5,0);
  orbit.update();
  orbit.saveState();
  const sun=new T.DirectionalLight(0xffffff,2);
  sun.position.set(4,9,6);
  scene.add(sun,new T.HemisphereLight(0xffffff,0xbacfe8,2),new T.GridHelper(24,24,0x507081,0x243649));
  const player=athlete(scene,models(),{id:140,code:'TEX'},true,'hitter',false);
  const render=()=>renderer.render(scene,camera);
  const bat=createBat(scene,render);
  orbit.addEventListener('change',render);
  $('reset').onclick=()=>orbit.reset();
  
  return {
    draw(f) {
      const {pose,head,grip,axis}=trackedSwing(f);
      player.pose(pose);
      player.head.position.copy(head);
      bat.pose(grip,axis);
      render();
    },
    resize(w,h) {
      const half=Math.max(4.6,4.4*h/w);
      Object.assign(camera,{top:half,bottom:-half,left:-half*w/h,right:half*w/h});
      camera.updateProjectionMatrix();
      renderer.setSize(w,h,false);
    }
  };
}
let model;
try {
  model=setup3D();
} catch(error) {
  console.error(error);
  $('stage').textContent='3D unavailable. Enable WebGL 2 or use the 2D track to review the swing.';
  $('reset').disabled=true;
}
const canvas=$('track'), c=canvas.getContext('2d');
function plot(f) {
  const p=f.points;
  c.resetTransform();
  c.clearRect(0,0,canvas.width,canvas.height);
  const scale=Math.min(canvas.width/490,canvas.height/480);
  c.translate(canvas.width/2,canvas.height/2);
  c.scale(scale,scale);
  c.translate(-790,-505);
  function path(points,color,width=2) {
    c.strokeStyle=color;
    c.lineWidth=width;
    c.lineCap='round';
    c.beginPath();
    points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
    c.stroke();
  }
  function dot([x,y],r,color) {
    c.fillStyle=color;
    c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
  }
  path([[540,707],[1040,707]],'#375269');
  path([[886,482],[962,489],[961,627],[885,618],[886,482]],'#365768');
  if($('trail').checked) path(frames.slice(Math.max(0,f.index-32),f.index+1).map(k=>k.points.sweetSpot),'#60e6bd');
  path([p.rearShoulder,p.leadShoulder],'#829ab8',5);
  path([p.rearHip,p.leadHip],'#829ab8',5);
  for(const side of ['rear','lead']) {
    const color=side==='rear'?'#ffa873':'#65dafa';
    const points=['Wrist','Elbow','Shoulder','Hip','Knee','Ankle'].map(k=>p[side+k]);
    path(points,color,4);
    points.forEach(pt=>dot(pt,5,color));
  }
  dot(p.head,17,'#b1c8de');
  path([p.handle,p.batTip],'#ecd39a',7);
  dot(p.sweetSpot,5,'#62e4bc');
  if(p.ball) dot(p.ball,6,'white');
}
const last=frames.length-1;
let index=0, request=0;
$('seek').max=$('frame').max=last;
$('total').textContent='/ '+last;
function show(n) {
  index=Math.max(0,Math.min(last,Math.round(Number(n)||0)));
  const f=frames[index];
  plot(f);
  model?.draw(f);
  $('seek').value=$('frame').value=index;
  $('status').textContent=f.phase+' · '+(f.elapsedPlaybackMs/1000).toFixed(3)+' s clip time';
  for(const b of $('events').children) b.classList.toggle('active',b.dataset.phase===f.phase);
}
function stop() {
  cancelAnimationFrame(request);
  request=0;
  $('play').textContent='Play';
}
function seek(n) {stop();show(n);}
function play() {
  if(request) return stop();
  if(index===last) show(0);
  const start=performance.now(), rate=Number($('rate').value);
  const time=i=>rate===240?i*1000/240:frames[i].elapsedPlaybackMs/rate;
  const offset=time(index);
  function tick(now) {
    let next=index;
    while(next<last && time(next+1)<=offset+now-start) next++;
    if(next!==index) show(next);
    if(index===last) stop();
    else request=requestAnimationFrame(tick);
  }
  $('play').textContent='Pause';
  request=requestAnimationFrame(tick);
}
$('play').onclick=play;
$('prev').onclick=()=>seek(index-1);
$('next').onclick=()=>seek(index+1);
$('frame').onchange=$('seek').oninput=e=>seek(e.target.value);
$('rate').onchange=()=>{if(request){stop();play();}};
$('trail').onchange=()=>plot(frames[index]);
for(const f of frames) {
  if(f.phase===frames[f.index-1]?.phase) continue;
  const b=document.createElement('button');
  const i=f.phase==='Barrel overlap'?322:f.index;
  b.textContent=i+' · '+f.phase;
  b.dataset.phase=f.phase;
  b.onclick=()=>seek(i);
  $('events').append(b);
}
window.addEventListener('keydown',e=>{
  if(e.target.matches('select,input[type=number]')) return;
  if(e.code==='Space' && !e.target.matches('button')) {e.preventDefault();play();}
  if(['ArrowLeft','ArrowRight'].includes(e.key)) {
    e.preventDefault();
    seek(index+(e.key==='ArrowLeft'?-1:1)*(e.shiftKey?5:1));
  }
});
new ResizeObserver(()=>{
  const w=$('stage').clientWidth,h=$('stage').clientHeight;
  if(!w||!h)return;
  model?.resize(w,h);
  canvas.width=canvas.clientWidth*2;
  canvas.height=canvas.clientHeight*2;
  show(index);
}).observe($('stage'));
show(new URLSearchParams(location.search).get('frame')??322);

$('loading').hidden=true;
