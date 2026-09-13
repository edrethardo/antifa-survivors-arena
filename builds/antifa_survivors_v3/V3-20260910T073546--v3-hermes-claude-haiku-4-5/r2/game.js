const GAME_WIDTH = 800;
const GAME_HEIGHT = 600;
const FIXED_DT = 1 / 60;
const TITLE_SCREEN_DT = 0.2;

// ===== WEAPON CONFIGS (data-driven, levels 1-8 with scaling) =====
const WEAPON_CONFIGS = {
  baseball_bat: {
    name: "Baseball bat",
    base_damage: 10,
    base_cooldown: 0.4,
    speed: 400,
    knockback: 150,
    range: 80,
    scale: 1.18, // damage multiplier per level
  },
  brick: {
    name: "Brick",
    base_damage: 12,
    base_cooldown: 0.6,
    speed: 300,
    knockback: 50,
    range: 60,
    scale: 1.16,
  },
  molotov: {
    name: "Molotov cocktail",
    base_damage: 8,
    base_cooldown: 1.2,
    speed: 250,
    range: 70,
    pool_damage: 5,
    pool_duration: 3.0,
    pool_radius: 50,
    scale: 1.15,
  },
  chain: {
    name: "Chain",
    base_damage: 15,
    base_cooldown: 1.0,
    speed: 350,
    knockback: 100,
    range: 60,
    pierces: true,
    scale: 1.17,
  },
};

// ===== ENEMY CONFIGS (data-driven) =====
const ENEMY_CONFIGS = {
  skinhead_goon: {
    name: "Skinhead goon",
    hp: 30,
    damage: 5,
    speed: 180,
    size: 12,
    color: "#1a3a6d",
    xp_value: 10,
  },
  torchbearer: {
    name: "Torchbearer",
    hp: 50,
    damage: 8,
    speed: 80,
    size: 14,
    color: "#2d5a7d",
    xp_value: 20,
  },
  troll: {
    name: "Troll",
    hp: 8,
    damage: 3,
    speed: 220,
    size: 6,
    color: "#0d2d3d",
    xp_value: 5,
  },
};

// ===== PASSIVE CONFIGS =====
const PASSIVE_CONFIGS = {
  steel_toecaps: { name: "Steel toecaps", effect: "damage" },
  running_shoes: { name: "Running shoes", effect: "speed" },
  black_bloc_mask: { name: "Black bloc mask", effect: "armor" },
  affinity_group: { name: "Affinity group", effect: "projectiles" },
  adrenaline: { name: "Adrenaline", effect: "cooldown" },
  spray_paint: { name: "Spray paint", effect: "area" },
};

// ===== GAME STATE =====
const state = {
  mode: "title",
  alive: true,
  kills: 0,
  level: 1,
  elapsed: 0,
  xp: 0,
  xp_for_level: 100,
  weapons: ["baseball_bat"],
  weapon_levels: { baseball_bat: 1 },
  passives: [],
  enemies: [],
  player: {
    x: GAME_WIDTH / 2,
    y: GAME_HEIGHT / 2,
    vx: 0,
    vy: 0,
    speed: 250,
    size: 15,
    hp: 100,
    max_hp: 100,
    facing: 0,
  },
  autoplay: false,
  audio: { playing: false, muted: false },
  
  weapon_timers: { baseball_bat: 0 },
  wave_spawn_timer: 0,
  title_elapsed: 0,
  touch_joystick: { active: false, x: 0, y: 0 },
  keyboard: { w: false, a: false, s: false, d: false, up: false, left: false, down: false, right: false },
  level_up_pending: false,
  level_up_choices: [],
};

// Projectiles and entities
const projectiles = [];
const fire_pools = [];
const xp_drops = [];

// ===== AUDIO SYSTEM =====
let audioContext = null;
let audioInitialized = false;
let audioSynth = null;

function init_audio() {
  if (audioInitialized) return;
  audioInitialized = true;
  
  audioContext = new (window.AudioContext || window.webkitAudioContext)();
  audioSynth = new PunkSynth(audioContext);
  audioSynth.start();
  state.audio.playing = true;
}

class PunkSynth {
  constructor(ctx) {
    this.ctx = ctx;
    this.bpm = 185;
    this.beat_duration = 60 / this.bpm;
    this.current_beat = 0;
    this.master = ctx.createGain();
    this.master.gain.value = 0.3;
    this.master.connect(ctx.destination);
    this.muted = false;
  }
  
  start() {
    this.schedule_beats();
  }
  
  schedule_beats() {
    const now = this.ctx.currentTime;
    const look_ahead = 0.2; // 200ms look-ahead
    
    while (this.current_beat * this.beat_duration < now + look_ahead - this.ctx.currentTime + 10) {
      const time = now + (this.current_beat * this.beat_duration - (this.ctx.currentTime - (now - 0.1)));
      const beat_phase = this.current_beat % 4;
      
      if (beat_phase === 0) {
        this.play_kick(time);
      } else if (beat_phase === 2) {
        this.play_snare(time);
      }
      this.play_hihat(time + beat_phase * this.beat_duration / 4);
      
      if (this.current_beat % 8 === 0) {
        this.play_bass_note(time);
      }
      
      this.current_beat++;
    }
    
    requestAnimationFrame(() => this.schedule_beats());
  }
  
