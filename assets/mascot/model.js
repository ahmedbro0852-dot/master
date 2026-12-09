(() => {
 const vertexSource = `
 attribute vec3 position;
 attribute vec3 normal;
 uniform vec3 translation;
 uniform vec3 scaling;
 uniform vec2 limb;
 uniform vec2 yaw;
 uniform float lift;
 varying vec3 lightingNormal;
 varying vec3 point;
 vec3 rotateLimb(vec3 v) {return vec3(limb.x*v.x-limb.y*v.y,limb.y*v.x+limb.x*v.y,v.z);}
 vec3 rotateBody(vec3 v) {return vec3(yaw.x*v.x+yaw.y*v.z,v.y,-yaw.y*v.x+yaw.x*v.z);}
 void main(){
  point=rotateBody(rotateLimb(position*scaling)+translation)+vec3(0.0,lift,0.0);
  lightingNormal=normalize(rotateBody(rotateLimb(normal/scaling)));
  float perspective=1.0/(1.0-point.z*0.11);
  gl_Position=vec4(point.x*.47*perspective,point.y*.47*perspective,-point.z*.26,1.0);
 }`;
 const fragmentSource = `
 precision mediump float;
 uniform vec3 paint;
 uniform float glow;
 varying vec3 lightingNormal;
 varying vec3 point;
 void main(){
  vec3 n=normalize(lightingNormal);
  vec3 key=normalize(vec3(-.55,.8,.6));
  float diffuse=max(0.0,dot(n,key));
  float rim=pow(1.0-max(n.z,0.0),2.4);
  float spec=pow(max(dot(n,normalize(key+vec3(0.0,0.0,1.0))),0.0),26.0);
  vec3 light=paint*(.44+.66*diffuse)+vec3(.20,.34,.57)*rim*.28+vec3(1.0,.94,.83)*spec*.34;
  gl_FragColor=vec4(mix(light,paint,glow),1.0);
 }`;
 const navy=[.035,.09,.22], cobalt=[.05,.26,.84], gold=[.89,.59,.17], goldDark=[.54,.31,.07], white=[.76,.85,.98];
 const visor=[.014,.035,.085], eye=[.26,.91,1], sign=[.035,.082,.19];

 function sphere(){
  const rows=14,cols=20,points=[];
  const unit=(v,u)=>{const a=v*Math.PI,b=u*2*Math.PI;return [Math.sin(a)*Math.cos(b),Math.cos(a),Math.sin(a)*Math.sin(b)];};
  for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
   const a=unit(row/rows,col/cols),b=unit((row+1)/rows,col/cols),c=unit((row+1)/rows,(col+1)/cols),d=unit(row/rows,(col+1)/cols);
   for(const p of [a,b,c,a,c,d])points.push(...p,...p);
  }
  return points;
 }
 function box(){
  const points=[];
  for(let axis=0;axis<3;axis++)for(const direction of [-1,1]){
   const n=[0,0,0];n[axis]=direction;
   for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]){
    const p=[0,0,0];p[axis]=direction;p[(axis+1)%3]=a;p[(axis+2)%3]=b;
    points.push(...p,...n);
   }
  }
  return points;
 }
 function shader(gl,kind,src){
  const sh=gl.createShader(kind);gl.shaderSource(sh,src);gl.compileShader(sh);
  if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error('Mascot shader unavailable');
  return sh;
 }
 function makeMesh(gl,values){
  const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(values),gl.STATIC_DRAW);
  return {buffer,count:values.length/6};
 }
 function mount(canvas,board){
  const gl=canvas.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:false});
  if(!gl)return null;
  try{
   const program=gl.createProgram();
   gl.attachShader(program,shader(gl,gl.VERTEX_SHADER,vertexSource));gl.attachShader(program,shader(gl,gl.FRAGMENT_SHADER,fragmentSource));gl.linkProgram(program);
   if(!gl.getProgramParameter(program,gl.LINK_STATUS))return null;
   gl.useProgram(program);gl.enable(gl.DEPTH_TEST);gl.clearColor(0,0,0,0);
   const position=gl.getAttribLocation(program,'position'), normal=gl.getAttribLocation(program,'normal');
   gl.enableVertexAttribArray(position);gl.enableVertexAttribArray(normal);
   const uniforms=Object.fromEntries(['translation','scaling','limb','yaw','lift','paint','glow'].map(n=>[n,gl.getUniformLocation(program,n)]));
   const round=makeMesh(gl,sphere()), block=makeMesh(gl,box());
   const reduced=matchMedia('(prefers-reduced-motion: reduce)');
   let frame=0,active=false,waveUntil=0,resting=false,mesh;
   function part(translation,scaling,paint,{shape=round,angle=0,glow=0}={}){
    if(mesh!==shape){
     mesh=shape;gl.bindBuffer(gl.ARRAY_BUFFER,mesh.buffer);
     gl.vertexAttribPointer(position,3,gl.FLOAT,false,24,0);gl.vertexAttribPointer(normal,3,gl.FLOAT,false,24,12);
    }
    gl.uniform3fv(uniforms.translation,translation);gl.uniform3fv(uniforms.scaling,scaling);
    gl.uniform3fv(uniforms.paint,paint);gl.uniform2f(uniforms.limb,Math.cos(angle),Math.sin(angle));gl.uniform1f(uniforms.glow,glow);
    gl.drawArrays(gl.TRIANGLES,0,mesh.count);
   }
   function draw(now){
    if(!active)return;
    const size=Math.max(1,Math.round(canvas.clientWidth*Math.min(devicePixelRatio||1,2)));
    if(canvas.width!==size||canvas.height!==size){canvas.width=size;canvas.height=size;gl.viewport(0,0,size,size);}
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    const time=now/1000,onWave=!reduced.matches&&now<waveUntil;
    const angle=reduced.matches?-.08:Math.sin(time*1.55)*.21-.05;
    const lift=(resting?-.13:0)+(reduced.matches?0:.035*Math.sin(time*2.9));
    const cy=Math.cos(angle),sy=Math.sin(angle);
    gl.uniform2f(uniforms.yaw,cy,sy);gl.uniform1f(uniforms.lift,lift);

    part([.10,-1.53,.10],[.35,.17,.38],goldDark);
    part([.84,-1.53,.10],[.35,.17,.38],goldDark);
    part([.10,-1.44,.14],[.34,.14,.34],navy);
    part([.84,-1.44,.14],[.34,.14,.34],navy);
    part([.16,-1.15,0],[.18,.33,.18],cobalt,{angle:-.1});
    part([.79,-1.15,0],[.18,.33,.18],cobalt,{angle:.1});
    part([.16,-1.2,.15],[.12,.12,.075],gold);
    part([.79,-1.2,.15],[.12,.12,.075],gold);
    part([.48,-.53,0],[.53,.57,.37],navy);
    part([.48,-.49,.27],[.45,.45,.18],white);
    part([.48,-.6,.43],[.18,.045,.05],eye,{glow:.5});
    part([.48,-.10,0],[.29,.16,.25],gold);
    part([.48,.66,0],[.74,.64,.50],gold);
    part([.48,.70,.015],[.72,.61,.49],cobalt);
    part([.48,.63,.40],[.64,.49,.18],navy);
    part([.48,.64,.53],[.57,.40,.11],visor);
    const blink=!reduced.matches&&Math.sin(time*.78)>.996;
    part([.27,.69,.632],[.082,blink ? .019 : .10,.033],eye,{glow:.9});
    part([.69,.69,.632],[.082,blink ? .019 : .10,.033],eye,{glow:.9});
    part([.48,.43,.621],[.14,.045,.026],eye,{glow:.82});
    part([-.21,.63,-.03],[.17,.25,.24],gold);
    part([1.17,.63,-.03],[.17,.25,.24],gold);
    part([.57,1.39,0],[.045,.23,.045],gold,{angle:-.22});
    part([.62,1.60,0],[.106,.106,.106],gold);
    part([-.08,-.29,.02],[.18,.20,.17],cobalt,{angle:.30});
    part([1.0,-.31,0],[.18,.19,.17],gold);
    const arm=onWave?1.08+Math.sin(time*16)*.41:.65+Math.sin(time*2)*.08;
    const handX=1.03+.55*Math.cos(arm),handY=-.34+.55*Math.sin(arm);
    part([(1.03+handX)/2,(-.34+handY)/2,.04],[.32,.12,.13],cobalt,{angle:arm});
    part([handX,handY,.10],[.145,.17,.12],navy,{angle:arm-.7});
    part([-.71,-.39,.43],[.63,.30,.062],gold,{shape:block});
    part([-.71,-.39,.501],[.58,.255,.025],sign,{shape:block});
    part([-.33,-.10,.56],[.14,.11,.09],navy);
    const boardX=cy*(-.71)+sy*.53,boardZ=-sy*(-.71)+cy*.53;
    const perspective=1/(1-boardZ*.11);
    board.style.left=(50+boardX*23.5*perspective)+'%';
    board.style.top=(50-(-.39+lift)*23.5*perspective)+'%';
    if(!reduced.matches)frame=requestAnimationFrame(draw);
   }
   canvas.addEventListener('webglcontextlost',()=>{active=false;canvas.hidden=true;board.style.removeProperty('left');board.style.removeProperty('top');canvas.parentElement.classList.remove('mascot-is-3d');cancelAnimationFrame(frame);});
   return {
    start(){if(active)return;active=true;draw(performance.now());},
    stop(){active=false;cancelAnimationFrame(frame);},
    wave(){waveUntil=performance.now()+1200;},
    sit(value){resting=value;if(active&&reduced.matches)draw(performance.now());}
   };
  }catch{return null;}
 }
 window.MasterMascot3D={mount};
})();
