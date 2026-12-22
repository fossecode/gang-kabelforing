// Interactive corridor. World units are metres, z is up.
// x runs from the north wall (0) to the south wall (4.00), y from the entrance-door wall (0) to the opposite wall (1.33).
import * as THREE from 'three';
const $=i=>document.getElementById(i), rad=THREE.MathUtils.degToRad;
const meta=await (await fetch('meta.json')).json();

// Baked light carries all diffuse light, so the environment map may only add reflections.
THREE.ShaderChunk.lights_fragment_maps=THREE.ShaderChunk.lights_fragment_maps.replace(/iblIrradiance \+= getIBLIrradiance\( geometryNormal \);/,'');
// Same film curve as the still renders (AgX with high contrast), fitted numerically.
const [EX,POW,SAT,GAIN]=meta.tone;
THREE.ShaderChunk.tonemapping_pars_fragment=THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }',`
vec3 CustomToneMapping( vec3 c ){
  const mat3 inM=mat3(vec3(.856627153315983,.137318972929847,.11189821299995),vec3(.0951212405381588,.761241990602591,.0767994186031903),vec3(.0482516061458583,.101439036467562,.811302368396859));
  const mat3 outM=mat3(vec3(1.1271005818144368,-.1413297634984383,-.14132976349843826),vec3(-.11060664309660323,1.157823702216272,-.11060664309660294),vec3(-.016493938717834573,-.016493938717834257,1.2519364065950405));
  const mat3 a=mat3(vec3(.6274,.0691,.0164),vec3(.3293,.9195,.0880),vec3(.0433,.0113,.8956));
  const mat3 b=mat3(vec3(1.6605,-.1246,-.0182),vec3(-.5876,1.1329,-.1006),vec3(-.0728,-.0083,1.1187));
  c=inM*(a*(c*${EX.toFixed(4)}*toneMappingExposure));
  c=clamp((log2(max(c,1e-10))+12.47393)/16.500069,0.,1.);
  vec3 x2=c*c,x4=x2*x2;
  c=15.5*x4*x2-40.14*x4*c+31.96*x4-6.868*x2*c+.4298*x2+.1191*c-.00232;
  c=pow(max(c*${GAIN.toFixed(4)},0.),vec3(${POW.toFixed(4)}));
  float l=dot(c,vec3(.2126,.7152,.0722)); c=l+(c-l)*${SAT.toFixed(4)};
  c=pow(max(outM*c,0.),vec3(2.2));
  return clamp(b*c*1.23,0.,1.); // same final lift as the stills
}`);

const cv=$('cv'),stage=$('stage');
let renderer;
try{renderer=new THREE.WebGLRenderer({canvas:cv,antialias:true})}
catch(e){$('mt').textContent='Nettleseren støtter ikke 3D her. Bildene lenger ned viser de samme utsiktene.';$('pg').remove();throw e}
renderer.toneMapping=THREE.CustomToneMapping;renderer.setPixelRatio(Math.min(devicePixelRatio,2));
const scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(80,1,.02,30);cam.up.set(0,0,1);

// ---- load
const files=['modell.json','lm_flat.webp','lm_rooms.webp','lm_ceil_A.webp','lm_ceil_B.webp','floor.jpg','oak.jpg','lys_av.json','lm_av_flat.webp','lm_av_rooms.webp','lm_av_ceil_A.webp','lm_av_ceil_B.webp'];
let got=0;const total=meta.bytes;
async function get(f){const r=await fetch(f);if(!r.ok)throw Error(f);const rd=r.body.getReader(),parts=[];for(;;){const{done,value}=await rd.read();if(done)break;parts.push(value);got+=value.length;$('pg').value=Math.min(1,got/total)}return new Blob(parts)}
let blobs;
try{blobs=await Promise.all(files.map(get))}
catch(e){$('mt').textContent='Modellen kunne ikke lastes. Prøv å laste siden på nytt.';$('pg').remove();throw e}
const tex=async(b,srgb,repeat)=>{const im=await new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=URL.createObjectURL(b)});const t=new THREE.Texture(im);t.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace;if(repeat)t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=renderer.capabilities.getMaxAnisotropy();t.needsUpdate=true;return t};
const model=JSON.parse(await blobs[0].text());
const LM={};for(const[i,k]of[[1,'flat'],[2,'rooms'],[3,'ceil_A'],[4,'ceil_B'],[8,'av_flat'],[9,'av_rooms'],[10,'av_ceil_A'],[11,'av_ceil_B']]){LM[k]=await tex(blobs[i],true);LM[k].channel=1}
const offLight=JSON.parse(await blobs[7].text());
const floorT=await tex(blobs[5],true),oakT=await tex(blobs[6],true,true);

// ---- materials: [sRGB colour, roughness, metalness, reflection strength]
const DEF={wall:[0xe9e5e1,.6,0,.25],ceiling:[0xf0efec,.8,0,0],trim:[0xecebe7,.3,0,.6],reddoor:[0x681a1e,.3,0,.7],brass:[0xbe9654,.32,1,1],wardrobe:[0xdadfd1,.42,0,.45],dark:[0x323230,.9,0,0],floor:[0xffffff,.38,0,.5],oak:[0xffffff,.45,0,.35],greenwall:[0x96a08a,.7,0,.1],sidewall:[0xd6d1c9,.7,0,.1],plastic:[0xeeede9,.35,0,.4],cable:[0xf0efec,.45,0,.15],opal:[0xeeece6,.12,0,.5],opalinner:[0xeeece6,.4,0,.1]};
const mats=[];
function material(d,off){
  if(!off&&(d.mat==='opal'||d.mat==='opalinner'))return new THREE.ShaderMaterial({uniforms:{s:{value:d.mat==='opal'?1.55:2.6},f:{value:d.mat==='opal'?.58:0}},
    vertexShader:'varying vec3 n,v;void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;v=-p.xyz;gl_Position=projectionMatrix*p;}',
    fragmentShader:'uniform float s,f;varying vec3 n,v;void main(){float c=abs(dot(normalize(n),normalize(v)));float e=1.-pow(c,.72);gl_FragColor=vec4(vec3(1.,.93,.82)*s*(1.-f*e),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',side:THREE.DoubleSide});
  const[c,r,m,e]=DEF[d.mat],o={color:c,roughness:r,metalness:m,envMapIntensity:e,side:THREE.DoubleSide};
  if(d.mat==='floor')o.map=floorT;if(d.mat==='oak')o.map=oakT;
  if(d.col||off){ // vertex-baked light: feed it in as emitted colour times albedo
    const x=new THREE.MeshStandardMaterial({...o});x.vertexColors=true;
    x.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>','vec3 bakedL=vColor.rgb;').replace('#include <emissivemap_fragment>','totalEmissiveRadiance+=bakedL*diffuseColor.rgb*(1.-metalnessFactor);')};
    mats.push(x);return x}
  const k=d.obj==='ceiling'?'ceil_A':d.obj;o.lightMap=LM[k];o.lightMapIntensity=Math.PI*meta.max[k];
  const x=new THREE.MeshStandardMaterial(o);mats.push(x);return x}
const dec=(s,T)=>{const b=atob(s),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return new T(u.buffer)};
const only={A:[],B:[]},ceilMats=[],cableMats=[],swaps=[]; // swaps: what changes when the lamps go off
for(const[i,d]of model.entries()){
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(dec(d.pos,Float32Array),3));g.setAttribute('normal',new THREE.BufferAttribute(dec(d.nor,Int16Array),3,true));
  g.setAttribute('uv',new THREE.BufferAttribute(dec(d.uv,Float32Array),2));g.setAttribute('uv1',new THREE.BufferAttribute(dec(d.lm,Float32Array),2));
  if(d.col)g.setAttribute('color',new THREE.BufferAttribute(dec(d.col,Float32Array),3));
  g.setIndex(new THREE.BufferAttribute(dec(d.idx,Uint32Array),1));
  const m=new THREE.Mesh(g,material(d)),dark=offLight[i]&&new THREE.BufferAttribute(dec(offLight[i],Float32Array),3);
  if(d.col){const lit=g.attributes.color;swaps.push(on=>g.setAttribute('color',on?lit:dark))}
  else if(dark){const lit=m.material,off=material(d,true);g.setAttribute('color',dark);swaps.push(on=>m.material=on?lit:off)}
  else if(d.obj!=='ceiling')swaps.push(on=>{const k=(on?'':'av_')+d.obj;m.material.lightMap=LM[k];m.material.lightMapIntensity=Math.PI*meta.max[k]});
  m.frustumCulled=false;scene.add(m);
  if(d.obj==='cableA')only.A.push(m);if(d.obj==='cableB')only.B.push(m);if(d.obj==='ceiling')ceilMats.push(m.material);
  if(/^cable/.test(d.obj)&&d.mat==='cable')cableMats.push(m.material)}
let lit=true;
const use=v=>{for(const k of'AB')only[k].forEach(m=>m.visible=k===v);ceilMats.forEach(m=>{const k=(lit?'':'av_')+'ceil_'+v;m.lightMap=LM[k];m.lightMapIntensity=Math.PI*meta.max[k]})};

// ---- the rocker switch above the entry phone, as in the photo: x 195-205, z 158.5-170 cm
const sw=new THREE.Group(),rocker=new THREE.Group(),swMats=[];
{const part=(w,d,h,x,y,z,c,to)=>{const m=new THREE.MeshBasicMaterial({color:c});m.userData.c=new THREE.Color(c);swMats.push(m);const b=new THREE.Mesh(new THREE.BoxGeometry(w,d,h),m);b.position.set(x,y,z);to.add(b);return b};
 sw.position.set(2,.04,1.6425);part(.050,.003,.078,0,.0005,0,0xb9b5ad,sw);part(.044,.003,.072,0,.0015,0,0xdedbd4,sw);
 rocker.position.y=.003;part(.034,.010,.060,0,.002,0,0xf2f0ea,rocker);part(.012,.0015,.003,0,.0075,.020,0x8a2a2e,rocker);sw.add(rocker);scene.add(sw)}
// each light state gets its own reflections, captured from the middle of the corridor
function capture(){const rt=new THREE.WebGLCubeRenderTarget(256,{type:THREE.HalfFloatType}),cc=new THREE.CubeCamera(.05,30,rt);cc.position.set(2.3,.665,1.5);
 only.A.concat(only.B).forEach(m=>m.visible=false);renderer.toneMapping=THREE.NoToneMapping;cc.update(renderer,scene);const pm=new THREE.PMREMGenerator(renderer),t=pm.fromCubemap(rt.texture).texture;renderer.toneMapping=THREE.CustomToneMapping;return t}
const env={};
function setLight(on){lit=on;swaps.forEach(f=>f(on));use('B');rocker.rotation.x=on?.16:-.16;const l=on?meta.sw[0]:meta.sw[1];swMats.forEach(m=>m.color.copy(m.userData.c).multiply(new THREE.Color(...l)));
 if(env[on])mats.forEach(m=>m.envMap=env[on])}
for(const on of[false,true]){setLight(on);env[on]=capture()}
mats.forEach(m=>{m.envMap=env[true];m.needsUpdate=true});setLight(true);

// ---- state
const V={foto:{n:'Fotografiets ståsted',x:434.9,y:71.1,z:160,az:180.9,el:-3},dor:{n:'Inngangsdøren',x:100,y:26,z:162,az:20,el:32},under:{n:'Under lampe 1',x:128,y:66.5,z:160,az:0,el:38},gard:{n:'Garderoben',x:78,y:66.5,z:160,az:0,el:14},mellom:{n:'Mellom lampene',x:225,y:40,z:160,az:168,el:34},opp:{n:'Rett opp',x:230,y:66.5,z:90,az:180,el:88},bryter:{n:'Lysbryteren',x:214,y:88,z:162,az:261,el:0}};
let S={...V.foto},mode='split',cut=.44,zoom=1,dirty=true,anim=null;
$('views').insertAdjacentHTML('beforeend',Object.entries(V).map(([k,v])=>`<button data-v="${k}">${v.n}</button>`).join(''));
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
const clampS=()=>{S.x=Math.min(436,Math.max(72,S.x));const e=S.x>395?[32,112]:[10,123];S.y=Math.min(e[1],Math.max(e[0],S.y));S.el=Math.min(89,Math.max(-80,S.el))};
function go(k){const t=V[k],a={...S},t0=performance.now();let d=((t.az-a.az)%360+540)%360-180;zoom=1;if(calm){S={...t};sync();return}
  anim=n=>{const u=Math.min(1,(n-t0)/900),e=u*u*(3-2*u);for(const q of['x','y','z','el'])S[q]=a[q]+(t[q]-a[q])*e;S.az=a.az+d*e;if(u===1)anim=null;sync()}}
function sync(){$('eye').value=S.z;$('eo').textContent=Math.round(S.z)+' cm';dot();dirty=true}
$('views').onclick=e=>{const k=e.target.dataset?.v;if(k)go(k)};
$('eye').oninput=e=>{S.z=+e.target.value;anim=null;sync()};
$('alt').onclick=e=>{const a=e.target.dataset?.a;if(a){mode=a;document.querySelectorAll('[data-a]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.a===a));ui();dirty=true}};
let marked=false;$('mark').onclick=()=>{marked=!marked;$('mark').setAttribute('aria-pressed',marked);cableMats.forEach(m=>m.color.set(marked?0xd0201c:0xf0efec));dirty=true};
function ui(){const s=mode==='split';$('split').hidden=!s;$('split').style.left=cut*100+'%';$('split').setAttribute('aria-valuenow',Math.round(cut*100));$('ta').hidden=mode==='B';$('tb').hidden=mode==='A'}
const setCut=x=>{cut=Math.min(.95,Math.max(.05,x));ui();dirty=true};
$('split').onpointerdown=e=>{e.preventDefault();$('split').setPointerCapture(e.pointerId);$('split').onpointermove=m=>setCut((m.clientX-stage.getBoundingClientRect().left)/stage.clientWidth)};
$('split').onpointerup=$('split').onpointercancel=()=>$('split').onpointermove=null;
$('split').onkeydown=e=>{if(e.key==='ArrowLeft')setCut(cut-.03);if(e.key==='ArrowRight')setCut(cut+.03)};
const setZoom=z=>{zoom=Math.min(5,Math.max(.85,z));dirty=true};$('zi').onclick=()=>setZoom(zoom*1.3);$('zo').onclick=()=>setZoom(zoom/1.3);

// the switch itself is a real button laid over the model, so it works with touch and keyboard too
const knob=$('sw');let expo=1,expoTo=1;const DARK=meta.dark;
knob.onclick=()=>{setLight(!lit);knob.setAttribute('aria-pressed',lit);knob.classList.add('used');expoTo=lit?1:DARK;if(calm)expo=expoTo;dirty=true};
const pt=new THREE.Vector3();
function placeKnob(w,h){pt.set(2,.045,1.6425).applyMatrix4(cam.matrixWorldInverse);const d=-pt.z;if(d<.05){knob.hidden=true;return}
  const px=h/2/Math.tan(rad(cam.fov/2)),x=w/2+pt.x/d*px,y=h/2-pt.y/d*px,s=Math.max(44,.16/d*px);
  knob.hidden=x<0||x>w||y<0||y>h;knob.style.cssText=`left:${x}px;top:${y}px;width:${s}px;height:${s}px`}

// look around, pinch to zoom
const pts=new Map();let pd=0;
cv.onpointerdown=e=>{cv.setPointerCapture(e.pointerId);pts.set(e.pointerId,[e.clientX,e.clientY]);anim=null;pd=0};
cv.onpointermove=e=>{const p=pts.get(e.pointerId);if(!p)return;if(pts.size===1){const k=cam.fov/stage.clientHeight;S.az+=(e.clientX-p[0])*k;S.el+=(e.clientY-p[1])*k;clampS();sync()}
  p[0]=e.clientX;p[1]=e.clientY;if(pts.size===2){const[a,b]=[...pts.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]);if(pd)setZoom(zoom*d/pd);pd=d}};
cv.onpointerup=cv.onpointercancel=e=>{pts.delete(e.pointerId);pd=0};
const keys=new Set(),K={w:'f',arrowup:'f',s:'b',arrowdown:'b',a:'l',arrowleft:'l',d:'r',arrowright:'r'};
cv.onkeydown=e=>{const k=K[e.key.toLowerCase()];if(k){keys.add(k);e.preventDefault();anim=null}};cv.onkeyup=e=>keys.delete(K[e.key.toLowerCase()]);cv.onblur=()=>keys.clear();

// ---- plan as map
const map=$('map');
map.innerHTML=`<path d="M-12-12H258V0H0V133H76V145H-12ZM192 133H300V145H192ZM368-12H412V7.5H400V0H368ZM400 114.5H412V145H400Z" fill="currentColor"/><rect width="60" height="133" fill="#a9b89b"/><path d="M77 139H191" stroke="#a33a3f" stroke-width="5"/><g id="pa" fill="none" stroke="var(--acc)" stroke-width="2.4" stroke-dasharray="5 3"><path d="M145 131H315M145 131V66.5M315 131V66.5"/></g><path id="pb" d="M204 131H60M60 66.5H315" fill="none" stroke="var(--acc)" stroke-width="2.4"/><g fill="var(--bg)" stroke="currentColor" stroke-width="2"><circle cx="145" cy="66.5" r="12.5"/><circle cx="315" cy="66.5" r="12.5"/></g><g id="me"><path d="M0 0L52-34V34Z" fill="#b98a3c" opacity=".45"/><circle r="8" fill="#b98a3c" stroke="#fff" stroke-width="2"/></g><text x="66" y="-17" font-size="16" fill="currentColor">A stiplet, B heltrukket</text>`;
const dot=()=>$('me').setAttribute('transform',`translate(${S.x} ${133-S.y}) rotate(${-S.az})`);
const place=e=>{const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(map.getScreenCTM().inverse());S.x=p.x;S.y=133-p.y;anim=null;clampS();sync()};
map.onpointerdown=e=>{map.setPointerCapture(e.pointerId);place(e);map.onpointermove=place};map.onpointerup=map.onpointercancel=()=>map.onpointermove=null;

// ---- draw
let last=0;
function frame(n){
  const dt=Math.min(.05,(n-last)/1000);last=n;if(anim)anim(n);
  if(keys.size){const s=110*dt,a=rad(S.az),f=(keys.has('f')-keys.has('b'))*s,r=(keys.has('r')-keys.has('l'))*s;S.x+=Math.cos(a)*f+Math.sin(a)*r;S.y+=Math.sin(a)*f-Math.cos(a)*r;clampS();sync()}
  if(expo!==expoTo){expo+=(expoTo-expo)*Math.min(1,dt*(lit?9:2.2));if(Math.abs(expo-expoTo)<.01)expo=expoTo;dirty=true} // eyes adapt slowly to the dark
  const w=stage.clientWidth,h=stage.clientHeight,sz=renderer.getSize(new THREE.Vector2());
  if(sz.x!==w||sz.y!==h){renderer.setSize(w,h,false);dirty=true}
  if(dirty){dirty=false;renderer.toneMappingExposure=expo;const asp=w/h,t=asp<1?Math.tan(rad(51.55)):Math.tan(rad(46));cam.aspect=asp;cam.fov=2*Math.atan(t/zoom)*180/Math.PI;cam.updateProjectionMatrix();
    cam.position.set(S.x/100,S.y/100,S.z/100);const a=rad(S.az),e=rad(S.el);cam.lookAt(cam.position.x+Math.cos(a)*Math.cos(e),cam.position.y+Math.sin(a)*Math.cos(e),cam.position.z+Math.sin(e));cam.updateMatrixWorld();placeKnob(w,h);
    if(mode==='split'){const c=Math.round(w*cut);renderer.setScissorTest(true);use('A');renderer.setScissor(0,0,c,h);renderer.render(scene,cam);use('B');renderer.setScissor(c,0,w-c,h);renderer.render(scene,cam);renderer.setScissorTest(false)}
    else{use(mode);renderer.render(scene,cam)}}
  requestAnimationFrame(frame)}
clampS();S={...V.foto};ui();sync();$('msg').remove();requestAnimationFrame(frame);