  play_kick(time) {
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    
    osc.connect(env);
    env.connect(this.master);
    
    osc.frequency.setValueAtTime(150, time);
    osc.frequency.exponentialRampToValueAtTime(0.01, time + 0.1);
    
    env.gain.setValueAtTime(1, time);
    env.gain.exponentialRampToValueAtTime(0.001, time + 0.1);
    
    osc.start(time);
    osc.stop(time + 0.1);
  }
  
  play_snare(time) {
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();
    
    filter.type = "highpass";
    filter.frequency.value = 1000;
    filter.connect(env);
    env.connect(this.master);
    
    const noise = this.ctx.createBufferSource();
    const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.1, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < buffer.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    noise.buffer = buffer;
    noise.connect(filter);
    
    env.gain.setValueAtTime(0.5, time);
    env.gain.exponentialRampToValueAtTime(0.001, time + 0.15);
    
    noise.start(time);
    noise.stop(time + 0.15);
  }
  
  play_hihat(time) {
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();
    
    filter.type = "highpass";
    filter.frequency.value = 8000;
    filter.connect(env);
    env.connect(this.master);
    
    const noise = this.ctx.createBufferSource();
    const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.05, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < buffer.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    noise.buffer = buffer;
    noise.connect(filter);
    
    env.gain.setValueAtTime(0.2, time);
    env.gain.exponentialRampToValueAtTime(0.001, time + 0.05);
    
    noise.start(time);
    noise.stop(time + 0.05);
  }
  
  play_bass_note(time) {
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    const distortion = this.ctx.createWaveShaper();
    
    osc.type = "square";
    const notes = [82, 110, 146, 196]; // E2, A2, D3, G3 (pentatonic)
    osc.frequency.value = notes[Math.floor(Math.random() * notes.length)];
    
    distortion.curve = make_distortion_curve(50);
    
    osc.connect(distortion);
    distortion.connect(env);
    env.connect(this.master);
    
    env.gain.setValueAtTime(0.3, time);
    env.gain.exponentialRampToValueAtTime(0.05, time + 0.4);
    
    osc.start(time);
    osc.stop(time + 0.4);
  }
  
  toggle_mute() {
    this.muted = !this.muted;
    this.master.gain.value = this.muted ? 0 : 0.3;
    state.audio.muted = this.muted;
  }
}

function make_distortion_curve(amount) {
  const samples = 44100;
  const curve = new Float32Array(samples);
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

// ===== STATE & SERIALIZATION =====
function get_state_snapshot() {
  return {
    mode: state.mode,
    alive: state.alive,
    kills: state.kills,
    level: state.level,
    elapsed: state.elapsed,
    weapons: state.weapons,
    enemies: state.enemies.length,
    player: { x: state.player.x, y: state.player.y },
    autoplay: state.autoplay,
    audio: { playing: state.audio.playing, muted: state.audio.muted },
  };
}

// ===== CANVAS & INPUT =====
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
canvas.width = GAME_WIDTH;
canvas.height = GAME_HEIGHT;

function fit_canvas() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (w > h) {
    canvas.style.width = Math.min(w, h * 4/3) + "px";
    canvas.style.height = (Math.min(w, h * 4/3) * 3/4) + "px";
  } else {
    canvas.style.width = Math.min(w, h * 3/4) + "px";
    canvas.style.height = (Math.min(w, h * 3/4) * 4/3) + "px";
  }
}

window.addEventListener("resize", fit_canvas);
fit_canvas();

document.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (k === "w") state.keyboard.w = true;
  if (k === "a") state.keyboard.a = true;
  if (k === "s") state.keyboard.s = true;
  if (k === "d") state.keyboard.d = true;
  if (k === "arrowup") state.keyboard.up = true;
  if (k === "arrowleft") state.keyboard.left = true;
  if (k === "arrowdown") state.keyboard.down = true;
  if (k === "arrowright") state.keyboard.right = true;
  
  if (k === "enter" || k === " ") {
    if (state.mode === "title") start_run();
    else if (state.level_up_pending) handle_level_up_input(-1); // any key closes level-up
    e.preventDefault();
  }
  
  if (k === "m") {
    if (audioSynth) audioSynth.toggle_mute();
    e.preventDefault();
  }
});

document.addEventListener("keyup", (e) => {
  const k = e.key.toLowerCase();
  if (k === "w") state.keyboard.w = false;
  if (k === "a") state.keyboard.a = false;
  if (k === "s") state.keyboard.s = false;
  if (k === "d") state.keyboard.d = false;
  if (k === "arrowup") state.keyboard.up = false;
  if (k === "arrowleft") state.keyboard.left = false;
  if (k === "arrowdown") state.keyboard.down = false;
  if (k === "arrowright") state.keyboard.right = false;
});

