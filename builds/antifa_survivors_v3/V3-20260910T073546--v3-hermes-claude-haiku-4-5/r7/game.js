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
    knockback: 100,
    range: 300,
    scale: 1.16,
  },
  molotov: {
    name: "Molotov cocktail",
    base_damage: 8,
    base_cooldown: 1.2,
    speed: 250,
    pool_damage: 5,
    pool_duration: 3,
    pool_radius: 40,
    scale: 1.15,
  },
  chain: {
    name: "Chain",
    base_damage: 15,
    base_cooldown: 1.0,
    speed: 350,
    knockback: 120,
    range: 250,
    scale: 1.17,
  },
  banner: {
    name: "Banner",
    base_damage: 6,
    base_cooldown: 0.8,
    orbit_distance: 60,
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
    zone_radius: 40,
    zone_duration: 4,
    slow_factor: 0.6,
    scale: 1.14,
  },
  smoke_grenade: {
    name: "Smoke grenade",
    base_damage: 1,
    base_cooldown: 2.0,
    zone_radius: 80,
    zone_duration: 3,
    scale: 1.13,
  },
  flare: {
    name: "Flare",
    base_damage: 20,
    base_cooldown: 3.0,
    strike_count: 3,
    scale: 1.17,
  },
  solidarity_bloc: {
    name: "Solidarity bloc",
    base_damage: 2,
    base_cooldown: 2.5,
    ally_count: 2,
    ally_speed: 150,
    ally_range: 40,
    ally_size: 9,
    scale: 1.19,
  },
  sound_system: {
    name: "Sound system",
    base_damage: 0,
    base_cooldown: 0.5,
    aura_radius: 150,
    cooldown_reduction: 0.25,
    scale: 1.16,
  },
  sweep: {
    name: "Sweep",
    base_damage: 8,
    base_cooldown: 0.35,
    speed: 400,
    knockback: 180,
    range: 100,
    stun_duration: 0.3,
    scale: 1.18,
  },
  firewall: {
    name: "Firewall",
    base_damage: 10,
    base_cooldown: 1.0,
    speed: 250,
    line_length: 150,
    line_width: 60,
    pool_damage: 6,
    pool_duration: 2.5,
    scale: 1.15,
  },
  bloc_formation: {
    name: "Bloc formation",
    base_damage: 7,
    base_cooldown: 0.7,
    orbit_distance: 60,
    banner_count: 3,
    scale: 1.14,
  },
  sound_cannon: {
    name: "Sound cannon",
    base_damage: 6,
    base_cooldown: 0.15,
    aura_radius: 200,
    knockback: 150,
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

// ===== PASSIVE CONFIGS =====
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
    armor_reduction: 0.75,
    acquire_distance_multiplier: 0.6,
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

// ===== ENEMY CONFIGS =====
const ENEMY_CONFIGS = {
  skinhead_goon: {
    name: "Skinhead goon",
    hp: 30,
    damage: 5,
    speed: 180,
    size: 12,
    xp_value: 10,
    elite: false,
    color: "#1a3a6d",
  },
  torchbearer: {
    name: "Torchbearer",
    hp: 50,
    damage: 8,
    speed: 80,
    size: 14,
    xp_value: 20,
    elite: false,
    color: "#1a3a6d",
  },
  troll: {
    name: "Troll",
    hp: 8,
    damage: 3,
    speed: 220,
    size: 6,
    xp_value: 5,
    elite: false,
    color: "#1a3a6d",
  },
  suit: {
    name: "Suit",
    hp: 60,
    damage: 0,
    speed: 100,
    size: 16,
    xp_value: 25,
    elite: true,
    buff_radius: 120,
    buff_damage_multiplier: 1.3,
    buff_regen: 0.5,
    color: "#0d1f47",
  },
  propagandist: {
    name: "Propagandist",
    hp: 40,
    damage: 6,
    speed: 120,
    size: 13,
    xp_value: 15,
    elite: true,
    projectile_cooldown: 1.2,
    projectile_speed: 200,
    projectile_range: 150,
    color: "#1a3a6d",
  },
  kettle: {
    name: "Kettle",
    hp: 80,
    damage: 2,
    speed: 60,
    size: 18,
    xp_value: 30,
    elite: false,
    color: "#1a3a6d",
  },
  nipster: {
    name: "Nipster",
    hp: 25,
    damage: 6,
    speed: 240,
    size: 11,
    xp_value: 15,
    elite: false,
    hidden_speed: 50,
    convert_radius: 80,
    color: "#1a3a6d",
    hidden_color: "#cccccc",
  },
  der_redner: {
    name: "Der Redner",
    hp: 150,
    damage: 3,
    speed: 40,
    size: 20,
    xp_value: 100,
    boss: true,
    color: "#0d1f47",
    podium_hp: 50,
    spawn_cooldown: 2.0,
    spawn_count: 3,
  },
  die_funktionaerin: {
    name: "Die Funktionärin",
    hp: 100,
    damage: 0,
    speed: 120,
    size: 18,
    xp_value: 100,
    boss: true,
    color: "#0d1f47",
    buff_radius: 200,
    buff_frequency: 2.0,
    reposition_radius: 150,
  },
};

// ===== EVOLUTION MAP =====
const EVOLUTION_MAP = {
  baseball_bat: { passive: "steel_toecaps", evolved: "sweep" },
  molotov: { passive: "spray_paint", evolved: "firewall" },
  banner: { passive: "affinity_group", evolved: "bloc_formation" },
  megaphone: { passive: "adrenaline", evolved: "sound_cannon" },
  solidarity_bloc: { passive: "black_bloc_mask", evolved: "mass_mobilisation" },
};

// ===== STAGE CONFIGS (tuned difficulty curve) =====
const STAGES = [
  { name: "District 1: Kreuzberg", difficulty: 1, base_wave_size: 2, base_spawn_rate: 2.0, boss: "der_redner", boss_hp: 120 },
  { name: "District 2: Friedrichshain", difficulty: 2, base_wave_size: 3, base_spawn_rate: 1.8, boss: "die_funktionaerin", boss_hp: 80 },
  { name: "District 3: Neukölln", difficulty: 3, base_wave_size: 4, base_spawn_rate: 1.5, boss: "der_redner", boss_hp: 140 },
  { name: "District 4: Prenzlauer Berg", difficulty: 4, base_wave_size: 5, base_spawn_rate: 1.2, boss: "die_funktionaerin", boss_hp: 100 },
  { name: "District 5: Charlottenburg", difficulty: 5, base_wave_size: 6, base_spawn_rate: 0.9, boss: "der_redner", boss_hp: 160 },
  { name: "District 6: Mitte", difficulty: 6, base_wave_size: 7, base_spawn_rate: 0.7, boss: "die_funktionaerin", boss_hp: 120 },
];

// ===== UPGRADE WEIGHT TABLE FOR AUTOPLAY =====
const UPGRADE_WEIGHTS = {
  new_weapon: 1.0,
  level_up: 2.0,
  new_passive: 3.0,
};

// Global game state
let state = {};
let projectiles = [];
let enemy_projectiles = [];
let fire_pools = [];
let aura_zones = [];
let orbit_projectiles = [];
let stunned_enemies = {};
let particles = [];
let damage_numbers = [];
let screen_shake = 0;

function init_state() {
  state = {
    mode: "title",
    alive: true,
    kills: 0,
    level: 1,
    xp: 0,
    xp_threshold: 100,
    elapsed: 0,
    weapons: ["baseball_bat"],
    weapon_levels: { baseball_bat: 1 },
    weapon_timers: { baseball_bat: 0 },
    passives: [],
    evolutions: [],
    enemies: [],
    bystanders: [],
    allies: [],
    player: { x: GAME_WIDTH / 2, y: GAME_HEIGHT / 2, facing: 0, hp: 100, max_hp: 100, size: 12 },
    autoplay: false,
    audio: { playing: false, muted: false },
    xp_drops: [],
    chests: [],
    stage: 1,
    stage_progress: 0,
    stage_boss_hp: null,
    boss_podium_hp: null,
    boss_spawned: 0,
    boss_defeated: 0,
    ended: false,
    title_timer: 0,
    level_up_pending: false,
    level_up_choices: [],
    paused: false,
    velocity: { x: 0, y: 0 },
    nipster_count: { hidden: 0, revealed: 0 },
    boss_phase: null,
  };
  state.autoplay = get_param("autoplay") === "1";
}

function get_param(name) {
  const url = new URL(window.location);
  return url.searchParams.get(name);
}

function get_state_snapshot() {
  return {
    mode: state.mode,
    alive: state.alive,
    kills: state.kills,
    level: state.level,
    elapsed: state.elapsed,
    weapons: state.weapons,
    enemies: state.enemies.length,
    player: { x: Math.round(state.player.x), y: Math.round(state.player.y) },
    autoplay: state.autoplay,
    audio: { playing: state.audio.playing, muted: state.audio.muted },
    passives: state.passives,
    evolutions: state.evolutions,
    bystanders: state.bystanders.length,
    nipsters: { hidden: state.nipster_count.hidden, revealed: state.nipster_count.revealed },
    bosses: { spawned: state.boss_spawned, defeated: state.boss_defeated },
    stage: state.stage,
    ended: state.ended,
  };
}

window.__state = get_state_snapshot();

class PunkSynth {
  constructor(ctx) {
    this.ctx = ctx;
    this.bpm = 185;
    this.beat_ms = (60 / this.bpm) * 1000;
  }
  
  play() {
    if (this.ctx.state === "suspended") {
      this.ctx.resume().then(() => this.play_beat());
    } else {
      this.play_beat();
    }
  }
  
  play_beat() {
    this.play_kick();
    this.play_snare();
    this.play_hihat();
    this.play_bass();
  }
  
  play_kick() {
    const now = this.ctx.currentTime;
    const kick = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    kick.connect(gain);
    gain.connect(this.ctx.destination);
    kick.frequency.setValueAtTime(150, now);
    kick.frequency.exponentialRampToValueAtTime(0.01, now + 0.1);
    gain.gain.setValueAtTime(0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
    kick.start(now);
    kick.stop(now + 0.1);
  }
  
  play_snare() {
    const now = this.ctx.currentTime;
    const snare = this.ctx.createBufferSource();
    const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.15, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < buffer.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    snare.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = 1000;
    const gain = this.ctx.createGain();
    snare.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
    snare.start(now);
  }
  
  play_hihat() {
    const now = this.ctx.currentTime;
    const hihat = this.ctx.createBufferSource();
    const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.05, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < buffer.length; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.3;
    }
    hihat.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = 8000;
    const gain = this.ctx.createGain();
    hihat.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    hihat.start(now);
  }
  
  play_bass() {
    const now = this.ctx.currentTime;
    const notes = [82, 110, 146, 196];
    const note = notes[Math.floor(Math.random() * notes.length)];
    const bass = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const wave = this.ctx.createWaveShaper();
    bass.type = "square";
    bass.frequency.value = note;
    bass.connect(wave);
    wave.curve = this.make_distortion(50);
    wave.connect(gain);
    gain.connect(this.ctx.destination);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    bass.start(now);
    bass.stop(now + 0.2);
  }
  
  make_distortion(amount) {
    const samples = 44100;
    const curve = new Float32Array(samples);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = ((3 + amount) * x * 20) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }
}

let audio_ctx = null;
let synth = null;

function init_audio() {
  if (audio_ctx) return;
  audio_ctx = new (window.AudioContext || window.webkitAudioContext)();
  synth = new PunkSynth(audio_ctx);
}

function play_audio() {
  if (!audio_ctx) init_audio();
  if (synth && !state.audio.muted) {
    state.audio.playing = true;
    synth.play();
  }
}

function play_sfx(type) {
  if (!audio_ctx || state.audio.muted) return;
  const now = audio_ctx.currentTime;
  
  if (type === "hit") {
    const osc = audio_ctx.createOscillator();
    const gain = audio_ctx.createGain();
    osc.frequency.setValueAtTime(300, now);
    osc.frequency.exponentialRampToValueAtTime(100, now + 0.05);
    osc.connect(gain);
    gain.connect(audio_ctx.destination);
    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.05);
    osc.start(now);
    osc.stop(now + 0.05);
  } else if (type === "kill") {
    const notes = [200, 250, 300, 350];
    for (let i = 0; i < 3; i++) {
      const note = notes[i];
      const osc = audio_ctx.createOscillator();
      const gain = audio_ctx.createGain();
      osc.frequency.value = note;
      osc.connect(gain);
      gain.connect(audio_ctx.destination);
      gain.gain.setValueAtTime(0.05, now + i * 0.05);
      gain.gain.exponentialRampToValueAtTime(0.01, now + i * 0.05 + 0.1);
      osc.start(now + i * 0.05);
      osc.stop(now + i * 0.05 + 0.1);
    }
  } else if (type === "levelup") {
    const notes = [400, 500, 600];
    for (let i = 0; i < 3; i++) {
      const osc = audio_ctx.createOscillator();
      const gain = audio_ctx.createGain();
      osc.frequency.value = notes[i];
      osc.connect(gain);
      gain.connect(audio_ctx.destination);
      gain.gain.setValueAtTime(0.1, now + i * 0.1);
      gain.gain.exponentialRampToValueAtTime(0.01, now + i * 0.1 + 0.15);
      osc.start(now + i * 0.1);
      osc.stop(now + i * 0.1 + 0.15);
    }
  } else if (type === "boss") {
    const osc = audio_ctx.createOscillator();
    const gain = audio_ctx.createGain();
    osc.frequency.setValueAtTime(100, now);
    osc.frequency.exponentialRampToValueAtTime(200, now + 0.2);
    osc.connect(gain);
    gain.connect(audio_ctx.destination);
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.05, now + 0.2);
    osc.start(now);
    osc.stop(now + 0.2);
  }
}

