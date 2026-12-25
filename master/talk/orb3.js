// 자비스 입체 구체(cinema.js 가 불러온다). cosmos.js 가 window.orbAt(X,Y,R,Rfull,t,voice,think,burst) 로 매 프레임 그린다.
(()=>{
"use strict";
const cv=document.getElementById("orb3"),gl=cv.getContext("webgl2",{alpha:true,premultipliedAlpha:true,antialias:false,powerPreference:"high-performance"});
if(!gl)return;
cv.addEventListener("webglcontextlost",()=>{window.orbAt=null;window.orbNew=false;cv.style.display="none"});
const HDR=!!(gl.getExtension("EXT_color_buffer_float")||gl.getExtension("EXT_color_buffer_half_float"));gl.getExtension("OES_texture_float_linear");
const SPAN=2.15,tau=Math.PI*2,{sin,cos,sqrt,acos,PI}=Math;
let sd=77123;const R=()=>((sd=Math.imul(sd,1664525)+1013904223>>>0)/4294967296);
const dir=()=>{const z=R()*2-1,a=R()*tau,r=sqrt(1-z*z);return[r*cos(a),r*sin(a),z]};
const norm=v=>{const l=Math.hypot(...v);return v.map(x=>x/l)};
const slerp=(a,b,t)=>{const w=acos(Math.max(-1,Math.min(1,a[0]*b[0]+a[1]*b[1]+a[2]*b[2])))||1e-4,s=sin(w);return a.map((x,i)=>(x*sin((1-t)*w)+b[i]*sin(t*w))/s)};
// 꼭짓점: x y z | 진행값 씨앗 밝기 금색
const data=[],groups=[];
const group=(mode,o,make)=>{const s=data.length/7;make((p,s1,seed,b,g=0)=>data.push(p[0],p[1],p[2],s1,seed,b,g));groups.push({mode,first:s,count:data.length/7-s,...o})};
const L=gl.LINES,P=gl.POINTS,T=gl.TRIANGLES;
// 1. 바깥 껍질: 고른 점 구름
group(P,{kind:0,spin:[.10,.16]},v=>{const n=11000;for(let i=0;i<n;i++){const z=1-2*(i+.5)/n,a=i*2.399963,r=sqrt(1-z*z),j=1+(R()-.5)*.012;v([r*cos(a)*j,z*j,r*sin(a)*j],0,R(),.30+R()**5*1.7,R()<.018?1:0)}});
// 2. 껍질 위를 흐르는 빛줄기
group(L,{kind:1,spin:[.10,.16]},v=>{for(let k=0;k<190;k++){const a=dir(),b=norm(a.map(x=>x+(R()-.5)*1.5)),e=R(),g=R()<.12?1:0,n=30;for(let i=0;i<n;i++)for(const s of[i/n,(i+1)/n])v(slerp(a,b,s).map(x=>x*1.004),s,e,.95,g)}});
// 3. 가운데 껍질: 위도를 따라 새긴 자료 줄
group(L,{kind:2,spin:[-.21,.1]},v=>{for(let k=1;k<44;k++){const y=cos(PI*k/44),r=sqrt(1-y*y);let a=R()*tau;const end=a+tau;while(a<end){const w=(.012+R()**3*.42),b=.1+R()**2*.75,g=R()<.05?1:0,e=R(),n=Math.ceil(w/.05);if(R()<.72)for(let i=0;i<n;i++)for(const s of[i/n,(i+1)/n]){const q=a+w*s;v([r*cos(q)*.79,y*.79,r*sin(q)*.79],s,e,b,g)}a+=w+.012+R()*.09}}});
const ico=(f,rad,keep,bright,spin,kind)=>group(L,{kind,spin},v=>{const g=(1+sqrt(5))/2,V=[[-1,g,0],[1,g,0],[-1,-g,0],[1,-g,0],[0,-1,g],[0,1,g],[0,-1,-g],[0,1,-g],[g,0,-1],[g,0,1],[-g,0,-1],[-g,0,1]].map(norm),F=[[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],[3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]],seen=new Set;
 for(const[a,b,c]of F){const at=(i,j)=>norm(V[a].map((x,k)=>x*(f-i-j)+V[b][k]*i+V[c][k]*j));for(let i=0;i<f;i++)for(let j=0;j<f-i;j++){const t=[at(i,j),at(i+1,j),at(i,j+1)];for(const[p,q]of[[0,1],[1,2],[2,0]]){const key=[t[p],t[q]].map(x=>x.map(y=>y.toFixed(3)).join()).sort().join('|');if(seen.has(key))continue;seen.add(key);if(R()>keep)continue;const e=R(),w=bright*(.35+R()),au=R()<.04?1:0;for(let m=0;m<4;m++)for(const z of[m/4,(m+1)/4])v(slerp(t[p],t[q],z).map(x=>x*rad),z,e,w,au)}}}});
ico(7,.60,.82,.85,[.16,.24],6);ico(3,.36,1,1.0,[-.3,.2],6);
// 4. 안쪽 신경망: 심장에서 뻗는 실
group(L,{kind:3,spin:[.33,-.2]},v=>{for(let k=0;k<300;k++){const a=dir(),b=norm(a.map(x=>x+(R()-.5)*2.1)),e=R(),g=R()<.16?1:0,far=.42+R()*.33,n=26;for(let i=0;i<n;i++)for(const s of[i/n,(i+1)/n]){const q=slerp(a,b,s*s*(3-2*s)),r=.07+(far-.07)*s;v(q.map(x=>x*r),s,e,1.05,g)}}});
group(P,{kind:4,spin:[.33,-.2]},v=>{for(let i=0;i<1500;i++){const d=dir(),r=.1+.62*R()**.8;v(d.map(x=>x*r),0,R(),.2+R()**4*1.5,R()<.14?1:0)}});
// 5. 고리: 얇은 띠와 눈금, 세 축으로 기울여 돈다
const ribbon=(v,r,w,a,b,br,g)=>{const n=Math.max(2,Math.ceil((b-a)/.03));for(let i=0;i<n;i++){const s=i/n,t=(i+1)/n,q=a+(b-a)*s,u=a+(b-a)*t,c=(x,y)=>[y*cos(x),y*sin(x),0],o=r+w/2,m=r-w/2;for(const[x,y,z]of[[q,m,s],[q,o,s],[u,o,t],[q,m,s],[u,o,t],[u,m,t]])v(c(x,y),z,0,br,g)}};
group(T,{kind:5,ring:[.16,.12,.12]},v=>{ribbon(v,1.15,.0045,0,tau,.55,0);for(const[a,b]of[[.2,1.35],[2.3,2.75],[3.6,5.2]])ribbon(v,1.178,.02,a,b,.5,0);for(let i=0;i<240;i++)if(i%80>5)ribbon(v,1.128,i%10?.012:.026,i*tau/240,i*tau/240+.0045,i%10?.35:.8,0);ribbon(v,1.178,.02,5.5,5.86,1,1)});
group(T,{kind:5,ring:[1.18,.3,-.17]},v=>{ribbon(v,1.27,.0045,.5,5.9,.6,0);ribbon(v,1.27,.017,1,1.9,.75,0);ribbon(v,1.27,.017,4.1,4.5,1.1,1);for(let i=0;i<44;i++)ribbon(v,1.297,.014,2.2+i*.03,2.212+i*.03,.6,0)});
group(T,{kind:5,ring:[1.05,-1.0,.13]},v=>{ribbon(v,1.38,.0035,0,4.7,.42,0);ribbon(v,1.38,.013,2.6,3.05,.9,1);for(let i=0;i<120;i++)ribbon(v,1.41,.006,i*tau/120,i*tau/120+.012,.4,0)});
const buf=gl.createBuffer(),vao=gl.createVertexArray();gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);
gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,28,0);gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,4,gl.FLOAT,false,28,12);
const empty=gl.createVertexArray();
const prog=(vs,fs)=>{const p=gl.createProgram();for(const[t,s]of[[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){const o=gl.createShader(t);gl.shaderSource(o,"#version 300 es\nprecision highp float;precision highp int;\n"+s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(o));gl.attachShader(p,o)}gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));const u={},n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);for(let i=0;i<n;i++){const a=gl.getActiveUniform(p,i).name;u[a]=gl.getUniformLocation(p,a)}return{p,u}};
const quad="out vec2 uv;void main(){vec2 c=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=c;gl_Position=vec4(c*2.-1.,0,1);}";
const mesh=prog(`layout(location=0)in vec3 p;layout(location=1)in vec4 q;
uniform mat3 rot;uniform float t,voice,think,burst,scale,px;uniform int kind;out vec4 f;flat out float seed;
void main(){vec3 n=normalize(p),v=p;
 float w=sin(n.x*3.1+t*.9)*sin(n.y*2.7-t*.7)+.6*sin(n.z*5.3+t*1.3)*sin(n.x*4.1-t*.8);
 if(kind<=1)v*=1.+(.022+.075*voice)*w+.02*voice*sin(n.y*14.-t*9.);
 if(kind==2)v*=1.-.05*think+(.012+.05*voice)*w;
 if(kind==6)v*=1.+(.03+.09*voice)*w;
 if(kind==3||kind==4)v*=1.+.13*voice*(.5+.5*sin(length(p)*11.-t*7.+q.y*6.))-.08*think;
 v*=1.-.12*burst*q.y;
 v=rot*v;float k=3.7/(3.7-v.z),d=clamp((v.z+1.2)/2.4,0.,1.);
 gl_Position=vec4(v.xy*k*scale/${SPAN},0,1);
 float b=q.z*mix(kind==5?.2:.13,1.,pow(d,1.5));
 float edge=1.-abs(normalize(v).z);if(kind==0)b*=.45+1.5*edge*edge;
 f=vec4(q.x,b,q.w,d);seed=q.y;
 gl_PointSize=max(1.,px*scale*k*(kind==0?.95+1.5*q.y*q.y*q.y:1.1+1.9*q.y*q.y));}`,
`in vec4 f;flat in float seed;uniform vec3 main_,hot,accent;uniform float t,voice,think;uniform int kind;out vec4 o;
void main(){float b=f.y;vec3 c=main_;
 if(kind==0||kind==4){float r=length(gl_PointCoord-.5);b*=smoothstep(.5,.12,r)*(.7+.3*sin(t*2.+seed*40.));}
 if(kind==1){float h=fract(f.x*.8-t*(.16+.2*seed)*(1.+think*1.6)+seed*7.);float pulse=pow(h,14.);b*=(.13+2.8*pulse)*sin(f.x*3.1416);c=mix(c,hot,pulse*.8);}
 if(kind==2){float h=fract(seed*9.-t*.23*(1.+think));b*=.8+1.5*pow(h,6.)+.5*voice*step(.6,fract(seed*31.+t*1.7));}
 if(kind==6){float h=fract(seed*3.-t*.31*(1.+think*2.));b*=.5+1.6*pow(h,10.)+.45*voice;}
 if(kind==3){float h=fract(f.x-t*(.28+.35*seed)*(1.+voice+think)+seed*5.);float pulse=pow(h,9.);b*=(.26+2.2*pulse+.4*voice)*(1.-f.x*f.x*.85);c=mix(c,hot,pulse*.7+.25*(1.-f.x));}
 c=mix(c,accent,clamp(f.z+think*.45*step(.55,seed),0.,1.));
 o=vec4(c*b,1);}`);
