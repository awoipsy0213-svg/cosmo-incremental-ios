import {constellation} from "./geometry.mjs";

const header=`#version 300 es
precision highp float;
uniform vec4 u; // time, wave age, intensity, growth
uniform vec2 tilt;
uniform highp int scene;
float radius(){return scene==1?.32:scene==2?.205:scene==3?.26:.42;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
`;
const quad=`
out vec2 uv;
void main(){
 uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.;
 gl_Position=vec4(uv,0.,1.);
}`;
const glass=`
in vec2 uv;
out vec4 color;
const vec3 ice=vec3(.19,.84,1.),iris=vec3(.55,.31,1.);
float sq(float x){return x*x;}
void main(){
 float t=u.x, pulse=u.z*exp(-4.*u.y);
 vec2 p=uv/.94;
 float r=length(p),R=radius()+.016*pulse;
 vec3 c=mix(iris,ice,.5+.5*sin(4.*p.y-2.*p.x));
 vec3 light=c*(.18*exp(-6.*abs(r-R))+.22*exp(-45.*abs(r-R)));
 light+=ice*.25*exp(-95.*abs(p.y-.18*p.x)-3.*r);
 light+=c*.55*u.z*exp(-sq((r-u.y*1.4)/.032)-2.*u.y);
 float alpha=0.;
 if(r<R){
  // Orthographic ray/sphere intersection and refracted inner shells.
  vec3 n=vec3(p/R,sqrt(max(0.,1.-sq(r/R))));
  vec3 ray=refract(vec3(0,0,-1),n,.73);
  vec3 ref=reflect(vec3(0,0,-1),n);
  float f=pow(1.-n.z,2.);
  vec3 body=vec3(.012,.036,.105)+c*(.12+.38*f);
  for(int i=0;i<7;i++){
   float k=float(i);
   vec3 q=n+ray*(.22+.18*k);
   q.xy=rot(.21*t+.72*k+tilt.x)*q.xy;
   q.yz=rot(.44+.15*sin(.5*t+k)+tilt.y)*q.yz;
   float d=abs(q.y-.18*sin(5.*q.x+t*.5+k)-.08*sin(9.*q.z+t*.6));
   body+=mix(ice,iris,.5+.5*cos(k))*(.24*exp(-d*105.)+.076*exp(-d*12.));
  }
  vec3 key=normalize(vec3(-.52,.73,.35));
  float h=max(0.,dot(ref,key));
  body+=vec3(.65,.93,1.)*(.42*pow(h,12.)+1.3*pow(h,165.));
  body+=mix(iris,ice,.5+.5*n.y)*(f*1.85+.5*exp(-sq((n.z-.43)/.045))*(.55+.45*sin(n.x*5.+t)));
  body+=vec3(.34,.75,1.)*(.19+u.w*.18+pulse*.47)/(.07+sq(r*9.));
  body+=vec3(1.,.73,.55)*exp(-sq(r*28.))*1.7;
  light+=body;
  alpha=1.;
 }
 if(scene==1)light=light.brg*vec3(.8,.99,1.42)+light*.28;
 if(scene==2)light=light.bgr*vec3(1.,.92,.82)+light*.32;
 if(scene==3)light=light.gbb*vec3(.56,.9,.79);
 color=vec4(light*(1.-smoothstep(.92,1.06,r)),alpha);
}`;
const points=`
layout(location=0) in vec3 pos;
layout(location=1) in vec3 tint;
layout(location=2) in float size;
uniform float scale;
out vec3 power; flat out float planet;
void main(){
 vec3 p=pos;
 float r=length(p);
 planet=float(size<0.);
 if(scene==1){
  if(gl_VertexID<3*820){
   p.xy=rot(u.x*.16)*p.xy;
   p.yz=rot(.45*sin(.43*u.x))*p.yz;
  }
 }else if(scene==3){
  p.xz=rot(u.x*.45)*p.xz;
  p.xy=rot(-.44+.09*sin(u.x*.4))*p.xy;
 }else if(scene==2){
  p.xz=rot(u.x*(.055+.066/r))*p.xz;
  p.yz=rot(.64+.08*sin(.27*u.x))*p.yz;
  p.xy=rot(.32)*p.xy;
 }else{
 p.xz=rot(u.x*(.12+.12*u.w+.09/r))*p.xz;
 p.yz=rot(.38+.08*sin(u.x*.22)+tilt.y)*p.yz;
 p.xy=rot(.29+tilt.x)*p.xy;
 }
 float wave=u.z*exp(-pow(abs(r-u.y*1.4)*14.,2.));
 float depth=1./(1.-.16*p.z);
 vec2 xy=p.xy*depth;
 gl_Position=vec4(.94*xy,p.z*.5,1.);
 gl_PointSize=max(1.,abs(size)*scale*depth*(size<0.?1.:1.45+wave));
 float mask=scene==3?.8:p.z<0.?smoothstep(radius()-.005,radius()+.015,length(xy)):1.;
 if(size<0.)power=tint*mask;
 else power=tint*mask*(.39+.17*p.z+.1*u.w+wave*.9)*(.92+.2*sin(u.x*2.+pos.x*40.));
 if(scene==1 && gl_VertexID>=2960)power*=.6+1.35*exp(-60.*pow(abs(r-fract(u.x*.64)),2.));
}`;
const spark=`
in vec3 power; flat in float planet;
out vec4 color;
void main(){
 vec2 v=gl_PointCoord*2.-1.;
 float d=dot(v,v);
 if(planet>.5){
  vec3 n=vec3(v*1.54,sqrt(max(0.,1.-2.37*d)));
  float h=max(0.,dot(n,normalize(vec3(-.65,-.6,.36))));
  float rim=exp(-abs(d-.42)*21.);
  color=vec4(power*((.12+h)*(1.-smoothstep(.38,.43,d))+.72*rim+.14*exp(-3.*d)),0.);
  return;
 }
 color=vec4(power*(exp(-5.*d)+.25*exp(-2.*d)),0.);
}`;

