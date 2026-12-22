// The wardrobe behind the oak doors. Its contents come from innredning.json, so a new layout needs no new light baking:
// the light inside is calculated in garderobelys.js, from the two ceiling lamps, the rooms around and the LED strips.
// Units in this file are centimetres until the geometry is handed to three.js. x points out of the wardrobe (front at 58),
// y runs from the entrance-door wall, z is up.
import * as THREE from 'three';


const Y0=4, DEPTH=58, HEIGHT=236.4, T=1.8, WIDE=133;
const hole=n=>8+3.2*n;                                  // IKEA hole numbers, bottom to top
const srgb=h=>new THREE.Color(h);                       // stored linear
const WHITE=srgb(0xeeedea),OAKAVG=new THREE.Color(.36,.14,.045);
const CLOTH={'lyseblå':0x9fb4d2,'mørkegrå':0x4a4b4f,'sennep':0xb98a35,'svart':0x222225,'grågrønn':0x6d7462,'mørkeblå':0x2c3a58,'kamel':0xb08a62,'rust':0x9c4f2e};

// ---------- small mesh builder: vertices carry position, normal, colour and uv; boxes are what light rays can hit
class Build{
  constructor(){this.p=[];this.n=[];this.c=[];this.uv=[];this.i=[];this.owner=[];this.boxes=[]}
  vert(p,n,c,uv=[0,0],o=-1){this.p.push(...p);this.n.push(...n);this.c.push(c.r,c.g,c.b);this.uv.push(...uv);this.owner.push(o);return this.owner.length-1}
  // flat patch from corner a along u and v, subdivided so that soft shadows show
  patch(a,u,v,c,o=-1,step=4.5,uvf){
    const len=q=>Math.hypot(...q),nu=Math.max(1,Math.ceil(len(u)/step)),nv=Math.max(1,Math.ceil(len(v)/step));
    const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],l=len(n);n.forEach((q,k)=>n[k]=q/l);
    const s=this.owner.length;
    for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){const p=[0,1,2].map(k=>a[k]+u[k]*i/nu+v[k]*j/nv);this.vert(p,n,c,uvf?uvf(p):[0,0],o)}
    for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){const q=s+j*(nu+1)+i;this.i.push(q,q+1,q+nu+2,q,q+nu+2,q+nu+1)}
  }
  // axis-aligned box; faces: which sides to draw
  box(x0,x1,y0,y1,z0,z1,c,faces='xXyYzZ',step=4.5,solid=true){
    const o=solid?this.boxes.push({lo:[x0,y0,z0],hi:[x1,y1,z1],c})-1:-1,dx=x1-x0,dy=y1-y0,dz=z1-z0;
    const F={x:[[x0,y1,z0],[0,-dy,0],[0,0,dz]],X:[[x1,y0,z0],[0,dy,0],[0,0,dz]],y:[[x0,y0,z0],[dx,0,0],[0,0,dz]],Y:[[x1,y1,z0],[-dx,0,0],[0,0,dz]],z:[[x0,y1,z0],[dx,0,0],[0,-dy,0]],Z:[[x0,y0,z1],[dx,0,0],[0,dy,0]]};
    for(const f of faces)this.patch(F[f][0],F[f][1],F[f][2],c,o,step);return o}
  // surface through rings of points, smooth normals
  loft(rings,c,cap=true){
    const s=this.owner.length,m=rings[0].length,R=rings.length;
    for(let r=0;r<R;r++)for(let k=0;k<m;k++){const a=rings[r][(k+1)%m],b=rings[r][(k+m-1)%m],u=rings[Math.min(r+1,R-1)][k],d=rings[Math.max(r-1,0)][k];
      const e=[0,1,2].map(q=>a[q]-b[q]),f=[0,1,2].map(q=>u[q]-d[q]);let n=[e[1]*f[2]-e[2]*f[1],e[2]*f[0]-e[0]*f[2],e[0]*f[1]-e[1]*f[0]];const l=Math.hypot(...n)||1;this.vert(rings[r][k],n.map(q=>q/l),c)}
    // whichever way the rings run, the surface must face outwards to receive light
    let out=0;for(let r=0;r<R;r++){const q=[0,1,2].map(k=>rings[r].reduce((t,v)=>t+v[k],0)/m);for(let k=0;k<m;k++)for(let j=0;j<3;j++)out+=this.n[(s+r*m+k)*3+j]*(rings[r][k][j]-q[j])}
    if(out<0)for(let k=s*3;k<this.n.length;k++)this.n[k]*=-1;
    for(let r=0;r<R-1;r++)for(let k=0;k<m;k++){const a=s+r*m+k,b=s+r*m+(k+1)%m;this.i.push(a,b,b+m,a,b+m,a+m)}
    if(cap)for(const[r,sg]of[[0,-1],[R-1,1]]){const g=rings[r],q=[0,1,2].map(k=>g.reduce((t,v)=>t+v[k],0)/m),o=rings[r?R-2:1],dn=[0,1,2].map(k=>q[k]-o.reduce((t,v)=>t+v[k],0)/m),l=Math.hypot(...dn)||1,n=dn.map(v=>v/l),h=this.vert(q,n,c),t=this.owner.length;g.forEach(v=>this.vert(v,n,c));for(let k=0;k<m;k++)sg>0?this.i.push(h,t+k,t+(k+1)%m):this.i.push(h,t+(k+1)%m,t+k)}
  }
  tube(a,b,r,c,seg=12){const d=[0,1,2].map(k=>b[k]-a[k]),l=Math.hypot(...d),t=d.map(v=>v/l),h=Math.abs(t[2])<.9?[0,0,1]:[1,0,0],u=[t[1]*h[2]-t[2]*h[1],t[2]*h[0]-t[0]*h[2],t[0]*h[1]-t[1]*h[0]],ul=Math.hypot(...u);u.forEach((v,k)=>u[k]=v/ul);const w=[t[1]*u[2]-t[2]*u[1],t[2]*u[0]-t[0]*u[2],t[0]*u[1]-t[1]*u[0]],n=Math.max(1,Math.ceil(l/5));
    this.loft(Array.from({length:n+1},(_,i)=>Array.from({length:seg},(_,k)=>{const q=2*Math.PI*k/seg;return[0,1,2].map(j=>a[j]+d[j]*i/n+r*(Math.cos(q)*u[j]+Math.sin(q)*w[j]))})),c)}
}
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;