// 심장, 홍채, 유리 테두리
const body=prog(quad,`in vec2 uv;uniform vec3 main_,hot,accent;uniform float t,voice,think,burst,scale;out vec4 o;
float ring(float d,float r,float w){return exp(-pow((d-r)/w,2.));}
void main(){vec2 p=(uv*2.-1.)*${SPAN}/scale;float d=length(p),a=atan(p.y,p.x);vec3 c=vec3(0);
 float v=voice,co=.00125*(1.+1.3*v+.4*burst)/(d*d+.0022);c+=hot*co*1.15;c+=main_*.03/(d*d*9.+.09)*smoothstep(1.1,.1,d)*(1.+.8*v);
 float s=.5+.5*sin(a*3.+t*1.1),s2=smoothstep(.1,.5,sin(a*5.-t*.8)),s3=step(.35,fract(a*9.549+t*.4));
 c+=hot*ring(d,.105+.012*v,.0035)*.75+main_*ring(d,.15+.02*v,.0045)*s2*.9+accent*ring(d,.15+.02*v,.0045)*(1.-s2)*.55+main_*ring(d,.2+.03*v,.007)*s3*.45+main_*ring(d,.262+.035*v,.0025)*(.25+.6*s);
 float wave=fract(t*.55);c+=main_*ring(d,.12+wave*.92,.02)*(1.-wave)*.30*v;
 float light=.55+.45*sin(a-.9);
 c+=main_*(ring(d,1.035,.012)*.34+smoothstep(.62,1.03,d)*smoothstep(1.06,1.02,d)*.12)*light;
 c+=main_*exp(-max(d-1.03,0.)*3.2)*step(1.03,d)*.085;
 c+=hot*exp(-abs(p.y)*170.)*exp(-abs(p.x)*1.9)*(.14+.22*v+.4*burst);
 o=vec4(c*smoothstep(${SPAN}/scale,${SPAN}*.72/scale,d),1);}`);
