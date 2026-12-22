// Light inside the wardrobe, calculated off the main thread. Rays that leave the wardrobe read the hallway from
// six small pictures taken in front of it; rays that hit something pick up light bounced from that surface.
// ---------- light. Radiance values share the scale of the baked maps, so everything matches the rest of the hallway.
const LAMPS=[145,315].map(x=>({c:[x,66.5,238],r:11.6})),LRAD=[9.5,9.5*.865,9.5*.755],LEDRAD=[1,.9,.76];
const DIR=(()=>{const n=110,o=[];for(let i=0;i<n;i++){const u=(i+.5)/n,p=i*2.399963,s=Math.sqrt(u);o.push([s*Math.cos(p),s*Math.sin(p),Math.sqrt(1-u)])}return o})();
function solve(B,leds,env){
  const boxes=B.boxes,nb=boxes.length,lo=new Float32Array(nb*3),hi=new Float32Array(nb*3);boxes.forEach((b,i)=>{lo.set(b.lo,i*3);hi.set(b.hi,i*3)});
  // nearest hit; returns box index or -1 and leaves the face in `face`
  let face=0;const trace=(ox,oy,oz,dx,dy,dz,max,any)=>{const ix=1/(dx||1e-9),iy=1/(dy||1e-9),iz=1/(dz||1e-9);let best=max,hit=-1;
    for(let i=0,j=0;i<nb;i++,j+=3){let a=(lo[j]-ox)*ix,b=(hi[j]-ox)*ix,ax=0;if(a>b){const t=a;a=b;b=t}
      let c=(lo[j+1]-oy)*iy,d=(hi[j+1]-oy)*iy;if(c>d){const t=c;c=d;d=t}if(c>a){a=c;ax=1}if(d<b)b=d;if(a>b)continue;
      c=(lo[j+2]-oz)*iz;d=(hi[j+2]-oz)*iz;if(c>d){const t=c;c=d;d=t}if(c>a){a=c;ax=2}if(d<b)b=d;
      if(a<=b&&a>.02&&a<best){if(any)return i;best=a;hit=i;face=ax*2+((ax===0?dx:ax===1?dy:dz)<0?1:0)}}
    return hit};
  const n=B.owner.length,m=DIR.length,hits=new Int16Array(n*m),faces=new Uint8Array(n*m),out={on:new Float32Array(n*3),off:new Float32Array(n*3),led:new Float32Array(n*3)};
  const P=B.p,Nn=B.n;
  for(let v=0;v<n;v++){
    const j=v*3,nx=Nn[j],ny=Nn[j+1],nz=Nn[j+2],ox=P[j]+nx*.25,oy=P[j+1]+ny*.25,oz=P[j+2]+nz*.25;
    const sg=nz<0?-1:1,q=-1/(sg+nz),w=nx*ny*q,tx=1+sg*nx*nx*q,ty=sg*w,tz=-sg*nx,bx=w,by=sg+ny*ny*q,bz=-ny,rot=((v*7)%16)/16*Math.PI*2,cr=Math.cos(rot),sr=Math.sin(rot);
    for(let k=0;k<m;k++){const e=DIR[k],a=e[0]*cr-e[1]*sr,b=e[0]*sr+e[1]*cr,c=e[2],dx=tx*a+bx*b+nx*c,dy=ty*a+by*b+ny*c,dz=tz*a+bz*b+nz*c;
      const h=trace(ox,oy,oz,dx,dy,dz,1e6);hits[v*m+k]=h;faces[v*m+k]=face;
      if(h<0){for(const s of['on','off']){const r=look(env,s,dx,dy,dz),o=out[s];o[j]+=r[0]/m;o[j+1]+=r[1]/m;o[j+2]+=r[2]/m}}}
    // the two lamps, with soft shadows
    for(const L of LAMPS){let vis=0;const S=[[0,0,0],[0,.7,0],[0,-.7,0],[0,0,.7],[0,0,-.7],[0,.5,.5],[0,-.5,-.5]];let dx=L.c[0]-ox,dy=L.c[1]-oy,dz=L.c[2]-oz;const d2=dx*dx+dy*dy+dz*dz,d=Math.sqrt(d2),cos=(dx*nx+dy*ny+dz*nz)/d;if(cos<=0)continue;
      for(const s of S){const ex=dx,ey=dy+s[1]*L.r,ez=dz+s[2]*L.r,l=Math.hypot(ex,ey,ez);if(trace(ox,oy,oz,ex/l,ey/l,ez/l,l,true)<0)vis++}
      const f=vis/S.length*L.r*L.r/d2*cos;for(let q=0;q<3;q++)out.on[j+q]+=f*LRAD[q]}
    for(const L of leds){for(let s=0;s<4;s++){const yy=L.y0+(L.y1-L.y0)*(s+.5)/4,dx=L.x-ox,dy=yy-oy,dz=L.z-.4-oz,l=Math.hypot(dx,dy,dz),cos=(dx*nx+dy*ny+dz*nz)/l,cl=Math.max(0,(dz*.8+dx*.6)/l);if(cos<=0||cl<=0)continue;
      if(trace(ox,oy,oz,dx/l,dy/l,dz/l,l-.6,true)<0){const f=cos*cl*(L.y1-L.y0)/4*2.6/(l*l+20);for(let q=0;q<3;q++)out.led[j+q]+=f*LEDRAD[q]*3}}}
  }
  // two bounces between the white surfaces, using the mean light on each side of each box
  const acc=new Float32Array(nb*6*3),cnt=new Uint16Array(nb*6),fo=v=>{const j=v*3,ax=Math.abs(Nn[j])>.7?0:Math.abs(Nn[j+1])>.7?1:2;return ax*2+(Nn[j+ax]>0?1:0)};
  for(const s of['on','off','led']){const base=out[s].slice(),L=out[s];
    for(let it=0;it<3;it++){acc.fill(0);cnt.fill(0);
      for(let v=0;v<n;v++){const o=B.owner[v];if(o<0)continue;const f=o*6+fo(v);cnt[f]++;for(let q=0;q<3;q++)acc[f*3+q]+=L[v*3+q]}
      for(let b=0;b<nb;b++){let t=[0,0,0],c=0;for(let f=0;f<6;f++){const g=b*6+f;if(cnt[g]){for(let q=0;q<3;q++){acc[g*3+q]/=cnt[g];t[q]+=acc[g*3+q]}c++}}for(let f=0;f<6;f++){const g=b*6+f;if(!cnt[g])for(let q=0;q<3;q++)acc[g*3+q]=c?t[q]/c*.7:0}}
      for(let v=0;v<n;v++){const r=[0,0,0];for(let k=0;k<m;k++){const h=hits[v*m+k];if(h<0)continue;const g=(h*6+faces[v*m+k])*3,c=boxes[h].c;r[0]+=acc[g]*c.r;r[1]+=acc[g+1]*c.g;r[2]+=acc[g+2]*c.b}for(let q=0;q<3;q++)L[v*3+q]=base[v*3+q]+r[q]/m}}}
  // even out the remaining grain between neighbouring points on the same surface
  const I=B.i,sum=new Float32Array(n*3),num=new Uint16Array(n),same=(a,b)=>B.owner[a]===B.owner[b]&&Nn[a*3]*Nn[b*3]+Nn[a*3+1]*Nn[b*3+1]+Nn[a*3+2]*Nn[b*3+2]>.8;
  for(const s of['on','off','led']){const L=out[s];for(let it=0;it<4;it++){sum.fill(0);num.fill(0);for(let k=0;k<I.length;k+=3)for(let a=0;a<3;a++){const x=I[k+a],y=I[k+(a+1)%3];if(!same(x,y))continue;for(let q=0;q<3;q++){sum[x*3+q]+=L[y*3+q];sum[y*3+q]+=L[x*3+q]}num[x]++;num[y]++}
    for(let v=0;v<n;v++)if(num[v])for(let q=0;q<3;q++)L[v*3+q]=.35*L[v*3+q]+.65*sum[v*3+q]/num[v]}}
  return out}
// env: {size, cams:[{f,r,u}], on:[Float32Array x6], off:[...]}; pixels run left to right, bottom to top
const px=[0,0,0];
function look(E,s,x,y,z){let best=-1,b=0;for(let i=0;i<6;i++){const f=E.cams[i].f,d=f[0]*x+f[1]*y+f[2]*z;if(d>b){b=d;best=i}}
  const c=E.cams[best],n=E.size,u=(c.r[0]*x+c.r[1]*y+c.r[2]*z)/b,v=(c.u[0]*x+c.u[1]*y+c.u[2]*z)/b,i=Math.min(n-1,(u*.5+.5)*n|0),j=Math.min(n-1,(v*.5+.5)*n|0),q=(j*n+i)*3,D=E[s][best];px[0]=D[q];px[1]=D[q+1];px[2]=D[q+2];return px}
self.onmessage=e=>{const{id,B,leds,env}=e.data,o=solve(B,leds,env);self.postMessage({id,o},[o.on.buffer,o.off.buffer,o.led.buffer])};