function toggle_audio() {
  state.audio.muted = !state.audio.muted;
}

function spawn_particles(x, y, type, count = 8) {
  const colors = { hit: "#ff6600", kill: "#00ff00", pickup: "#ffff00" };
  const color = colors[type] || "#ffffff";
  
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 / count) * i;
    const speed = 150 + Math.random() * 100;
    particles.push({
      x: x,
      y: y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      lifetime: 0.3 + Math.random() * 0.2,
      max_lifetime: 0.5,
      color: color,
      size: 2 + Math.random() * 2,
    });
  }
}

function add_damage_number(x, y, damage) {
  damage_numbers.push({
    x: x,
    y: y,
    vx: (Math.random() - 0.5) * 50,
    vy: -50 - Math.random() * 50,
    lifetime: 0.5,
    damage: Math.round(damage),
  });
}

function screen_shake_effect(intensity) {
  screen_shake = Math.max(screen_shake, intensity);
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
    play_sfx("hit");
  } else if (weapon_type === "sweep") {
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
    play_sfx("hit");
  } else if (weapon_type === "brick") {
    let target = null;
    let min_dist = Infinity;
    for (const enemy of state.enemies) {
      if (enemy.type === "nipster" && enemy.hidden) continue;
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
      play_sfx("hit");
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
    play_sfx("hit");
  } else if (weapon_type === "firewall") {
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
    play_sfx("hit");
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
      pierces: true,
    });
    play_sfx("hit");
  } else if (weapon_type === "banner") {
    orbit_projectiles.push({
      type: weapon_type,
      angle: state.player.facing,
      damage: damage,
      knockback: cfg.knockback,
    });
  } else if (weapon_type === "megaphone") {
    aura_zones.push({
      x: state.player.x,
      y: state.player.y,
      radius: cfg.aura_radius,
      damage: damage,
      knockback: cfg.knockback,
      lifetime: 0.2,
      max_lifetime: 0.2,
    });
  } else if (weapon_type === "paint_bomb") {
    let area_mult = 1;
    if (state.passives.includes("spray_paint")) {
      area_mult = PASSIVE_CONFIGS.spray_paint.area_multiplier;
    }
    for (let i = 0; i < 3; i++) {
      const rx = (Math.random() - 0.5) * 200;
      const ry = (Math.random() - 0.5) * 200;
      const x = state.player.x + rx;
      const y = state.player.y + ry;
      aura_zones.push({
        x: x,
        y: y,
        radius: cfg.zone_radius * area_mult,
        slow_factor: cfg.slow_factor,
        lifetime: cfg.zone_duration,
        max_lifetime: cfg.zone_duration,
      });
    }
  } else if (weapon_type === "smoke_grenade") {
    let area_mult = 1;
    if (state.passives.includes("spray_paint")) {
      area_mult = PASSIVE_CONFIGS.spray_paint.area_multiplier;
    }
    for (let i = 0; i < 2; i++) {
      const rx = (Math.random() - 0.5) * 200;
      const ry = (Math.random() - 0.5) * 200;
      const x = state.player.x + rx;
      const y = state.player.y + ry;
      aura_zones.push({
        x: x,
        y: y,
        radius: cfg.zone_radius * area_mult,
        blocks_targeting: true,
        lifetime: cfg.zone_duration,
        max_lifetime: cfg.zone_duration,
      });
    }
  } else if (weapon_type === "flare") {
    const targets = state.enemies.slice().sort(() => Math.random() - 0.5).slice(0, cfg.strike_count);
    for (const target of targets) {
      projectiles.push({
        type: "flare_strike",
        x: target.x,
        y: target.y,
        lifetime: 0.1,
        damage: damage,
        knockback: 0,
      });
      if (target.type === "nipster") {
        target.hidden = false;
        state.nipster_count.revealed++;
        state.nipster_count.hidden--;
      }
      spawn_particles(target.x, target.y, "kill", 4);
    }
    play_sfx("kill");
  } else if (weapon_type === "solidarity_bloc") {
    const ally_count = cfg.ally_count + state.weapon_levels[weapon_type];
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
        damage: damage,
        speed: cfg.ally_speed,
        range: cfg.ally_range,
        size: cfg.ally_size,
      });
    }
  } else if (weapon_type === "mass_mobilisation") {
    const cfg_mass = WEAPON_CONFIGS["mass_mobilisation"];
    const ally_count = cfg_mass.ally_count + state.weapon_levels["solidarity_bloc"];
    for (let i = 0; i < ally_count; i++) {
      const angle_offset = (Math.PI * 2 / ally_count) * i + (Math.random() - 0.5) * 0.3;
      const dist = cfg_mass.ally_speed * 0.3;
      const x = state.player.x + Math.cos(angle_offset) * (dist + 40);
      const y = state.player.y + Math.sin(angle_offset) * (dist + 40);
      
      state.allies.push({
        x: x,
        y: y,
        vx: 0,
        vy: 0,
        hp: 9999,
        max_hp: 9999,
        damage: damage,
        speed: cfg_mass.ally_speed,
        range: cfg_mass.ally_range,
        size: cfg_mass.ally_size,
        immortal: true,
      });
    }
  } else if (weapon_type === "sound_system") {
    aura_zones.push({
      x: state.player.x,
      y: state.player.y,
      radius: cfg.aura_radius,
      cooldown_buff: true,
      lifetime: 0.15,
      max_lifetime: 0.15,
    });
  } else if (weapon_type === "bloc_formation") {
    const cfg_bloc = WEAPON_CONFIGS["bloc_formation"];
    const count = 3 + state.weapon_levels["banner"];
    for (let i = 0; i < count; i++) {
      const angle_off = (Math.PI * 2 / count) * i;
      orbit_projectiles.push({
        type: "banner",
        angle: state.player.facing + angle_off,
        damage: damage,
        knockback: 150,
      });
    }
  } else if (weapon_type === "sound_cannon") {
    aura_zones.push({
      x: state.player.x,
      y: state.player.y,
      radius: cfg.aura_radius,
      damage: damage,
      knockback: cfg.knockback,
      stagger: true,
      lifetime: 0.25,
      max_lifetime: 0.25,
    });
  }
}

