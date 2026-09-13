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
    scale: 1.18,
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
  banner: {
    name: "Banner",
    base_damage: 6,
    base_cooldown: 0.8,
    orbit_distance: 60,
    orbit_speed: 3.0,
    knockback: 120,
    range: 50,
    scale: 1.14,
  },
  megaphone: {
    name: "Megaphone",
    base_damage: 4,
    base_cooldown: 0.1,
    aura_radius: 100,
    knockback: 80,
    scale: 1.15,
  },
  paint_bomb: {
    name: "Paint bomb",
    base_damage: 3,
    base_cooldown: 1.5,
    speed: 200,
    zone_radius: 40,
    zone_duration: 4.0,
    zone_count: 3,
    scale: 1.14,
  },
  smoke_grenade: {
    name: "Smoke grenade",
    base_damage: 1,
    base_cooldown: 2.0,
    speed: 180,
    zone_radius: 80,
    zone_duration: 3.0,
    zone_count: 2,
    scale: 1.13,
  },
  solidarity_bloc: {
    name: "Solidarity bloc",
    base_damage: 1,
    base_cooldown: 3.0,
    ally_speed: 150,
    ally_range: 40,
    ally_size: 8,
    scale: 1.19,
  },
  sound_system: {
    name: "Sound system",
    base_damage: 0,
    base_cooldown: 0.5,
    aura_radius: 150,
    cooldown_reduction: 0.75,
    scale: 1.16,
  },
  flare: {
    name: "Flare",
    base_damage: 20,
    base_cooldown: 2.0,
    range: 250,
    scale: 1.17,
  },
  // EVOLUTIONS
  sweep: {
    name: "Sweep",
    base_damage: 12,
    base_cooldown: 0.35,
    speed: 400,
    knockback: 180,
    range: 120,
    stun_duration: 0.3,
    scale: 1.18,
  },
  firewall: {
    name: "Firewall",
    base_damage: 10,
    base_cooldown: 1.0,
    speed: 200,
    line_length: 200,
    line_width: 60,
    pool_damage: 8,
    pool_duration: 4.0,
    scale: 1.15,
  },
  bloc_formation: {
    name: "Bloc formation",
    base_damage: 8,
    base_cooldown: 0.6,
    orbit_distance: 80,
    orbit_speed: 4.0,
    knockback: 140,
    range: 60,
    banner_count: 3,
    scale: 1.14,
  },
  sound_cannon: {
    name: "Sound cannon",
    base_damage: 6,
    base_cooldown: 0.08,
    aura_radius: 200,
    knockback: 150,
    stagger_strength: 0.8,
    scale: 1.15,
  },
  mass_mobilisation: {
    name: "Mass mobilisation",
    base_damage: 2,
    base_cooldown: 2.5,
    ally_speed: 160,
    ally_range: 45,
    ally_size: 9,
    immortal: true,
    scale: 1.19,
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
    elite: false,
  },
  torchbearer: {
    name: "Torchbearer",
    hp: 50,
    damage: 8,
    speed: 80,
    size: 14,
    color: "#2d5a7d",
    xp_value: 20,
    elite: false,
  },
  troll: {
    name: "Troll",
    hp: 8,
    damage: 3,
    speed: 220,
    size: 6,
    color: "#0d2d3d",
    xp_value: 5,
    elite: false,
  },
  suit: {
    name: "Suit",
    hp: 60,
    damage: 0,
    speed: 100,
    size: 16,
    color: "#1a3a6d",
    xp_value: 25,
    elite: true,
    buffs_nearby: true,
    buff_radius: 120,
    buff_damage: 1.3,
  },
  propagandist: {
    name: "Propagandist",
    hp: 40,
    damage: 6,
    speed: 120,
    size: 13,
    color: "#4a7abd",
    xp_value: 15,
    elite: true,
    ranged: true,
    projectile_cooldown: 1.2,
    projectile_speed: 200,
    projectile_range: 150,
  },
  kettle: {
    name: "Kettle",
    hp: 80,
    damage: 2,
    speed: 60,
    size: 18,
    color: "#0d1a3d",
    xp_value: 30,
    elite: true,
    blocks_movement: true,
  },
  nipster: {
    name: "Nipster",
    hp: 25,
    damage: 6,
    speed: 240,
    size: 11,
    color: "#1a3a6d",
    xp_value: 15,
    elite: false,
    hidden: true,
    reveal_damage_threshold: 5,
    convert_radius: 80,
  },
};

