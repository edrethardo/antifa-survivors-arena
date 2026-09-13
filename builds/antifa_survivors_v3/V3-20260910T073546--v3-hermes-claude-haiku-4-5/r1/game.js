const GAME_WIDTH = 800;
const GAME_HEIGHT = 600;
const FIXED_DT = 1 / 60;
const TITLE_SCREEN_DT = 0.2; // show title for at least this long

// Weapon configs (data-driven)
const WEAPON_CONFIGS = {
  baseball_bat: {
    name: "Baseball bat",
    damage: 10,
    cooldown: 0.4,
    speed: 400,
    knockback: 150,
    arc_angle: Math.PI / 3,
    range: 80,
  }
};

// Enemy configs (data-driven)
const ENEMY_CONFIGS = {
  skinhead_goon: {
    name: "Skinhead goon",
    hp: 30,
    damage: 5,
    speed: 180,
    size: 12,
    color: "#1a3a6d",
    spawn_delay: 0.5,
    max_wave: 2,
    xp_value: 10,
  }
};

// Game state
const state = {
  mode: "title",
  alive: true,
  kills: 0,
  level: 1,
  elapsed: 0,
  weapons: ["baseball_bat"],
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
  wave_count: 0,
  title_elapsed: 0,
  touch_joystick: { active: false, x: 0, y: 0 },
  keyboard: { w: false, a: false, s: false, d: false, up: false, left: false, down: false, right: false },
};

// Projectiles
const projectiles = [];

// Serializable state snapshot for __state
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

// Initialize canvas and audio
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
canvas.width = GAME_WIDTH;
canvas.height = GAME_HEIGHT;

// Auto-fit to window on desktop, portrait on mobile
function fit_canvas() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (w > h) { // landscape
    canvas.style.width = Math.min(w, h * 4/3) + "px";
    canvas.style.height = (Math.min(w, h * 4/3) * 3/4) + "px";
  } else { // portrait
    canvas.style.width = Math.min(w, h * 3/4) + "px";
    canvas.style.height = (Math.min(w, h * 3/4) * 4/3) + "px";
  }
}

window.addEventListener("resize", fit_canvas);
fit_canvas();

// Input handling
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
  if (state.mode === "title") {
    start_run();
  } else if (state.mode === "running" && !state.autoplay) {
    const rect = canvas.getBoundingClientRect();
    const touch = e.touches[0];
    const x = (touch.clientX - rect.left) / (rect.width) * GAME_WIDTH;
    const y = (touch.clientY - rect.top) / (rect.height) * GAME_HEIGHT;
    state.touch_joystick.active = true;
    state.touch_joystick.x = x;
    state.touch_joystick.y = y;
  }
  e.preventDefault();
});

canvas.addEventListener("touchmove", (e) => {
  if (state.touch_joystick.active && state.mode === "running" && !state.autoplay) {
    const rect = canvas.getBoundingClientRect();
    const touch = e.touches[0];
    const x = (touch.clientX - rect.left) / (rect.width) * GAME_WIDTH;
    const y = (touch.clientY - rect.top) / (rect.height) * GAME_HEIGHT;
    state.touch_joystick.x = x;
    state.touch_joystick.y = y;
  }
  e.preventDefault();
});

canvas.addEventListener("touchend", (e) => {
  state.touch_joystick.active = false;
  e.preventDefault();
});

// Get URL params
function get_param(name) {
  const params = new URLSearchParams(window.location.search);
  return params.get(name);
}

// Start a run
function start_run() {
  state.mode = "running";
  state.alive = true;
  state.kills = 0;
  state.level = 1;
  state.elapsed = 0;
  state.weapons = ["baseball_bat"];
  state.player.hp = state.player.max_hp;
  state.player.x = GAME_WIDTH / 2;
  state.player.y = GAME_HEIGHT / 2;
  state.player.vx = 0;
  state.player.vy = 0;
  state.enemies = [];
  projectiles.length = 0;
  state.weapon_timers = { baseball_bat: 0 };
  state.wave_spawn_timer = 0;
  state.wave_count = 0;
  state.autoplay = get_param("autoplay") === "1";
}

// Fire weapon
function fire_weapon(weapon_type, from_x, from_y) {
  const cfg = WEAPON_CONFIGS[weapon_type];
  if (!cfg) return;
  
  let angle = state.player.facing;
  
  // Create arc projectile
  projectiles.push({
    type: weapon_type,
    x: from_x,
    y: from_y,
    vx: Math.cos(angle) * cfg.speed,
    vy: Math.sin(angle) * cfg.speed,
    lifetime: 1.0,
    damage: cfg.damage,
    knockback: cfg.knockback,
    range: cfg.range,
  });
}

// Spawn enemy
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

