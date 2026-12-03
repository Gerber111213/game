const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const TILE_SIZE = 40;
const COLS = 16;
const ROWS = 11;

// Item Definitions
const ITEMS = {
  logs: { name: "Logs", type: "resource", color: "#8B5A2B" },
  copper: { name: "Copper Ore", type: "resource", color: "#d97736" },
  tin: { name: "Tin Ore", type: "resource", color: "#a8b2bd" },
  raw_shrimp: { name: "Raw Shrimp", type: "resource", color: "#e89999" },
  cooked_shrimp: { name: "Shrimp", type: "food", heal: 4, color: "#ff6666" },
  coins: { name: "Coins", type: "currency", color: "#ffd700" },
  bronze_sword: { name: "Bronze Sword", type: "weapon", atk: 4, color: "#cd7f32" },
  bronze_shield: { name: "Bronze Shield", type: "shield", def: 3, color: "#cd7f32" }
};

// Default Player State
let state = {
  x: 7,
  y: 5,
  targetX: 7,
  targetY: 5,
  hp: 10,
  maxHp: 10,
  skills: {
    Attack: { xp: 0, lvl: 1 },
    Strength: { xp: 0, lvl: 1 },
    Defense: { xp: 0, lvl: 1 },
    Hitpoints: { xp: 1154, lvl: 10 },
    Woodcutting: { xp: 0, lvl: 1 },
    Mining: { xp: 0, lvl: 1 },
    Fishing: { xp: 0, lvl: 1 },
    Smithing: { xp: 0, lvl: 1 },
    Cooking: { xp: 0, lvl: 1 }
  },
  inventory: ["bronze_sword"],
  equipment: { weapon: null, shield: null }
};

// Interactive World Objects
let worldObjects = [
  { id: 1, type: "tree", name: "Tree", x: 2, y: 2, color: "#1e4d12", depleted: false, respawn: 0 },
  { id: 2, type: "tree", name: "Tree", x: 3, y: 8, color: "#1e4d12", depleted: false, respawn: 0 },
  { id: 3, type: "tree", name: "Oak Tree", x: 13, y: 2, color: "#143b0b", depleted: false, respawn: 0 },
  { id: 4, type: "copper", name: "Copper Rock", x: 2, y: 5, color: "#c86d3b", depleted: false, respawn: 0 },
  { id: 5, type: "tin", name: "Tin Rock", x: 3, y: 5, color: "#8e99a4", depleted: false, respawn: 0 },
  { id: 6, type: "fish", name: "Fishing Spot", x: 14, y: 8, color: "#4da6ff", depleted: false, respawn: 0 },
  { id: 7, type: "anvil", name: "Anvil", x: 6, y: 3, color: "#555555", depleted: false, respawn: 0 },
  { id: 8, type: "fire", name: "Campfire", x: 8, y: 3, color: "#ff5500", depleted: false, respawn: 0 }
];

// Monsters
let npcs = [
  { id: 101, name: "Goblin (Lvl 2)", x: 11, y: 4, spawnX: 11, spawnY: 4, hp: 8, maxHp: 8, maxHit: 2, xp: 25, dead: false, respawn: 0 },
  { id: 102, name: "Goblin (Lvl 2)", x: 12, y: 6, spawnX: 12, spawnY: 6, hp: 8, maxHp: 8, maxHit: 2, xp: 25, dead: false, respawn: 0 },
  { id: 103, name: "Guard (Lvl 9)", x: 14, y: 4, spawnX: 14, spawnY: 4, hp: 22, maxHp: 22, maxHit: 5, xp: 75, dead: false, respawn: 0 }
];

let activeAction = null;
let actionTimer = 0;
let hitSplats = [];
let floatingXp = [];
let hoveredEntity = null;

// Load Save if exists
if (localStorage.getItem("rsClassicSave")) {
  try {
    state = JSON.parse(localStorage.getItem("rsClassicSave"));
  } catch (e) {
    console.error("Save corrupted");
  }
}

function logChat(msg, className = "") {
  const log = document.getElementById("chat-log");
  const p = document.createElement("p");
  p.className = "log-msg " + className;
  p.textContent = msg;
  log.appendChild(p);
  log.scrollTop = log.scrollHeight;
}