// ===== PASSIVE CONFIGS WITH REAL EFFECTS =====
const PASSIVE_CONFIGS = {
  steel_toecaps: {
    name: "Steel toecaps",
    effect: "damage",
    damage_multiplier: 1.2,
  },
  running_shoes: {
    name: "Running shoes",
    effect: "speed",
    speed_multiplier: 1.2,
  },
  black_bloc_mask: {
    name: "Black bloc mask",
    effect: "armor",
    armor_reduction: 0.8,
    acquire_distance_multiplier: 1.3,
  },
  affinity_group: {
    name: "Affinity group",
    effect: "projectiles",
    projectile_multiplier: 1.5,
  },
  adrenaline: {
    name: "Adrenaline",
    effect: "cooldown",
    cooldown_reduction: 0.8,
  },
  spray_paint: {
    name: "Spray paint",
    effect: "area",
    area_multiplier: 1.3,
  },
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
  evolutions: [],
  enemies: [],
  bystanders: [],
  allies: [],
  chests: [],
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
const aura_zones = [];
const slow_zones = [];
const smoke_zones = [];
const enemy_projectiles = [];
const xp_drops = [];
const orbiting_banners = [];
const sound_system_zones = [];
const stun_effects = [];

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
    const look_ahead = 0.2;
    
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
    const notes = [82, 110, 146, 196];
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
    bystanders: state.bystanders.length,
    passives: state.passives,
    evolutions: state.evolutions,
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
    else if (state.level_up_pending) handle_level_up_input(-1);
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
  
  const new_weapons = Object.keys(WEAPON_CONFIGS).filter(w => !state.weapons.includes(w) && !state.evolutions.includes(w));
  if (new_weapons.length > 0) {
    const weapon = new_weapons[Math.floor(Math.random() * new_weapons.length)];
    choices.push({ type: "new_weapon", name: WEAPON_CONFIGS[weapon].name, weapon: weapon });
  }
  
  for (const weapon of state.weapons) {
    if (state.weapon_levels[weapon] < 8) {
      choices.push({ type: "level_up", name: WEAPON_CONFIGS[weapon].name + " +1", weapon: weapon });
    }
  }
  
  const new_passives = Object.keys(PASSIVE_CONFIGS).filter(p => !state.passives.includes(p));
  if (new_passives.length > 0) {
    const passive = new_passives[Math.floor(Math.random() * new_passives.length)];
    choices.push({ type: "new_passive", name: PASSIVE_CONFIGS[passive].name, passive: passive });
  }
  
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

function try_evolve(weapon) {
  if (state.weapon_levels[weapon] !== 8) return false;
  
  const evolutions = {
    baseball_bat: { passive: "steel_toecaps", evolved: "sweep" },
    molotov: { passive: "spray_paint", evolved: "firewall" },
    banner: { passive: "affinity_group", evolved: "bloc_formation" },
    megaphone: { passive: "adrenaline", evolved: "sound_cannon" },
    solidarity_bloc: { passive: "black_bloc_mask", evolved: "mass_mobilisation" },
  };
  
  const evo = evolutions[weapon];
  if (!evo) return false;
  if (!state.passives.includes(evo.passive)) return false;
  
  return evo;
}

function apply_evolution(weapon, evolution_info) {
  if (state.evolutions.includes(evolution_info.evolved)) return;
  
  state.weapons.splice(state.weapons.indexOf(weapon), 1);
  state.weapons.push(evolution_info.evolved);
  state.weapon_levels[evolution_info.evolved] = 8;
  state.weapon_timers[evolution_info.evolved] = 0;
  state.evolutions.push(evolution_info.evolved);
}

function get_weapon_damage(weapon) {
  const cfg = WEAPON_CONFIGS[weapon];
  const level = state.weapon_levels[weapon] || 1;
  let damage = cfg.base_damage * Math.pow(cfg.scale, level - 1);
  
  if (state.passives.includes("steel_toecaps")) {
    damage *= PASSIVE_CONFIGS.steel_toecaps.damage_multiplier;
  }
  
  return damage;
}

function get_weapon_cooldown(weapon) {
  const cfg = WEAPON_CONFIGS[weapon];
  const level = state.weapon_levels[weapon] || 1;
  let cooldown = cfg.base_cooldown / Math.pow(1.12, level - 1);
  
  if (state.passives.includes("adrenaline")) {
    cooldown *= PASSIVE_CONFIGS.adrenaline.cooldown_reduction;
  }
  
  for (const zone of sound_system_zones) {
    const dx = state.player.x - zone.x;
    const dy = state.player.y - zone.y;
    const dist = Math.sqrt(dx*dx + dy*dy);
    if (dist < zone.radius) {
      cooldown *= WEAPON_CONFIGS.sound_system.cooldown_reduction;
      break;
    }
  }
  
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
  state.evolutions = [];
  state.player.hp = state.player.max_hp;
  state.player.x = GAME_WIDTH / 2;
  state.player.y = GAME_HEIGHT / 2;
  state.player.vx = 0;
  state.player.vy = 0;
  state.enemies = [];
  state.bystanders = [];
  state.allies = [];
  state.chests = [];
  projectiles.length = 0;
  fire_pools.length = 0;
  slow_zones.length = 0;
  smoke_zones.length = 0;
  aura_zones.length = 0;
  sound_system_zones.length = 0;
  enemy_projectiles.length = 0;
  xp_drops.length = 0;
  orbiting_banners.length = 0;
  stun_effects.length = 0;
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
  } else if (weapon_type === "sweep") {
    // Evolved baseball bat: wide arc with stun
    const arc_angles = 5;
    for (let i = 0; i < arc_angles; i++) {
      const offset = (i - arc_angles / 2) * 0.3;
      projectiles.push({
        type: weapon_type,
        x: state.player.x,
        y: state.player.y,
        vx: Math.cos(angle + offset) * cfg.speed,
        vy: Math.sin(angle + offset) * cfg.speed,
        lifetime: 0.8,
        damage: damage,
        knockback: cfg.knockback,
        range: cfg.range,
        stun_duration: cfg.stun_duration,
      });
    }
  } else if (weapon_type === "brick") {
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
  } else if (weapon_type === "firewall") {
    // Evolved molotov: burning line
    const line_len = cfg.line_length;
    const steps = 5;
    for (let i = 0; i < steps; i++) {
      const dist = (line_len / steps) * (i + 1);
      const x = state.player.x + Math.cos(angle) * dist;
      const y = state.player.y + Math.sin(angle) * dist;
      
      fire_pools.push({
        x: x,
        y: y,
        radius: cfg.line_width / 2,
        damage: cfg.pool_damage * Math.pow(cfg.scale, state.weapon_levels["molotov"] - 1),
        lifetime: cfg.pool_duration,
        max_lifetime: cfg.pool_duration,
      });
    }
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
  } else if (weapon_type === "banner") {
    orbiting_banners.push({
      angle: Math.random() * Math.PI * 2,
      damage: damage,
      knockback: cfg.knockback,
      range: cfg.range,
      level: state.weapon_levels[weapon_type],
    });
  } else if (weapon_type === "bloc_formation") {
    // Evolved banner: multiple orbiting banners
    for (let i = 0; i < cfg.banner_count; i++) {
      orbiting_banners.push({
        angle: (Math.PI * 2 / cfg.banner_count) * i,
        damage: damage,
        knockback: cfg.knockback,
        range: cfg.range,
        level: state.weapon_levels["banner"] || 8,
      });
    }
  } else if (weapon_type === "megaphone") {
    aura_zones.push({
      x: state.player.x,
      y: state.player.y,
      radius: cfg.aura_radius,
      damage: damage,
      knockback: cfg.knockback,
      lifetime: 0.3,
      max_lifetime: 0.3,
    });
  } else if (weapon_type === "sound_cannon") {
    // Evolved megaphone: much larger aura, hard stagger
    aura_zones.push({
      x: state.player.x,
      y: state.player.y,
      radius: cfg.aura_radius,
      damage: damage,
      knockback: cfg.knockback,
      lifetime: 0.25,
      max_lifetime: 0.25,
      stagger: true,
    });
  } else if (weapon_type === "paint_bomb") {
    const zone_count = cfg.zone_count;
    let area_mult = 1.0;
    if (state.passives.includes("spray_paint")) {
      area_mult = PASSIVE_CONFIGS.spray_paint.area_multiplier;
    }
    
    for (let i = 0; i < zone_count; i++) {
      const angle_offset = (Math.PI * 2 / zone_count) * i + (Math.random() - 0.5) * 0.5;
      const dist = 80 + Math.random() * 60;
      const x = state.player.x + Math.cos(angle_offset) * dist;
      const y = state.player.y + Math.sin(angle_offset) * dist;
      
      slow_zones.push({
        x: x,
        y: y,
        radius: cfg.zone_radius * area_mult,
        duration: cfg.zone_duration,
        max_duration: cfg.zone_duration,
        slow_factor: 0.6,
      });
    }
  } else if (weapon_type === "smoke_grenade") {
    const zone_count = cfg.zone_count;
    for (let i = 0; i < zone_count; i++) {
      const angle_offset = (Math.PI * 2 / zone_count) * i + (Math.random() - 0.5) * 0.5;
      const dist = 60 + Math.random() * 80;
      const x = state.player.x + Math.cos(angle_offset) * dist;
      const y = state.player.y + Math.sin(angle_offset) * dist;
      
      smoke_zones.push({
        x: x,
        y: y,
        radius: cfg.zone_radius,
        duration: cfg.zone_duration,
        max_duration: cfg.zone_duration,
      });
    }
  } else if (weapon_type === "solidarity_bloc") {
    const ally_count = 2 + (state.weapon_levels[weapon_type] || 1);
    for (let i = 0; i < ally_count; i++) {
      const angle_offset = (Math.PI * 2 / ally_count) * i + (Math.random() - 0.5) * 0.3;
      const dist = cfg.ally_speed * 0.3;
      const x = state.player.x + Math.cos(angle_offset) * (dist + 40);
      const y = state.player.y + Math.sin(angle_offset) * (dist + 40);
      
      state.allies.push({
        x: x,
        y: y,
        vx: 0,
        vy: 0,
        hp: 20,
        max_hp: 20,
        speed: cfg.ally_speed,
        size: cfg.ally_size,
        range: cfg.ally_range,
        damage: damage * 0.6,
      });
    }
  } else if (weapon_type === "mass_mobilisation") {
    // Evolved solidarity bloc: immortal allies
    const ally_count = 2 + (state.weapon_levels["solidarity_bloc"] || 1);
    for (let i = 0; i < ally_count; i++) {
      const angle_offset = (Math.PI * 2 / ally_count) * i + (Math.random() - 0.5) * 0.3;
      const dist = cfg.ally_speed * 0.3;
      const x = state.player.x + Math.cos(angle_offset) * (dist + 40);
      const y = state.player.y + Math.sin(angle_offset) * (dist + 40);
      
      state.allies.push({
        x: x,
        y: y,
        vx: 0,
        vy: 0,
        hp: cfg.immortal ? 9999 : 20,
        max_hp: cfg.immortal ? 9999 : 20,
        speed: cfg.ally_speed,
        size: cfg.ally_size,
        range: cfg.ally_range,
        damage: damage * 0.6,
        immortal: cfg.immortal,
      });
    }
  } else if (weapon_type === "sound_system") {
    sound_system_zones.push({
      x: state.player.x,
      y: state.player.y,
      radius: cfg.aura_radius,
      lifetime: 1.0,
      max_lifetime: 1.0,
    });
  } else if (weapon_type === "flare") {
    if (state.enemies.length > 0) {
      for (let i = 0; i < 3; i++) {
        const enemy = state.enemies[Math.floor(Math.random() * state.enemies.length)];
        if (enemy) {
          enemy.hp -= damage;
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
    }
  }
}

function spawn_enemy(type, x, y) {
  const cfg = ENEMY_CONFIGS[type];
  const enemy = {
    type: type,
    x: x,
    y: y,
    vx: 0,
    vy: 0,
    hp: cfg.hp,
    max_hp: cfg.hp,
  };
  
  if (cfg.ranged) {
    enemy.projectile_cooldown = cfg.projectile_cooldown;
  }
  
  if (type === "nipster") {
    enemy.hidden = true;
    enemy.revealed = false;
  }
  
  state.enemies.push(enemy);
}

function spawn_bystander() {
  const x = Math.random() * (GAME_WIDTH - 60) + 30;
  const y = Math.random() * (GAME_HEIGHT - 60) + 30;
  
  state.bystanders.push({
    x: x,
    y: y,
    vx: (Math.random() - 0.5) * 40,
    vy: (Math.random() - 0.5) * 40,
    wander_timer: Math.random() * 2,
    size: 8,
  });
}

function update(dt) {
  if (state.level_up_pending) return;
  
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
  
  if (state.autoplay && state.enemies.length > 0) {
    let nearest = state.enemies[0];
    let nearest_dist = Infinity;
    for (const enemy of state.enemies) {
      const dx = enemy.x - state.player.x;
      const dy = enemy.y - state.player.y;
      const dist = dx*dx + dy*dy;
      if (dist < nearest_dist && !enemy.hidden) {
        nearest_dist = dist;
        nearest = enemy;
      }
    }
    if (nearest && !nearest.hidden) {
      const dx = state.player.x - nearest.x;
      const dy = state.player.y - nearest.y;
      const dist = Math.sqrt(dx*dx + dy*dy) + 1;
      move_x = dx / dist;
      move_y = dy / dist;
    }
  }
  
  // Apply movement
  let move_speed = state.player.speed;
  if (state.passives.includes("running_shoes")) {
    move_speed *= PASSIVE_CONFIGS.running_shoes.speed_multiplier;
  }
  
  for (const zone of slow_zones) {
    const dx = state.player.x - zone.x;
    const dy = state.player.y - zone.y;
    const dist = Math.sqrt(dx*dx + dy*dy);
    if (dist < zone.radius + state.player.size) {
      move_speed *= zone.slow_factor;
    }
  }
  
  const move_len = Math.sqrt(move_x*move_x + move_y*move_y);
  if (move_len > 0) {
    state.player.vx = (move_x / move_len) * move_speed;
    state.player.vy = (move_y / move_len) * move_speed;
    state.player.facing = Math.atan2(move_y, move_x);
  } else {
    state.player.vx = 0;
    state.player.vy = 0;
  }
  
  state.player.x += state.player.vx * dt;
  state.player.y += state.player.vy * dt;
  
  state.player.x = Math.max(state.player.size, Math.min(GAME_WIDTH - state.player.size, state.player.x));
  state.player.y = Math.max(state.player.size, Math.min(GAME_HEIGHT - state.player.size, state.player.y));
  
  // Fire weapons
  for (const weapon of state.weapons) {
    const cfg = WEAPON_CONFIGS[weapon];
    if (state.weapon_timers[weapon] <= 0) {
      fire_weapon(weapon);
      state.weapon_timers[weapon] = get_weapon_cooldown(weapon);
    }
  }
  
  // Check for evolutions and chests
  for (const chest of state.chests) {
    const dx = state.player.x - chest.x;
    const dy = state.player.y - chest.y;
    const dist = Math.sqrt(dx*dx + dy*dy);
    
    if (dist < 30) {
      // Try to apply evolution
      const evo = try_evolve(chest.weapon);
      if (evo) {
        apply_evolution(chest.weapon, evo);
      }
      state.chests.splice(state.chests.indexOf(chest), 1);
    }
  }
  
  // Update bystanders
  for (let i = state.bystanders.length - 1; i >= 0; i--) {
    const by = state.bystanders[i];
    by.wander_timer -= dt;
    
    if (by.wander_timer <= 0) {
      by.vx = (Math.random() - 0.5) * 40;
      by.vy = (Math.random() - 0.5) * 40;
      by.wander_timer = Math.random() * 2;
    }
    
    by.x += by.vx * dt;
    by.y += by.vy * dt;
    
    by.x = Math.max(by.size, Math.min(GAME_WIDTH - by.size, by.x));
    by.y = Math.max(by.size, Math.min(GAME_HEIGHT - by.size, by.y));
  }
  
  // Update allies
  for (let i = state.allies.length - 1; i >= 0; i--) {
    const ally = state.allies[i];
    
    let target = null;
    let min_dist = Infinity;
    for (const enemy of state.enemies) {
      if (enemy.hidden) continue;
      const dx = enemy.x - ally.x;
      const dy = enemy.y - ally.y;
      const dist = dx*dx + dy*dy;
      if (dist < min_dist) {
        min_dist = dist;
        target = enemy;
      }
    }
    
    if (target) {
      const dx = target.x - ally.x;
      const dy = target.y - ally.y;
      const dist = Math.sqrt(dx*dx + dy*dy);
      if (dist > 1) {
        ally.vx += (dx / dist) * ally.speed * dt;
        ally.vy += (dy / dist) * ally.speed * dt;
      }
    }
    
    ally.vx *= 0.95;
    ally.vy *= 0.95;
    
    ally.x += ally.vx * dt;
    ally.y += ally.vy * dt;
    
    ally.x = Math.max(ally.size, Math.min(GAME_WIDTH - ally.size, ally.x));
    ally.y = Math.max(ally.size, Math.min(GAME_HEIGHT - ally.size, ally.y));
    
    for (let j = state.enemies.length - 1; j >= 0; j--) {
      const enemy = state.enemies[j];
      const dx = enemy.x - ally.x;
      const dy = enemy.y - ally.y;
      const dist = Math.sqrt(dx*dx + dy*dy);
      
      if (dist < ally.range + ENEMY_CONFIGS[enemy.type].size) {
        enemy.hp -= ally.damage * dt;
        
        if (enemy.hp <= 0) {
          state.kills += 1;
          state.xp += ENEMY_CONFIGS[enemy.type].xp_value;
          xp_drops.push({
            x: enemy.x,
            y: enemy.y,
            lifetime: 3.0,
            value: ENEMY_CONFIGS[enemy.type].xp_value,
          });
          state.enemies.splice(j, 1);
        }
      }
    }
  }
  
  // Update banner orbits
  for (let i = orbiting_banners.length - 1; i >= 0; i--) {
    const banner = orbiting_banners[i];
    banner.angle += 3.0 * dt;
    
    const orbit_dist = WEAPON_CONFIGS.banner.orbit_distance;
    const banner_x = state.player.x + Math.cos(banner.angle) * orbit_dist;
    const banner_y = state.player.y + Math.sin(banner.angle) * orbit_dist;
    
    for (let j = state.enemies.length - 1; j >= 0; j--) {
      const enemy = state.enemies[j];
      const dx = banner_x - enemy.x;
      const dy = banner_y - enemy.y;
      const dist = Math.sqrt(dx*dx + dy*dy);
      const cfg_enemy = ENEMY_CONFIGS[enemy.type];
      
      if (dist < banner.range + cfg_enemy.size) {
        enemy.hp -= banner.damage;
        
        if (dist > 0) {
          const kbx = (dx / dist) * banner.knockback;
          const kby = (dy / dist) * banner.knockback;
          enemy.vx += kbx;
          enemy.vy += kby;
        }
        
        if (enemy.hp <= 0) {
          state.kills += 1;
          state.xp += ENEMY_CONFIGS[enemy.type].xp_value;
          xp_drops.push({
            x: enemy.x,
            y: enemy.y,
            lifetime: 3.0,
            value: ENEMY_CONFIGS[enemy.type].xp_value,
          });
          
          // Elite drops chest
          if (ENEMY_CONFIGS[enemy.type].elite) {
            state.chests.push({
              x: enemy.x,
              y: enemy.y,
              lifetime: 10.0,
              weapon: enemy.type === "suit" ? "banner" : (enemy.type === "propagandist" ? "megaphone" : "solidarity_bloc"),
            });
          }
          
          state.enemies.splice(j, 1);
        }
      }
    }
  }
  
  // Update megaphone/sound cannon auras
  for (let i = aura_zones.length - 1; i >= 0; i--) {
    const aura = aura_zones[i];
    aura.lifetime -= dt;
    
    for (const enemy of state.enemies) {
      const dx = enemy.x - aura.x;
      const dy = enemy.y - aura.y;
      const dist = Math.sqrt(dx*dx + dy*dy);
      const cfg_enemy = ENEMY_CONFIGS[enemy.type];
      
      if (dist < aura.radius + cfg_enemy.size) {
        enemy.hp -= aura.damage * dt;
        
        if (dist > 0) {
          const stagger_force = aura.stagger ? 2.0 : 0.5;
          const kbx = (dx / dist) * aura.knockback * stagger_force;
          const kby = (dy / dist) * aura.knockback * stagger_force;
          enemy.vx += kbx * dt;
          enemy.vy += kby * dt;
          
          if (aura.stagger) {
            stun_effects.push({
              enemy_idx: state.enemies.indexOf(enemy),
              duration: 0.1,
            });
          }
        }
        
        if (enemy.hp <= 0) {
          state.kills += 1;
          state.xp += ENEMY_CONFIGS[enemy.type].xp_value;
          xp_drops.push({
            x: enemy.x,
            y: enemy.y,
            lifetime: 3.0,
            value: ENEMY_CONFIGS[enemy.type].xp_value,
          });
          
          if (ENEMY_CONFIGS[enemy.type].elite) {
            state.chests.push({
              x: enemy.x,
              y: enemy.y,
              lifetime: 10.0,
              weapon: enemy.type === "suit" ? "banner" : (enemy.type === "propagandist" ? "megaphone" : "solidarity_bloc"),
            });
          }
          
          state.enemies.splice(state.enemies.indexOf(enemy), 1);
        }
      }
    }
    
    if (aura.lifetime <= 0) {
      aura_zones.splice(i, 1);
    }
  }
  
  // Update projectiles (with stun handling)
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const proj = projectiles[i];
    proj.x += proj.vx * dt;
    proj.y += proj.vy * dt;
    proj.lifetime -= dt;
    
    for (let j = state.enemies.length - 1; j >= 0; j--) {
      const enemy = state.enemies[j];
      const dx = proj.x - enemy.x;
      const dy = proj.y - enemy.y;
      const dist = Math.sqrt(dx*dx + dy*dy);
      const cfg = ENEMY_CONFIGS[enemy.type];
      
      if (dist < proj.range + cfg.size) {
        if (proj.type === "chain") {
          if (proj.hit_enemies.has(j)) continue;
          proj.hit_enemies.add(j);
        }
        
        if (enemy.type === "nipster" && enemy.hidden) {
          enemy.hidden = false;
          enemy.revealed = true;
        }
        
        enemy.hp -= proj.damage;
        
        if (dist > 0 && proj.knockback) {
          const kbx = (dx / dist) * proj.knockback;
          const kby = (dy / dist) * proj.knockback;
          enemy.vx += kbx;
          enemy.vy += kby;
        }
        
        if (proj.stun_duration) {
          stun_effects.push({
            enemy_idx: j,
            duration: proj.stun_duration,
          });
        }
        
        if (!proj.pierces) {
          projectiles.splice(i, 1);
        }
        
        if (enemy.hp <= 0) {
          state.kills += 1;
          state.xp += ENEMY_CONFIGS[enemy.type].xp_value;
          xp_drops.push({
            x: enemy.x,
            y: enemy.y,
            lifetime: 3.0,
            value: ENEMY_CONFIGS[enemy.type].xp_value,
          });
          
          if (ENEMY_CONFIGS[enemy.type].elite) {
            state.chests.push({
              x: enemy.x,
              y: enemy.y,
              lifetime: 10.0,
              weapon: enemy.type === "suit" ? "banner" : (enemy.type === "propagandist" ? "megaphone" : "solidarity_bloc"),
            });
          }
          
          state.enemies.splice(j, 1);
        }
        break;
      }
    }
    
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
          
          if (ENEMY_CONFIGS[enemy.type].elite) {
            state.chests.push({
              x: enemy.x,
              y: enemy.y,
              lifetime: 10.0,
              weapon: enemy.type === "suit" ? "banner" : (enemy.type === "propagandist" ? "megaphone" : "solidarity_bloc"),
            });
          }
          
          state.enemies.splice(state.enemies.indexOf(enemy), 1);
        }
      }
    }
    
    if (pool.lifetime <= 0) {
      fire_pools.splice(i, 1);
    }
  }
  
  // Update slow/smoke zones
  for (let i = slow_zones.length - 1; i >= 0; i--) {
    slow_zones[i].duration -= dt;
    if (slow_zones[i].duration <= 0) slow_zones.splice(i, 1);
  }
  
  for (let i = smoke_zones.length - 1; i >= 0; i--) {
    smoke_zones[i].duration -= dt;
    if (smoke_zones[i].duration <= 0) smoke_zones.splice(i, 1);
  }
  
  for (let i = sound_system_zones.length - 1; i >= 0; i--) {
    sound_system_zones[i].lifetime -= dt;
    if (sound_system_zones[i].lifetime <= 0) sound_system_zones.splice(i, 1);
  }
  
  // Update chests
  for (let i = state.chests.length - 1; i >= 0; i--) {
    state.chests[i].lifetime -= dt;
    if (state.chests[i].lifetime <= 0) state.chests.splice(i, 1);
  }
  
  // Update stun effects
  for (let i = stun_effects.length - 1; i >= 0; i--) {
    stun_effects[i].duration -= dt;
    if (stun_effects[i].duration <= 0) stun_effects.splice(i, 1);
  }
  
  // Update XP drops
  for (let i = xp_drops.length - 1; i >= 0; i--) {
    const xp = xp_drops[i];
    xp.lifetime -= dt;
    
    const dx = state.player.x - xp.x;
    const dy = state.player.y - xp.y;
    const dist = Math.sqrt(dx*dx + dy*dy);
    
    if (dist < 100) {
      xp.x += (dx / dist) * 300 * dt;
      xp.y += (dy / dist) * 300 * dt;
    }
    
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
    
    // Check stun
    let stunned = false;
    for (const stun of stun_effects) {
      if (stun.enemy_idx === i) {
        stunned = true;
        break;
      }
    }
    
    if (stunned) {
      enemy.vx *= 0.5;
      enemy.vy *= 0.5;
      continue;
    }
    
    let in_smoke = false;
    for (const zone of smoke_zones) {
      const dx = enemy.x - zone.x;
      const dy = enemy.y - zone.y;
      const dist = Math.sqrt(dx*dx + dy*dy);
      if (dist < zone.radius + cfg.size) {
        in_smoke = true;
        break;
      }
    }
    
    let move_speed = cfg.speed;
    
    // Black bloc mask increases acquisition distance
    let acquire_multiplier = 1.0;
    if (state.passives.includes("black_bloc_mask")) {
      acquire_multiplier = PASSIVE_CONFIGS.black_bloc_mask.acquire_distance_multiplier;
    }
    
    for (const other of state.enemies) {
      if (other.type === "suit") {
        const dx = enemy.x - other.x;
        const dy = enemy.y - other.y;
        const dist = Math.sqrt(dx*dx + dy*dy);
        if (dist < ENEMY_CONFIGS.suit.buff_radius) {
          move_speed *= 1.2;
          enemy.hp_regen = (enemy.hp_regen || 0) + 0.5 * dt;
          if (enemy.hp_regen >= 1) {
            enemy.hp = Math.min(enemy.max_hp, enemy.hp + 1);
            enemy.hp_regen = 0;
          }
        }
      }
    }
    
    for (const zone of slow_zones) {
      const dx = enemy.x - zone.x;
      const dy = enemy.y - zone.y;
      const dist = Math.sqrt(dx*dx + dy*dy);
      if (dist < zone.radius + cfg.size) {
        move_speed *= zone.slow_factor;
      }
    }
    
    if (enemy.type === "nipster" && enemy.hidden && !in_smoke) {
      for (let j = state.bystanders.length - 1; j >= 0; j--) {
        const by = state.bystanders[j];
        const dx = by.x - enemy.x;
        const dy = by.y - enemy.y;
        const dist = Math.sqrt(dx*dx + dy*dy);
        if (dist < cfg.convert_radius) {
          spawn_enemy("skinhead_goon", by.x, by.y);
          state.bystanders.splice(j, 1);
        }
      }
    }
    
    if (!in_smoke && state.enemies.length > 0 && !enemy.hidden) {
      const dx = state.player.x - enemy.x;
      const dy = state.player.y - enemy.y;
      const dist = Math.sqrt(dx*dx + dy*dy);
      const acquire_dist = 300 * acquire_multiplier;
      
      if (dist > 1 && dist < acquire_dist * 2) {
        enemy.vx += (dx / dist) * move_speed * dt;
        enemy.vy += (dy / dist) * move_speed * dt;
      }
    } else if (enemy.hidden) {
      if (!enemy.wander_dir) {
        enemy.wander_dir = Math.random() * Math.PI * 2;
      }
      enemy.vx += Math.cos(enemy.wander_dir) * cfg.speed * 0.3 * dt;
      enemy.vy += Math.sin(enemy.wander_dir) * cfg.speed * 0.3 * dt;
    } else {
      if (!enemy.wander_dir) {
        enemy.wander_dir = Math.random() * Math.PI * 2;
      }
      enemy.vx += Math.cos(enemy.wander_dir) * cfg.speed * 0.3 * dt;
      enemy.vy += Math.sin(enemy.wander_dir) * cfg.speed * 0.3 * dt;
    }
    
    enemy.vx *= 0.95;
    enemy.vy *= 0.95;
    
    for (const other of state.enemies) {
      if (other.type === "kettle" && other !== enemy) {
        const dx = enemy.x - other.x;
        const dy = enemy.y - other.y;
        const dist = Math.sqrt(dx*dx + dy*dy);
        const min_dist = cfg.size + ENEMY_CONFIGS.kettle.size;
        if (dist < min_dist) {
          const push_x = (dx / dist) * (min_dist - dist);
          const push_y = (dy / dist) * (min_dist - dist);
          enemy.x += push_x * 0.5;
          enemy.y += push_y * 0.5;
        }
      }
    }
    
    enemy.x += enemy.vx * dt;
    enemy.y += enemy.vy * dt;
    
    enemy.x = Math.max(cfg.size, Math.min(GAME_WIDTH - cfg.size, enemy.x));
    enemy.y = Math.max(cfg.size, Math.min(GAME_HEIGHT - cfg.size, enemy.y));
    
    if (cfg.ranged) {
      enemy.projectile_cooldown -= dt;
      if (enemy.projectile_cooldown <= 0) {
        const dx = state.player.x - enemy.x;
        const dy = state.player.y - enemy.y;
        const dist = Math.sqrt(dx*dx + dy*dy);
        if (dist < 400) {
          enemy_projectiles.push({
            x: enemy.x,
            y: enemy.y,
            vx: (dx / dist) * cfg.projectile_speed,
            vy: (dy / dist) * cfg.projectile_speed,
            lifetime: 5.0,
            damage: cfg.damage,
            range: cfg.projectile_range,
          });
          enemy.projectile_cooldown = cfg.projectile_cooldown;
        }
      }
    }
    
    const px_dx = enemy.x - state.player.x;
    const px_dy = enemy.y - state.player.y;
    const px_dist = Math.sqrt(px_dx*px_dx + px_dy*px_dy);
    
    let armor_reduction = 1.0;
    if (state.passives.includes("black_bloc_mask")) {
      armor_reduction = PASSIVE_CONFIGS.black_bloc_mask.armor_reduction;
    }
    
    if (px_dist < state.player.size + cfg.size && cfg.damage > 0) {
      state.player.hp -= cfg.damage * dt * armor_reduction;
      if (state.player.hp <= 0) {
        state.alive = false;
        state.mode = "ended";
      }
    }
  }
  
  // Update enemy projectiles
  for (let i = enemy_projectiles.length - 1; i >= 0; i--) {
    const proj = enemy_projectiles[i];
    proj.x += proj.vx * dt;
    proj.y += proj.vy * dt;
    proj.lifetime -= dt;
    
    const dx = proj.x - state.player.x;
    const dy = proj.y - state.player.y;
    const dist = Math.sqrt(dx*dx + dy*dy);
    
    let armor_reduction = 1.0;
    if (state.passives.includes("black_bloc_mask")) {
      armor_reduction = PASSIVE_CONFIGS.black_bloc_mask.armor_reduction;
    }
    
    if (dist < proj.range + state.player.size) {
      state.player.hp -= proj.damage * armor_reduction;
      enemy_projectiles.splice(i, 1);
      if (state.player.hp <= 0) {
        state.alive = false;
        state.mode = "ended";
      }
    } else if (proj.lifetime <= 0 || proj.x < -100 || proj.x > GAME_WIDTH + 100 || proj.y < -100 || proj.y > GAME_HEIGHT + 100) {
      enemy_projectiles.splice(i, 1);
    }
  }
  
  // Spawn waves
  state.wave_spawn_timer -= dt;
  if (state.wave_spawn_timer <= 0) {
    const wave_size = Math.min(2 + Math.floor(state.elapsed / 10), 12);
    const enemy_types = ["skinhead_goon", "torchbearer", "troll", "suit", "propagandist", "kettle", "nipster"];
    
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
  
  if (state.bystanders.length < 20 && Math.random() < 0.02) {
    spawn_bystander();
  }
  
  if (state.passives.includes("flyer_drop")) {
    for (let i = state.enemies.length - 1; i >= 0; i--) {
      const enemy = state.enemies[i];
      const cfg = ENEMY_CONFIGS[enemy.type];
      if (cfg.hp <= 15 && Math.random() < 0.05 * dt) {
        state.allies.push({
          x: enemy.x,
          y: enemy.y,
          vx: 0,
          vy: 0,
          hp: 15,
          max_hp: 15,
          speed: 120,
          size: 8,
          range: 35,
          damage: 3,
        });
        state.enemies.splice(i, 1);
      }
    }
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
  // Draw slow zones
  for (const zone of slow_zones) {
    const alpha = zone.duration / zone.max_duration;
    ctx.fillStyle = `rgba(100, 100, 200, ${alpha * 0.3})`;
    ctx.beginPath();
    ctx.arc(zone.x, zone.y, zone.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(100, 100, 200, ${alpha})`;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  
  // Draw smoke zones
  for (const zone of smoke_zones) {
    const alpha = zone.duration / zone.max_duration;
    ctx.fillStyle = `rgba(150, 150, 150, ${alpha * 0.4})`;
    ctx.beginPath();
    ctx.arc(zone.x, zone.y, zone.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(200, 200, 200, ${alpha})`;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  
  // Draw sound system zones
  for (const zone of sound_system_zones) {
    const alpha = zone.lifetime / zone.max_lifetime;
    ctx.strokeStyle = `rgba(0, 255, 255, ${alpha})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(zone.x, zone.y, zone.radius, 0, Math.PI * 2);
    ctx.stroke();
  }
  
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
  
  // Draw aura zones
  for (const aura of aura_zones) {
    const alpha = aura.lifetime / aura.max_lifetime;
    ctx.strokeStyle = `rgba(255, 200, 0, ${alpha})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(aura.x, aura.y, aura.radius, 0, Math.PI * 2);
    ctx.stroke();
  }
  
  // Draw chests
  for (const chest of state.chests) {
    ctx.fillStyle = "#ffcc00";
    ctx.fillRect(chest.x - 12, chest.y - 12, 24, 24);
    ctx.strokeStyle = "#ff8800";
    ctx.lineWidth = 2;
    ctx.strokeRect(chest.x - 12, chest.y - 12, 24, 24);
    ctx.fillStyle = "#ff8800";
    ctx.fillRect(chest.x - 8, chest.y - 6, 16, 4);
  }
  
  // Draw bystanders
  for (const by of state.bystanders) {
    ctx.fillStyle = "#888888";
    ctx.beginPath();
    ctx.arc(by.x, by.y, by.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#555555";
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  
  // Draw allies
  for (const ally of state.allies) {
    ctx.fillStyle = "#00ff00";
    ctx.beginPath();
    ctx.arc(ally.x, ally.y, ally.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#00aa00";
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
  
  // Draw orbiting banners
  for (const banner of orbiting_banners) {
    const orbit_dist = WEAPON_CONFIGS.banner.orbit_distance;
    const banner_x = state.player.x + Math.cos(banner.angle) * orbit_dist;
    const banner_y = state.player.y + Math.sin(banner.angle) * orbit_dist;
    
    ctx.fillStyle = "#ff0000";
    ctx.fillRect(banner_x - 8, banner_y - 12, 16, 24);
    ctx.strokeStyle = "#000000";
    ctx.lineWidth = 2;
    ctx.strokeRect(banner_x - 8, banner_y - 12, 16, 24);
  }
  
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
  ctx.fillText("Allies: " + state.allies.length, 20, 160);
  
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
  for (let idx = 0; idx < state.enemies.length; idx++) {
    const enemy = state.enemies[idx];
    const cfg = ENEMY_CONFIGS[enemy.type];
    
    // Check stun
    let stunned = false;
    for (const stun of stun_effects) {
      if (stun.enemy_idx === idx) {
        stunned = true;
        break;
      }
    }
    
    if (enemy.type === "nipster" && enemy.hidden) {
      ctx.fillStyle = "#888888";
    } else {
      ctx.fillStyle = cfg.color;
    }
    
    ctx.beginPath();
    ctx.arc(enemy.x, enemy.y, cfg.size, 0, Math.PI * 2);
    ctx.fill();
    
    if (stunned) {
      ctx.strokeStyle = "#ffff00";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(enemy.x, enemy.y, cfg.size + 5, 0, Math.PI * 2);
      ctx.stroke();
    }
    
    if (enemy.type === "suit") {
      ctx.strokeStyle = "rgba(255, 200, 0, 0.3)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(enemy.x, enemy.y, cfg.buff_radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    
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
  
  // Draw enemy projectiles
  for (const proj of enemy_projectiles) {
    ctx.fillStyle = "#ff4444";
    ctx.beginPath();
    ctx.arc(proj.x, proj.y, 3, 0, Math.PI * 2);
    ctx.fill();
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

document.addEventListener("keydown", (e) => {
  if (state.level_up_pending) {
    const num = parseInt(e.key);
    if (num >= 1 && num <= 3) {
      handle_level_up_input(num - 1);
      e.preventDefault();
    }
  }
});