const blur=prog(quad,`in vec2 uv;uniform sampler2D s;uniform vec2 d;out vec4 o;void main(){vec3 c=texture(s,uv).rgb*.227;c+=(texture(s,uv+d*1.385).rgb+texture(s,uv-d*1.385).rgb)*.316;c+=(texture(s,uv+d*3.231).rgb+texture(s,uv-d*3.231).rgb)*.0703;o=vec4(c,1);}`);
const fin=prog(quad,`in vec2 uv;uniform sampler2D s,b0,b1,b2;uniform float scale;out vec4 o;
void main(){float d=length(uv*2.-1.)*${SPAN}/scale;vec3 c=texture(s,uv).rgb+texture(b0,uv).rgb*.55+texture(b1,uv).rgb*.36+texture(b2,uv).rgb*.26;
 c=1.-exp(-c*1.35);float m=max(c.r,max(c.g,c.b));float glass=smoothstep(1.05,.9,d)*.62;o=vec4(c,clamp(max(glass,m*.55),0.,1.));}`);
const tex=(w,h)=>{const x=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,x);gl.texStorage2D(gl.TEXTURE_2D,1,HDR?gl.RGBA16F:gl.RGBA8,w,h);for(const[k,v]of[[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);const f=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,x,0);return{x,f,w,h}};
let q=1,prev=0,slow=0,N=0,css=0,scene,ms,rb,lv=[];
function size(full){const c=Math.round(full*SPAN*2),n=Math.min(1700,Math.round(c*Math.min(2,Math.max(1.5,devicePixelRatio||1))*q));if(c===css&&n===N)return;css=c;N=n;cv.width=cv.height=n;cv.style.width=cv.style.height=c+"px";
 for(const o of[scene,...lv.flat()])if(o){gl.deleteTexture(o.x);gl.deleteFramebuffer(o.f)}if(ms){gl.deleteFramebuffer(ms);gl.deleteRenderbuffer(rb)}
 scene=tex(n,n);ms=gl.createFramebuffer();rb=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,rb);gl.renderbufferStorageMultisample(gl.RENDERBUFFER,Math.min(4,gl.getParameter(gl.MAX_SAMPLES)),HDR?gl.RGBA16F:gl.RGBA8,n,n);gl.bindFramebuffer(gl.FRAMEBUFFER,ms);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,rb);
 lv=[3,8,20].map(k=>{const m=Math.max(8,Math.round(n/k));return[tex(m,m),tex(m,m)]})}