// Classic XP Formula
function getLevelFromXp(xp) {
  let points = 0;
  for (let lvl = 1; lvl <= 99; lvl++) {
    points += Math.floor(lvl + 300 * Math.pow(2, lvl / 7));
    if (Math.floor(points / 4) > xp) return lvl;
  }
  return 99;
}

function addXp(skillName, amount) {
  const skill = state.skills[skillName];
  const oldLvl = skill.lvl;
  skill.xp += amount;
  skill.lvl = getLevelFromXp(skill.xp);

  floatingXp.push({
    text: `+${amount} ${skillName} XP`,
    x: state.x * TILE_SIZE + 20,
    y: state.y * TILE_SIZE,
    alpha: 1.0
  });

  if (skill.lvl > oldLvl) {
    logChat(`Congratulations! You just advanced a ${skillName} level! You are now level ${skill.lvl}.`, "log-levelup");
    if (skillName === "Hitpoints") {
      state.maxHp = skill.lvl;
      state.hp = state.maxHp;
    }
  }
  updateUI();
}

function addItem(itemKey) {
  if (state.inventory.length >= 28) {
    logChat("Your inventory is too full to hold any more items.");
    return false;
  }
  state.inventory.push(itemKey);
  updateUI();
  return true;
}

function removeItem(itemKey) {
  const idx = state.inventory.indexOf(itemKey);
  if (idx > -1) {
    state.inventory.splice(idx, 1);
    updateUI();
    return true;
  }
  return false;
}

// Mouse Input & Hover Tooltip
canvas.addEventListener("mousemove", (e) => {
  const rect = canvas.getBoundingClientRect();
  const gx = Math.floor((e.clientX - rect.left) / TILE_SIZE);
  const gy = Math.floor((e.clientY - rect.top) / TILE_SIZE);
  const tooltip = document.getElementById("hover-tooltip");

  const npc = npcs.find(n => !n.dead && n.x === gx && n.y === gy);
  if (npc) {
    tooltip.textContent = `Attack ${npc.name}`;
    tooltip.style.color = "#ff4444";
    return;
  }

  const obj = worldObjects.find(o => !o.depleted && o.x === gx && o.y === gy);
  if (obj) {
    let verb = "Use";
    if (obj.type === "tree") verb = "Chop down";
    if (obj.type === "copper" || obj.type === "tin") verb = "Mine";
    if (obj.type === "fish") verb = "Net";
    tooltip.textContent = `${verb} ${obj.name}`;
    tooltip.style.color = "#00ffff";
    return;
  }

  tooltip.textContent = "Walk here";
  tooltip.style.color = "#ffffff";
});

canvas.addEventListener("click", (e) => {
  const rect = canvas.getBoundingClientRect();
  const gx = Math.floor((e.clientX - rect.left) / TILE_SIZE);
  const gy = Math.floor((e.clientY - rect.top) / TILE_SIZE);

  // Prevent walking into water border on bottom right
  if (gx >= 13 && gy >= 8 && !(gx === 14 && gy === 8)) {
    logChat("You can't walk on water.");
    return;
  }

  const npc = npcs.find(n => !n.dead && n.x === gx && n.y === gy);
  if (npc) {
    state.targetX = npc.x;
    state.targetY = npc.y;
    activeAction = { type: "combat", target: npc };
    return;
  }

  const obj = worldObjects.find(o => !o.depleted && o.x === gx && o.y === gy);
  if (obj) {
    state.targetX = obj.x;
    state.targetY = obj.y;
    activeAction = { type: "gather", target: obj };
    return;
  }

  state.targetX = gx;
  state.targetY = gy;
  activeAction = null;
});

