
"use strict";
const fs=require("fs"),path=require("path");
function makeCtx(){const noop=()=>{};return{canvas:null,fillStyle:"",strokeStyle:"",lineWidth:1,font:"",textAlign:"",textBaseline:"",lineCap:"r",shadowColor:"",shadowBlur:0,globalAlpha:1,setTransform:noop,save:noop,restore:noop,scale:noop,rotate:noop,translate:noop,beginPath:noop,closePath:noop,moveTo:noop,lineTo:noop,quadraticCurveTo:noop,bezierCurveTo:noop,arc:noop,ellipse:noop,arcTo:noop,rect:noop,fill:noop,stroke:noop,clip:noop,fillRect:noop,strokeRect:noop,fillText:noop,strokeText:noop,measureText:(s)=>({width:(s?s.length:0)*8}),createLinearGradient:()=>({addColorStop:noop}),createRadialGradient:()=>({addColorStop:noop}),clearRect:noop,drawImage:noop,getImageData:()=>({data:new Uint8ClampedArray(4)}),putImageData:noop};}
let canvasEl;
function makeCanvas(){if(canvasEl)return canvasEl;const el={tagName:"CANVAS",width:390,height:844,style:{},_listeners:{},addEventListener(){},removeEventListener(){},getContext(){if(!this._ctx)this._ctx=makeCtx();return this._ctx;},getBoundingClientRect(){return{left:0,top:0,width:this.width,height:this.height,x:0,y:0};}};canvasEl=el;return el;}
const documentStub={createElement:(t)=>(t==="canvas"?makeCanvas():{style:{},setAttribute(){}}),getElementById:(id)=>{if(id==="game"){if(!canvasEl)makeCanvas();return canvasEl;}return null;},body:{style:{},appendChild(){},removeChild(){}},head:{appendChild(){}},addEventListener(){},removeEventListener(){},hidden:false,visibilityState:"visible"};
let perfNow=0;
const performanceStub={now:()=>perfNow};
let rafCb=null;
const rafStub=(cb)=>{rafCb=cb;return 1;};
const cancelRafStub=()=>{rafCb=null;};
const timers=new Set();
function armTimer(fn,delay,isInterval){const t={fn,at:perfNow+(delay||0),interval:isInterval?(delay||0):0};timers.add(t);return 1;}
function flushTimers(){for(const t of [...timers]){if(t.at<=perfNow){timers.delete(t);try{t.fn();}catch(e){}if(t.interval){t.at=perfNow+t.interval;timers.add(t);}}}}
const winStub={document:documentStub,innerWidth:390,innerHeight:844,devicePixelRatio:2,addEventListener(){},removeEventListener(){},requestAnimationFrame:rafStub,cancelAnimationFrame:cancelRafStub,performance:performanceStub,location:{search:"?autoplay=1"},navigator:{userAgent:"node"},AudioContext:undefined,webkitAudioContext:undefined};
function loadScript(rel){const code=fs.readFileSync(path.join(__dirname,rel),"utf8");const fn=new Function("window","document","performance","requestAnimationFrame","cancelAnimationFrame","setTimeout","setInterval","clearTimeout","clearInterval","location","navigator","console",code);fn(winStub,documentStub,performanceStub,rafStub,cancelRafStub,(f,d)=>armTimer(f,d,false),(f,d)=>armTimer(f,d,true),()=>{},()=>{},winStub.location,winStub.navigator,console);}
const TICK=1000/60;
function tick(n){for(let i=0;i<n;i++){perfNow+=TICK;flushTimers();const cb=rafCb;rafCb=null;if(cb)cb(perfNow);}}
loadScript("js/data.js");loadScript("js/audio.js");loadScript("js/game.js");
const dbg=winStub.ANTIFA_DEBUG, world=dbg.state;
tick(60); // autostart
tick(300); // 5s
// grant flyer only (avoid overkilling enemies so some stay weak)
dbg.grantWeapon("flyer",3);
dbg.grantWeapon("bat",2); // mild damage
const R2=420*420;
let conv=0;
for(let s=1;s<=30;s++){
  for(let i=0;i<60;i++)tick(1);
  const p=world.player;
  let inRange=0,weak=0;
  for(const e of world.enemies){
    if(e.dead)continue;
    const dx=e.x-p.x,dy=e.y-p.y;
    if(dx*dx+dy*dy>R2)continue;
    inRange++;
    if(e.hp<=e.maxHp*0.4||e.maxHp<=8)weak++;
  }
  conv=world.npcConversions||0;
  if(s%5===0)console.log("t="+s+"s enemies="+world.enemies.length+" inRange(420)="+inRange+" weak="+weak+" conversions="+conv+" flyersOwned="+world.weapons.filter(w=>w.def.type==="proc").length);
}
console.log("final conversions:",conv,"allies:",world.allies.length);