canvas.addEventListener("touchstart", (e) => {
  init_audio();
  if (state.mode === "title") {
    start_run();
  } else if (state.level_up_pending) {
    const rect = canvas.getBoundingClientRect();
    const touch = e.touches[0];
    const x = (touch.clientX - rect.left) / rect.width * GAME_WIDTH;
    const y = (touch.clientY - rect.top) / rect.height * GAME_HEIGHT;
    const choice_w = 200;
    const choice_h = 80;
    const choice_y = 250;
    for (let i = 0; i < 3; i++) {
      const cx = 50 + i * (choice_w + 50);
      if (x >= cx && x < cx + choice_w && y >= choice_y && y < choice_y + choice_h) {
        handle_level_up_input(i);
        break;
      }
    }
  } else if (state.mode === "running" && !state.autoplay) {
    const rect = canvas.getBoundingClientRect();
    const touch = e.touches[0];
    const x = (touch.clientX - rect.left) / rect.width * GAME_WIDTH;
    const y = (touch.clientY - rect.top) / rect.height * GAME_HEIGHT;
    state.touch_joystick.active = true;
    state.touch_joystick.x = x;
    state.touch_joystick.y = y;
  }
  e.preventDefault();
}, { passive: false });

canvas.addEventListener("touchmove", (e) => {
  if (state.touch_joystick.active && state.mode === "running" && !state.autoplay) {
    const rect = canvas.getBoundingClientRect();
    const touch = e.touches[0];
    const x = (touch.clientX - rect.left) / rect.width * GAME_WIDTH;
    const y = (touch.clientY - rect.top) / rect.height * GAME_HEIGHT;
    state.touch_joystick.x = x;
    state.touch_joystick.y = y;
  }
  e.preventDefault();
}, { passive: false });

canvas.addEventListener("touchend", (e) => {
  state.touch_joystick.active = false;
  e.preventDefault();
}, { passive: false });

function get_param(name) {
  const params = new URLSearchParams(window.location.search);
  return params.get(name);
}

// ===== PROGRESSION & UPGRADES =====
function trigger_level_up() {
  state.level_up_pending = true;
  state.level_up_choices = generate_upgrade_choices();
}

function generate_upgrade_choices() {
  const choices = [];
  
  // Add new weapon option if available
  const new_weapons = Object.keys(WEAPON_CONFIGS).filter(w => !state.weapons.includes(w));
  if (new_weapons.length > 0) {
    const weapon = new_weapons[Math.floor(Math.random() * new_weapons.length)];
    choices.push({ type: "new_weapon", name: WEAPON_CONFIGS[weapon].name, weapon: weapon });
  }
  
  // Add level-up options for existing weapons
  for (const weapon of state.weapons) {
    if (state.weapon_levels[weapon] < 8) {
      choices.push({ type: "level_up", name: WEAPON_CONFIGS[weapon].name + " +1", weapon: weapon });
    }
  }
  
  // Add passive option if available
  const new_passives = Object.keys(PASSIVE_CONFIGS).filter(p => !state.passives.includes(p));
  if (new_passives.length > 0) {
    const passive = new_passives[Math.floor(Math.random() * new_passives.length)];
    choices.push({ type: "new_passive", name: PASSIVE_CONFIGS[passive].name, passive: passive });
  }
  
  // Return up to 3 random choices
  const shuffled = [];
  while (shuffled.length < 3 && choices.length > 0) {
    const idx = Math.floor(Math.random() * choices.length);
    shuffled.push(choices[idx]);
    choices.splice(idx, 1);
  }
  
  return shuffled.length > 0 ? shuffled : [{ type: "level_up", name: WEAPON_CONFIGS[state.weapons[0]].name + " +1", weapon: state.weapons[0] }];
}

function handle_level_up_input(choice_idx) {
  if (!state.level_up_pending || choice_idx < 0 || choice_idx >= state.level_up_choices.length) {
    state.level_up_pending = false;
    return;
  }
  
  const choice = state.level_up_choices[choice_idx];
  
  if (choice.type === "new_weapon") {
    state.weapons.push(choice.weapon);
    state.weapon_levels[choice.weapon] = 1;
    state.weapon_timers[choice.weapon] = 0;
  } else if (choice.type === "level_up") {
    state.weapon_levels[choice.weapon]++;
  } else if (choice.type === "new_passive") {
    state.passives.push(choice.passive);
  }
  
  state.level_up_pending = false;
}

function get_weapon_damage(weapon) {
  const cfg = WEAPON_CONFIGS[weapon];
  const level = state.weapon_levels[weapon];
  let damage = cfg.base_damage * Math.pow(cfg.scale, level - 1);
  
  // Passive modifiers
  if (state.passives.includes("steel_toecaps")) damage *= 1.2;
  
  return damage;
}