// Crafting & Cooking
function craftItem(itemKey) {
  const anvil = worldObjects.find(o => o.type === "anvil");
  const fire = worldObjects.find(o => o.type === "fire");

  if (itemKey === "cooked_shrimp") {
    if (Math.hypot(state.x - fire.x, state.y - fire.y) > 2) {
      logChat("You need to stand next to the Campfire to cook.");
      return;
    }
    if (removeItem("raw_shrimp")) {
      addItem("cooked_shrimp");
      addXp("Cooking", 30);
      logChat("You successfully cook the shrimp.");
    } else {
      logChat("You need Raw Shrimp to cook.");
    }
    return;
  }

  if (Math.hypot(state.x - anvil.x, state.y - anvil.y) > 2) {
    logChat("You need to stand next to the Anvil to smith.");
    return;
  }

  if (itemKey === "bronze_sword") {
    if (state.inventory.includes("copper") && state.inventory.includes("tin")) {
      removeItem("copper");
      removeItem("tin");
      addItem("bronze_sword");
      addXp("Smithing", 35);
      logChat("You hammer the copper and tin into a Bronze Sword.");
    } else {
      logChat("You need 1 Copper Ore and 1 Tin Ore.");
    }
  } else if (itemKey === "bronze_shield") {
    if (state.skills.Smithing.lvl < 3) {
      logChat("You need Level 3 Smithing to make a Bronze Shield.");
      return;
    }
    const coppers = state.inventory.filter(i => i === "copper").length;
    const tins = state.inventory.filter(i => i === "tin").length;
    if (coppers >= 2 && tins >= 2) {
      removeItem("copper"); removeItem("copper");
      removeItem("tin"); removeItem("tin");
      addItem("bronze_shield");
      addXp("Smithing", 60);
      logChat("You forge a sturdy Bronze Shield.");
    } else {
      logChat("You need 2 Copper Ore and 2 Tin Ore.");
    }
  }
}

// Inventory Item Interaction
function useInventoryItem(index) {
  const itemKey = state.inventory[index];
  const item = ITEMS[itemKey];
  if (!item) return;

  if (item.type === "food") {
    state.inventory.splice(index, 1);
    state.hp = Math.min(state.maxHp, state.hp + item.heal);
    logChat(`You eat the ${item.name}. It heals some health.`);
    updateUI();
  } else if (item.type === "weapon") {
    const old = state.equipment.weapon;
    state.equipment.weapon = itemKey;
    state.inventory.splice(index, 1);
    if (old) state.inventory.push(old);
    logChat(`You wield the ${item.name}.`);
    updateUI();
  } else if (item.type === "shield") {
    const old = state.equipment.shield;
    state.equipment.shield = itemKey;
    state.inventory.splice(index, 1);
    if (old) state.inventory.push(old);
    logChat(`You equip the ${item.name}.`);
    updateUI();
  }
}