function get_weapon_damage(weapon_type) {
  const cfg = WEAPON_CONFIGS[weapon_type];
  const level = state.weapon_levels[weapon_type] || 1;
  let damage = cfg.base_damage * Math.pow(cfg.scale, level - 1);
  
  if (state.passives.includes("steel_toecaps")) {
    damage *= PASSIVE_CONFIGS.steel_toecaps.damage_multiplier;
  }
  
  return damage;
}

function generate_upgrade_choices() {
  const choices = [];
  
  const new_weapons = Object.keys(WEAPON_CONFIGS).filter(w => !state.weapons.includes(w) && !state.evolutions.includes(w));
  if (new_weapons.length > 0) {
    const weapon = new_weapons[Math.floor(Math.random() * new_weapons.length)];
    choices.push({ type: "new_weapon", name: WEAPON_CONFIGS[weapon].name, weapon: weapon, weight: UPGRADE_WEIGHTS.new_weapon });
  }
  
  for (const weapon of state.weapons) {
    if (state.weapon_levels[weapon] < 8) {
      choices.push({ type: "level_up", name: WEAPON_CONFIGS[weapon].name + " +1", weapon: weapon, weight: UPGRADE_WEIGHTS.level_up });
    }
  }
  
  const new_passives = Object.keys(PASSIVE_CONFIGS).filter(p => !state.passives.includes(p));
  if (new_passives.length > 0) {
    const passive = new_passives[Math.floor(Math.random() * new_passives.length)];
    choices.push({ type: "new_passive", name: PASSIVE_CONFIGS[passive].name, passive: passive, weight: UPGRADE_WEIGHTS.new_passive });
  }
  
  // Weight-based selection for autoplay
  const weighted_choices = [];
  for (const choice of choices) {
    const weight = choice.weight || 1;
    for (let i = 0; i < weight; i++) {
      weighted_choices.push(choice);
    }
  }
  
  const shuffled = [];
  while (shuffled.length < 3 && weighted_choices.length > 0) {
    const idx = Math.floor(Math.random() * weighted_choices.length);
    const choice = weighted_choices[idx];
    if (!shuffled.some(c => c.weapon === choice.weapon && c.passive === choice.passive)) {
      shuffled.push(choice);
    }
    weighted_choices.splice(idx, 1);
  }
  
  return shuffled.length > 0 ? shuffled : [{ type: "level_up", name: WEAPON_CONFIGS[state.weapons[0]].name + " +1", weapon: state.weapons[0] }];
}

function try_evolve(weapon_type) {
  const evo = EVOLUTION_MAP[weapon_type];
  if (!evo) return null;
  if (state.weapon_levels[weapon_type] < 8) return null;
  if (!state.passives.includes(evo.passive)) return null;
  return evo;
}

