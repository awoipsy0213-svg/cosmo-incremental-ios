// Static, seeded particle buffer. The renderer animates it in object space.
// XYZ, RGB, diameter at a 300 CSS pixel viewport, with Y as the orbit axis.
export function vortex() {
  const points = new Float32Array(6500 * 7);
  let seed = 0x6ec713, i = 0;
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const { sin, cos, PI } = Math;
  function emit(arm, strand, t, dust) {
    const phase = arm * 2 * PI / 3;
    const a = phase + 6.05*t - 1.22*t*t + .14*sin(phase+5*t);
    const width = sin(PI*t);
    const twist = 13*t+phase+strand*1.57;
    const spread = dust ? .16*rand() : .003 + .006*strand;
    const r = Math.max(.424, Math.min(.985, .431 + .527*t +
      width*(.043*sin(2*a+.6) + .024*cos(twist)) + spread*(rand()-.5)));
    const y = .047*sin(2*a+phase) + .021*cos(4*a-t) +
      width*.032*sin(twist) + spread*(rand()+rand()-1);
    const violet = .5 + .5*sin(a+phase*.4+strand*.3);
    const gold = dust && rand() < .14;
    const gain = (.63+.37*sin(PI*t))*(.58+.42*rand())*(dust ? .98 : 1-.095*strand);
    points[i++] = r*cos(a);
    points[i++] = y;
    points[i++] = r*sin(a);
    points[i++] = gain*(gold ? 1 : .19+.55*violet);
    points[i++] = gain*(gold ? .77 : .93-.39*violet);
    points[i++] = gain*(gold ? .39 : 1);
    points[i++] = dust ? .85 + 3.5*rand()**5 : 1.25+rand()*.85+.52*width;
  }
  for (let arm=0; arm<3; arm++)
    for (let strand=0; strand<4; strand++)
      for (let j=0; j<460; j++) emit(arm, strand, (j+rand())/460, false);
  for (let j=0; j<980; j++) emit(j%3, j%4, rand(), true);
  return points;
}

// XYZ, linear tint, diameter. Coordinates are immutable between state changes.
export function constellation(scene, mask, count, selected) {
  if(!scene)return vortex();
  let seed=71;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  const list=[],tau=Math.PI*2;
  const emit=(x,y,z,c,w,k=1)=>list.push(x,y,z,c[0]*k,c[1]*k,c[2]*k,w);
  const {sin,cos}=Math;
  if(scene===1){
    // Openwork armillary sphere. Slot zero points up, clockwise from there.
    const tones=[[.34,.87,1],[.56,.65,1],[1,.5,.86],[1,.74,.34],[.36,1,.65],[.78,.56,1]];
    for(let i=0;i<3;i++)for(let j=0;j<820;j++){
      const a=tau*j/820,r=.59+.13*i,h=r*sin(a)*.76;
      const b=i*2.094;
      emit(r*cos(a)*cos(b)-h*sin(b),h*cos(b)+r*cos(a)*sin(b),r*sin(a)*.65,tones[5],j%41?1.8:4,.5);
    }
    for(let j=0;j<120;j++){
      const a=tau*j/120;
      for(let i=0;i<(j%5?3:10);i++){
        const r=.96-i*.006;
        emit(r*cos(a),r*sin(a),0,[1,.82,.6],1.9,.72);
      }
    }
    for(let i=0;i<6;i++)if(mask&(1<<i)){
      for(let j=0;j<360;j++){
        const a=i*tau/6+.05*sin(j*.055),r=.22+.62*rand();
        emit(sin(a)*r,cos(a)*r,.08*cos(j*.055),tones[i],1.2+rand()*1.5,.68);
      }
    }
  }else if(scene===2){
    for(let i=0;i<5400;i++){
      const r=.15+.78*rand(),a=i%4*tau/4+4*r+(rand()+rand()-1)*.72;
      emit(r*cos(a),(rand()+rand()-1)*.08,r*sin(a),i%9?[.34+.45*r,.64,1]:[1,.72,.4],1+rand()**5*3,.22+rand()*.45);
    }
    for(let i=0;i<count;i++){
      const r=.43+.47*(i+1)/Math.max(2,count);
      if(i===selected||count<=4)for(let j=0;j<600;j++){
        const a=j*tau/600;
        emit(r*cos(a),0,r*sin(a),[.65,.83,1],1.55,.47);
      }
      // Negative diameters mark real planets for the sphere impostor shader.
      const a=i*2.4+.4;
      emit(r*cos(a),0,r*sin(a),i===selected?[1,.79,.45]:[.47,.86,1],i===selected?-32:-21);
    }
  }else{
    // Twin strands and fine bridges inside a transparent membrane.
    for(let j=0;j<980;j++){
      const y=j/979*1.48-.74,a=y*7.5,r=.25+.017*cos(2*a);
      for(const d of [-1,1]){
        const x=cos(a)*r*d,z=sin(a)*r*d;
        emit(x,y,z,d>0?[.2,1,.76]:[.58,.75,1],2.55,.59);
        if(j%34===0)for(let k=0;k<22;k++)emit(x*k/22,y,z*k/22,[.7,1,.75],1.7,.56);
      }
    }
    for(let i=0;i<2700;i++){
      const z=rand()*2-1,a=rand()*tau,r=Math.sqrt(1-z*z)*(.67+.03*cos(5*a));
      emit(r*cos(a),r*sin(a),z*.67,[.39,1,.69],1.4+rand()**6*3,.32+rand()*.3);
    }
  }
  return new Float32Array(list);
}
