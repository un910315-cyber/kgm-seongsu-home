// 기존 /master 시네마 화면(ceo/panel.html)의 자비스 구체 애니메이션을 그대로 옮김.
// window.jarvisState("idle"|"listening"|"thinking"|"speaking") 로 움직임을 바꾼다.
(()=>{
 "use strict";
 const root=document.querySelector("#jv-sky"),zone=root.querySelector(".jv-horizon");
 const canvas=document.getElementById("cosmos"),c=canvas.getContext("2d",{alpha:true}),wave=root.querySelector(".jv-wave"),wv=wave.getContext("2d");
 const stage=root.querySelector(".jv-stage"),hit=root.querySelector(".jv-visual"),toggle=root.querySelector(".jv-pause");
 const PI=Math.PI,tau=2*PI,{sin,cos,abs,pow,min,max,sqrt}=Math;
 const sat=x=>min(1,max(0,x)),ease=x=>{x=sat(x);return x*x*(3-2*x)};
 let seed=912731;const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const rgba=(rgb,a)=>'rgba('+rgb+','+sat(a)+')',cold="93,225,255",warm="255,179,86";
 const media=matchMedia("(prefers-reduced-motion: reduce)");
 let paused=media.matches,now=0,last=0,phase=0,turn=0,W=0,H=0,SH=0,dpr=1,fx=0,fy=0,mx=0,my=0;
 let state="idle",gesture=0,attention=0,clock=0,frame=0,live=true;
 let shown=false,offset=0,from=0,start=-8000,ghost=null,pane=null,swap=false,progress=1,ink=1,returning=false;
 const mote=Array.from({length:490},()=>[rand(),rand(),rand(),rand()*tau]);
 const bolts=Array.from({length:420},()=>[rand(),rand(),rand(),rand(),rand()]);
 function line(g,x,y,x2,y2,col,w=1){
   g.beginPath();g.moveTo(x,y);g.lineTo(x2,y2);g.strokeStyle=col;g.lineWidth=w;g.stroke();
 }
 function dot(g,x,y,r,fill){g.beginPath();g.arc(x,y,r,0,tau);g.fillStyle=fill;g.fill()}
 function arc(g,r,a,b,col,w=1){
   g.beginPath();g.arc(0,0,r,a*PI/180,b*PI/180);g.strokeStyle=col;g.lineWidth=w;g.stroke();
 }
 function glow(g,x,y,w,h,col,power=1){
   g.save();g.translate(x,y);g.scale(w,h);
   const gr=g.createRadialGradient(0,0,0,0,0,1);
   for(const [k,a] of [[0,1],[.14,.71],[.33,.33],[.6,.1],[1,0]])gr.addColorStop(k,rgba(col,a*power));
   g.fillStyle=gr;g.fillRect(-1,-1,2,2);g.restore();
 }
 function flare(g,x,y,r,gold=false){
   const color=gold?warm:cold;
   glow(g,x,y,r,r,color,.54);glow(g,x,y,3*r,r*.035,color,.82);
   dot(g,x,y,max(.7,r*.073),gold?"#ffefc8":"#eaffff");
 }
 function stamp(r,paint,scale=2.3){
   const layer=document.createElement("canvas");layer.width=layer.height=Math.ceil(r*scale*2);
   const g=layer.getContext("2d");g.translate(layer.width/2,layer.height/2);g.scale(scale,scale);paint(g);return {layer,r};
 }
 function draw(img,a,s=1,opacity=1){
   c.save();c.globalAlpha*=opacity;c.rotate(a);
   const r=img.r*s;c.drawImage(img.layer,-r,-r,r*2,r*2);c.restore();
 }
 const shell=stamp(208,g=>{
   const shade=g.createRadialGradient(-20,-40,0,0,0,172);
   for(const [t,color] of [[0,"#0d4357"],[.38,"#031c31"],[.67,"#00111eee"],[.79,"#04344dcf"],[.825,"#118aa0ae"],[.84,"#16c8db73"],[.858,"#008fcf19"],[1,"#00a7fe00"]])shade.addColorStop(t,color);
   g.fillStyle=shade;g.fillRect(-175,-175,350,350);
   glow(g,-48,-97,85,52,"28,158,187",.35);glow(g,53,92,92,68,"13,78,184",.48);
   for(let n=0;n<7400;n++){
     const a=tau*rand(),z=rand()*2-1,r=sqrt(1-z*z)*(139+rand()*7);
     const size=rand()**3*1.8+.24;
     g.fillStyle=rgba(n%37?cold:warm,.1+rand()*.53);g.fillRect(cos(a)*r,sin(a)*r,size,size);
   }
   for(const i of [143,145,148])arc(g,i,0,360,rgba(cold,.18+(i===145?.36:0)),.56);
 });
 const orbit=stamp(220,g=>{
   for(let i=0;i<720;i++){
     const a=tau*i/720,major=i%15===0,x=cos(a),y=sin(a);
     if(i%90<6)continue;
     const r=i%5===0?187:184;
     line(g,x*r,y*r,x*(r-(major?8:i%5===0?5:1.5)),y*(r-(major?8:i%5===0?5:1.5)),rgba(cold,major?.8:.35),major?.83:.62);
   }
   for(let s=0;s<8;s++){
     g.rotate(PI/4);
     arc(g,198,4,41,"#92d5e751",.5);arc(g,198,7,14,"#93f4ffb2",1.05);
     arc(g,191,-17,17,"#80d9ef80",.55);
     for(let i=0;i<22;i++)arc(g,192,i*.61+4,i*.61+4.28,"#70dff6b0",2);
     if(s%2===0){
       g.fillStyle="#e4fcff";g.beginPath();g.moveTo(191,0);g.lineTo(199,-2.7);g.lineTo(199,2.7);g.fill();
       for(const y of [-6,6])line(g,196,y,205,y,"#6bdfff8a",.65);
     }else{
       arc(g,202,-4,19,"#efa761cc",1);
       for(let j=0;j<9;j++)arc(g,203,j*1.44-18,j*1.44-17.2,"#ffba70",2);
       flare(g,202*cos(.33),202*sin(.33),7,true);
     }
   }
   for(let k=0;k<24;k++){
     if(k%3){
       g.save();g.translate(208,0);g.rotate(PI/2);g.font="6.5px Consolas";g.fillStyle="#b9f6ff9e";g.textAlign="center";
       g.fillText(String((k*15+90)%360).padStart(3,"0"),0,1);g.restore();
     }
     g.rotate(tau/24);
   }
 });
 const encoder=stamp(182,g=>{
   arc(g,173,0,360,"#8ac6dc81",.65);
   for(let b=0;b<3;b++){
     g.rotate(tau/3);
     arc(g,166,0,81,"#1084b95a",7);arc(g,169,0,53,"#4fefffbd",1.3);
     arc(g,163,44,86,"#80f9ffdd",.9);arc(g,161,89,110,"#66ebff87",.7);
     arc(g,156,4,24,"#fff8e8",1);arc(g,156,31,74,"#5ee5ff75",.6);
     for(let k=0;k<37;k++)arc(g,166,86+k*.87,86.42+k*.87,rgba(cold,.26+.58*(1-k/37)),3.1);
     for(let k=0;k<4;k++)arc(g,173,57+k*4,60+k*4,rgba(cold,.62),1.5);
     for(let i=0;i<16;i++)arc(g,168,4*i,4*i+.6,rgba(cold,.55),1.9);
     for(let n=0;n<7;n++)arc(g,175,26+1.71*n,26.9+1.71*n,"#ffc789",2.4);
     flare(g,169,0,10);
   }
   for(let k=0;k<240;k++){const a=tau*k/240;dot(g,152*cos(a),152*sin(a),.55,"#84eefaaf")}
 });
 const corona=stamp(169,g=>{
   for(let n=0;n<1900;n++){
     const a=rand()*tau,r=14+rand()**1.65*99,l=rand()**3*(145-r)*.43;
     line(g,r*cos(a),r*sin(a),(r+l)*cos(a),(r+l)*sin(a),rgba(n%20?cold:warm,.03+.19*rand()),rand()*.71+.2);
   }
   glow(g,0,0,124,124,"13,141,230",.48);glow(g,0,0,64,64,"44,243,255",.7);
   for(let n=0;n<90;n++){
     const r=10+rand()**2*40,a=rand()*360;
     arc(g,r,a,a+rand()*65,rgba(cold,.14+.65*rand()),.54+rand()*.74);
   }
   for(const r of [10,13,15,23])arc(g,r,0,360,"#e4ffffae",.93);
   dot(g,0,0,8.1,"#fff");flare(g,0,0,31);
 });
 // Sample a continuously deforming three-dimensional surface, then project
 // each strand in space. No stretched image textures are used for the core.
 function weave(t,p){
   const rot=.54*sin(t*.24)-.22,cr=cos(rot),sr=sin(rot);
   for(let band=0;band<3;band++){
     const count=[46,32,18][band],q0=[.51,-.61,.35][band],phi=band*2.36;
     const tilt=.32+phi*.46+.28*sin(t*.59+band),ca=cos(tilt),sa=sin(tilt);
     for(let k=0;k<count;k++){
       const q=k/(count-1)-.5;
       c.beginPath();
       for(let j=0;j<=152;j++){
         const a=tau*j/152;
         const b=q0*sin(2*a+phi+t*.63+q*1.9)+.22*sin(3*a-t*.48+phi+q*2.2)+q*(band===2?.35:1.26);
         const R=(band===2?129:130-band*25)-12*sin(3*a+q*5+t*.72)+4*sin(6*a+t+q*7)+p*7*sin(4*a-t*2+q*3);
         const r=R*cos(b),x=r*cos(a),y=R*sin(b),z=r*sin(a),v=y*ca-z*sa,d=z*ca+y*sa,s=840/(840-d);
         const X=(x*cr-v*sr)*s,Y=(x*sr+v*cr)*s;
         if(!j)c.moveTo(X,Y);else c.lineTo(X,Y);
       }
       c.lineWidth=k%7===0?.98:.55;c.strokeStyle=rgba(["81,233,255","41,130,255","255,159,66"][band],(.085+.29*cos(PI*q))*(band===2?.54:1));c.stroke();
     }
   }
   for(let i=0;i<2;i++){
     const rad=135-34*i;
     c.fillStyle=i?"#84bfff":"#abfcff";
     for(let j=0;j<160;j++){
       const a=tau*j/160+t*.32,co=cos(a),si=sin(a),f=sin(3*a-t*.92+2*i)*.41;
       for(let m=-8;m<=8;m++){
         const b=f+m*.04+.12*sin(2*a+m*.17+t*.53);
         const r=rad*cos(b),x=r*co,z=r*si,y=rad*sin(b);
         const h=y*cr-z*sr,depth=z*cr+y*sr,S=720/(720-depth);
         c.globalAlpha=(.44+.3*(depth/rad))*(1-abs(m)/11);
         const size=(m===0?1.75:1.17)*S;
         c.fillRect(x*S,h*S,size,size);
       }
     }
   }
   c.globalAlpha=1;
 }
 function paths(t,front){
   for(let i=0;i<3;i++){
     const a=sin(t*.26+i)*.16+[-.32,.43,-.12][i],rx=[243,232,262][i];
     const ry=[56,48,29][i]+sin(.56*t+2*i)*16,lift=cos(.3*t+i)*6;
     c.save();c.rotate(a);c.scale(1,ry/rx);c.translate(0,lift);
     const angle=front?0:180;
     arc(c,rx,angle,angle+180,rgba(i===1?warm:cold,front?.37:.19),.85);
     if(i!==1)arc(c,rx+4,angle+28,angle+96,rgba(cold,.3),2.2);
     c.restore();
     for(let j=0;j<6;j++){
       const v=t*(.32+i*.08)+tau*j/6+1.3*i;
       if((sin(v)>0)!==front)continue;
       const x=rx*cos(v),y=ry*sin(v)+lift*ry/rx,u=x*cos(a)-y*sin(a),r=x*sin(a)+y*cos(a);
       if(j%3===1)flare(c,u,r,(front?8:5),i===1);
       else dot(c,u,r,front?1.15:.78,i===1?"#ffd59c":"#bdffff");
     }
   }
 }
 function platform(t,x,y,r,power){
   c.save();c.translate(x,y);c.globalCompositeOperation="lighter";
   glow(c,0,0,r*2.3,r*.29,"0,115,189",.6);glow(c,0,0,r*.99,r*.064,cold,.76);
   c.save();c.scale(r/140,r/990);
   for(let i=0;i<9;i++)arc(c,[79,106,116,121,138,144,190,220,257][i],0,360,rgba(cold,.45-.041*i),i%3===1?2.3:.95);
   c.rotate(t*.21);for(let k=0;k<6;k++){c.rotate(PI/3);arc(c,130,5,34,k%2?"#a2fcff":"#3dbfff",3);arc(c,158,16,47,"#4689ac",1.5)}
   c.restore();
   const gr=c.createLinearGradient(0,0,0,-r*.93);gr.addColorStop(0,window.orbNew?"#0995cf12":"#0995cf31");gr.addColorStop(1,"#128eda00");
   c.beginPath();c.moveTo(-r*.36,0);c.lineTo(-r*.94,-r);c.lineTo(r*.94,-r);c.lineTo(r*.36,0);c.fillStyle=gr;c.fill();
   for(let k=0;k<125;k++){
     const y=((k*.743+t*(.1+(k%7)*.04))%1);
     c.fillStyle=rgba(cold,.36*(1-y));c.fillRect(sin(k*1743.27)*r*(.2+y*.69),-r*.78*y,.9,1.35+(k%3===0?power*5:0));
   }
   c.restore();
 }
 function room(t,X,Y,R){
   const vx=W*.5+fx*16,vy=SH*.59,base=SH*.92;
   const bottom=SH+26;
   glow(c,X,Y,R*3.6,R*2.7,"7,68,111",.34);
   glow(c,X,Y,R*1.82,R*1.75,"8,128,168",.24);
   glow(c,vx,base,W*.73,SH*.15,"9,94,128",.15);
   c.save();
   const fade=c.createLinearGradient(0,vy,0,bottom);
   for(const [v,o] of [[0,0],[.12,.02],[.58,.14],[.87,.099],[1,0]])fade.addColorStop(v,rgba("76,185,215",o));
   for(let i=-23;i<=23;i++){
     const d=i*W/15;line(c,vx,vy,vx+d,bottom,fade,.65);
   }
   for(let i=0;i<25;i++){
     const zn=1+i*.18;const b=vy+(bottom-vy)/zn;
     line(c,0,b,W,b,fade,.64);
   }
   for(let i=0;i<78;i++){
     const z=1+((i*.2821+t*.039)%3.3),x=vx+((i*13.41)%32-16)*W*.056/z,y=vy+(bottom-vy)/z;
     if(x<0||x>W)continue;
     const size=1.85/z;c.fillStyle=rgba(i%7?cold:warm,(.49+.31*sin(t+i))/z);c.fillRect(x,y,size*1.6,size);
   }
   for(const [x,y,b,a] of mote){
     const u=x*W+cos(.11*t+a)*b*18+fx*16*b,v=y*SH+sin(.19*t+a)*b*18+fy*10*b;
     const color=b>.966?warm:cold;
     c.fillStyle=rgba(color,(.31+.23*cos(a+t*.7))*b);c.fillRect(u,v,.3+1.51*b*b,.3+1.51*b*b);
   }
   c.restore();
 }
 function transfer(t,x,y,r,small){
   if(progress>=1||paused)return;
   const out=returning||swap&&progress<.28;
   const n=returning?progress:swap&&out?progress/.3:swap?(progress-.24)/.76:progress;
   if(n<0||n>=1)return;
   const alpha=sin(PI*n);
   c.save();c.globalCompositeOperation="lighter";
   const tx=small?W*.5:W*.685,ty=small?SH*.66:SH*.49;
   const v=out?1-n:n;
   for(let i=0;i<bolts.length;i++){
     const [a,b,j,f,k]=bolts[i],s=sat(v*1.67-a*.67),e=ease(s);
     const u=(f*2-1),dx=(tx+(k-.5)*(small?.91:.45)*W-x),dy=(ty+u*SH*(small?.28:.34)-y);
     const ang=t*2+5*j+v*3,hop=sin(PI*e);
     const X=x+dx*e+r*(.84*sqrt(1-e)*cos(ang)+.14*hop*u);
     const Y=y+dy*e+r*(.86*sqrt(1-e)*sin(ang)+.34*hop*cos(k*8+t*2));
     const color=i%8===2?warm:cold;
     const len=(2.7+25*b)*alpha,amplitude=alpha*(.17+.74*j);
     line(c,X,Y,X+(small?u*.3:1)*len,Y+(small?.68:dy/W)*len,rgba(color,.3*amplitude),.42+.91*b);
     c.fillStyle=rgba(color,amplitude);c.fillRect(X,Y,1.7*b+.45,1.6*b+.45);
   }
   glow(c,x+(tx-x)*v,y+(ty-y)*v,r*1.25,r*.59,cold,.18*alpha);c.restore();
 }
 function paint(){
   if(!W||!SH)return;
   const small=W<=760;
   const t=phase,T=turn;
   const narrow=W<=1050;
   const X=W*(.5-(small?0:narrow?.268:.227)*offset),Y=SH*(.477-(small?.271:.031)*offset);
   const full=min(SH*.3,W*(small?.262:.228));
   const docked=small?min(SH*.107,W*.121):min(SH*.223,W*(narrow?.103:.113));
   const R=full+(docked-full)*offset;
   const burst=progress<1?sin(PI*progress):0;
   const rad=R*(1+.014*cos(t*1.53)+.059*gesture*(.65+.34*cos(9*t))-.065*burst);
   c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,W,H);
   room(t,X,Y,R);
   platform(t,X,Y+R*1.43,R,gesture);
   // 입체 구체(orb3.js)를 쓸 수 있으면 그것이 대신 그린다
   if(window.orbNew)window.orbAt(X+fx*5,Y+fy*5,rad,full,t,gesture,attention,burst);else{
   c.save();c.translate(X+fx*5,Y+fy*5);c.scale(rad/144,rad/144);
   c.globalCompositeOperation="lighter";
   glow(c,0,0,301,301,"23,133,202",.23+burst*.17);
   glow(c,0,0,374,4,"7,182,243",.31);
   paths(T,false);
   draw(orbit,.043*T,1+.034*attention,.95);
   draw(encoder,-.123*T,1-.04*attention);
   c.globalCompositeOperation="source-over";draw(shell,T*.05,1,.92);
   c.globalCompositeOperation="lighter";weave(T,gesture);
   draw(corona,-T*.15,1+.04*sin(t*2.4)+gesture*.32+burst*.53);
   paths(T,true);
   for(let i=0;i<3;i++){
     const a=-T*.53+tau*i/3;
     for(let j=0;j<9;j++)arc(c,158,a*180/PI+j*3,a*180/PI+j*3+2.8,rgba(i===1?warm:cold,(9-j)*(.055+.05*attention)),1.2+attention*.5);
     flare(c,158*cos(a),158*sin(a),i===1?13:10,i===1);
   }
   glow(c,0,0,318,1.6,"27,188,251",.57+.31*burst);
   glow(c,0,0,132,5.2,cold,.25+.26*gesture);glow(c,0,0,2,135,cold,.2);
   c.restore();
   }
   transfer(t,X,Y,R,small);
   if(!window.orbNew&&!small&&W>=900){
     const span=1-ease(offset*3);
     if(span>0){
       c.save();c.globalAlpha=span;
       for(const side of [-1,1]){
         const edge=W*.5+side*min(W*.31,R*2.14),start=W*.5+side*R*1.58;
         line(c,start,Y,edge,Y,"#5cdef85e",.75);
         dot(c,start,Y,1.4,"#b2f2ff");
         for(let i=-22;i<=22;i++){
           const len=i%11===0?12:i%4===0?6:3;
           line(c,edge,Y+i*4,edge+side*len,Y+i*4,rgba(cold,(1-abs(i)/27)*.46),.79);
         }
         flare(c,edge,Y,6,true);
       }
       c.restore();
     }
   }
   const top=Y+R*1.43;
   root.style.setProperty("--caption-top",(top+min(23,SH*.047))+"px");
   hit.style.left=X+"px";hit.style.top=Y+"px";hit.style.width=hit.style.height=R*2.24+"px";
   const w=wave.width/dpr,h=wave.height/dpr;
   wv.setTransform(dpr,0,0,dpr,0,0);wv.clearRect(0,0,w,h);
   for(let i=-43;i<=43;i++){
     const k=cos(i*PI/88)**2,x=w/2+i*w/88;
     const a=k*(.4+.43*sin(i*.59+3*t)+.22*cos(1.7*i-4*t));
     const y=.66+abs(a)*h*(.25+.24*gesture);
     wv.fillStyle=rgba(i%8===0&&attention>.25?warm:cold,.18+.75*k);wv.fillRect(x-.8,h/2-y,1.52,2*y);
   }
 }
 function removeGhost(){ghost?.remove();ghost=null}
 function stageAt(ms){
   const past=ms-start;
   progress=paused?1:sat(past/(returning?1190:1250));
   const one=ease((progress-.024)/.81);
   offset=from+((shown?1:0)-from)*one;
   const open=sat((progress-(swap?.28:.17))/(swap?.61:.71)),show=1-pow(1-open,3.4);
   if(pane){
     const s=shown?show:0;
     pane.style.opacity=String(ease(open*2.8)*(shown?1:0));
     pane.style.transform="perspective(1200px) translate3d("+(-48*(1-s))+"%,"+(8*(1-s))+"%,"+(-360*(1-s))+"px) rotateY("+(-58*(1-s))+"deg) rotateX("+(12*(1-s))+"deg) scale("+(.54+.46*s)+")";
     pane.style.clipPath="inset("+(40*(1-s))+"% "+(95*(1-s))+"% "+(40*(1-s))+"% 0)";
     pane.style.setProperty("--sweep",Math.round(110*s)+"%");
     pane.style.setProperty("--beam",String(sin(PI*open)*.88));
     const flow=ease((open-.14)/.86);
     pane.style.setProperty("--info",flow);pane.style.setProperty("--data",12*(1-flow)+"px");
     pane.style.setProperty("--split",1-ease((open-.24)/.76));
   }
   if(ghost){
     const out=ease(progress/(returning?.68:.31));
     ghost.style.opacity=String((1-out)**1.34);
     ghost.style.transform="perspective(1200px) translate3d("+(-70*out)+"%,"+(5*out)+"%,"+(-500*out)+"px) rotateY("+(-64*out)+"deg) scale("+(1-.77*out)+")";
     ghost.style.clipPath="inset("+(out*49)+"% "+(out*55)+"% "+(out*49)+"% 0)";
     if(out>=1)removeGhost();
   }
   ink=shown?ease((progress-.16)/.42):ease((progress-.45)/.5);
   root.style.setProperty("--ink",ink);
   root.style.setProperty("--shift",((1-ink)*9)+"px");
   root.style.setProperty("--tag",shown?ease((progress-.35)/.45):0);
   root.style.setProperty("--rest",1-offset);
 }
 let memory=null;
 function open(on){
   if(!on&&!shown)return;
   const next=zone.querySelector("#folio");removeGhost();
   swap=on&&shown;returning=!on;
   if(shown&&memory&&!paused&&offset>.18){
     ghost=memory;ghost.classList.add("afterimage");ghost.setAttribute("aria-hidden","true");ghost.inert=true;
     for(const el of [ghost,...ghost.querySelectorAll("[id]")]){
       if(el instanceof SVGElement)continue;
       el.dataset.ghost=el.id;el.removeAttribute("id");
     }
     for(const v of ghost.querySelectorAll("svg"))v.outerHTML=v.outerHTML.replaceAll("jvc","exitjvc");
     ghost.style.setProperty("--split",0);
     ghost.style.setProperty("--info",1);ghost.style.setProperty("--data","0px");ghost.style.setProperty("--beam",0);
     stage.append(ghost);
   }
   pane=next;memory=on?next.cloneNode(true):null;
   shown=on;from=offset;start=performance.now();
   root.dataset.scene=on?"result":"idle";
   stageAt(start);paint();again();
 }
 function resize(){
   W=canvas.clientWidth;H=canvas.clientHeight;SH=stage.clientHeight;
   dpr=min(2,max(1.23,devicePixelRatio||1));
   canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);
   wave.width=Math.round(wave.clientWidth*dpr);wave.height=Math.round(wave.clientHeight*dpr);paint();
 }
 function tick(ms){
   frame=0;if(!live||paused)return;
   if(ms-last>=(window.orbNew&&!window.orbLite?1000/60-2:1000/40-1)){
     const dt=min(.059,max(0,(ms-last)/1000));last=ms;
     if(progress<1)stageAt(ms);
     gesture+=((state==="speaking"?1:state==="listening"?.6:0)-gesture)*min(1,dt*7);
     attention+=((state==="thinking"?1:0)-attention)*min(1,dt*7);
     phase+=dt;turn+=dt*(.72+gesture*.82+attention*1.2+(progress<1?1.45*sin(progress*PI):0));
     fx+=(mx-fx)*dt*3;fy+=(my-fy)*dt*3;
     paint();
   }
   again();
 }
 function again(){if(!frame&&!paused&&live)frame=requestAnimationFrame(tick)}
 function sync(){
   root.toggleAttribute("data-still",paused);toggle.title=paused?"움직임 재생":"움직임 멈추기";
   toggle.setAttribute("aria-label",toggle.title);toggle.classList.toggle("jv-still",paused);
   stageAt(start+2000);resize();again();
 }
 toggle.onclick=()=>{paused=!paused;sync()};
 media.addEventListener("change",()=>{paused=media.matches;sync()});
 zone.addEventListener("pointermove",e=>{if(e.pointerType==="mouse"){mx=e.clientX/innerWidth-.5;my=e.clientY/innerHeight-.5}});
 zone.addEventListener("pointerleave",()=>{mx=my=0});
 new ResizeObserver(resize).observe(stage);
 document.addEventListener("visibilitychange",()=>{live=!document.hidden;if(live){stageAt(performance.now());again()}});
 window.jarvisState=mode=>{state=mode;root.dataset.voice=mode};
 window.cinemaScene=open;window.cinemaRedraw=sync;sync();
})();