function get_weapon_cooldown(weapon) {
  const cfg = WEAPON_CONFIGS[weapon];
  const level = state.weapon_levels[weapon];
  let cooldown = cfg.base_cooldown / Math.pow(1.12, level - 1);
  
  // Passive modifiers
  if (state.passives.includes("adrenaline")) cooldown *= 0.8;
  
  return cooldown;
}

// ===== GAME LOGIC =====
function start_run() {
  state.mode = "running";
  state.alive = true;
  state.kills = 0;
  state.level = 1;
  state.elapsed = 0;
  state.xp = 0;
  state.xp_for_level = 100;
  state.weapons = ["baseball_bat"];
  state.weapon_levels = { baseball_bat: 1 };
  state.passives = [];
  state.player.hp = state.player.max_hp;
  state.player.x = GAME_WIDTH / 2;
  state.player.y = GAME_HEIGHT / 2;
  state.player.vx = 0;
  state.player.vy = 0;
  state.enemies = [];
  projectiles.length = 0;
  fire_pools.length = 0;
  xp_drops.length = 0;
  state.weapon_timers = { baseball_bat: 0 };
  state.wave_spawn_timer = 0;
  state.level_up_pending = false;
  state.autoplay = get_param("autoplay") === "1";
  
  init_audio();
}

function fire_weapon(weapon_type) {
  const cfg = WEAPON_CONFIGS[weapon_type];
  if (!cfg) return;
  
  const damage = get_weapon_damage(weapon_type);
  const angle = state.player.facing;
  
  if (weapon_type === "baseball_bat") {
    projectiles.push({
      type: weapon_type,
      x: state.player.x,
      y: state.player.y,
      vx: Math.cos(angle) * cfg.speed,
      vy: Math.sin(angle) * cfg.speed,
      lifetime: 1.0,
      damage: damage,
      knockback: cfg.knockback,
      range: cfg.range,
    });
  } else if (weapon_type === "brick") {
    // Auto-targets nearest enemy
    let target = null;
    let min_dist = Infinity;
    for (const enemy of state.enemies) {
      const dx = enemy.x - state.player.x;
      const dy = enemy.y - state.player.y;
      const dist = dx*dx + dy*dy;
      if (dist < min_dist) {
        min_dist = dist;
        target = enemy;
      }
    }
    
    if (target) {
      const dx = target.x - state.player.x;
      const dy = target.y - state.player.y;
      const dist = Math.sqrt(dx*dx + dy*dy);
      projectiles.push({
        type: weapon_type,
        x: state.player.x,
        y: state.player.y,
        vx: (dx / dist) * cfg.speed,
        vy: (dy / dist) * cfg.speed,
        lifetime: 2.0,
        damage: damage,
        knockback: cfg.knockback,
        range: cfg.range,
      });
    }
  } else if (weapon_type === "molotov") {
    projectiles.push({
      type: weapon_type,
      x: state.player.x,
      y: state.player.y,
      vx: Math.cos(angle) * cfg.speed,
      vy: Math.sin(angle) * cfg.speed,
      lifetime: 2.0,
      damage: damage,
      range: cfg.range,
      pool_damage: cfg.pool_damage * Math.pow(cfg.scale, state.weapon_levels[weapon_type] - 1),
      pool_duration: cfg.pool_duration,
      pool_radius: cfg.pool_radius,
    });
  } else if (weapon_type === "chain") {
    projectiles.push({
      type: weapon_type,
      x: state.player.x,
      y: state.player.y,
      vx: Math.cos(angle) * cfg.speed,
      vy: Math.sin(angle) * cfg.speed,
      lifetime: 1.5,
      damage: damage,
      knockback: cfg.knockback,
      range: cfg.range,
      pierces: true,
      hit_enemies: new Set(),
    });
  }
}

function spawn_enemy(type, x, y) {
  const cfg = ENEMY_CONFIGS[type];
  state.enemies.push({
    type: type,
    x: x,
    y: y,
    vx: 0,
    vy: 0,
    hp: cfg.hp,
    max_hp: cfg.hp,
  });
}