// ---------- things to put in it
function garment(B,y,ztop,len,col){          // seen from the front you look at its edge: 44 deep, 4 to 6 wide
  const c=srgb(CLOTH[col]??0x808080),hw=srgb(0xc9a878),x=30,M=20,rings=[],w=4.6+rnd()*1.2,fl=rnd()*6;
  B.tube([x,y,ztop+5.4],[x,y,ztop+1],.16,srgb(0xb9bcc0),6);B.tube([x-20,y,ztop-3.4],[x,y,ztop+1.2],.7,hw,8);B.tube([x+20,y,ztop-3.4],[x,y,ztop+1.2],.7,hw,8);
  const L=[[0,7,.45],[.012,11,.7],[.05,20.5,.92],[.09,22.5,1],[.3,21,1.05],[.55,20.5,1],[.8,21.5,1.12],[.97,22,1.18],[1,21.6,1.1]];
  for(const[t,hx,hy]of L){const z=ztop-t*len;rings.push(Array.from({length:M},(_,k)=>{const a=2*Math.PI*k/M,cx=Math.cos(a),sy=Math.sin(a),f=t>.15?1+.16*Math.sin(5*a+fl)*t:1;return[x+hx*Math.sign(cx)*Math.abs(cx)**.75,y+w/2*hy*f*Math.sign(sy)*Math.abs(sy)**.8+Math.sin(t*4+fl)*.35,z-(t<.06?Math.abs(cx)*3:0)]}))}
  B.loft(rings.reverse(),c);B.boxes.push({lo:[x-20,y-1.6,ztop-len],hi:[x+20,y+1.6,ztop-5],c});
  // sleeve
  const sl=rings.length&&Array.from({length:7},(_,i)=>{const t=i/6;return Array.from({length:12},(_,k)=>{const a=2*Math.PI*k/12;return[x+21+Math.sin(t*2.4)*1.6+(3.6-t)*Math.cos(a),y+.6+(2-.5*t)*Math.sin(a),ztop-6-t*Math.min(58,len*.8)]})}).reverse();B.loft(sl,c)}
