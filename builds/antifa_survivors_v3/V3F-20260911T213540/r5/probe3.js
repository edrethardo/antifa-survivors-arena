
"use strict";
const fs = require("fs"), path = require("path");
function makeCtx(){const noop=()=>{};return{canvas:null,fillStyle:"",strokeStyle:"",lineWidth:1,font:"",textAlign:"",textBaseline:"",lineCap:"r",shadowColor:"",shadowBlur:0,globalAlpha:1,setTransform:noop,save:noop,restore:noop,scale:noop,rotate:noop,translate:noop,beginPath:noop,closePath:noop,moveTo:noop,lineTo:noop,quadraticCurveTo:noop,bezierCurveTo:noop,arc:noop,ellipse:noop,arcTo:noop,rect:noop,fill:noop,stroke:noop,clip:noop,fillRect:noop,strokeRect:noop,fillText:noop,strokeText:noop,measureText:(s)=>({width:(s?s.length:0)*8}),createLinearGradient:()=>({addColorStop:noop}),createRadialGradient:()=>({addColorStop:noop}),clearRect:noop,drawImage:noop,getImageData:()=>({data:new Uint8ClampedArray(4)}),putImageData:noop};}
let canvasEl;
function makeCanvas(){if(canvasEl)return canvasEl;const el={tagName:"CANVAS",width:390,height:844,style:{},_listeners:{},addEventListener(t,fn){(this._listeners[t]=this._listeners[t]||[]).push(fn);},removeEventListener(){},getContext(){if(!this._ctx)this._ctx=makeCtx();return this._ctx;},getBoundingClientRect(){return{left:0,top:0,width:this.width,height:this.height,x:0,y:0};}};canvasEl=el;return el;}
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
// advance by 16.67ms per tick (true 60Hz)
function tick(ms){perfNow+=ms;flushTimers();const cb=rafCb;rafCb=null;if(cb)cb(perfNow);else{}}
loadScript("js/data.js");loadScript("js/audio.js");loadScript("js/game.js");
const dbg=winStub.ANTIFA_DEBUG, world=dbg.state;
// autostart: advance ~1s in 60Hz ticks
for(let i=0;i<60;i++)tick(1000/60);
console.log("t=1s mode:",world.mode,"level:",world.level,"kills:",world.kills,"panel:",!!world.choicePanel,"elapsed:",world.elapsed.toFixed(2));
// run 3s more, logging when the panel opens/closes
let seenPanel=false;
for(let i=0;i<180;i++){ // 3s at 60Hz
  tick(1000/60);
  if(world.choicePanel)seenPanel=true;
  if(i%60===59)console.log("t="+ (1+i/60).toFixed(1)+"s level:",world.level,"kills:",world.kills,"panel:",!!world.choicePanel,"weapons:",world.weapons.length,"elapsed:",world.elapsed.toFixed(2));
}
console.log("panel was seen:",seenPanel,"| final level:",world.level,"kills:",world.kills,"weapons:",world.weapons.map(w=>w.def.name).join(","),"elapsed:",world.elapsed.toFixed(2));