function apply_evolution(weapon, evolution_info) {
  if (state.evolutions.includes(evolution_info.evolved)) return;
  
  state.weapons.splice(state.weapons.indexOf(weapon), 1);
  state.weapons.push(evolution_info.evolved);
  state.weapon_levels[evolution_info.evolved] = 8;
  state.weapon_timers[evolution_info.evolved] = 0;
  state.evolutions.push(evolution_info.evolved);
  state.passives.splice(state.passives.indexOf(evolution_info.passive), 1);
  
  play_sfx("levelup");
  spawn_particles(state.player.x, state.player.y, "pickup", 12);
}

function spawn_boss() {
  const stage_cfg = STAGES[state.stage - 1];
  const boss_type = stage_cfg.boss;
  const cfg = ENEMY_CONFIGS[boss_type];
  
  state.enemies.push({
    type: boss_type,
    x: GAME_WIDTH / 2,
    y: 80,
    vx: 0,
    vy: 0,
    hp: stage_cfg.boss_hp,
    max_hp: stage_cfg.boss_hp,
    size: cfg.size,
    target: null,
    speak_timer: 0,
    spawn_timer: 0,
    buff_timer: 0,
  });
  
  if (boss_type === "der_redner") {
    state.boss_podium_hp = stage_cfg.boss_hp * 0.35;
  }
  
  state.boss_spawned++;
  state.boss_phase = "start";
  play_sfx("boss");
}