// Game Tick (Runs every 600ms like original RuneScape!)
setInterval(() => {
  // 1. Respawn Timers
  worldObjects.forEach(obj => {
    if (obj.depleted && --obj.respawn <= 0) obj.depleted = false;
  });
  npcs.forEach(npc => {
    if (npc.dead && --npc.respawn <= 0) {
      npc.dead = false;
      npc.hp = npc.maxHp;
      npc.x = npc.spawnX;
      npc.y = npc.spawnY;
    }
  });

  // 2. Movement (Stop 1 tile away if interacting with object/NPC)
  const stopDist = activeAction ? 1.5 : 0;
  const dist = Math.hypot(state.targetX - state.x, state.targetY - state.y);

  if (dist > stopDist) {
    if (state.x < state.targetX) state.x++;
    else if (state.x > state.targetX) state.x--;
    if (state.y < state.targetY) state.y++;
    else if (state.y > state.targetY) state.y--;
    return;
  }

  // 3. Process Active Action (Gathering or Combat)
  if (!activeAction) return;

  if (activeAction.type === "gather") {
    const obj = activeAction.target;
    if (obj.depleted) {
      activeAction = null;
      return;
    }
    actionTimer++;
    if (actionTimer >= 2) {
      actionTimer = 0;
      if (obj.type === "tree") {
        if (addItem("logs")) {
          addXp("Woodcutting", 25);
          logChat("You get some logs.");
          obj.depleted = true;
          obj.respawn = 8;
          activeAction = null;
        }
      } else if (obj.type === "copper") {
        if (addItem("copper")) {
          addXp("Mining", 18);
          logChat("You manage to mine some copper.");
          obj.depleted = true;
          obj.respawn = 6;
          activeAction = null;
        }
      } else if (obj.type === "tin") {
        if (addItem("tin")) {
          addXp("Mining", 18);
          logChat("You manage to mine some tin.");
          obj.depleted = true;
          obj.respawn = 6;
          activeAction = null;
        }
      } else if (obj.type === "fish") {
        if (addItem("raw_shrimp")) {
          addXp("Fishing", 15);
          logChat("You catch some shrimp.");
        }
      }
    }
  } else if (activeAction.type === "combat") {
    const npc = activeAction.target;
    if (npc.dead) {
      activeAction = null;
      return;
    }

    // Player attacks NPC
    const weaponBonus = state.equipment.weapon ? ITEMS[state.equipment.weapon].atk : 0;
    const maxHit = Math.floor(1 + (state.skills.Strength.lvl + weaponBonus) * 0.6);
    const dmg = Math.floor(Math.random() * (maxHit + 1));

    npc.hp -= dmg;
    hitSplats.push({ dmg, x: npc.x * TILE_SIZE + 20, y: npc.y * TILE_SIZE + 10, timer: 25 });

    if (dmg > 0) {
      addXp("Attack", dmg * 2);
      addXp("Strength", dmg * 2);
      addXp("Hitpoints", dmg);
    }

    if (npc.hp <= 0) {
      npc.dead = true;
      npc.respawn = 12;
      activeAction = null;
      logChat(`You defeated the ${npc.name}!`, "log-combat");
      addItem("coins");
      if (Math.random() > 0.5) addItem("raw_shrimp");
      return;
    }

    // NPC counter-attacks Player
    const shieldBonus = state.equipment.shield ? ITEMS[state.equipment.shield].def : 0;
    const blockChance = Math.min(0.6, (state.skills.Defense.lvl + shieldBonus) * 0.05);
    const npcDmg = Math.random() < blockChance ? 0 : Math.floor(Math.random() * (npc.maxHit + 1));

    state.hp -= npcDmg;
    hitSplats.push({ dmg: npcDmg, x: state.x * TILE_SIZE + 20, y: state.y * TILE_SIZE + 10, timer: 25 });

    if (state.hp <= 0) {
      logChat("Oh dear, you are dead! You respawn in Lumbridge.", "log-combat");
      state.hp = state.maxHp;
      state.x = 7;
      state.y = 5;
      state.targetX = 7;
      state.targetY = 5;
      activeAction = null;
    }
    updateUI();
  }
}, 600);