function update(dt) {
  if (state.level_up_pending) return; // Pause game during level-up
  
  // Decay weapon cooldowns
  for (const weapon in state.weapon_timers) {
    state.weapon_timers[weapon] -= dt;
  }
  
  // Get input
  let move_x = 0, move_y = 0;
  if (state.keyboard.w || state.keyboard.up) move_y -= 1;
  if (state.keyboard.s || state.keyboard.down) move_y += 1;
  if (state.keyboard.a || state.keyboard.left) move_x -= 1;
  if (state.keyboard.d || state.keyboard.right) move_x += 1;
  
  if (state.touch_joystick.active) {
    const dx = state.touch_joystick.x - state.player.x;
    const dy = state.touch_joystick.y - state.player.y;
    const dist = Math.sqrt(dx*dx + dy*dy);
    if (dist > 10) {
      move_x += dx / dist;
      move_y += dy / dist;
    }
  }
  
  // Autoplay kiting
  if (state.autoplay && state.enemies.length > 0) {
    let nearest = state.enemies[0];
    let nearest_dist = Infinity;
    for (const enemy of state.enemies) {
      const dx = enemy.x - state.player.x;
      const dy = enemy.y - state.player.y;
      const dist = dx*dx + dy*dy;
      if (dist < nearest_dist) {
        nearest_dist = dist;
        nearest = enemy;
      }
    }
    if (nearest) {
      const dx = state.player.x - nearest.x;
      const dy = state.player.y - nearest.y;
      const dist = Math.sqrt(dx*dx + dy*dy) + 1;
      move_x = dx / dist;
      move_y = dy / dist;
    }
  }
  
  // Apply movement
  let move_speed = state.player.speed;
  if (state.passives.includes("running_shoes")) move_speed *= 1.2;
  
  const move_len = Math.sqrt(move_x*move_x + move_y*move_y);
  if (move_len > 0) {
    state.player.vx = (move_x / move_len) * move_speed;
    state.player.vy = (move_y / move_len) * move_speed;
    state.player.facing = Math.atan2(move_y, move_x);
  } else {
    state.player.vx = 0;
    state.player.vy = 0;
  }
  
  // Update player position
  state.player.x += state.player.vx * dt;
  state.player.y += state.player.vy * dt;
  
  // Clamp to bounds
  state.player.x = Math.max(state.player.size, Math.min(GAME_WIDTH - state.player.size, state.player.x));
  state.player.y = Math.max(state.player.size, Math.min(GAME_HEIGHT - state.player.size, state.player.y));
  
  // Fire weapons
  for (const weapon of state.weapons) {
    if (state.weapon_timers[weapon] <= 0) {
      fire_weapon(weapon);
      state.weapon_timers[weapon] = get_weapon_cooldown(weapon);
    }
  }
  
  // Update projectiles
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const proj = projectiles[i];
    proj.x += proj.vx * dt;
    proj.y += proj.vy * dt;
    proj.lifetime -= dt;
    
    // Check collisions with enemies
    for (let j = state.enemies.length - 1; j >= 0; j--) {
      const enemy = state.enemies[j];
      const dx = proj.x - enemy.x;
      const dy = proj.y - enemy.y;
      const dist = Math.sqrt(dx*dx + dy*dy);
      const cfg = ENEMY_CONFIGS[enemy.type];
      
      if (dist < proj.range + cfg.size) {
        const hit_key = `${i}_${j}`;
        
        if (proj.type === "chain") {
          if (proj.hit_enemies.has(j)) continue; // Already hit this enemy
          proj.hit_enemies.add(j);
        }
        
        enemy.hp -= proj.damage;
        
        // Knockback
        if (dist > 0 && proj.knockback) {
          const kbx = (dx / dist) * proj.knockback;
          const kby = (dy / dist) * proj.knockback;
          enemy.vx += kbx;
          enemy.vy += kby;
        }
        
        // Remove projectile if not piercing
        if (!proj.pierces) {
          projectiles.splice(i, 1);
        }
        
        // Kill enemy
        if (enemy.hp <= 0) {
          state.kills += 1;
          state.xp += ENEMY_CONFIGS[enemy.type].xp_value;
          
          // Drop XP
          xp_drops.push({
            x: enemy.x,
            y: enemy.y,
            lifetime: 3.0,
            value: ENEMY_CONFIGS[enemy.type].xp_value,
          });
          
          state.enemies.splice(j, 1);
        }
        break;
      }
    }
    
    // Molotov pool creation
    if (proj.type === "molotov" && proj.lifetime <= 0) {
      fire_pools.push({
        x: proj.x,
        y: proj.y,
        radius: proj.pool_radius,
        damage: proj.pool_damage,
        lifetime: proj.pool_duration,
        max_lifetime: proj.pool_duration,
      });
      projectiles.splice(i, 1);
    } else if (proj.lifetime <= 0 || proj.x < -100 || proj.x > GAME_WIDTH + 100 || proj.y < -100 || proj.y > GAME_HEIGHT + 100) {
      projectiles.splice(i, 1);
    }
  }
  
  // Update fire pools
  for (let i = fire_pools.length - 1; i >= 0; i--) {
    const pool = fire_pools[i];
    pool.lifetime -= dt;
    
    // Damage enemies in pool
    for (const enemy of state.enemies) {
      const dx = enemy.x - pool.x;
      const dy = enemy.y - pool.y;
      const dist = Math.sqrt(dx*dx + dy*dy);
      
      if (dist < pool.radius + ENEMY_CONFIGS[enemy.type].size) {
        enemy.hp -= pool.damage * dt;
        if (enemy.hp <= 0) {
          state.kills += 1;
          state.xp += ENEMY_CONFIGS[enemy.type].xp_value;
          xp_drops.push({
            x: enemy.x,
            y: enemy.y,
            lifetime: 3.0,
            value: ENEMY_CONFIGS[enemy.type].xp_value,
          });
          state.enemies.splice(state.enemies.indexOf(enemy), 1);
        }
      }
    }
    
    if (pool.lifetime <= 0) {
      fire_pools.splice(i, 1);
    }
  }
  
  // Update XP drops
  for (let i = xp_drops.length - 1; i >= 0; i--) {
    const xp = xp_drops[i];
    xp.lifetime -= dt;
    
    // Move toward player
    const dx = state.player.x - xp.x;
    const dy = state.player.y - xp.y;
    const dist = Math.sqrt(dx*dx + dy*dy);
    
    if (dist < 100) {
      xp.x += (dx / dist) * 300 * dt;
      xp.y += (dy / dist) * 300 * dt;
    }
    
    // Collision with player
    if (dist < state.player.size + 10) {
      state.xp += xp.value;
      xp_drops.splice(i, 1);
    } else if (xp.lifetime <= 0) {
      xp_drops.splice(i, 1);
    }
  }
  
  // Level up
  if (state.xp >= state.xp_for_level && !state.level_up_pending) {
    state.level++;
    state.xp = 0;
    state.xp_for_level = 100 + state.level * 50;
    trigger_level_up();
  }
  
  // Update enemies
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const enemy = state.enemies[i];
    const cfg = ENEMY_CONFIGS[enemy.type];
    
    // Move towards player
    const dx = state.player.x - enemy.x;
    const dy = state.player.y - enemy.y;
    const dist = Math.sqrt(dx*dx + dy*dy);
    
    if (dist > 1) {
      enemy.vx += (dx / dist) * cfg.speed * dt;
      enemy.vy += (dy / dist) * cfg.speed * dt;
    }
    
    // Damping
    enemy.vx *= 0.95;
    enemy.vy *= 0.95;
    
    // Update position
    enemy.x += enemy.vx * dt;
    enemy.y += enemy.vy * dt;
    
    // Clamp to bounds
    enemy.x = Math.max(cfg.size, Math.min(GAME_WIDTH - cfg.size, enemy.x));
    enemy.y = Math.max(cfg.size, Math.min(GAME_HEIGHT - cfg.size, enemy.y));
    
    // Check collision with player
    const px_dx = enemy.x - state.player.x;
    const px_dy = enemy.y - state.player.y;
    const px_dist = Math.sqrt(px_dx*px_dx + px_dy*px_dy);
    
    let armor_reduction = 1.0;
    if (state.passives.includes("black_bloc_mask")) armor_reduction = 0.8;
    
    if (px_dist < state.player.size + cfg.size) {
      state.player.hp -= cfg.damage * dt * armor_reduction;
      if (state.player.hp <= 0) {
        state.alive = false;
        state.mode = "ended";
      }
    }
  }
  
  // Spawn waves
  state.wave_spawn_timer -= dt;
  if (state.wave_spawn_timer <= 0) {
    const wave_size = Math.min(2 + Math.floor(state.elapsed / 10), 8);
    const enemy_types = ["skinhead_goon", "torchbearer", "troll"];
    
    for (let i = 0; i < wave_size; i++) {
      const enemy_type = enemy_types[Math.floor(Math.random() * enemy_types.length)];
      const angle = Math.random() * Math.PI * 2;
      const dist = 300 + Math.random() * 100;
      const x = state.player.x + Math.cos(angle) * dist;
      const y = state.player.y + Math.sin(angle) * dist;
      spawn_enemy(enemy_type, x, y);
    }
    
    state.wave_spawn_timer = 1.5 - Math.min(state.elapsed / 30, 0.9);
  }
  
  state.elapsed += dt;
}