function update_game() {
  if (state.paused) return;
  
  state.elapsed += FIXED_DT;
  screen_shake = Math.max(0, screen_shake - FIXED_DT);
  
  // Check chest collision with player
  for (const chest of state.chests) {
    const dx = state.player.x - chest.x;
    const dy = state.player.y - chest.y;
    const dist = Math.sqrt(dx*dx + dy*dy);
    
    if (dist < 30) {
      const evo = try_evolve(chest.weapon);
      if (evo) {
        apply_evolution(chest.weapon, evo);
      }
      state.chests.splice(state.chests.indexOf(chest), 1);
    }
  }
  
  // Update chests
  for (let i = state.chests.length - 1; i >= 0; i--) {
    state.chests[i].lifetime -= FIXED_DT;
    if (state.chests[i].lifetime <= 0) {
      state.chests.splice(i, 1);
    }
  }
  
  // Update enemies
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const enemy = state.enemies[i];
    const cfg = ENEMY_CONFIGS[enemy.type];
    
    if (enemy.type === "der_redner") {
      enemy.speak_timer += FIXED_DT;
      enemy.spawn_timer += FIXED_DT;
      
      if (state.boss_podium_hp > 0 && enemy.spawn_timer > cfg.spawn_cooldown) {
        for (let j = 0; j < cfg.spawn_count; j++) {
          const angle = (Math.PI * 2 / cfg.spawn_count) * j;
          state.enemies.push({
            type: "skinhead_goon",
            x: enemy.x + Math.cos(angle) * 100,
            y: enemy.y + Math.sin(angle) * 100,
            vx: 0,
            vy: 0,
            hp: ENEMY_CONFIGS.skinhead_goon.hp,
            max_hp: ENEMY_CONFIGS.skinhead_goon.hp,
          });
        }
        enemy.spawn_timer = 0;
      }
      
      if (state.boss_podium_hp <= 0) {
        enemy.spawn_timer = cfg.spawn_cooldown + 1;
        if (state.boss_phase !== "podium_destroyed") {
          state.boss_phase = "podium_destroyed";
          play_sfx("kill");
        }
      }
    } else if (enemy.type === "die_funktionaerin") {
      enemy.buff_timer += FIXED_DT;
      
      if (enemy.buff_timer > cfg.buff_frequency) {
        for (const other of state.enemies) {
          if (other === enemy) continue;
          const dx = other.x - enemy.x;
          const dy = other.y - enemy.y;
          const dist = Math.sqrt(dx*dx + dy*dy);
          if (dist < cfg.buff_radius) {
            other.buffed = true;
            other.buff_end_time = state.elapsed + 3;
          }
        }
        
        for (const other of state.enemies) {
          if (other === enemy) continue;
          const dx = other.x - state.player.x;
          const dy = other.y - state.player.y;
          const dist = Math.sqrt(dx*dx + dy*dy);
          if (dist < cfg.reposition_radius) {
            const angle = Math.atan2(dy, dx);
            other.vx += Math.cos(angle) * 20;
            other.vy += Math.sin(angle) * 20;
          }
        }
        
        enemy.buff_timer = 0;
      }
    } else {
      let target_x = state.player.x;
      let target_y = state.player.y;
      
      for (const zone of aura_zones) {
        if (zone.blocks_targeting) {
          const dx = enemy.x - zone.x;
          const dy = enemy.y - zone.y;
          if (Math.sqrt(dx*dx + dy*dy) < zone.radius) {
            target_x = enemy.x + (Math.random() - 0.5) * 200;
            target_y = enemy.y + (Math.random() - 0.5) * 200;
            break;
          }
        }
      }
      
      if (enemy.type === "nipster" && enemy.hidden) {
        let move_speed = cfg.hidden_speed;
        if (state.passives.includes("running_shoes")) {
          move_speed *= PASSIVE_CONFIGS.running_shoes.speed_multiplier;
        }
        
        target_x = enemy.x + (Math.random() - 0.5) * 100;
        target_y = enemy.y + (Math.random() - 0.5) * 100;
        
        for (let j = state.bystanders.length - 1; j >= 0; j--) {
          const by = state.bystanders[j];
          const dx = by.x - enemy.x;
          const dy = by.y - enemy.y;
          if (Math.sqrt(dx*dx + dy*dy) < cfg.convert_radius) {
            state.enemies.push({
              type: "skinhead_goon",
              x: by.x,
              y: by.y,
              vx: 0,
              vy: 0,
              hp: ENEMY_CONFIGS.skinhead_goon.hp,
              max_hp: ENEMY_CONFIGS.skinhead_goon.hp,
            });
            state.bystanders.splice(j, 1);
          }
        }
      } else {
        const dx = target_x - enemy.x;
        const dy = target_y - enemy.y;
        const dist = Math.sqrt(dx*dx + dy*dy);
        
        if (dist > 0) {
          let move_speed = cfg.speed;
          if (state.passives.includes("running_shoes")) {
            move_speed *= PASSIVE_CONFIGS.running_shoes.speed_multiplier;
          }
          
          for (const zone of aura_zones) {
            if (zone.slow_factor) {
              const zx = enemy.x - zone.x;
              const zy = enemy.y - zone.y;
              if (Math.sqrt(zx*zx + zy*zy) < zone.radius) {
                move_speed *= zone.slow_factor;
                break;
              }
            }
          }
          
          enemy.vx = (dx / dist) * move_speed * FIXED_DT;
          enemy.vy = (dy / dist) * move_speed * FIXED_DT;
        }
      }
    }
    
    enemy.x += enemy.vx;
    enemy.y += enemy.vy;
    
    enemy.x = Math.max(cfg.size, Math.min(GAME_WIDTH - cfg.size, enemy.x));
    enemy.y = Math.max(cfg.size, Math.min(GAME_HEIGHT - cfg.size, enemy.y));
    
    if (stunned_enemies[i]) {
      stunned_enemies[i] -= FIXED_DT;
      if (stunned_enemies[i] <= 0) {
        delete stunned_enemies[i];
      }
    }
    
    for (const pool of fire_pools) {
      const dx = enemy.x - pool.x;
      const dy = enemy.y - pool.y;
      if (Math.sqrt(dx*dx + dy*dy) < pool.radius) {
        enemy.hp -= pool.damage * FIXED_DT;
      }
    }
    
    for (const zone of aura_zones) {
      if (!zone.damage) continue;
      const dx = enemy.x - zone.x;
      const dy = enemy.y - zone.y;
      if (Math.sqrt(dx*dx + dy*dy) < zone.radius) {
        enemy.hp -= zone.damage * FIXED_DT;
        
        if (zone.knockback) {
          const angle = Math.atan2(dy, dx);
          enemy.vx += Math.cos(angle) * zone.knockback * FIXED_DT;
          enemy.vy += Math.sin(angle) * zone.knockback * FIXED_DT;
        }
        
        if (zone.stagger) {
          stunned_enemies[i] = 0.2;
        }
      }
    }
    
    if (enemy.hp <= 0) {
      spawn_particles(enemy.x, enemy.y, "kill", 10);
      add_damage_number(enemy.x, enemy.y, enemy.max_hp * 0.5);
      
      const xp_drop = {
        x: enemy.x,
        y: enemy.y,
        lifetime: 1.0,
        value: ENEMY_CONFIGS[enemy.type].xp_value,
      };
      state.xp_drops.push(xp_drop);
      
      state.kills++;
      play_sfx("kill");
      screen_shake_effect(0.1);
      
      if (ENEMY_CONFIGS[enemy.type].boss) {
        state.boss_defeated++;
        
        if (state.stage === 6 && enemy.type === "die_funktionaerin") {
          state.mode = "ended";
          state.ended = "victory";
          play_sfx("boss");
        } else {
          state.stage++;
          state.stage_progress = 0;
          if (state.stage <= 6) {
            spawn_boss();
          }
        }
      } else if (ENEMY_CONFIGS[enemy.type].elite) {
        state.chests.push({
          x: enemy.x,
          y: enemy.y,
          lifetime: 10.0,
          weapon: enemy.type === "suit" ? "banner" : (enemy.type === "propagandist" ? "megaphone" : "solidarity_bloc"),
        });
      }
      
      if (Math.random() < 0.05 && enemy.hp_max && enemy.hp_max <= 15) {
        state.allies.push({
          x: enemy.x,
          y: enemy.y,
          vx: 0,
          vy: 0,
          hp: 20,
          max_hp: 20,
          damage: 3,
          speed: 150,
          range: 40,
          size: 8,
        });
      }
      
      state.enemies.splice(i, 1);
    }
  }
  
  if (state.bystanders.length < 20) {
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.random() * 150 + 100;
    state.bystanders.push({
      x: state.player.x + Math.cos(angle) * dist,
      y: state.player.y + Math.sin(angle) * dist,
      vx: (Math.random() - 0.5) * 50,
      vy: (Math.random() - 0.5) * 50,
      size: 8,
    });
  }
  
  for (let i = state.bystanders.length - 1; i >= 0; i--) {
    const by = state.bystanders[i];
    by.x += by.vx * FIXED_DT;
    by.y += by.vy * FIXED_DT;
    
    if (by.x < 0 || by.x > GAME_WIDTH || by.y < 0 || by.y > GAME_HEIGHT) {
      state.bystanders.splice(i, 1);
    }
  }
  
  if (Math.random() < 0.002) {
    const by = state.bystanders[Math.floor(Math.random() * state.bystanders.length)];
    if (by) {
      state.enemies.push({
        type: "nipster",
        x: by.x,
        y: by.y,
        vx: 0,
        vy: 0,
        hp: ENEMY_CONFIGS.nipster.hp,
        max_hp: ENEMY_CONFIGS.nipster.hp,
        hidden: true,
      });
      state.nipster_count.hidden++;
    }
  }
  
  for (let i = state.allies.length - 1; i >= 0; i--) {
    const ally = state.allies[i];
    
    let target = null;
    let min_dist = Infinity;
    for (const enemy of state.enemies) {
      if (enemy.type === "nipster" && enemy.hidden) continue;
      const dx = enemy.x - ally.x;
      const dy = enemy.y - ally.y;
      const dist = dx*dx + dy*dy;
      if (dist < min_dist && dist < ally.range * ally.range) {
        min_dist = dist;
        target = enemy;
      }
    }
    
    if (target) {
      const dx = target.x - ally.x;
      const dy = target.y - ally.y;
      const dist = Math.sqrt(dx*dx + dy*dy);
      if (dist > 0) {
        ally.vx = (dx / dist) * ally.speed * 0.95;
        ally.vy = (dy / dist) * ally.speed * 0.95;
      }
      
      target.hp -= ally.damage * FIXED_DT;
    } else {
      ally.vx *= 0.95;
      ally.vy *= 0.95;
    }
    
    ally.x += ally.vx * FIXED_DT;
    ally.y += ally.vy * FIXED_DT;
    
    ally.x = Math.max(ally.size, Math.min(GAME_WIDTH - ally.size, ally.x));
    ally.y = Math.max(ally.size, Math.min(GAME_HEIGHT - ally.size, ally.y));
    
    if (ally.hp <= 0 && !ally.immortal) {
      spawn_particles(ally.x, ally.y, "kill", 6);
      state.allies.splice(i, 1);
    }
  }
  
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const proj = projectiles[i];
    proj.lifetime -= FIXED_DT;
    proj.x += proj.vx * FIXED_DT;
    proj.y += proj.vy * FIXED_DT;
    
    if (proj.lifetime <= 0 || proj.x < 0 || proj.x > GAME_WIDTH || proj.y < 0 || proj.y > GAME_HEIGHT) {
      projectiles.splice(i, 1);
      continue;
    }
    
    for (let j = state.enemies.length - 1; j >= 0; j--) {
      const enemy = state.enemies[j];
      const dx = enemy.x - proj.x;
      const dy = enemy.y - proj.y;
      const dist = Math.sqrt(dx*dx + dy*dy);
      
      if (dist < enemy.size + 5) {
        let damage = proj.damage;
        if (state.passives.includes("black_bloc_mask")) {
          damage *= PASSIVE_CONFIGS.black_bloc_mask.armor_reduction;
        }
        
        enemy.hp -= damage;
        spawn_particles(proj.x, proj.y, "hit", 4);
        add_damage_number(proj.x, proj.y, damage);
        
        if (proj.knockback) {
          const angle = Math.atan2(dy, dx);
          enemy.vx += Math.cos(angle) * proj.knockback * FIXED_DT;
          enemy.vy += Math.sin(angle) * proj.knockback * FIXED_DT;
          screen_shake_effect(0.05);
        }
        
        if (proj.stun_duration) {
          for (let k = 0; k < state.enemies.length; k++) {
            const e = state.enemies[k];
            const edx = e.x - proj.x;
            const edy = e.y - proj.y;
            if (Math.sqrt(edx*edx + edy*edy) < 50) {
              stunned_enemies[k] = proj.stun_duration;
            }
          }
        }
        
        if (enemy.type === "nipster" && enemy.hidden) {
          enemy.hidden = false;
          state.nipster_count.revealed++;
          state.nipster_count.hidden--;
        }
        
        if (!proj.pierces) {
          projectiles.splice(i, 1);
        }
        break;
      }
    }
  }
  
  for (let i = fire_pools.length - 1; i >= 0; i--) {
    fire_pools[i].lifetime -= FIXED_DT;
    if (fire_pools[i].lifetime <= 0) {
      fire_pools.splice(i, 1);
    }
  }
  
  for (let i = aura_zones.length - 1; i >= 0; i--) {
    aura_zones[i].lifetime -= FIXED_DT;
    if (aura_zones[i].lifetime <= 0) {
      aura_zones.splice(i, 1);
    }
  }
  
  for (let i = orbit_projectiles.length - 1; i >= 0; i--) {
    const orb = orbit_projectiles[i];
    orb.angle += 3 * FIXED_DT;
    
    const x = state.player.x + Math.cos(orb.angle) * 60;
    const y = state.player.y + Math.sin(orb.angle) * 60;
    
    for (let j = state.enemies.length - 1; j >= 0; j--) {
      const enemy = state.enemies[j];
      const dx = enemy.x - x;
      const dy = enemy.y - y;
      const dist = Math.sqrt(dx*dx + dy*dy);
      
      if (dist < enemy.size + 5) {
        let damage = orb.damage;
        if (state.passives.includes("black_bloc_mask")) {
          damage *= PASSIVE_CONFIGS.black_bloc_mask.armor_reduction;
        }
        
        enemy.hp -= damage * FIXED_DT;
        
        if (orb.knockback) {
          const angle = Math.atan2(dy, dx);
          enemy.vx += Math.cos(angle) * orb.knockback * FIXED_DT;
          enemy.vy += Math.sin(angle) * orb.knockback * FIXED_DT;
        }
      }
    }
  }
  
  for (let i = state.xp_drops.length - 1; i >= 0; i--) {
    const drop = state.xp_drops[i];
    drop.lifetime -= FIXED_DT;
    
    const dx = state.player.x - drop.x;
    const dy = state.player.y - drop.y;
    const dist = Math.sqrt(dx*dx + dy*dy);
    
    if (dist < 30) {
      state.xp += drop.value;
      spawn_particles(drop.x, drop.y, "pickup", 6);
      state.xp_drops.splice(i, 1);
    } else if (drop.lifetime <= 0) {
      state.xp_drops.splice(i, 1);
    }
  }
  
  if (state.xp >= state.xp_threshold) {
    state.level++;
    state.xp = 0;
    state.xp_threshold = 100 + state.level * 50;
    state.paused = true;
    state.level_up_pending = true;
    state.level_up_choices = generate_upgrade_choices();
    play_sfx("levelup");
    spawn_particles(state.player.x, state.player.y, "pickup", 15);
  }
  
  let total_damage = 0;
  for (const enemy of state.enemies) {
    const cfg = ENEMY_CONFIGS[enemy.type];
    const dx = state.player.x - enemy.x;
    const dy = state.player.y - enemy.y;
    const dist = Math.sqrt(dx*dx + dy*dy);
    
    if (dist < state.player.size + cfg.size) {
      total_damage += cfg.damage * FIXED_DT;
    }
  }
  
  if (total_damage > 0) {
    let armor = 1;
    if (state.passives.includes("black_bloc_mask")) {
      armor = PASSIVE_CONFIGS.black_bloc_mask.armor_reduction;
    }
    state.player.hp -= total_damage * armor;
    
    if (state.player.hp <= 0) {
      state.alive = false;
      state.mode = "ended";
      state.ended = "death";
      spawn_particles(state.player.x, state.player.y, "kill", 20);
    }
  }
  
  state.stage_progress += FIXED_DT;
  const stage_cfg = STAGES[state.stage - 1];
  
  if (!state.enemies.some(e => ENEMY_CONFIGS[e.type].boss)) {
    if (state.stage_progress > stage_cfg.base_spawn_rate) {
      const wave_size = stage_cfg.base_wave_size + Math.floor(state.stage_progress / 15);
      for (let i = 0; i < wave_size; i++) {
        const angle = Math.random() * Math.PI * 2;
        const dist = Math.random() * 100 + 300;
        const enemy_type = ["skinhead_goon", "troll", "torchbearer"][Math.floor(Math.random() * 3)];
        const cfg = ENEMY_CONFIGS[enemy_type];
        
        state.enemies.push({
          type: enemy_type,
          x: state.player.x + Math.cos(angle) * dist,
          y: state.player.y + Math.sin(angle) * dist,
          vx: 0,
          vy: 0,
          hp: cfg.hp,
          max_hp: cfg.hp,
        });
      }
      
      state.stage_progress = 0;
    }
  }
}