// Render Loop (60 FPS)
function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Draw Grass Grid
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? "#3b6e22" : "#36661f";
      ctx.fillRect(c * TILE_SIZE, r * TILE_SIZE, TILE_SIZE, TILE_SIZE);
    }
  }

  // Draw Fishing Pond (Bottom Right)
  ctx.fillStyle = "#1e6bb8";
  ctx.fillRect(13 * TILE_SIZE, 8 * TILE_SIZE, 3 * TILE_SIZE, 3 * TILE_SIZE);

  // Draw Dirt Path
  ctx.fillStyle = "#7a6648";
  ctx.fillRect(5 * TILE_SIZE, 2 * TILE_SIZE, 5 * TILE_SIZE, 4 * TILE_SIZE);

  // Draw World Objects
  worldObjects.forEach(obj => {
    const px = obj.x * TILE_SIZE;
    const py = obj.y * TILE_SIZE;
    if (obj.depleted) {
      ctx.fillStyle = "#4a3b2c";
      ctx.fillRect(px + 10, py + 10, 20, 20);
      return;
    }
    ctx.fillStyle = obj.color;
    if (obj.type === "tree") {
      ctx.beginPath();
      ctx.arc(px + 20, py + 20, 16, 0, Math.PI * 2);
      ctx.fill();
    } else if (obj.type === "fish") {
      ctx.strokeStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(px + 20, py + 20, 10, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillRect(px + 6, py + 6, 28, 28);
    }
  });

  // Draw NPCs
  npcs.forEach(npc => {
    if (npc.dead) return;
    const px = npc.x * TILE_SIZE;
    const py = npc.y * TILE_SIZE;

    ctx.fillStyle = npc.name.includes("Guard") ? "#b30000" : "#4d8822";
    ctx.fillRect(px + 8, py + 8, 24, 24);

    // HP Bar above NPC
    ctx.fillStyle = "#ff0000";
    ctx.fillRect(px + 4, py - 4, 32, 4);
    ctx.fillStyle = "#00ff00";
    ctx.fillRect(px + 4, py - 4, 32 * (npc.hp / npc.maxHp), 4);
  });

  // Draw Player
  const plX = state.x * TILE_SIZE;
  const plY = state.y * TILE_SIZE;
  ctx.fillStyle = "#f2c994"; // Head
  ctx.fillRect(plX + 12, plY + 4, 16, 12);
  ctx.fillStyle = "#2b547e"; // Classic Blue Shirt
  ctx.fillRect(plX + 10, plY + 16, 20, 18);

  // Draw Hit Splats
  hitSplats.forEach((splat, idx) => {
    ctx.fillStyle = splat.dmg === 0 ? "#0055ff" : "#cc0000";
    ctx.beginPath();
    ctx.arc(splat.x, splat.y, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 12px Courier New";
    ctx.textAlign = "center";
    ctx.fillText(splat.dmg, splat.x, splat.y + 4);
    splat.timer--;
    if (splat.timer <= 0) hitSplats.splice(idx, 1);
  });

  // Draw Floating XP Drops
  floatingXp.forEach((xp, idx) => {
    ctx.fillStyle = `rgba(255, 255, 255, ${xp.alpha})`;
    ctx.font = "bold 12px Courier New";
    ctx.textAlign = "center";
    ctx.fillText(xp.text, xp.x, xp.y);
    xp.y -= 0.6;
    xp.alpha -= 0.015;
    if (xp.alpha <= 0) floatingXp.splice(idx, 1);
  });

  requestAnimationFrame(draw);
}

// UI Updates
function switchTab(tabName) {
  document.querySelectorAll(".tab-content").forEach(el => el.classList.remove("active"));
  document.querySelectorAll(".tab-btn").forEach(el => el.classList.remove("active"));
  document.getElementById(`tab-${tabName}`).classList.add("active");
  event.target.classList.add("active");
}

function updateUI() {
  document.getElementById("hp-display").textContent = `${state.hp}/${state.maxHp}`;
  const cmb = Math.floor((state.skills.Attack.lvl + state.skills.Strength.lvl + state.skills.Defense.lvl + state.skills.Hitpoints.lvl) / 4);
  document.getElementById("cmb-display").textContent = cmb;

  // Render Skills
  const skillsGrid = document.getElementById("skills-grid");
  skillsGrid.innerHTML = "";
  Object.keys(state.skills).forEach(name => {
    const s = state.skills[name];
    const div = document.createElement("div");
    div.className = "skill-box";
    div.innerHTML = `<span>${name.slice(0, 6)}</span><span class="skill-lvl">${s.lvl}</span>`;
    div.onmouseenter = () => {
      document.getElementById("skill-detail").textContent = `${name}: Lvl ${s.lvl} (${s.xp} XP)`;
    };
    skillsGrid.appendChild(div);
  });

  // Render Inventory
  const invGrid = document.getElementById("inventory-grid");
  invGrid.innerHTML = "";
  for (let i = 0; i < 28; i++) {
    const slot = document.createElement("div");
    slot.className = "inv-slot";
    const itemKey = state.inventory[i];
    if (itemKey && ITEMS[itemKey]) {
      slot.textContent = ITEMS[itemKey].name;
      slot.style.color = ITEMS[itemKey].color;
      slot.onclick = () => useInventoryItem(i);
    }
    invGrid.appendChild(slot);
  }

  // Render Equipment
  const wpn = state.equipment.weapon ? ITEMS[state.equipment.weapon] : null;
  const shd = state.equipment.shield ? ITEMS[state.equipment.shield] : null;
  document.getElementById("eq-weapon").textContent = wpn ? wpn.name : "None";
  document.getElementById("eq-shield").textContent = shd ? shd.name : "None";
  document.getElementById("stat-atk").textContent = `+${wpn ? wpn.atk : 0}`;
  document.getElementById("stat-def").textContent = `+${shd ? shd.def : 0}`;
}

function saveGame() {
  localStorage.setItem("rsClassicSave", JSON.stringify(state));
  logChat("Game progress saved.");
}

function resetGame() {
  localStorage.removeItem("rsClassicSave");
  location.reload();
}

// Init
logChat("Welcome to Gielinor Lite.");
logChat("Tip: Open your Bag tab and click your Bronze Sword to equip it!");
updateUI();
draw();