const mul=(a,b)=>{const o=[];for(let c=0;c<3;c++)for(let r=0;r<3;r++)o.push(a[r]*b[c*3]+a[r+3]*b[c*3+1]+a[r+6]*b[c*3+2]);return o};
const rx=a=>[1,0,0,0,cos(a),sin(a),0,-sin(a),cos(a)],ry=a=>[cos(a),0,-sin(a),0,1,0,sin(a),0,cos(a)],rz=a=>[cos(a),sin(a),0,-sin(a),cos(a),0,0,0,1];
const themes={blue:{main_:[.10,.62,1],hot:[.78,.95,1],accent:[1,.62,.22]},gold:{main_:[1,.50,.12],hot:[1,.90,.68],accent:[.35,.82,1]}};
let loud=0;
window.orbTheme="gold";   // "blue" 로 바꾸면 파란색
window.orbAt=(X,Y,r,full,t,voice,think,burst)=>{
 const vol=window.jarvisLevel?.();if(Number.isFinite(vol)){loud+=(Math.min(1,vol*1.7)-loud)*.3;voice=voice*.45+loud*.8}   // 실제 목소리 크기
 const nowMs=performance.now(),gap=nowMs-prev;prev=nowMs;if(gap<200){slow=slow*.95+gap*.05;if(slow>(window.orbLite?45:30)&&q>.55){q-=.15;slow=0}}
 size(full);cv.style.transform=`translate(${X-css/2}px,${Y-css/2}px)`;
 const th=themes[window.orbTheme]||themes.blue,scale=r/full;
 const common=o=>{gl.useProgram(o.p);for(const k of["main_","hot","accent"])if(o.u[k])gl.uniform3fv(o.u[k],th[k]);for(const[k,v]of Object.entries({t,voice,think,burst,scale,px:N/760}))if(o.u[k])gl.uniform1f(o.u[k],v)};
 gl.bindFramebuffer(gl.FRAMEBUFFER,ms);gl.viewport(0,0,N,N);gl.clearColor(0,0,0,1);gl.clear(gl.COLOR_BUFFER_BIT);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);
 gl.bindVertexArray(empty);common(body);gl.drawArrays(T,0,3);
 gl.bindVertexArray(vao);common(mesh);
 for(const g of groups){const m=g.ring?mul(mul(rx(g.ring[0]+.09*sin(t*.31+g.ring[0]*5)),ry(g.ring[1]+.09*cos(t*.27))),rz(t*g.ring[2]*(1+think*2.4+voice*.6))):mul(rx(.32+.12*sin(t*.23)),mul(ry(t*g.spin[0]),rz(t*g.spin[1]*.5)));gl.uniformMatrix3fv(mesh.u.rot,false,m);gl.uniform1i(mesh.u.kind,g.kind);gl.drawArrays(g.mode,g.first,g.count)}
 gl.disable(gl.BLEND);gl.bindFramebuffer(gl.READ_FRAMEBUFFER,ms);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,scene.f);gl.blitFramebuffer(0,0,N,N,0,0,N,N,gl.COLOR_BUFFER_BIT,gl.NEAREST);
 gl.bindVertexArray(empty);gl.useProgram(blur.p);gl.activeTexture(gl.TEXTURE0);let src=scene;
 for(const[a,b]of lv){const pass=(from,to,x,y)=>{gl.bindFramebuffer(gl.FRAMEBUFFER,to.f);gl.viewport(0,0,to.w,to.h);gl.bindTexture(gl.TEXTURE_2D,from.x);gl.uniform2f(blur.u.d,x,y);gl.drawArrays(T,0,3)};pass(src,b,1/a.w,0);pass(b,a,0,1/a.w);pass(a,b,1.6/a.w,0);pass(b,a,0,1.6/a.w);src=a}
 gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,N,N);gl.useProgram(fin.p);gl.uniform1f(fin.u.scale,scale);[scene,lv[0][0],lv[1][0],lv[2][0]].forEach((x,i)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,x.x);gl.uniform1i(fin.u[["s","b0","b1","b2"][i]],i)});gl.drawArrays(T,0,3)};
})();