function render_game() {
  const canvas = document.getElementById("canvas");
  const ctx = canvas.getContext("2d");
  
  // Screen shake
  const shake_x = (Math.random() - 0.5) * screen_shake * 4;
  const shake_y = (Math.random() - 0.5) * screen_shake * 4;
  ctx.save();
  ctx.translate(shake_x, shake_y);
  
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
  
  const stage_name = STAGES[state.stage - 1]?.name || "Final District";
  ctx.fillStyle = "#333";
  ctx.font = "12px Arial";
  ctx.fillText(`Stage ${state.stage}: ${stage_name}`, 10, 20);
  
  const hp_bar_width = 100;
  const hp_ratio = state.player.hp / state.player.max_hp;
  ctx.fillStyle = "#cccccc";
  ctx.fillRect(10, 35, hp_bar_width, 12);
  ctx.fillStyle = hp_ratio > 0.5 ? "#00aa00" : (hp_ratio > 0.25 ? "#ffaa00" : "#aa0000");
  ctx.fillRect(10, 35, hp_bar_width * hp_ratio, 12);
  ctx.strokeStyle = "#333";
  ctx.lineWidth = 1;
  ctx.strokeRect(10, 35, hp_bar_width, 12);
  
  const xp_bar_width = 150;
  const xp_ratio = state.xp / state.xp_threshold;
  ctx.fillStyle = "#dddddd";
  ctx.fillRect(10, 52, xp_bar_width, 8);
  ctx.fillStyle = "#6699ff";
  ctx.fillRect(10, 52, xp_bar_width * xp_ratio, 8);
  
  ctx.fillStyle = "#333";
  ctx.font = "12px Arial";
  ctx.fillText(`Kills: ${state.kills}`, 10, 75);
  ctx.fillText(`Level: ${state.level}`, 80, 75);
  ctx.fillText(`Time: ${Math.floor(state.elapsed)}s`, 150, 75);
  
  ctx.fillStyle = "#000000";
  ctx.beginPath();
  ctx.arc(state.player.x, state.player.y, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#cc0000";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(state.player.x, state.player.y, 12, 0, Math.PI * 2);
  ctx.stroke();
  
  const scarf_angle = Math.atan2(state.velocity.y, state.velocity.x) - Math.PI / 4;
  ctx.strokeStyle = "#cc0000";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(state.player.x, state.player.y);
  ctx.lineTo(state.player.x + Math.cos(scarf_angle) * 10, state.player.y + Math.sin(scarf_angle) * 10);
  ctx.stroke();
  
  ctx.fillStyle = "#cccccc";
  for (const by of state.bystanders) {
    ctx.fillRect(by.x - by.size, by.y - by.size, by.size * 2, by.size * 2);
  }
  
  for (const enemy of state.enemies) {
    const cfg = ENEMY_CONFIGS[enemy.type];
    
    if (enemy.type === "nipster" && enemy.hidden) {
      ctx.fillStyle = cfg.hidden_color;
    } else {
      ctx.fillStyle = cfg.color;
    }
    
    ctx.fillRect(enemy.x - cfg.size, enemy.y - cfg.size, cfg.size * 2, cfg.size * 2);
    
    const bar_width = cfg.size * 2;
    const bar_height = 3;
    const hp_ratio = enemy.hp / enemy.max_hp;
    ctx.fillStyle = "#cccccc";
    ctx.fillRect(enemy.x - bar_width/2, enemy.y - cfg.size - 8, bar_width, bar_height);
    ctx.fillStyle = hp_ratio > 0.5 ? "#00aa00" : (hp_ratio > 0.25 ? "#ffaa00" : "#aa0000");
    ctx.fillRect(enemy.x - bar_width/2, enemy.y - cfg.size - 8, bar_width * hp_ratio, bar_height);
  }
  
  for (const pool of fire_pools) {
    ctx.fillStyle = "rgba(255, 100, 0, 0.5)";
    ctx.beginPath();
    ctx.arc(pool.x, pool.y, pool.radius, 0, Math.PI * 2);
    ctx.fill();
  }
  
  for (const zone of aura_zones) {
    if (zone.blocks_targeting) {
      ctx.fillStyle = "rgba(100, 100, 100, 0.3)";
    } else if (zone.slow_factor) {
      ctx.fillStyle = "rgba(0, 100, 255, 0.2)";
    } else if (zone.cooldown_buff) {
      ctx.fillStyle = "rgba(255, 200, 0, 0.2)";
    } else {
      ctx.fillStyle = "rgba(200, 0, 0, 0.2)";
    }
    ctx.beginPath();
    ctx.arc(zone.x, zone.y, zone.radius, 0, Math.PI * 2);
    ctx.fill();
  }
  
  for (const proj of projectiles) {
    ctx.fillStyle = "#333333";
    ctx.beginPath();
    ctx.arc(proj.x, proj.y, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  
  for (const orb of orbit_projectiles) {
    const x = state.player.x + Math.cos(orb.angle) * 60;
    const y = state.player.y + Math.sin(orb.angle) * 60;
    ctx.fillStyle = "#aa0000";
    ctx.fillRect(x - 8, y - 8, 16, 16);
  }
  
  for (const ally of state.allies) {
    ctx.fillStyle = "#00aa00";
    ctx.beginPath();
    ctx.arc(ally.x, ally.y, ally.size, 0, Math.PI * 2);
    ctx.fill();
    
    const bar_width = ally.size * 2;
    const bar_height = 2;
    const hp_ratio = ally.hp / ally.max_hp;
    ctx.fillStyle = "#cccccc";
    ctx.fillRect(ally.x - bar_width/2, ally.y - ally.size - 5, bar_width, bar_height);
    ctx.fillStyle = "#00aa00";
    ctx.fillRect(ally.x - bar_width/2, ally.y - ally.size - 5, bar_width * hp_ratio, bar_height);
  }
  
  for (const chest of state.chests) {
    ctx.fillStyle = "#ffcc00";
    ctx.fillRect(chest.x - 12, chest.y - 12, 24, 24);
    ctx.strokeStyle = "#ff8800";
    ctx.lineWidth = 2;
    ctx.strokeRect(chest.x - 12, chest.y - 12, 24, 24);
    ctx.fillStyle = "#ff8800";
    ctx.fillRect(chest.x - 8, chest.y - 6, 16, 4);
  }
  
  // Draw particles
  for (const p of particles) {
    ctx.fillStyle = p.color;
    ctx.globalAlpha = p.lifetime / p.max_lifetime;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1.0;
  
  // Draw damage numbers
  for (const dn of damage_numbers) {
    ctx.fillStyle = "rgba(255, 50, 50, " + (dn.lifetime / 0.5) + ")";
    ctx.font = "bold 16px Arial";
    ctx.textAlign = "center";
    ctx.fillText(dn.damage, dn.x, dn.y);
  }
  
  if (state.level_up_pending) {
    ctx.fillStyle = "rgba(0, 0, 0, 0.7)";
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 20px Arial";
    ctx.textAlign = "center";
    ctx.fillText("LEVEL UP!", GAME_WIDTH / 2, 80);
    
    const choice_y = 150;
    const choice_spacing = 100;
    for (let i = 0; i < state.level_up_choices.length; i++) {
      const choice = state.level_up_choices[i];
      const y = choice_y + i * choice_spacing;
      
      ctx.fillStyle = "#4444ff";
      ctx.fillRect(GAME_WIDTH / 2 - 100, y, 200, 60);
      ctx.fillStyle = "#ffffff";
      ctx.font = "16px Arial";
      ctx.textAlign = "center";
      ctx.fillText(choice.name, GAME_WIDTH / 2, y + 35);
      ctx.font = "12px Arial";
      ctx.fillText(`Press ${i + 1}`, GAME_WIDTH / 2, y + 50);
    }
  }
  
  if (state.mode === "ended" && state.ended === "victory") {
    ctx.fillStyle = "rgba(0, 0, 0, 0.8)";
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    
    ctx.fillStyle = "#00aa00";
    ctx.font = "bold 40px Arial";
    ctx.textAlign = "center";
    ctx.fillText("VICTORY!", GAME_WIDTH / 2, 100);
    
    ctx.fillStyle = "#ffffff";
    ctx.font = "20px Arial";
    ctx.fillText(`Final Stage: 6/6`, GAME_WIDTH / 2, 160);
    ctx.fillText(`Time: ${Math.floor(state.elapsed)} seconds`, GAME_WIDTH / 2, 200);
    ctx.fillText(`Kills: ${state.kills}`, GAME_WIDTH / 2, 240);
    ctx.fillText(`Level: ${state.level}`, GAME_WIDTH / 2, 280);
    ctx.fillText(`Weapons: ${state.weapons.length}`, GAME_WIDTH / 2, 320);
    ctx.fillText(`Evolutions: ${state.evolutions.length}`, GAME_WIDTH / 2, 360);
    
    ctx.font = "14px Arial";
    ctx.fillText("Antifa Survivors - Complete!", GAME_WIDTH / 2, 450);
  } else if (state.mode === "ended" && state.ended === "death") {
    ctx.fillStyle = "rgba(0, 0, 0, 0.8)";
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    
    ctx.fillStyle = "#aa0000";
    ctx.font = "bold 40px Arial";
    ctx.textAlign = "center";
    ctx.fillText("FALLEN", GAME_WIDTH / 2, 100);
    
    ctx.fillStyle = "#ffffff";
    ctx.font = "20px Arial";
    ctx.fillText(`Reached Stage ${state.stage}`, GAME_WIDTH / 2, 160);
    ctx.fillText(`Killed: ${state.kills}`, GAME_WIDTH / 2, 200);
    ctx.fillText(`Level: ${state.level}`, GAME_WIDTH / 2, 240);
    ctx.fillText(`Time: ${Math.floor(state.elapsed)} seconds`, GAME_WIDTH / 2, 280);
    
    ctx.font = "14px Arial";
    ctx.fillText("Press ENTER to return to title", GAME_WIDTH / 2, 380);
  }
  
  ctx.restore();
  
  state.audio.playing = true;
  window.__state = get_state_snapshot();
}

function render_title() {
  const canvas = document.getElementById("canvas");
  const ctx = canvas.getContext("2d");
  
  ctx.fillStyle = "#1a1a1a";
  ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
  
  ctx.strokeStyle = "#cc0000";
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  
  for (let i = 0; i < 3; i++) {
    const x = 200 + i * 50;
    const y = 150 + i * 30;
    
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - 30, y + 30);
    ctx.stroke();
    
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - 20, y + 20);
    ctx.stroke();
    
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - 20, y + 10);
    ctx.stroke();
  }
  
  ctx.fillStyle = "#000000";
  ctx.fillRect(450, 150, 30, 40);
  ctx.fillStyle = "#cc0000";
  ctx.fillRect(490, 150, 30, 40);
  
  ctx.fillStyle = "#cc0000";
  ctx.font = "bold 48px Arial";
  ctx.textAlign = "center";
  ctx.fillText("ANTIFA SURVIVORS", GAME_WIDTH / 2, 320);
  
  ctx.fillStyle = "#ffffff";
  ctx.font = "20px Arial";
  ctx.fillText("Press ENTER or tap to start", GAME_WIDTH / 2, 380);
  
  if (state.autoplay) {
    ctx.fillStyle = "#ffff00";
    ctx.font = "14px Arial";
    ctx.fillText("Autoplay mode", GAME_WIDTH / 2, 410);
  }
  
  window.__state = get_state_snapshot();
}

function update_particles() {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.lifetime -= FIXED_DT;
    p.x += p.vx * FIXED_DT;
    p.y += p.vy * FIXED_DT;
    
    if (p.lifetime <= 0) {
      particles.splice(i, 1);
    }
  }
  
  for (let i = damage_numbers.length - 1; i >= 0; i--) {
    const dn = damage_numbers[i];
    dn.lifetime -= FIXED_DT;
    dn.x += dn.vx * FIXED_DT;
    dn.y += dn.vy * FIXED_DT;
    
    if (dn.lifetime <= 0) {
      damage_numbers.splice(i, 1);
    }
  }
}