function draw() {
  ctx.fillStyle = "#f5f5f5";
  ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
  
  if (state.mode === "title") {
    draw_title_screen();
  } else if (state.mode === "running") {
    draw_game();
    if (state.level_up_pending) draw_level_up_menu();
  } else if (state.mode === "ended") {
    draw_game();
    draw_end_screen();
  }
}

function draw_title_screen() {
  ctx.fillStyle = "#1a1a1a";
  ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
  
  ctx.fillStyle = "#ff0000";
  ctx.font = "bold 56px Arial";
  ctx.textAlign = "center";
  ctx.fillText("ANTIFA SURVIVORS", GAME_WIDTH / 2, 100);
  
  // Three down-left arrows
  const arrow_y = 180;
  ctx.strokeStyle = "#ff0000";
  ctx.lineWidth = 3;
  for (let i = 0; i < 3; i++) {
    const x = GAME_WIDTH / 2 - 80 + i * 80;
    ctx.beginPath();
    ctx.moveTo(x, arrow_y);
    ctx.lineTo(x + 30, arrow_y + 40);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + 30, arrow_y + 40);
    ctx.lineTo(x + 20, arrow_y + 30);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + 30, arrow_y + 40);
    ctx.lineTo(x + 40, arrow_y + 30);
    ctx.stroke();
  }
  
  // Two flags
  const flag_y = 320;
  ctx.fillStyle = "#000000";
  ctx.fillRect(GAME_WIDTH / 2 - 100, flag_y, 40, 60);
  ctx.fillRect(GAME_WIDTH / 2 - 60, flag_y, 50, 50);
  ctx.fillStyle = "#ff0000";
  ctx.fillRect(GAME_WIDTH / 2 + 40, flag_y, 40, 60);
  ctx.fillRect(GAME_WIDTH / 2 + 80, flag_y, 50, 50);
  
  ctx.fillStyle = "#ffffff";
  ctx.font = "20px Arial";
  ctx.textAlign = "center";
  ctx.fillText("PRESS ENTER OR TAP TO START", GAME_WIDTH / 2, 480);
  ctx.font = "14px Arial";
  ctx.fillStyle = "#cccccc";
  ctx.fillText("WASD or Arrows to move | Touch to aim", GAME_WIDTH / 2, 520);
}