function folded(B,x,y,z,w,cols){let h=z;for(const k of cols){const c=srgb(CLOTH[k]),t=2.2+rnd()*.7,dx=rnd()*1.4,dy=rnd()*1.4,W=w/2-rnd(),D=15,rings=[0,.18,.5,.82,1].map((q,i)=>Array.from({length:28},(_,j)=>{const a=2*Math.PI*j/28,e=[.955,.99,1,.99,.95][i],sx=Math.sign(Math.cos(a))*Math.abs(Math.cos(a))**.28,sy=Math.sign(Math.sin(a))*Math.abs(Math.sin(a))**.28;return[x+dx+D*e*sx,y+dy+W*e*sy,h+q*t]}));B.loft(rings,c);B.boxes.push({lo:[x-13,y-W+1,h],hi:[x+13,y+W-1,h+t],c});h+=t}}
function boxes(B,x,y,z,w){const c=srgb(0x3a3b3d);B.box(x-17,x+17,y-w/2,y+w/2,z,z+13,c,'xXyYZ',7);B.box(x-17.6,x+17.6,y-w/2-.6,y+w/2+.6,z+11,z+14.2,c,'xXyYzZ',9,false);B.box(x-12,x+12,y-w/2+3,y+w/2-5,z+14.2,z+23,c,'xXyYZ',7)}
function hat(B,x,y,z){const c=srgb(0x9a958c),R=(r,ry,h,d=0)=>Array.from({length:30},(_,k)=>{const a=2*Math.PI*k/30;return[x+r*Math.cos(a),y+ry*Math.sin(a),z+h-d*Math.max(0,Math.cos(a)*Math.cos(a)-.3)]});B.loft([R(9,8,.3),R(15,13.6,.5,-.8),R(16,14.4,1,-1.2),R(15,13.4,1.3,-.8),R(9.6,8.4,1.5)],c,false);B.loft([R(9.7,8.5,1.2),R(9.5,8.3,3.4)],srgb(0x3b3835),false);B.loft([R(9.5,8.3,3.4),R(9.1,7.7,8),R(8.2,6.4,11.4,.8),R(6.4,4.2,12.2,1.4),R(3.5,1.8,11.3,.4)],c)}
function shoe(B,x,y,col,sole,boot){           // toe points out of the wardrobe
  const c=srgb(col),s=srgb(sole),N=22,L=28,prof=[[0,2.4,5.6],[.03,3.3,7.6],[.12,3.7,8.6],[.26,3.7,8.8],[.38,3.7,8.2],[.5,3.9,6.7],[.64,4.5,5.4],[.78,4.7,4.7],[.9,4.1,4.1],[.97,2.9,3.4],[1,1.5,2.6]];
  const ring=(t,w,z0,z1,p)=>Array.from({length:N},(_,k)=>{const a=2*Math.PI*k/N+Math.PI/2,u=Math.cos(a),v=Math.sin(a);return[x+t*L,y+w*Math.sign(u)*Math.abs(u)**p*(v>0?1-.42*v*v:1),(z0+z1)/2+(z1-z0)/2*Math.sign(v)*Math.abs(v)**p]});
  B.loft(prof.map(([t,w,h])=>ring(t,w,1.6,h+.6,.7)).map(r=>r.slice().reverse()),c);B.loft(prof.map(([t,w])=>ring(t,w+.35,0,2.5,.4)).map(r=>r.slice().reverse()),s);
  if(boot)B.loft([6,10,15,20,24].map((z,i)=>Array.from({length:N},(_,k)=>{const a=2*Math.PI*k/N;return[x+6.3+(5.8-.2*i)*Math.cos(a),y+(3.8+.1*i)*Math.sin(a),z]})),c);
  else B.loft([[8.2,1],[9.6,.93]].map(([z,f])=>Array.from({length:N},(_,k)=>{const a=2*Math.PI*k/N;return[x+6.6+5.8*f*Math.cos(a),y+3.1*f*Math.sin(a),z]})),c);
  B.boxes.push({lo:[x+1,y-3.6,0],hi:[x+27,y+3.6,6],c})}
const SHOES=[[0xe9e6df,0xf4f2ee,0],[0x7a5236,0x3a2a1e,1],[0x3d5478,0xefece6,0],[0x86917c,0xe2ddd2,0]];