function main() {
  const canvas = document.getElementById("canvas");
  canvas.width = GAME_WIDTH;
  canvas.height = GAME_HEIGHT;
  
  init_state();
  
  let last_time = 0;
  let accumulator = 0;
  
  function game_loop(current_time) {
    const dt = Math.min((current_time - last_time) / 1000, 0.1);
    last_time = current_time;
    accumulator += dt;
    
    while (accumulator >= FIXED_DT) {
      if (state.mode === "title") {
        state.title_timer += FIXED_DT;
        
        if (state.autoplay && state.title_timer > TITLE_SCREEN_DT) {
          start_run();
        }
      } else if (state.mode === "running") {
        update_game();
      }
      
      update_particles();
      accumulator -= FIXED_DT;
    }
    
    if (state.mode === "title") {
      render_title();
    } else {
      render_game();
    }
    
    requestAnimationFrame(game_loop);
  }
  
  requestAnimationFrame(game_loop);
  
  const keys = {};
  
  document.addEventListener("keydown", (e) => {
    if (state.mode === "title" && (e.key === "Enter" || e.key === " ")) {
      start_run();
      return;
    }
    
    if (state.mode === "ended" && state.ended && e.key === "Enter") {
      state.mode = "title";
      state.ended = false;
      init_state();
      return;
    }
    
    const k = e.key.toLowerCase();
    if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", "m"].includes(k)) {
      keys[k] = true;
      if (k === "m") {
        toggle_audio();
      }
    }
    
    if (state.level_up_pending) {
      const idx = parseInt(e.key);
      if (idx >= 1 && idx <= 3) {
        apply_choice(idx - 1);
      }
    }
  });
  
  document.addEventListener("keyup", (e) => {
    const k = e.key.toLowerCase();
    keys[k] = false;
  });
  
  let touch_start = null;
  canvas.addEventListener("touchstart", (e) => {
    if (state.mode === "title") {
      start_run();
      return;
    }
    touch_start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  });
  
  canvas.addEventListener("touchmove", (e) => {
    if (state.mode !== "running" || !touch_start) return;
    
    const touch = e.touches[0];
    const dx = touch.clientX - touch_start.x;
    const dy = touch.clientY - touch_start.y;
    
    const magnitude = Math.sqrt(dx*dx + dy*dy);
    if (magnitude > 10) {
      state.player.facing = Math.atan2(dy, dx);
      state.velocity = { x: dx / 100, y: dy / 100 };
    }
  });
  
  canvas.addEventListener("touchend", () => {
    touch_start = null;
  });
  
  setInterval(() => {
    if (state.mode !== "running") return;
    
    const speed = 250;
    state.velocity = { x: 0, y: 0 };
    
    if (keys["w"] || keys["arrowup"]) state.velocity.y -= 1;
    if (keys["s"] || keys["arrowdown"]) state.velocity.y += 1;
    if (keys["a"] || keys["arrowleft"]) state.velocity.x -= 1;
    if (keys["d"] || keys["arrowright"]) state.velocity.x += 1;
    
    const vel_mag = Math.sqrt(state.velocity.x**2 + state.velocity.y**2);
    if (vel_mag > 0) {
      state.player.facing = Math.atan2(state.velocity.y, state.velocity.x);
      let move_speed = speed;
      if (state.passives.includes("running_shoes")) {
        move_speed *= PASSIVE_CONFIGS.running_shoes.speed_multiplier;
      }
      state.player.x += (state.velocity.x / vel_mag) * move_speed * FIXED_DT;
      state.player.y += (state.velocity.y / vel_mag) * move_speed * FIXED_DT;
    }
    
    state.player.x = Math.max(20, Math.min(GAME_WIDTH - 20, state.player.x));
    state.player.y = Math.max(20, Math.min(GAME_HEIGHT - 20, state.player.y));
    
    for (const weapon of state.weapons.concat(state.evolutions)) {
      if (!state.weapon_timers[weapon]) state.weapon_timers[weapon] = 0;
      
      state.weapon_timers[weapon] -= FIXED_DT;
      const cfg = WEAPON_CONFIGS[weapon];
      if (cfg && state.weapon_timers[weapon] <= 0) {
        let cooldown = cfg.base_cooldown;
        
        if (state.passives.includes("adrenaline")) {
          cooldown *= PASSIVE_CONFIGS.adrenaline.cooldown_reduction;
        }
        
        for (const zone of aura_zones) {
          if (zone.cooldown_buff) {
            cooldown *= (1 - (cfg.cooldown_reduction || 0.25));
          }
        }
        
        fire_weapon(weapon);
        state.weapon_timers[weapon] = cooldown;
      }
    }
    
    // Improved autoplay
    if (state.autoplay && state.mode === "running" && !state.level_up_pending) {
      // Find nearest enemy cluster
      let nearest_cluster_x = state.player.x;
      let nearest_cluster_y = state.player.y;
      let nearest_dist = Infinity;
      let has_ranged = false;
      
      for (const enemy of state.enemies) {
        if (enemy.type === "nipster" && enemy.hidden) continue;
        
        const cfg = ENEMY_CONFIGS[enemy.type];
        const is_ranged = enemy.type === "propagandist";
        
        const dx = enemy.x - state.player.x;
        const dy = enemy.y - state.player.y;
        const dist = Math.sqrt(dx*dx + dy*dy);
        
        if (is_ranged && dist < 500) {
          has_ranged = true;
          if (!has_ranged || dist < nearest_dist) {
            nearest_dist = dist;
            nearest_cluster_x = enemy.x;
            nearest_cluster_y = enemy.y;
          }
        } else if (!has_ranged && dist < nearest_dist && dist < 300) {
          nearest_dist = dist;
          nearest_cluster_x = enemy.x;
          nearest_cluster_y = enemy.y;
        }
      }
      
      // Kite away
      const kite_angle = Math.atan2(nearest_cluster_y - state.player.y, nearest_cluster_x - state.player.x);
      state.player.facing = kite_angle + Math.PI;
      
      let move_speed = 250;
      if (state.passives.includes("running_shoes")) {
        move_speed *= PASSIVE_CONFIGS.running_shoes.speed_multiplier;
      }
      state.player.x -= Math.cos(kite_angle) * move_speed * FIXED_DT;
      state.player.y -= Math.sin(kite_angle) * move_speed * FIXED_DT;
      
      state.player.x = Math.max(20, Math.min(GAME_WIDTH - 20, state.player.x));
      state.player.y = Math.max(20, Math.min(GAME_HEIGHT - 20, state.player.y));
    } else if (state.autoplay && state.level_up_pending) {
      // Auto-select upgrade (weighted toward passives)
      const weighted_choices = [];
      for (const choice of state.level_up_choices) {
        const weight = choice.weight || 1;
        for (let i = 0; i < weight; i++) {
          weighted_choices.push(choice);
        }
      }
      const idx = Math.floor(Math.random() * Math.min(weighted_choices.length, 3));
      apply_choice(idx);
    }
  }, FIXED_DT * 1000);
  
  play_audio();
}

function start_run() {
  state.mode = "running";
  state.alive = true;
  state.title_timer = 0;
  
  spawn_boss();
  
  play_audio();
}

function apply_choice(idx) {
  const choice = state.level_up_choices[idx];
  if (!choice) return;
  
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
  state.paused = false;
}

window.addEventListener("DOMContentLoaded", main);