function draw_level_up_menu() {
  ctx.fillStyle = "rgba(0, 0, 0, 0.7)";
  ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
  
  ctx.fillStyle = "#ffff00";
  ctx.font = "bold 36px Arial";
  ctx.textAlign = "center";
  ctx.fillText("LEVEL UP!", GAME_WIDTH / 2, 100);
  
  ctx.fillStyle = "#ffffff";
  ctx.font = "18px Arial";
  ctx.fillText("Choose an upgrade:", GAME_WIDTH / 2, 150);
  
  const choice_w = 200;
  const choice_h = 80;
  const choice_y = 250;
  
  for (let i = 0; i < state.level_up_choices.length; i++) {
    const choice = state.level_up_choices[i];
    const x = 50 + i * (choice_w + 50);
    
    ctx.fillStyle = "#333333";
    ctx.fillRect(x, choice_y, choice_w, choice_h);
    ctx.strokeStyle = "#ff0000";
    ctx.lineWidth = 2;
    ctx.strokeRect(x, choice_y, choice_w, choice_h);
    
    ctx.fillStyle = "#ffffff";
    ctx.font = "14px Arial";
    ctx.textAlign = "center";
    ctx.fillText(choice.name, x + choice_w / 2, choice_y + 40);
    ctx.font = "12px Arial";
    ctx.fillStyle = "#cccccc";
    if (choice.type === "new_weapon") {
      ctx.fillText("NEW WEAPON", x + choice_w / 2, choice_y + 60);
    } else if (choice.type === "level_up") {
      ctx.fillText("UPGRADE", x + choice_w / 2, choice_y + 60);
    } else {
      ctx.fillText("PASSIVE", x + choice_w / 2, choice_y + 60);
    }
  }
  
  ctx.fillStyle = "#ffffff";
  ctx.font = "14px Arial";
  ctx.textAlign = "center";
  ctx.fillText("Click a choice or press a number key", GAME_WIDTH / 2, 400);
}

function draw_end_screen() {
  ctx.fillStyle = "rgba(0, 0, 0, 0.7)";
  ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
  
  ctx.fillStyle = "#ff0000";
  ctx.font = "bold 48px Arial";
  ctx.textAlign = "center";
  ctx.fillText("DEFEATED", GAME_WIDTH / 2, 150);
  
  ctx.fillStyle = "#ffffff";
  ctx.font = "24px Arial";
  ctx.fillText("Kills: " + state.kills, GAME_WIDTH / 2, 250);
  ctx.fillText("Time: " + state.elapsed.toFixed(1) + "s", GAME_WIDTH / 2, 300);
  ctx.fillText("Level: " + state.level, GAME_WIDTH / 2, 350);
  
  ctx.font = "16px Arial";
  ctx.fillStyle = "#cccccc";
  ctx.fillText("Press Enter or tap to try again", GAME_WIDTH / 2, 450);
}