// ---------- one complete layout
// opt.ramme: height of the joiner's base under the cabinets, opt.bunn: keep IKEA's bottom panel or leave it out
export function layout(cfg,opt){
  const H=opt.ramme,hole=n=>H+8+3.2*n,TOP=H+HEIGHT;
  seed=7;const B=new Build(),leds=[],holes=[],info=[];
  let y=Y0;cfg.seksjoner.forEach((sec,si)=>{
    const w=sec.bredde,a=y+T,b=y+w-T,last=si===cfg.seksjoner.length-1;
    B.box(2,DEPTH,y,a,H,TOP,WHITE,'XYz');B.box(2,DEPTH,b,y+w,H,TOP,WHITE,'Xyz');B.box(2,DEPTH,a,b,TOP-T,TOP,WHITE,'Xz');B.box(1,2.4,a,b,H,TOP,WHITE,'X');
    if(opt.bunn){B.box(2.4,57,a,b,H+6.4,H+8.2,WHITE,'XzZ');B.box(54,55.6,a,b,H,H+6.4,WHITE,'xXz')}
    for(let n=1;n<=70;n++)for(const x of[8,52])holes.push([x,a+.02,hole(n),1],[x,b-.02,hole(n),-1]);
    // the joiner's base: uprights under the cabinet sides and a back board, open in front so that shoes slide in on the floor
    if(H>0){const fr=srgb(0xe9e6df);B.box(2,DEPTH,y,y+T,0,H,fr,'XY');B.box(2,DEPTH,y+w-T,y+w,0,H,fr,'Xy');B.box(1,3,y+T,y+w-T,0,H,fr,'X')}
    let low=1e9,rod=0,below=0;
    const parts=[...sec.deler].sort((p,q)=>q.hull-p.hull);
    for(const p of parts){const z=hole(p.hull);
      if(p.type==='hylle'){B.box(2.6,57,a,b,z,z+T,WHITE,'XzZ');low=Math.min(low,z);if(rod&&!below)below=z+T;
        const ting=p.ting||[],n=ting.length;ting.forEach((k,i)=>{const c=a+(b-a)*(i+.5)/n,zz=z+T;
          if(k==='tøy')folded(B,33,c,zz,Math.min(30,(b-a)/n-5),i?['kamel','lyseblå','grågrønn']:['mørkeblå','grågrønn','mørkegrå']);else if(k==='bokser')boxes(B,33,c,zz,Math.min(34,b-a-8));else if(k==='hatt')hat(B,36,c-4,zz);else if(k==='sko'){shoe(B,24,c-5,...SHOES[i%4]);shoe(B,24,c+5,...SHOES[i%4])}})}
      if(p.type==='stang'){const zr=z-1.6;rod=zr;B.tube([30,a,zr],[30,b,zr],1.25,srgb(0xe4e3e0));
        const floorZ=Math.max(0,...parts.filter(q=>q.hull<p.hull).map(q=>q.type==='hylle'?hole(q.hull)+T:q.type==='skuff'?hole(q.hull)+12:0)),n=(p.plagg||[]).length;below=floorZ;
        (p.plagg||[]).forEach((k,i)=>garment(B,a+(b-a)*(i+.7)/(n+.4),zr-4.2,Math.min(zr-floorZ-9,74+rnd()*8),k))}
      if(p.type==='skuff'){const z0=z-4,z1=z0+16;low=Math.min(low,z0);
        const o=B.box(54.4,56,a+1.2,b-1.2,z0,z1,WHITE,'xXyYzZ');B.box(6,54.4,a+1.6,a+2.9,z0+.6,z1-2.5,WHITE,'yYZ',9);B.box(6,54.4,b-2.9,b-1.6,z0+.6,z1-2.5,WHITE,'yYZ',9);B.box(5,6.2,a+1.6,b-1.6,z0+.6,z1-2.5,WHITE,'XZ',9);B.box(6,54.4,a+2.9,b-2.9,z0+.6,z0+1.6,WHITE,'zZ',7);
        for(const s of[a,b-1.1])B.box(10,55.4,s,s+1.1,z0+1,z0+2.6,srgb(0x9a9a98),'XyYzZ',20,false)}
      if(p.type==='led'){leds.push({x:53.5,y0:(a+b)/2-(w-4)/2,y1:(a+b)/2+(w-4)/2,z:z-.9});}
    }
    const free=opt.bunn?H:low===1e9?TOP-T:low;   // boots need 25 cm, low shoes 11
    if(free>11)(sec.gulv||[]).forEach((k,i)=>{const n=sec.gulv.length,c=a+(b-a)*(i+.5)/n;if(k==='sko'){const m=(si+i)%4;[[-13,0],[8,1]].forEach(([d,q])=>{const S=[...SHOES[(m*2+q)%4]];if(free<25.5)S[2]=0;shoe(B,25,c+d-4.4,...S);shoe(B,26,c+d+4.4,...S)})}});
    info.push({bredde:w,fri:free,heng:rod?rod-below:0});y+=w});
  // the tiled floor carries on into the wardrobe, drawn last so that it can have its own material
  const split=B.i.length,fl=B.boxes.push({lo:[2,Y0,-5],hi:[60,Y0+125,0],c:{r:.2,g:.18,b:.17}})-1,uv=p=>[(p[0]+12)/432,(p[1]+15)/168];
  B.patch([2.4,Y0,.02],[55.6,0,0],[0,125,0],srgb(0xffffff),fl,4.5,uv);B.patch([58,Y0,.02],[2,0,0],[0,125,0],srgb(0xffffff),fl,4.5,uv);
  return{B,leds,holes,info,split}}

export {Y0,DEPTH,HEIGHT,T,hole,OAKAVG};
