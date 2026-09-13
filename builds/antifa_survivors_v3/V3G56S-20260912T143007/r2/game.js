"use strict";

(() => {
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d", { alpha: false });
  const DATA = window.GAME_DATA, AUDIO = window.PUNK_AUDIO;
  const STEP = 1 / 60, MAX_STEPS = 65, DPR_CAP = 2;
  const params = new URLSearchParams(location.search);
  const AUTOPLAY = params.get("autoplay") === "1";
  const TURBO = Math.max(1, Math.min(20, Number(params.get("turbo")) || 1));
  let liveAutoplay = AUTOPLAY;
  let W = 0, H = 0, dpr = 1, mode = "title", alive = true, ended = false;
  let elapsed = 0, kills = 0, wave = 0, nextWave = 0, enemySerial = 0;
  let last = performance.now() / 1000, accumulator = 0, fps = 60, frames = 0, fpsClock = 0;
  let levelUp = null, autoplayChoiceTimer = null;

  const keys = new Set();
  const joy = { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0 };
  const enemies = [], effects = [], projectiles = [], pools = [], pickups = [];
  const player = {
    x: 0, y: 0, r: 15, hp: 100, maxHp: 100, speed: 185,
    facing: 0, hurt: 0, flash: 0, level: 1, xp: 0, xpNext: DATA.progression.baseXp
  };
  const inventory = { weapons: ["baseball_bat"], weaponLevels: { baseball_bat: 1 }, passives: [], evolutions: [] };
  const weaponState = {};

  function resize() {
    const r = canvas.getBoundingClientRect();
    W = Math.max(240, r.width || innerWidth); H = Math.max(320, r.height || innerHeight);
    dpr = Math.min(DPR_CAP, devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!player.x) { player.x = W / 2; player.y = H / 2; }
    player.x = Math.min(W - 24, Math.max(24, player.x)); player.y = Math.min(H - 24, Math.max(24, player.y));
  }
  addEventListener("resize", resize, { passive: true }); resize();

  function weaponDef(id) { return DATA.weapons.find(w => w.id === id); }
  function weaponStats(id) { const w = weaponDef(id); return w.levels[Math.min(w.maxLevel, inventory.weaponLevels[id] || 1) - 1]; }
  function enemyDef(id) { return DATA.enemies.find(e => e.id === id); }
  function initWeapon(id) { weaponState[id] = { cooldown: .12, swing: 0, swingId: 0 }; }
  function xpNeed(level) { return DATA.progression.baseXp + (level - 1) * DATA.progression.perLevel; }

  function resetRun() {
    mode = "running"; alive = true; ended = false; elapsed = 0; kills = 0; wave = 0; nextWave = 0;
    enemies.length = effects.length = projectiles.length = pools.length = pickups.length = 0;
    player.x = W / 2; player.y = H / 2; player.hp = player.maxHp; player.level = 1; player.xp = 0; player.xpNext = xpNeed(1);
    player.facing = -Math.PI / 2; player.hurt = 0; player.flash = 0;
    inventory.weapons.length = 0; inventory.weapons.push("baseball_bat");
    for (const k of Object.keys(inventory.weaponLevels)) delete inventory.weaponLevels[k];
    inventory.weaponLevels.baseball_bat = 1;
    for (const k of Object.keys(weaponState)) delete weaponState[k]; initWeapon("baseball_bat");
    levelUp = null; clearTimeout(autoplayChoiceTimer); spawnWave(); publishState();
  }
  function startRun() { if (mode === "title") resetRun(); }

  function edgePosition() {
    const side = Math.floor(Math.random() * 4), margin = 28;
    if (side === 0) return { x: Math.random() * W, y: -margin };
    if (side === 1) return { x: W + margin, y: Math.random() * H };
    if (side === 2) return { x: Math.random() * W, y: H + margin };
    return { x: -margin, y: Math.random() * H };
  }

  function spawnEnemy(id = "skinhead_goon", x, y, group = 0, slot = 0) {
    if (enemies.length >= 240) return null;
    const d = enemyDef(id), pos = x == null ? edgePosition() : { x, y };
    const scale = 1 + Math.min(1.45, elapsed / 210);
    const e = {
      id: ++enemySerial, type: id, x: pos.x, y: pos.y, vx: 0, vy: 0, r: d.radius,
      hp: d.hp * scale, maxHp: d.hp * scale, speed: d.speed * (1 + Math.min(.30, elapsed / 480)),
      damage: d.damage * (1 + Math.min(.65, elapsed / 300)), attack: Math.random() * .4,
      hitSwing: -1, flash: 0, phase: Math.random() * 6.28, group, slot
    };
    enemies.push(e); return e;
  }

  function weightedEnemy() {
    const eligible = DATA.enemies.filter(e => wave >= e.unlockWave);
    let total = eligible.reduce((s, e) => s + e.weight, 0), r = Math.random() * total;
    for (const e of eligible) { r -= e.weight; if (r <= 0) return e; }
    return eligible[0];
  }

  function spawnWave() {
    wave++;
    const count = Math.min(34, 3 + wave + Math.floor(elapsed / 32));
    const group = wave;
    for (let i = 0; i < count; i++) {
      const d = weightedEnemy();
      if (d.behavior === "swarm") {
        const p = edgePosition();
        for (let s = 0; s < d.swarm; s++) spawnEnemy(d.id, p.x + (s - 1) * 15, p.y + (s % 2) * 13, group, s);
      } else if (d.behavior === "formation") {
        const p = edgePosition();
        spawnEnemy(d.id, p.x, p.y, group, i % 5);
      } else spawnEnemy(d.id);
    }
    nextWave = 8.5 - Math.min(3.3, elapsed / 75);
    effects.push({ kind: "wave", text: `WAVE ${wave}`, t: 1.35, max: 1.35 });
  }

  function inputVector() {
    if (liveAutoplay && mode === "running") return autoplayVector();
    if (joy.active) {
      const dx = joy.x - joy.ox, dy = joy.y - joy.oy, mag = Math.hypot(dx, dy);
      return mag < 7 ? { x: 0, y: 0 } : { x: dx / mag, y: dy / mag };
    }
    let x = 0, y = 0;
    if (keys.has("arrowleft") || keys.has("a")) x--;
    if (keys.has("arrowright") || keys.has("d")) x++;
    if (keys.has("arrowup") || keys.has("w")) y--;
    if (keys.has("arrowdown") || keys.has("s")) y++;
    const mag = Math.hypot(x, y) || 1; return { x: x / mag, y: y / mag };
  }

  function autoplayVector() {
    let rx = 0, ry = 0, nearest = null, nearestD = Infinity;
    for (const e of enemies) {
      const dx = player.x - e.x, dy = player.y - e.y, d2 = dx * dx + dy * dy, d = Math.sqrt(d2) || 1;
      if (d2 < nearestD) { nearestD = d2; nearest = e; }
      if (d < 105) { const f = (106 - d) / 106; rx += dx / d * f * 2.4; ry += dy / d * f * 2.4; }
    }
    let gem = null, gemD = Infinity;
    for (const p of pickups) { const d = (p.x-player.x)**2 + (p.y-player.y)**2; if (d < gemD) { gemD=d; gem=p; } }
    if (gem && gemD < 180 * 180) { const d = Math.sqrt(gemD)||1; rx += (gem.x-player.x)/d*.45; ry += (gem.y-player.y)/d*.45; }
    if (nearest) {
      const dx = nearest.x-player.x, dy = nearest.y-player.y, d = Math.hypot(dx,dy)||1;
      const hasRange = inventory.weapons.some(id => weaponDef(id).family !== "meleeArc");
      const engage = hasRange ? 105 : weaponStats("baseball_bat").area * .70;
      if (d > engage) { rx += dx/d*.55; ry += dy/d*.55; }
      rx += -dy/d*.48; ry += dx/d*.48;
    }
    const edge=74;
    if(player.x<edge)rx+=(edge-player.x)/edge*3;if(player.x>W-edge)rx-=(player.x-(W-edge))/edge*3;
    if(player.y<edge)ry+=(edge-player.y)/edge*3;if(player.y>H-edge)ry-=(player.y-(H-edge))/edge*3;
    rx+=(W/2-player.x)/W*.12;ry+=(H/2-player.y)/H*.12;
    const m=Math.hypot(rx,ry);return m>.04?{x:rx/m,y:ry/m}:{x:0,y:0};
  }

  function nearestEnemy(x=player.x,y=player.y) {
    let best=null, bd=Infinity;
    for(const e of enemies){const d=(e.x-x)**2+(e.y-y)**2;if(d<bd){bd=d;best=e;}}
    return best;
  }

  const WEAPON_FAMILIES = {
    meleeArc(id, def, s, ws) {
      ws.swing=.16;ws.swingId++;effects.push({kind:"slash",t:.16,max:.16,angle:player.facing,range:s.area});
      for(const e of enemies){const dx=e.x-player.x,dy=e.y-player.y,dist=Math.hypot(dx,dy);if(dist>s.area+e.r||e.hitSwing===ws.swingId)continue;
        const da=Math.atan2(Math.sin(Math.atan2(dy,dx)-player.facing),Math.cos(Math.atan2(dy,dx)-player.facing));
        if(Math.abs(da)<=s.arc/2){e.hitSwing=ws.swingId;damageEnemy(e,s.damage);const inv=1/(dist||1);e.vx+=dx*inv*s.knockback*4.2;e.vy+=dy*inv*s.knockback*4.2;}}
    },
    targetProjectile(id, def, s) {
      const target=nearestEnemy();if(!target)return;
      for(let i=0;i<s.amount;i++){const base=Math.atan2(target.y-player.y,target.x-player.x),a=base+(i-(s.amount-1)/2)*.13;
        projectiles.push({kind:"brick",weapon:id,x:player.x,y:player.y,vx:Math.cos(a)*s.speed,vy:Math.sin(a)*s.speed,r:s.size,damage:s.damage,t:s.lifetime,hit:new Set(),pierce:0});}
    },
    lobPool(id, def, s) {
      for(let i=0;i<s.amount;i++){const target=nearestEnemy();let a=target?Math.atan2(target.y-player.y,target.x-player.x):Math.random()*Math.PI*2;
        a+=(i-(s.amount-1)/2)*.35;const dist=Math.min(s.range,target?Math.hypot(target.x-player.x,target.y-player.y):s.range*.75);
        projectiles.push({kind:"molotov",weapon:id,sx:player.x,sy:player.y,x:player.x,y:player.y,tx:player.x+Math.cos(a)*dist,ty:player.y+Math.sin(a)*dist,t:s.flight,total:s.flight,damage:s.damage,area:s.area,duration:s.duration,tick:s.tick});}
    },
    boomerang(id, def, s) {
      const target=nearestEnemy(),base=target?Math.atan2(target.y-player.y,target.x-player.x):player.facing;
      for(let i=0;i<s.amount;i++){const a=base+(i-(s.amount-1)/2)*.28;projectiles.push({kind:"chain",weapon:id,x:player.x,y:player.y,vx:Math.cos(a)*s.speed,vy:Math.sin(a)*s.speed,r:s.size,damage:s.damage,speed:s.speed,range:s.range,traveled:0,leg:"out",hit:new Set()});}
    }
  };

  function damageEnemy(e, amount) { e.hp-=amount;e.flash=.10;effects.push({kind:"hit",x:e.x,y:e.y,t:.18,max:.18}); }

  function updateWeapons(dt) {
    const threat=nearestEnemy();if(threat)player.facing=Math.atan2(threat.y-player.y,threat.x-player.x);
    for(const id of inventory.weapons){const def=weaponDef(id),s=weaponStats(id),ws=weaponState[id];ws.cooldown-=dt;ws.swing=Math.max(0,ws.swing-dt);
      if(ws.cooldown<=0){WEAPON_FAMILIES[def.family](id,def,s,ws);ws.cooldown+=s.cooldown;}}
  }

  function updateProjectiles(dt) {
    for(let i=projectiles.length-1;i>=0;i--){const p=projectiles[i];
      if(p.kind==="molotov"){
        p.t-=dt;const q=1-Math.max(0,p.t)/p.total;p.x=p.sx+(p.tx-p.sx)*q;p.y=p.sy+(p.ty-p.sy)*q;p.z=Math.sin(q*Math.PI)*48;
        if(p.t<=0){pools.push({x:p.tx,y:p.ty,r:p.area,damage:p.damage,t:p.duration,max:p.duration,tick:p.tick,next:0});effects.push({kind:"burst",x:p.tx,y:p.ty,t:.3,max:.3});projectiles.splice(i,1);}continue;
      }
      if(p.kind==="chain"&&p.leg==="back"){
        const dx=player.x-p.x,dy=player.y-p.y,d=Math.hypot(dx,dy)||1;p.vx=dx/d*p.speed;p.vy=dy/d*p.speed;if(d<player.r+p.r+4){projectiles.splice(i,1);continue;}
      }
      p.x+=p.vx*dt;p.y+=p.vy*dt;
      if(p.kind==="brick")p.t-=dt;else{p.traveled+=p.speed*dt;if(p.leg==="out"&&p.traveled>=p.range){p.leg="back";p.hit=new Set();}}
      let remove=p.kind==="brick"&&p.t<=0;
      for(const e of enemies){if(p.hit.has(e.id)||Math.hypot(e.x-p.x,e.y-p.y)>e.r+p.r)continue;p.hit.add(e.id);damageEnemy(e,p.damage);
        if(p.kind==="brick"){remove=true;break;}}
      if(remove||p.x<-120||p.x>W+120||p.y<-120||p.y>H+120)projectiles.splice(i,1);
    }
  }

  function updatePools(dt) {
    for(let i=pools.length-1;i>=0;i--){const p=pools[i];p.t-=dt;p.next-=dt;if(p.next<=0){p.next+=p.tick;for(const e of enemies)if(Math.hypot(e.x-p.x,e.y-p.y)<e.r+p.r)damageEnemy(e,p.damage);}if(p.t<=0)pools.splice(i,1);}
  }

  function dropXp(e) { const d=enemyDef(e.type);pickups.push({kind:"xp",x:e.x,y:e.y,vx:0,vy:0,value:d.xp,r:d.xp>1?7:5}); }
  function addXp(value) { player.xp+=value;if(!levelUp&&player.xp>=player.xpNext)beginLevelUp(); }

  function upgradeChoices() {
    const eligible=DATA.upgrades.filter(u=>inventory.weapons.includes(u.target)?inventory.weaponLevels[u.target]<weaponDef(u.target).maxLevel:inventory.weapons.length<DATA.progression.maxWeapons)
      .sort(()=>Math.random()-.5);
    const choices=eligible.slice(0,3);
    // At the end of a build there may be fewer than three unique legal
    // weapon upgrades; repeat only legal choices so the three-card UI stays
    // consistent without pretending that a maxed weapon gained a level.
    for(let i=0;choices.length<3&&eligible.length;i++)choices.push(eligible[i%eligible.length]);
    return choices;
  }
  function beginLevelUp() {
    player.xp-=player.xpNext;player.level++;player.xpNext=xpNeed(player.level);
    const choices=upgradeChoices();
    if(!choices.length){player.hp=Math.min(player.maxHp,player.hp+25);if(player.xp>=player.xpNext)beginLevelUp();return;}
    levelUp={choices};AUDIO.react("level");
    if(liveAutoplay){clearTimeout(autoplayChoiceTimer);autoplayChoiceTimer=setTimeout(()=>{if(levelUp){let best=0;const score=u=>u.autoplayWeight+(inventory.weapons.includes(u.target)?0:20);for(let i=1;i<levelUp.choices.length;i++)if(score(levelUp.choices[i])>score(levelUp.choices[best]))best=i;chooseUpgrade(best);}},180);}
  }
  function chooseUpgrade(index) {
    if(!levelUp||!levelUp.choices[index])return;const u=levelUp.choices[index];
    if(inventory.weapons.includes(u.target))inventory.weaponLevels[u.target]=Math.min(weaponDef(u.target).maxLevel,inventory.weaponLevels[u.target]+1);
    else{inventory.weapons.push(u.target);inventory.weaponLevels[u.target]=1;initWeapon(u.target);}
    effects.push({kind:"wave",text:`${u.name.toUpperCase()}  LV ${inventory.weaponLevels[u.target]}`,t:1.2,max:1.2});levelUp=null;
    if(player.xp>=player.xpNext)beginLevelUp();publishState();
  }

  function updatePickups(dt) {
    for(let i=pickups.length-1;i>=0;i--){const p=pickups[i],dx=player.x-p.x,dy=player.y-p.y,d=Math.hypot(dx,dy)||1;
      if(d<145){const speed=120+(145-d)*4;p.vx=dx/d*speed;p.vy=dy/d*speed;p.x+=p.vx*dt;p.y+=p.vy*dt;}
      if(d<player.r+p.r+4){pickups.splice(i,1);addXp(p.value);}}
  }

  function updateEnemies(dt) {
    for(let i=enemies.length-1;i>=0;i--){const e=enemies[i],d=enemyDef(e.type);e.flash=Math.max(0,e.flash-dt);e.attack-=dt;
      if(e.hp<=0){dropXp(e);enemies.splice(i,1);kills++;effects.push({kind:"poof",x:e.x,y:e.y,t:.28,max:.28});continue;}
      let dx=player.x-e.x,dy=player.y-e.y,dist=Math.hypot(dx,dy)||1;
      if(d.behavior==="formation"){const lane=(e.slot-2)*30,tx=player.x+Math.cos(elapsed*.18)*lane,ty=player.y+Math.sin(elapsed*.18)*lane;dx=tx-e.x;dy=ty-e.y;dist=Math.hypot(dx,dy)||1;}
      e.vx+=dx/dist*e.speed*5.2*dt;e.vy+=dy/dist*e.speed*5.2*dt;const drag=Math.pow(.002,dt);e.vx*=drag;e.vy*=drag;
      const v=Math.hypot(e.vx,e.vy);if(v>e.speed){e.vx*=e.speed/v;e.vy*=e.speed/v;}e.x+=e.vx*dt;e.y+=e.vy*dt;
      const pd=Math.hypot(player.x-e.x,player.y-e.y)||1;if(pd<player.r+e.r+2&&e.attack<=0&&player.hurt<=0){player.hp-=e.damage;player.hurt=.46;player.flash=.14;e.attack=d.contactCooldown;player.x+=(player.x-e.x)/pd*2;player.y+=(player.y-e.y)/pd*2;}
    }
  }
  function updateEffects(dt){for(let i=effects.length-1;i>=0;i--){effects[i].t-=dt;if(effects[i].t<=0)effects.splice(i,1);}}

  function update(dt) {
    if(mode!=="running"||levelUp)return;
    elapsed+=dt;player.hurt=Math.max(0,player.hurt-dt);player.flash=Math.max(0,player.flash-dt);
    const v=inputVector();player.x=Math.max(20,Math.min(W-20,player.x+v.x*player.speed*dt));player.y=Math.max(28,Math.min(H-20,player.y+v.y*player.speed*dt));
    if(!enemies.length&&Math.hypot(v.x,v.y)>.1)player.facing=Math.atan2(v.y,v.x);
    nextWave-=dt;if(nextWave<=0)spawnWave();updateWeapons(dt);updateProjectiles(dt);updatePools(dt);updateEnemies(dt);updatePickups(dt);updateEffects(dt);
    if(player.hp<=0){player.hp=0;alive=false;ended="death";mode="ended";joy.active=false;AUDIO.react("death");}
  }

  function roundedRect(x,y,w,h,r){ctx.beginPath();ctx.roundRect(x,y,w,h,r);}
  function drawBackground(){ctx.fillStyle="#11100f";ctx.fillRect(0,0,W,H);const g=54,ox=(elapsed*7)%g,oy=(elapsed*4)%g;ctx.strokeStyle="rgba(244,233,216,.055)";ctx.lineWidth=1;
    for(let x=-g+ox;x<W+g;x+=g){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();}for(let y=-g+oy;y<H+g;y+=g){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}}
  function drawPlayer(){const x=player.x,y=player.y;ctx.save();ctx.translate(x,y);ctx.fillStyle="rgba(0,0,0,.4)";ctx.beginPath();ctx.ellipse(1,14,17,7,0,0,Math.PI*2);ctx.fill();ctx.fillStyle=player.flash?"#e9ddd0":"#1b1b1d";ctx.beginPath();ctx.moveTo(-14,13);ctx.lineTo(-10,-6);ctx.quadraticCurveTo(0,-20,10,-6);ctx.lineTo(15,14);ctx.closePath();ctx.fill();ctx.fillStyle="#080809";ctx.beginPath();ctx.arc(0,-7,12,Math.PI,0);ctx.lineTo(11,5);ctx.lineTo(-11,5);ctx.closePath();ctx.fill();ctx.fillStyle="#c9272e";ctx.beginPath();ctx.moveTo(-11,0);ctx.lineTo(11,-1);ctx.lineTo(9,8);ctx.lineTo(-9,7);ctx.closePath();ctx.fill();ctx.strokeStyle="#ded4c7";ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-6,-3);ctx.lineTo(-2,-2);ctx.moveTo(3,-2);ctx.lineTo(7,-3);ctx.stroke();ctx.rotate(player.facing);ctx.fillStyle="#9b7446";ctx.fillRect(8,-3,27,6);ctx.fillStyle="#c7a16b";ctx.fillRect(29,-4,13,8);ctx.restore();}

  function drawEnemy(e){const d=enemyDef(e.type);ctx.save();ctx.translate(e.x,e.y);ctx.fillStyle="rgba(0,0,0,.35)";ctx.beginPath();ctx.ellipse(0,e.r*.85,e.r,5,0,0,Math.PI*2);ctx.fill();
    if(e.type==="troll"){ctx.fillStyle=e.flash?"#fff2d7":d.factionColor;ctx.beginPath();ctx.arc(0,1,8,0,Math.PI*2);ctx.fill();ctx.fillStyle="#172338";ctx.fillRect(-7,-1,14,5);ctx.fillStyle="#eee";ctx.fillRect(-4,-3,2,2);ctx.fillRect(3,-3,2,2);}
    else{ctx.fillStyle=e.flash?"#fff2d7":d.factionColor;roundedRect(-12,-6,24,25,5);ctx.fill();ctx.fillStyle="#111";ctx.fillRect(-13,0,26,6);ctx.fillStyle="#e1bea1";ctx.beginPath();ctx.arc(0,-10,9,0,Math.PI*2);ctx.fill();ctx.fillStyle="#171717";ctx.beginPath();ctx.arc(0,-14,9,Math.PI,0);ctx.fill();if(e.type==="torchbearer"){ctx.strokeStyle="#693b19";ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(11,9);ctx.lineTo(20,-20);ctx.stroke();ctx.fillStyle="#f04b24";ctx.beginPath();ctx.moveTo(20,-19);ctx.quadraticCurveTo(12,-31,21,-38);ctx.quadraticCurveTo(31,-28,23,-17);ctx.fill();}else{ctx.fillStyle="#111";ctx.fillRect(-11,16,8,6);ctx.fillRect(4,16,8,6);}}
    if(e.hp<e.maxHp){ctx.fillStyle="#25090b";ctx.fillRect(-13,-27,26,3);ctx.fillStyle="#d21f2a";ctx.fillRect(-13,-27,26*Math.max(0,e.hp)/e.maxHp,3);}ctx.restore();}

  function drawWorldObjects(){
    for(const p of pools){const a=p.t/p.max;ctx.fillStyle=`rgba(230,55,21,${.20+.18*a})`;ctx.beginPath();ctx.arc(p.x,p.y,p.r*(1+.04*Math.sin(elapsed*9)),0,Math.PI*2);ctx.fill();ctx.strokeStyle=`rgba(255,157,35,${.55*a})`;ctx.lineWidth=3;ctx.stroke();for(let i=0;i<5;i++){ctx.fillStyle=i%2?"#f5a21a":"#d5281e";ctx.beginPath();ctx.arc(p.x+Math.cos(i*2+elapsed*3)*p.r*.5,p.y+Math.sin(i*3)*p.r*.35,5+Math.sin(elapsed*8+i)*2,0,Math.PI*2);ctx.fill();}}
    for(const p of pickups){ctx.save();ctx.translate(p.x,p.y);ctx.rotate(elapsed*3);ctx.fillStyle=p.value>1?"#ffcf32":"#e12a38";ctx.beginPath();ctx.moveTo(0,-p.r);ctx.lineTo(p.r,0);ctx.lineTo(0,p.r);ctx.lineTo(-p.r,0);ctx.closePath();ctx.fill();ctx.restore();}
    for(const p of projectiles){ctx.save();ctx.translate(p.x,p.y-(p.z||0));if(p.kind==="brick"){ctx.rotate(Math.atan2(p.vy,p.vx)+elapsed*9);ctx.fillStyle="#a74c32";ctx.fillRect(-8,-5,16,10);ctx.strokeStyle="#e09b72";ctx.strokeRect(-8,-5,16,10);}else if(p.kind==="molotov"){ctx.rotate(.5+elapsed*5);ctx.fillStyle="#77a67b";ctx.fillRect(-3,-11,7,17);ctx.fillStyle="#f05a24";ctx.beginPath();ctx.arc(1,-12,5,0,Math.PI*2);ctx.fill();}else{ctx.rotate(elapsed*10);ctx.strokeStyle="#d0c5ae";ctx.lineWidth=4;ctx.beginPath();ctx.arc(0,0,8,0,Math.PI*2);ctx.stroke();ctx.strokeStyle="#777";ctx.beginPath();ctx.moveTo(-8,0);ctx.lineTo(8,0);ctx.stroke();}ctx.restore();}}

  function drawEffects(){for(const fx of effects){const a=Math.max(0,fx.t/fx.max);if(fx.kind==="slash"){ctx.save();ctx.translate(player.x,player.y);ctx.rotate(fx.angle);ctx.strokeStyle=`rgba(245,226,187,${a*.9})`;ctx.lineWidth=9*a+2;ctx.lineCap="round";ctx.beginPath();ctx.arc(0,0,fx.range*.78,-.78,.78);ctx.stroke();ctx.strokeStyle=`rgba(210,31,41,${a})`;ctx.lineWidth=2;ctx.stroke();ctx.restore();}
    else if(fx.kind==="hit"||fx.kind==="poof"||fx.kind==="burst"){ctx.strokeStyle=fx.kind==="hit"?`rgba(255,221,140,${a})`:`rgba(210,31,41,${a})`;ctx.lineWidth=3;for(let i=0;i<6;i++){const ang=i*Math.PI/3;ctx.beginPath();ctx.moveTo(fx.x+Math.cos(ang)*5,fx.y+Math.sin(ang)*5);ctx.lineTo(fx.x+Math.cos(ang)*(18-a*8),fx.y+Math.sin(ang)*(18-a*8));ctx.stroke();}}
    else if(fx.kind==="wave"){ctx.globalAlpha=Math.min(1,(1-a)*5,a*2);ctx.fillStyle="#f4e9d8";ctx.textAlign="center";ctx.font=`900 ${Math.min(42,W/9)}px Impact,sans-serif`;ctx.fillText(fx.text,W/2,H*.28);ctx.globalAlpha=1;}}}

  function drawHud(){const pad=14,barW=Math.min(230,W*.54);ctx.fillStyle="rgba(0,0,0,.70)";roundedRect(pad,pad,barW,24,5);ctx.fill();ctx.fillStyle="#541017";roundedRect(pad+3,pad+3,barW-6,18,3);ctx.fill();const hpw=(barW-6)*player.hp/player.maxHp;if(hpw>0){ctx.fillStyle="#d4202a";roundedRect(pad+3,pad+3,hpw,18,Math.min(3,hpw/2));ctx.fill();}ctx.fillStyle="#fff3df";ctx.textAlign="left";ctx.font="bold 13px Arial,sans-serif";ctx.fillText(`HP ${Math.ceil(player.hp)} / ${player.maxHp}`,pad+9,pad+17);
    const xpY=44;ctx.fillStyle="rgba(0,0,0,.7)";roundedRect(pad,xpY,barW,12,4);ctx.fill();ctx.fillStyle="#efb82f";roundedRect(pad+2,xpY+2,(barW-4)*Math.min(1,player.xp/player.xpNext),8,3);ctx.fill();ctx.fillStyle="#fff3df";ctx.font="bold 10px Arial,sans-serif";ctx.fillText(`LEVEL ${player.level}   XP ${player.xp}/${player.xpNext}`,pad+5,xpY+10);
    ctx.textAlign="right";ctx.font="900 18px Impact,sans-serif";ctx.fillText(`KILLS  ${kills}`,W-pad,30);ctx.font="bold 12px Arial,sans-serif";ctx.fillStyle="#d9cebf";ctx.fillText(`WAVE ${wave}   ${Math.floor(elapsed/60)}:${String(Math.floor(elapsed%60)).padStart(2,"0")}`,W-pad,49);
    ctx.textAlign="left";ctx.font="bold 10px Arial,sans-serif";let wy=70;for(const id of inventory.weapons){ctx.fillStyle="#eee3d1";ctx.fillText(`${weaponDef(id).name}  ${inventory.weaponLevels[id]}`,pad,wy);wy+=13;}
    if(liveAutoplay){ctx.textAlign="right";ctx.fillStyle="#d4202a";ctx.fillText("AUTOPLAY",W-pad,66);}drawMuteButton();}
  function drawMuteButton(){const x=W-56,y=H-56;ctx.fillStyle="rgba(0,0,0,.65)";roundedRect(x,y,42,42,9);ctx.fill();ctx.strokeStyle=AUDIO.muted?"#d4202a":"#eee3d1";ctx.lineWidth=2;ctx.stroke();ctx.fillStyle="#eee3d1";ctx.beginPath();ctx.moveTo(x+9,y+18);ctx.lineTo(x+16,y+18);ctx.lineTo(x+24,y+11);ctx.lineTo(x+24,y+31);ctx.lineTo(x+16,y+24);ctx.lineTo(x+9,y+24);ctx.closePath();ctx.fill();ctx.strokeStyle="#d4202a";if(AUDIO.muted){ctx.beginPath();ctx.moveTo(x+29,y+13);ctx.lineTo(x+37,y+29);ctx.moveTo(x+37,y+13);ctx.lineTo(x+29,y+29);ctx.stroke();}else{ctx.beginPath();ctx.arc(x+25,y+21,10,-.7,.7);ctx.stroke();}}
  function inMute(x,y){return x>=W-64&&y>=H-64;}
  function drawJoystick(){if(!joy.active||liveAutoplay||levelUp)return;const dx=joy.x-joy.ox,dy=joy.y-joy.oy,m=Math.hypot(dx,dy),limit=48,kx=joy.ox+dx/(m||1)*Math.min(limit,m),ky=joy.oy+dy/(m||1)*Math.min(limit,m);ctx.fillStyle="rgba(244,233,216,.11)";ctx.beginPath();ctx.arc(joy.ox,joy.oy,52,0,Math.PI*2);ctx.fill();ctx.strokeStyle="rgba(244,233,216,.35)";ctx.lineWidth=2;ctx.stroke();ctx.fillStyle="rgba(210,31,41,.65)";ctx.beginPath();ctx.arc(kx,ky,22,0,Math.PI*2);ctx.fill();}

  function choiceRects(){const gap=10,margin=Math.max(14,W*.04),available=W-margin*2-gap*2;let cw=available/3,ch=Math.min(190,H*.31),y=(H-ch)/2;if(W<560){cw=W-margin*2;ch=Math.min(112,H*.19);y=H*.25;return [0,1,2].map(i=>({x:margin,y:y+i*(ch+9),w:cw,h:ch}));}return [0,1,2].map(i=>({x:margin+i*(cw+gap),y,w:cw,h:ch}));}
  function drawLevelUp(){if(!levelUp)return;ctx.fillStyle="rgba(0,0,0,.82)";ctx.fillRect(0,0,W,H);ctx.textAlign="center";ctx.fillStyle="#efb82f";ctx.font=`900 ${Math.min(48,W/9)}px Impact,sans-serif`;ctx.fillText("LEVEL UP!",W/2,H*.16);ctx.fillStyle="#eee3d1";ctx.font="bold 13px Arial,sans-serif";ctx.fillText(liveAutoplay?"AUTOPLAY IS CHOOSING":"CHOOSE 1, 2 OR 3",W/2,H*.205);const rs=choiceRects();levelUp.choices.forEach((u,i)=>{const r=rs[i],owned=inventory.weapons.includes(u.target),lv=owned?inventory.weaponLevels[u.target]+1:1;ctx.fillStyle=i%2?"#18243a":"#251517";roundedRect(r.x,r.y,r.w,r.h,10);ctx.fill();ctx.strokeStyle=i===0?"#d4202a":"#eee3d1";ctx.lineWidth=3;ctx.stroke();ctx.textAlign="left";ctx.fillStyle="#efb82f";ctx.font="900 14px Arial,sans-serif";ctx.fillText(`${i+1}  ${owned?"LEVEL UP":"NEW WEAPON"}`,r.x+14,r.y+25);ctx.fillStyle="#fff3df";ctx.font=`900 ${Math.min(22,r.w/10)}px Impact,sans-serif`;ctx.fillText(u.name.toUpperCase(),r.x+14,r.y+52);ctx.font="bold 12px Arial,sans-serif";ctx.fillStyle="#d8cdbd";ctx.fillText(`Level ${lv} / 8`,r.x+14,r.y+73);ctx.font="12px Arial,sans-serif";ctx.fillText(u.description,r.x+14,r.y+93);});}

  function arrow(x,y,s,a,c){ctx.save();ctx.translate(x,y);ctx.rotate(a);ctx.scale(s,s);ctx.fillStyle=c;ctx.beginPath();ctx.moveTo(-5,-32);ctx.lineTo(8,-32);ctx.lineTo(8,8);ctx.lineTo(20,-3);ctx.lineTo(24,34);ctx.lineTo(-12,20);ctx.lineTo(1,10);ctx.lineTo(-5,10);ctx.closePath();ctx.fill();ctx.restore();}
  function flag(x,y,s,c,flip){ctx.save();ctx.translate(x,y);ctx.scale(flip?-s:s,s);ctx.strokeStyle="#e8dfd1";ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(0,40);ctx.lineTo(0,-34);ctx.stroke();ctx.fillStyle=c;ctx.beginPath();ctx.moveTo(2,-31);ctx.quadraticCurveTo(25,-43,48,-27);ctx.quadraticCurveTo(27,-12,2,-20);ctx.closePath();ctx.fill();ctx.restore();}
  function drawTitle(){ctx.fillStyle="#d21f2a";ctx.fillRect(0,0,W,H);ctx.save();ctx.translate(W/2,H/2);ctx.rotate(-.035);const sw=Math.min(W-28,590),sh=Math.min(H-44,720);ctx.fillStyle="#eee5d6";roundedRect(-sw/2,-sh/2,sw,sh,13);ctx.fill();ctx.strokeStyle="#111";ctx.lineWidth=7;ctx.stroke();ctx.fillStyle="#111";ctx.textAlign="center";const ts=Math.min(64,sw/7.4);ctx.font=`900 ${ts}px Impact,sans-serif`;ctx.fillText("ANTIFA",0,-sh*.29);ctx.fillStyle="#d21f2a";ctx.font=`900 ${ts*.72}px Impact,sans-serif`;ctx.fillText("SURVIVORS",0,-sh*.20);const iy=-sh*.015;ctx.beginPath();ctx.arc(0,iy,Math.min(112,sw*.22),0,Math.PI*2);ctx.fillStyle="#d21f2a";ctx.fill();ctx.strokeStyle="#111";ctx.lineWidth=7;ctx.stroke();flag(-26,iy+6,.83,"#111",false);flag(24,iy+7,.83,"#d21f2a",true);arrow(-48,iy+5,.84,-2.34,"#111");arrow(0,iy+9,.84,-2.34,"#111");arrow(48,iy+13,.84,-2.34,"#111");ctx.fillStyle="#111";ctx.font=`900 ${Math.min(24,sw/19)}px Arial,sans-serif`;ctx.fillText("SOLIDARITY  •  RESISTANCE",0,sh*.25);const pulse=.62+Math.sin(performance.now()/330)*.3;ctx.globalAlpha=pulse;ctx.fillStyle="#d21f2a";roundedRect(-sw*.37,sh*.31,sw*.74,48,7);ctx.fill();ctx.globalAlpha=1;ctx.fillStyle="#fff5e6";ctx.font=`900 ${Math.min(20,sw/22)}px Arial,sans-serif`;ctx.fillText(AUTOPLAY?"AUTOPLAY STARTING…":"TAP  •  ENTER  •  SPACE",0,sh*.31+31);ctx.restore();drawMuteButton();}
  function drawEnded(){drawBackground();drawWorldObjects();for(const e of enemies)drawEnemy(e);drawPlayer();drawEffects();drawHud();ctx.fillStyle="rgba(0,0,0,.78)";ctx.fillRect(0,0,W,H);ctx.textAlign="center";ctx.fillStyle="#d4202a";ctx.font=`900 ${Math.min(72,W/6)}px Impact,sans-serif`;ctx.fillText("RUN ENDED",W/2,H*.40);ctx.fillStyle="#f4e9d8";ctx.font="900 22px Arial,sans-serif";ctx.fillText(`${kills} ENEMIES STOPPED`,W/2,H*.48);ctx.font="bold 15px Arial,sans-serif";ctx.fillText("TAP OR PRESS ENTER TO RETURN",W/2,H*.57);}
  function render(){ctx.setTransform(dpr,0,0,dpr,0,0);if(mode==="title")drawTitle();else if(mode==="ended")drawEnded();else{drawBackground();drawWorldObjects();for(const e of enemies)drawEnemy(e);drawPlayer();drawEffects();drawHud();drawJoystick();drawLevelUp();}publishState();}

  function publishState(){
    const enemyTypes={};for(const e of enemies)enemyTypes[enemyDef(e.type).name]=(enemyTypes[enemyDef(e.type).name]||0)+1;
    const weaponEffects={bricks:0,molotovs:0,chains:0,burningPools:pools.length};
    for(const p of projectiles){if(p.kind==="brick")weaponEffects.bricks++;else if(p.kind==="molotov")weaponEffects.molotovs++;else if(p.kind==="chain")weaponEffects.chains++;}
    window.__state=Object.freeze({mode,alive,kills,level:player.level,elapsed,weapons:Object.freeze(inventory.weapons.map(id=>weaponDef(id).name)),enemies:enemies.length,enemyTypes:Object.freeze(enemyTypes),player:Object.freeze({x:player.x,y:player.y,hp:player.hp,maxHp:player.maxHp}),autoplay:liveAutoplay,audio:Object.freeze({playing:AUDIO.playing,muted:AUDIO.muted}),xp:player.xp,xpNext:player.xpNext,wave,levelUp:!!levelUp,upgradeChoices:Object.freeze(levelUp?levelUp.choices.map(u=>u.name):[]),weaponLevels:Object.freeze({...inventory.weaponLevels}),projectiles:projectiles.length,weaponEffects:Object.freeze(weaponEffects),burningPools:pools.length,xpDrops:pickups.length,passives:Object.freeze([]),evolutions:Object.freeze([]),bystanders:0,nipsters:Object.freeze({hidden:0,revealed:0}),bosses:Object.freeze({spawned:0,defeated:0}),stage:1,ended});
  }
  function tick(nowMs){const now=(typeof nowMs==="number"?nowMs:performance.now())/1000;let delta=Math.max(0,now-last);last=now;delta=Math.min(1.05,delta)*TURBO;accumulator+=delta;let steps=0;while(accumulator>=STEP&&steps<MAX_STEPS*TURBO){update(STEP);accumulator-=STEP;steps++;}if(steps>=MAX_STEPS*TURBO)accumulator=0;frames++;fpsClock+=delta/TURBO;if(fpsClock>=1){fps=frames/fpsClock;frames=0;fpsClock=0;}render();}
  function rafLoop(t){tick(t);requestAnimationFrame(rafLoop);}requestAnimationFrame(rafLoop);setInterval(()=>tick(performance.now()),16);

  addEventListener("keydown",e=>{const k=e.key.toLowerCase();AUDIO.ensure();if(["arrowup","arrowdown","arrowleft","arrowright"," "].includes(k))e.preventDefault();if(k==="m"){AUDIO.toggle();publishState();return;}if(levelUp&&["1","2","3"].includes(k)){chooseUpgrade(Number(k)-1);return;}if((k==="enter"||k===" ")&&mode==="title")startRun();else if((k==="enter"||k===" ")&&mode==="ended"){mode="title";alive=true;ended=false;enemies.length=0;publishState();}keys.add(k);},{passive:false});
  addEventListener("keyup",e=>keys.delete(e.key.toLowerCase()),{passive:true});addEventListener("blur",()=>keys.clear());
  canvas.addEventListener("pointerdown",e=>{e.preventDefault();AUDIO.ensure();canvas.setPointerCapture?.(e.pointerId);if(inMute(e.clientX,e.clientY)){AUDIO.toggle();if(mode==="title")startRun();publishState();return;}if(levelUp){const rs=choiceRects();for(let i=0;i<levelUp.choices.length;i++){const r=rs[i];if(e.clientX>=r.x&&e.clientX<=r.x+r.w&&e.clientY>=r.y&&e.clientY<=r.y+r.h){chooseUpgrade(i);return;}}return;}if(mode==="title")startRun();else if(mode==="ended"){mode="title";alive=true;ended=false;enemies.length=0;publishState();return;}joy.active=true;joy.id=e.pointerId;joy.ox=joy.x=e.clientX;joy.oy=joy.y=e.clientY;},{passive:false});
  canvas.addEventListener("pointermove",e=>{if(!joy.active||e.pointerId!==joy.id)return;e.preventDefault();joy.x=e.clientX;joy.y=e.clientY;},{passive:false});
  function releaseJoy(e){if(e.pointerId===joy.id){joy.active=false;joy.id=null;}}canvas.addEventListener("pointerup",releaseJoy,{passive:true});canvas.addEventListener("pointercancel",releaseJoy,{passive:true});canvas.addEventListener("contextmenu",e=>e.preventDefault());

  window.AF_DEBUG=Object.freeze({
    state:()=>({mode,t:elapsed,wave,kills,hp:player.hp,level:player.level,xp:player.xp,xpNext:player.xpNext,levelUp:!!levelUp,choiceCount:levelUp?levelUp.choices.length:0,choiceTargets:levelUp?levelUp.choices.map(u=>u.target):[],px:player.x,py:player.y,facing:player.facing,fps,enemies:enemies.length,projectiles:projectiles.length,pools:pools.length,pickups:pickups.length,weaponLevels:{...inventory.weaponLevels}}),
    keydir(dir){keys.clear();const m={left:"arrowleft",right:"arrowright",up:"arrowup",down:"arrowdown"};if(m[dir])keys.add(m[dir]);},joy(x,y,active=true){joy.active=active;joy.ox=player.x;joy.oy=player.y;joy.x=player.x+x*50;joy.y=player.y+y*50;},
    spawnNear(n=1,type="skinhead_goon",hp=null){for(let i=0;i<n;i++){const a=player.facing+(Math.random()-.5)*.45,e=spawnEnemy(type,player.x+Math.cos(a)*68,player.y+Math.sin(a)*68);if(e&&hp!=null){e.hp=hp;e.maxHp=hp;}}},
    grantXp(n){addXp(n);publishState();},
    grantWeapon(id,level=1){
      const def=weaponDef(id);if(!def)return false;
      if(!inventory.weapons.includes(id)){inventory.weapons.push(id);initWeapon(id);}
      inventory.weaponLevels[id]=Math.max(1,Math.min(def.maxLevel,level));publishState();return true;
    },
    choose:chooseUpgrade,setHp(n){player.hp=Math.max(0,Math.min(player.maxHp,n));if(player.hp<=0&&mode==="running")update(STEP);publishState();},start:startRun,get autoplay(){return liveAutoplay;},set autoplay(v){liveAutoplay=!!v;publishState();}
  });
  initWeapon("baseball_bat");publishState();render();if(AUTOPLAY)setTimeout(()=>{AUDIO.ensure();if(mode==="title")startRun();},350);
})();