// Update function (fixed timestep)
function update(dt) {
  // Decay cooldowns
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
    // Autoplay kites away from nearest enemy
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
  
  // Normalize and apply movement
  const move_len = Math.sqrt(move_x*move_x + move_y*move_y);
  if (move_len > 0) {
    state.player.vx = (move_x / move_len) * state.player.speed;
    state.player.vy = (move_y / move_len) * state.player.speed;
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
  
  // Fire weapons on cooldown
  for (const weapon of state.weapons) {
    if (state.weapon_timers[weapon] <= 0) {
      fire_weapon(weapon, state.player.x, state.player.y);
      state.weapon_timers[weapon] = WEAPON_CONFIGS[weapon].cooldown;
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
        enemy.hp -= proj.damage;
        
        // Knockback
        if (dist > 0) {
          const kbx = (dx / dist) * proj.knockback;
          const kby = (dy / dist) * proj.knockback;
          enemy.vx += kbx;
          enemy.vy += kby;
        }
        
        // Remove projectile
        projectiles.splice(i, 1);
        
        // Kill enemy
        if (enemy.hp <= 0) {
          state.kills += 1;
          state.enemies.splice(j, 1);
        }
        break;
      }
    }
    
    // Remove if out of bounds or lifetime expired
    if (proj.lifetime <= 0 || proj.x < -100 || proj.x > GAME_WIDTH + 100 || proj.y < -100 || proj.y > GAME_HEIGHT + 100) {
      projectiles.splice(i, 1);
    }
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
    
    if (px_dist < state.player.size + cfg.size) {
      state.player.hp -= cfg.damage * dt;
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
    for (let i = 0; i < wave_size; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 300 + Math.random() * 100;
      const x = state.player.x + Math.cos(angle) * dist;
      const y = state.player.y + Math.sin(angle) * dist;
      spawn_enemy("skinhead_goon", x, y);
    }
    state.wave_spawn_timer = 1.5 - Math.min(state.elapsed / 30, 0.9);
  }
  
  state.elapsed += dt;
}

// Draw function
function draw() {
  ctx.fillStyle = "#f5f5f5";
  ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
  
  if (state.mode === "title") {
    draw_title_screen();
  } else if (state.mode === "running") {
    draw_game();
  } else if (state.mode === "ended") {
    draw_game();
    draw_end_screen();
  }
}

// Draw title screen with antifascist imagery
function draw_title_screen() {
  // Background
  ctx.fillStyle = "#1a1a1a";
  ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
  
  // Title
  ctx.fillStyle = "#ff0000";
  ctx.font = "bold 56px Arial";
  ctx.textAlign = "center";
  ctx.fillText("ANTIFA SURVIVORS", GAME_WIDTH / 2, 100);
  
  // Draw three down-left arrows (tactical symbol)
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
  
  // Draw two flags (black and red)
  const flag_y = 320;
  // Black flag
  ctx.fillStyle = "#000000";
  ctx.fillRect(GAME_WIDTH / 2 - 100, flag_y, 40, 60);
  ctx.fillRect(GAME_WIDTH / 2 - 60, flag_y, 50, 50);
  
  // Red flag
  ctx.fillStyle = "#ff0000";
  ctx.fillRect(GAME_WIDTH / 2 + 40, flag_y, 40, 60);
  ctx.fillRect(GAME_WIDTH / 2 + 80, flag_y, 50, 50);
  
  // Instructions
  ctx.fillStyle = "#ffffff";
  ctx.font = "20px Arial";
  ctx.textAlign = "center";
  ctx.fillText("PRESS ENTER OR TAP TO START", GAME_WIDTH / 2, 480);
  ctx.font = "14px Arial";
  ctx.fillStyle = "#cccccc";
  ctx.fillText("WASD or Arrows to move | Touch to aim", GAME_WIDTH / 2, 520);
}

// Draw end screen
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

// Draw game
function draw_game() {
  // Draw player
  ctx.fillStyle = "#000000";
  ctx.beginPath();
  ctx.arc(state.player.x, state.player.y, state.player.size, 0, Math.PI * 2);
  ctx.fill();
  
  // Draw hood and scarf
  ctx.strokeStyle = "#ff0000";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(state.player.x, state.player.y - 5, state.player.size + 3, 0, Math.PI, true);
  ctx.stroke();
  
  // Draw facing direction indicator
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
  
  // Draw HUD
  ctx.fillStyle = "#000000";
  ctx.font = "18px Arial";
  ctx.textAlign = "left";
  ctx.fillText("Kills: " + state.kills, 20, 40);
  ctx.fillText("Level: " + state.level, 20, 70);
  ctx.fillText("Time: " + state.elapsed.toFixed(1) + "s", 20, 100);
  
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
  ctx.fillStyle = "#ffffff";
  for (const proj of projectiles) {
    ctx.beginPath();
    ctx.arc(proj.x, proj.y, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Main game loop (60 FPS)
let last_time = performance.now();
function game_loop() {
  const now = performance.now();
  let delta = (now - last_time) / 1000;
  last_time = now;
  
  // Cap delta to prevent spiral of death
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
    if (document.querySelector("canvas").dataset.end_shown !== "true") {
      document.querySelector("canvas").dataset.end_shown = "true";
    }
  }
  
  // Update window.__state
  window.__state = get_state_snapshot();
  
  requestAnimationFrame(game_loop);
}

// Initialize
window.__state = get_state_snapshot();
requestAnimationFrame(game_loop);

// Check if autoplay mode at startup
if (get_param("autoplay") === "1") {
  state.mode = "title";
  state.title_elapsed = 0;
}