function draw_game() {
  // Draw fire pools
  for (const pool of fire_pools) {
    const alpha = pool.lifetime / pool.max_lifetime;
    ctx.fillStyle = `rgba(255, 100, 0, ${alpha * 0.6})`;
    ctx.beginPath();
    ctx.arc(pool.x, pool.y, pool.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(255, 150, 0, ${alpha})`;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  
  // Draw player
  ctx.fillStyle = "#000000";
  ctx.beginPath();
  ctx.arc(state.player.x, state.player.y, state.player.size, 0, Math.PI * 2);
  ctx.fill();
  
  ctx.strokeStyle = "#ff0000";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(state.player.x, state.player.y - 5, state.player.size + 3, 0, Math.PI, true);
  ctx.stroke();
  
  const facing_len = state.player.size + 8;
  ctx.strokeStyle = "#ff0000";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(state.player.x, state.player.y);
  ctx.lineTo(
    state.player.x + Math.cos(state.player.facing) * facing_len,
    state.player.y + Math.sin(state.player.facing) * facing_len
  );
  ctx.stroke();
  
  // Draw HP bar
  const bar_width = 100;
  const bar_height = 8;
  ctx.fillStyle = "#333333";
  ctx.fillRect(GAME_WIDTH - bar_width - 20, 20, bar_width, bar_height);
  const hp_ratio = Math.max(0, state.player.hp / state.player.max_hp);
  ctx.fillStyle = hp_ratio > 0.3 ? "#00ff00" : "#ff0000";
  ctx.fillRect(GAME_WIDTH - bar_width - 20, 20, bar_width * hp_ratio, bar_height);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1;
  ctx.strokeRect(GAME_WIDTH - bar_width - 20, 20, bar_width, bar_height);
  
  // Draw XP bar
  const xp_ratio = state.xp / state.xp_for_level;
  ctx.fillStyle = "#333333";
  ctx.fillRect(20, 20, 150, 8);
  ctx.fillStyle = "#ffff00";
  ctx.fillRect(20, 20, 150 * xp_ratio, 8);
  ctx.strokeStyle = "#ffffff";
  ctx.strokeRect(20, 20, 150, 8);
  
  // Draw HUD
  ctx.fillStyle = "#000000";
  ctx.font = "18px Arial";
  ctx.textAlign = "left";
  ctx.fillText("Kills: " + state.kills, 20, 70);
  ctx.fillText("Level: " + state.level, 20, 100);
  ctx.fillText("Time: " + state.elapsed.toFixed(1) + "s", 20, 130);
  
  // Draw mute button
  ctx.fillStyle = state.audio.muted ? "#ff6666" : "#66ff66";
  ctx.fillRect(GAME_WIDTH - 60, GAME_HEIGHT - 60, 50, 50);
  ctx.strokeStyle = "#000000";
  ctx.lineWidth = 2;
  ctx.strokeRect(GAME_WIDTH - 60, GAME_HEIGHT - 60, 50, 50);
  ctx.fillStyle = "#000000";
  ctx.font = "12px Arial";
  ctx.textAlign = "center";
  ctx.fillText(state.audio.muted ? "MUTED" : "SOUND", GAME_WIDTH - 35, GAME_HEIGHT - 30);
  
  // Draw enemies
  for (const enemy of state.enemies) {
    const cfg = ENEMY_CONFIGS[enemy.type];
    ctx.fillStyle = cfg.color;
    ctx.beginPath();
    ctx.arc(enemy.x, enemy.y, cfg.size, 0, Math.PI * 2);
    ctx.fill();
    
    // HP bar on enemy
    const hp_bar_width = cfg.size * 2;
    const hp_bar_height = 3;
    const hp_ratio = enemy.hp / enemy.max_hp;
    ctx.fillStyle = "#ff0000";
    ctx.fillRect(enemy.x - hp_bar_width / 2, enemy.y - cfg.size - 8, hp_bar_width * hp_ratio, hp_bar_height);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 0.5;
    ctx.strokeRect(enemy.x - hp_bar_width / 2, enemy.y - cfg.size - 8, hp_bar_width, hp_bar_height);
  }
  
  // Draw projectiles
  for (const proj of projectiles) {
    if (proj.type === "molotov") {
      ctx.fillStyle = "#ffaa00";
      ctx.beginPath();
      ctx.arc(proj.x, proj.y, 6, 0, Math.PI * 2);
      ctx.fill();
    } else if (proj.type === "brick") {
      ctx.fillStyle = "#8b4513";
      ctx.fillRect(proj.x - 4, proj.y - 4, 8, 8);
    } else if (proj.type === "chain") {
      ctx.strokeStyle = "#888888";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(proj.x, proj.y, 5, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(proj.x, proj.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  
  // Draw XP drops
  for (const xp of xp_drops) {
    ctx.fillStyle = "#ffff00";
    ctx.beginPath();
    ctx.arc(xp.x, xp.y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ff00ff";
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

// ===== MAIN LOOP =====
let last_time = performance.now();
function game_loop() {
  const now = performance.now();
  let delta = (now - last_time) / 1000;
  last_time = now;
  
  if (delta > 0.1) delta = 0.1;
  
  if (state.mode === "title") {
    state.title_elapsed += delta;
    if (state.autoplay && state.title_elapsed > TITLE_SCREEN_DT) {
      start_run();
    }
    draw();
  } else if (state.mode === "running") {
    update(FIXED_DT);
    draw();
  } else if (state.mode === "ended") {
    draw();
  }
  
  window.__state = get_state_snapshot();
  requestAnimationFrame(game_loop);
}

window.__state = get_state_snapshot();
requestAnimationFrame(game_loop);

if (get_param("autoplay") === "1") {
  state.mode = "title";
  state.title_elapsed = 0;
}

// Allow number key selection for level-up choices
document.addEventListener("keydown", (e) => {
  if (state.level_up_pending) {
    const num = parseInt(e.key);
    if (num >= 1 && num <= 3) {
      handle_level_up_input(num - 1);
      e.preventDefault();
    }
  }
});
