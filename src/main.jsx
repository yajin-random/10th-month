import React, { useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import * as THREE from 'three';
import './style.css';

const QUALITY = {
  low: { flower: 10000, ambient: 300, size: .82, pixelRatio: 1, label: 'low' },
  medium: { flower: 18000, ambient: 600, size: 1, pixelRatio: 1.35, label: 'medium' },
  high: { flower: 30000, ambient: 1000, size: 1.12, pixelRatio: 1.5, label: 'high' },
};
const CONFIG = { secondary: 'Ten months of us. And countless more to come.' };
const colors = [[1,.26,.48],[1,.48,.64],[1,.7,.78],[1,.9,.9],[.83,.1,.3],[.95,.7,.35],[.28,.55,.34]];
const rand = (s) => { const x = Math.sin(s * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };
const ease = t => t < .5 ? 4*t*t*t : 1-Math.pow(-2*t+2,3)/2;

function addPoint(a, i, p, c, size, delay=0, seed=0) {
  a.pos[i*3]=p[0]; a.pos[i*3+1]=p[1]; a.pos[i*3+2]=p[2];
  a.col[i*3]=c[0]; a.col[i*3+1]=c[1]; a.col[i*3+2]=c[2]; a.size[i]=size; a.delay[i]=delay; a.seed[i]=seed;
}

function makeBouquet(count) {
  const a={pos:new Float32Array(count*3),col:new Float32Array(count*3),size:new Float32Array(count),delay:new Float32Array(count),seed:new Float32Array(count)};
  const flowers=[[-1.35,-.05,.35,.12],[-.72,.78,.12,-.18],[0,.08,.55,0],[.76,.78,.18,.16],[1.38,-.08,.28,-.14],[.05,1.58,-.02,.08]];
  let i=0, seed=11;
  const add=(p,c,s,d)=>{if(i<count)addPoint(a,i++,p,c,s,d,rand(seed++));};
  // stems, leaves and wrapping occupy a durable prefix, so low quality remains recognizable.
  for(let k=0;k<1300 && i<count;k++){const t=rand(k+3), x=(t-.5)*.5, y=-2.65+t*2.1, z=(rand(k+9)-.5)*.25; add([x,y,z],[.18+.1*rand(k),.48+.2*rand(k),.24],1.7,.08+t*.25);}
  for(let k=0;k<1200 && i<count;k++){const t=rand(k+200), ang=t*6.28, r=.25+.2*rand(k+400); add([Math.cos(ang)*r,-2.35+rand(k+300)*.8,Math.sin(ang)*r],[.55+.2*rand(k),.19+.08*rand(k),.25+.1*rand(k)],2,.35);}
  for(let k=0;k<flowers.length && i<count;k++){
    const [ox,oy,oz,rot]=flowers[k], scale=.88+rand(k+90)*.18;
    // Six curved, cupped lily petals sampled as particle surfaces.
    const per=Math.floor((count-2500)/flowers.length/6);
    for(let pet=0;pet<6;pet++) for(let n=0;n<per && i<count;n++){
      const u=rand(i+31), v=rand(i+91), theta=pet*Math.PI/3+rot;
      const s=u, w=(v-.5)*(1.02-.76*s), shape=Math.pow(Math.max(Math.sin(Math.PI*(.07+.93*s)),0),.8);
      const cup=.17*v*v*shape - .055*Math.exp(-Math.pow(v/.16,2))*shape;
      const ruffle=.045*Math.sin(17*s+pet*1.7+seed*.01)*Math.pow(Math.abs(v),2.5)*shape;
      const bend=.24*Math.pow(s,1.6), lift=cup+ruffle;
      // Curved lily blade: a narrow base, widening shoulder, cupped center and curled tip.
      const local=[w*(.86+.14*s), .08 + .98*s + lift*.25 - bend*.18, .12 + .38*s*s + w*w*.20 + bend*.16];
      const x=local[0], y=local[1], z=local[2];
      const co=Math.cos(theta), si=Math.sin(theta); const px=ox+x*co-y*si, py=oy+x*si+y*co, pz=oz+z;
      const speck=rand(i+700)>.92, c=speck?[.72,.08,.22]:colors[(i+pet)%4];
      add([px,py,pz],c,1.5+rand(i+12)*2.2,.22+k*.08+u*.16);
    }
    // golden stamens and green calyx.
    for(let n=0;n<380 && i<count;n++){const t=rand(i+800), ang=t*6.28, r=.08+.35*rand(i+820), y=oy-.04+rand(i+830)*.25; add([ox+Math.cos(ang)*r,y,oz+Math.sin(ang)*r+.12],[.95,.58,.19],2.2,.35+k*.06);}
  }
  while(i<count){const t=rand(i+2000), ang=rand(i+2200)*6.28, r=.2+rand(i+2300)*2; add([Math.cos(ang)*r,-2+rand(i+2400)*4,Math.sin(ang)*r],[1,.35+.4*t,.55+.35*t],1.4,.4);}
  return {a,count:i};
}

function makeAmbient(count){const p=new Float32Array(count*3), s=new Float32Array(count); for(let i=0;i<count;i++){const t=rand(i+6000), a=rand(i+6100)*Math.PI*2, r=2.4+rand(i+6200)*4; p[i*3]=Math.cos(a)*r; p[i*3+1]=-2+rand(i+6300)*5; p[i*3+2]=Math.sin(a)*r; s[i]=.5+rand(i+6400)*2;} return {p,s};}

const flowerVertex=`uniform float uTime,uForm,uScatter,uDim,uMotion,uSize; attribute vec3 aColor; attribute float aSize,aDelay,aSeed; varying vec3 vColor; varying float vSeed; void main(){ vec3 p=position; float f=smoothstep(aDelay,aDelay+.22,uForm); vec3 start=vec3(position.x*.15, -3.2+fract(aSeed*19.)*.5, position.z*.15); p=mix(start,p,f); float sway=sin(uTime*.55+aSeed*24.)*.018*uMotion; p.x+=sway; p+=normalize(p)*uScatter*(.25+fract(aSeed*7.)*.65); vColor=aColor; vSeed=aSeed; vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; gl_PointSize=clamp(aSize*uSize*(105./-mv.z),1.0,7.); }`;
const flowerFragment=`varying vec3 vColor; varying float vSeed; uniform float uTime,uDim; void main(){ vec2 q=gl_PointCoord-.5; float d=length(q); if(d>.5)discard; float glow=smoothstep(.5,.04,d); float tw=.94+.06*sin(uTime*2.5+vSeed*50.); gl_FragColor=vec4(vColor*(.52+glow*.22)*tw, glow*(.42-uDim*.2)); }`;
const ambientVertex=`uniform float uTime; attribute float aSize; void main(){vec3 p=position; p.y+=sin(uTime*.12+position.x*2.)*.08; vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; gl_PointSize=clamp(aSize*(180./-mv.z),.6,4.);}`;
const ambientFragment=`void main(){float d=length(gl_PointCoord-.5);if(d>.5)discard;gl_FragColor=vec4(1.,.28,.48,(1.-smoothstep(.05,.5,d))*.28);}`;

function App(){
  const mount=useRef(null); const overlay=useRef(null);
  useEffect(()=>{
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let tier='medium', preset=QUALITY[tier]; const scene=new THREE.Scene(); scene.fog=new THREE.FogExp2(0x020202,.035);
    const camera=new THREE.PerspectiveCamera(32,innerWidth/innerHeight,.1,100); camera.position.set(0,.1,10.5);
    const renderer=new THREE.WebGLRenderer({antialias:false,alpha:false,powerPreference:'high-performance'}); renderer.setClearColor(0x020202,1); renderer.setPixelRatio(Math.min(devicePixelRatio,preset.pixelRatio)); mount.current.appendChild(renderer.domElement);
    const root=new THREE.Group(); scene.add(root);
    const bouquet=makeBouquet(QUALITY.high.flower); const geo=new THREE.BufferGeometry(); geo.setAttribute('position',new THREE.BufferAttribute(bouquet.a.pos,3)); geo.setAttribute('aColor',new THREE.BufferAttribute(bouquet.a.col,3)); geo.setAttribute('aSize',new THREE.BufferAttribute(bouquet.a.size,1)); geo.setAttribute('aDelay',new THREE.BufferAttribute(bouquet.a.delay,1)); geo.setAttribute('aSeed',new THREE.BufferAttribute(bouquet.a.seed,1)); geo.setDrawRange(0,preset.flower);
    const uniforms={uTime:{value:0},uForm:{value:0},uScatter:{value:0},uDim:{value:0},uMotion:{value:reduced?0:.8},uSize:{value:preset.size}};
    const mat=new THREE.ShaderMaterial({uniforms,vertexShader:flowerVertex,fragmentShader:flowerFragment,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}); const points=new THREE.Points(geo,mat); root.add(points);
    const amb=makeAmbient(QUALITY.high.ambient), ag=new THREE.BufferGeometry(); ag.setAttribute('position',new THREE.BufferAttribute(amb.p,3)); ag.setAttribute('aSize',new THREE.BufferAttribute(amb.s,1)); ag.setDrawRange(0,preset.ambient); const am=new THREE.ShaderMaterial({uniforms,vertexShader:ambientVertex,fragmentShader:ambientFragment,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}); scene.add(new THREE.Points(ag,am));
    const glow=new THREE.Mesh(new THREE.PlaneGeometry(8,8),new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,vertexShader:'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 vUv; void main(){float d=distance(vUv,vec2(.5)); float a=(1.-smoothstep(.08,.72,d))*.11; gl_FragColor=vec4(.22,.008,.035,a);}' })); glow.position.z=-2; scene.add(glow);
    let phase='intro', start=performance.now(), form=0, targetRot=[0,0], rot=[0,0], zoom=10.5, targetZoom=10.5, down=false,last=[0,0], lastTime=performance.now(), frames=0, fpsT=performance.now(), lastClick=0;
    const resize=()=>{camera.aspect=innerWidth/innerHeight; camera.fov=innerWidth<600?40:36; camera.position.z=innerWidth<700?11.8:11.2; targetZoom=camera.position.z; camera.updateProjectionMatrix(); renderer.setPixelRatio(Math.min(devicePixelRatio,preset.pixelRatio)); renderer.setSize(innerWidth,innerHeight,false);}; resize(); addEventListener('resize',resize);
    const point=(x,y)=>{const r=renderer.domElement.getBoundingClientRect();return [(x-r.left)/r.width*2-1,-((y-r.top)/r.height*2-1)];};
    const downFn=e=>{down=true;last=[e.clientX,e.clientY];}; const move=e=>{if(!down)return;const dx=e.clientX-last[0],dy=e.clientY-last[1];last=[e.clientX,e.clientY];targetRot[1]=THREE.MathUtils.clamp(targetRot[1]+dx*.0025,-.72,.72);targetRot[0]=THREE.MathUtils.clamp(targetRot[0]+dy*.0015,-.32,.32);}; const up=()=>down=false;
    const click=()=>{const now=performance.now(); if(phase==='intro'){phase='forming';start=now;overlay.current.classList.add('hidden');}else if(phase==='message'){phase='return';start=now;document.querySelector('.message').classList.remove('visible');}else if(phase==='bouquet' && now-lastClick<420){phase='message';start=now;document.querySelector('.message').classList.add('visible');} lastClick=now;};
    const wheel=e=>{targetZoom=THREE.MathUtils.clamp(targetZoom+e.deltaY*.006,7.2,13);}; renderer.domElement.addEventListener('pointerdown',downFn); renderer.domElement.addEventListener('pointermove',move); addEventListener('pointerup',up); renderer.domElement.addEventListener('wheel',wheel,{passive:true}); renderer.domElement.addEventListener('click',click); overlay.current.addEventListener('click',click);
    const animate=now=>{const dt=Math.min(.05,(now-lastTime)/1000);lastTime=now;frames++; if(now-fpsT>1500){const fps=frames*1000/(now-fpsT); if(fps<29&&tier!=='low'){tier='low';preset=QUALITY.low;uniforms.uSize.value=preset.size;geo.setDrawRange(0,preset.flower);ag.setDrawRange(0,preset.ambient);renderer.setPixelRatio(1);} else if(fps>54&&tier==='medium'&&devicePixelRatio<1.5){tier='high';preset=QUALITY.high;uniforms.uSize.value=preset.size;geo.setDrawRange(0,preset.flower);ag.setDrawRange(0,preset.ambient);renderer.setPixelRatio(1.5);} frames=0;fpsT=now;}
      if(phase==='forming'){form=Math.min(1,(now-start)/(reduced?2.5:6)); if(form>=1)phase='bouquet';} if(phase==='message'){form=1;uniforms.uScatter.value=Math.min(1,(now-start)/1.2);uniforms.uDim.value=Math.min(1,(now-start)/1.2);} if(phase==='return'){const t=Math.min(1,(now-start)/1.4);uniforms.uScatter.value=1-ease(t);uniforms.uDim.value=1-ease(t);if(t>=1)phase='bouquet';}
      uniforms.uTime.value=now*.001; uniforms.uForm.value=phase==='intro'?0:form; rot[0]+= (targetRot[0]-rot[0])*.08;rot[1]+=(targetRot[1]-rot[1])*.08;root.rotation.set(rot[0],rot[1],0);camera.position.z+=(targetZoom-camera.position.z)*.08;renderer.render(scene,camera);requestAnimationFrame(animate);}; requestAnimationFrame(animate);
    const key=e=>{if(e.key==='Escape'&&phase==='message'){phase='return';start=performance.now();}}; addEventListener('keydown',key);
    return()=>{removeEventListener('resize',resize);removeEventListener('pointerup',up);removeEventListener('keydown',key);overlay.current?.removeEventListener('click',click);renderer.dispose();geo.dispose();mat.dispose();ag.dispose();am.dispose();mount.current?.removeChild(renderer.domElement);};
  },[]);
  return <main><div ref={mount} className="stage"/><div ref={overlay} className="intro"><div className="orb"/><p>Something special is waiting for you...</p><span>click to begin</span></div><div className="hint">Drag to explore <i>·</i> Double-click for a surprise</div><div className="message"><h1>Happy 10th Month</h1><div>♡</div><p>{CONFIG.secondary}</p></div></main>;
}
createRoot(document.getElementById('root')).render(<App/>);