function pipeline(gl){
 function link(v,f){
  const program=gl.createProgram();
  for(const [kind,src] of [[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){
   const s=gl.createShader(kind);
   gl.shaderSource(s,header+src);gl.compileShader(s);gl.attachShader(program,s);gl.deleteShader(s);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  return {program,...Object.fromEntries(['u','tilt','scale','scene'].map(k=>[k,gl.getUniformLocation(program,k)]))};
 }
 const core=link(quad,glass),disk=link(points,spark);
 let key="",data;
 gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());

 for(const i of [0,1,2]){
  gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,i===2?1:3,gl.FLOAT,false,28,i*12);
 }
 gl.blendFunc(gl.ONE,gl.ONE);
 return (w,time,age,energy,growth,x,y,scene,mask,count,selected)=>{
  const next=scene+":"+mask+":"+count+":"+selected;
  if(next!==key){
   key=next;
   data=constellation(scene,mask,count,selected);
   gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
  }
  gl.viewport(0,0,w,w);
  for(const pass of [core,disk]){
   gl.useProgram(pass.program);gl.uniform1i(pass.scene,scene);
   gl.uniform4f(pass.u,time,age,energy,growth);gl.uniform2f(pass.tilt,x,y);
   if(pass===core){gl.disable(gl.BLEND);gl.drawArrays(gl.TRIANGLES,0,3)}
   else{gl.enable(gl.BLEND);gl.uniform1f(pass.scale,w/300);gl.drawArrays(gl.POINTS,0,data.length/7)}
  }
 };
}

export function mount(field,readState){
 const body=document.body,canvas=document.createElement('canvas');
 canvas.id='orb3d';canvas.setAttribute('aria-hidden','true');
 const gl=canvas.getContext('webgl2',{antialias:false,alpha:true,depth:false,powerPreference:'low-power'});
 if(!gl)return;
 let draw=pipeline(gl);
 const style=document.createElement('style');
 style.textContent=`
 #orb3d{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);pointer-events:none;z-index:3;display:none}
 #touchField.orb-live.cosmic-scene::before,#touchField.orb-live.cosmic-scene::after{display:none!important}
 #touchField.orb-live #orb3d{display:block}
 body.compact-campaign[data-ui-stage] #touchField.orb-live :is(.matrix-hero,.flow-art,.stage-backdrop,.cosmic-halo,.cosmic-motes,#uxGrowthAura){display:none!important}
 body.compact-campaign[data-ui-stage] #touchField.orb-live.cosmic-scene{background:radial-gradient(ellipse at 50% 50%,var(--stage-shade) 0%,#0a1426 45%,#060a13 77%)!important}
 `;
 document.head.append(style);field.prepend(canvas);
 const reduce=matchMedia('(prefers-reduced-motion:reduce)');
 let id=0,last=0,time=0,hit=-5000,energy=0,x=0,y=0,quality=1,slow=0,fast=0,visible=true,active=false,still=false,size=0;
 function frame(now){
  id=0;
  if(!active)return;
  const dt=last?now-last:0;
  if(last&&dt<(quality<.7?32:16)){id=requestAnimationFrame(frame);return}
  last=now;
  if(!still)time+=Math.min(65,dt)/1000;
  if(dt>36){slow++;fast=0}else if(dt>0&&dt<34){fast++;slow=Math.max(0,slow-1)}
  if(slow>10){quality=Math.max(.45,quality*.78);slow=0}
  if(fast>170){quality=Math.min(1,quality+.1);fast=0}
  const w=Math.ceil(Math.min(900,size*Math.min(2,devicePixelRatio))*quality);
  if(canvas.width!==w)canvas.width=canvas.height=w;
  const a=Math.max(0,(now-hit)/1000),decay=Math.exp(-a*3);
  const state=readState(),stage=body.dataset.uiStage;
  const scene=stage==="time"?1:stage==="universe"?2:stage==="life"?3:0;
  const mask=scene===1?state.time.selected.reduce((m,i)=>m|(1<<i),0):0;
  const planets=state.universe.planets;
  const selected=scene===2?planets.findIndex(p=>p.id===state.universe.selectedPlanetId):-1;
  const growth=scene===1?state.time.revealedDirections/6:scene===2?state.universe.discoveredResources.length/42:
    scene===3?0:Math.min(1,Math.log10(1+state.counters.taps)/4);
  draw(w,time,still?5:a,energy,growth,x*decay,y*decay,scene,mask,scene===2?planets.length:0,selected);
  field.classList.add('orb-live');
  if(!still)id=requestAnimationFrame(frame);
 }
 function sync(){
  cancelAnimationFrame(id);if(!active)last=0;
  active=visible&&!document.hidden&&!gl.isContextLost()&&!!body.dataset.uiStage&&document.getElementById("sheet").dataset.state!=="full"&&!body.matches('.compact-light,.high-contrast');
  if(!active){field.classList.remove('orb-live');return}
  still=reduce.matches||body.matches('.low-power,.reduced-motion');
  const clock=body.dataset.uiStage==='time'?field.querySelector('.time-hex-canvas'):null;
  const host=clock||field;
  if(canvas.parentNode!==host){host.prepend(canvas);hit=-5000}
  if(clock!==observed){if(observed)resize.unobserve(observed);observed=clock;if(clock)resize.observe(clock)}
  size=clock?clock.clientWidth:Math.min(field.clientWidth,field.clientHeight*(body.dataset.uiStage==="life" ? .95 : 1.17),660);
  canvas.style.width=canvas.style.height=size+'px';
  id=requestAnimationFrame(frame);
 }
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();sync()});
 canvas.addEventListener('webglcontextrestored',()=>{draw=pipeline(gl);sync()});
 let observed;
 const resize=new ResizeObserver(sync);
 new MutationObserver(sync).observe(document.getElementById("sheet"),{attributes:true,attributeFilter:["data-state"]});
 resize.observe(field);
 // In static modes redraw only on meaningful projection changes.
 new MutationObserver(records=>{
  if(still && body.dataset.uiStage==="time" && records.some(m=>m.oldValue!==m.target.getAttribute("aria-pressed")))sync();
 }).observe(field.querySelector("#timeHexRoot"),{subtree:true,attributes:true,attributeOldValue:true,attributeFilter:["aria-pressed"]});
 new MutationObserver(()=>{if(still)sync()}).observe(document.getElementById("stageIdentityPanel"),{childList:true});
 new IntersectionObserver(([e])=>{visible=e.isIntersecting;sync()}).observe(field);
 let signature;
 new MutationObserver(()=>{
  const next=[body.dataset.uiStage,...['sheet-open','compact-light','high-contrast','reduced-motion','low-power'].map(c=>body.classList.contains(c))].join('/');
  if(signature!==next){signature=next;sync()}
 }).observe(body,{attributes:true,attributeFilter:['class','data-ui-stage']});
 document.addEventListener('visibilitychange',sync);reduce.addEventListener('change',sync);sync();
 return {pulse(px,py,result){
  if(!active||still)return;
  const b=field.getBoundingClientRect();
  x=((px-b.x)/b.width-.5)*.28;y=((py-b.y)/b.height-.5)*.26;
  energy=result.foundation||result.crit?1.35:1;hit=performance.now();
 }};
}
