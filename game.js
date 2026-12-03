const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");
const miniCanvas = document.getElementById("minimapCanvas");
const miniCtx = miniCanvas.getContext("2d");

// World & Camera Settings
const MAP_SIZE = 72; // 72x72 open world
const BASE_TILE = 48;
let zoom = 1.0; // Supports 0.5x (zoomed out) to 2.0x (zoomed in)

// Tile IDs: 0=Grass, 1=DirtPath, 2=Cobblestone, 3=Water, 4=WoodBridge, 5=StoneWall, 6=WoodFloor, 7=Sand, 8=DarkGround
const TILE_COLORS = {
  0: "#3b6e22",
  1: "#8c724d",
  2: "#7d7d7d",
  3: "#1d63b8",
  4: "#6e4726",
  5: "#474747",
  6: "#5e3c1e",
  7: "#c9b379",
  8: "#2d3329"
};

const WALKABLE_TILES = new Set([0, 1, 2, 4, 6, 7, 8]);

// Item Definitions
const ITEMS = {
  logs: { name: "Logs", type: "resource", color: "#9c6633" },
  oak_logs: { name: "Oak Logs", type: "resource", color: "#754c24" },
  copper: { name: "Copper Ore", type: "resource", color: "#d97736" },
  tin: { name: "Tin Ore", type: "resource", color: "#b5bfc9" },
  iron: { name: "Iron Ore", type: "resource", color: "#8a5a44" },
  raw_shrimp: { name: "Raw Shrimp", type: "resource", color: "#e89999" },
  cooked_shrimp: { name: "Shrimp", type: "food", heal: 4, color: "#ff6666" },
  raw_trout: { name: "Raw Trout", type: "resource", color: "#99c2e8" },
  cooked_trout: { name: "Trout", type: "food", heal: 7, color: "#66b3ff" },
  bones: { name: "Bones", type: "resource", color: "#e6e2d3" },
  bronze_sword: { name: "Bronze Sword", type: "weapon", atk: 4, str: 3, color: "#cd7f32" },
  bronze_shield: { name: "Bronze Shield", type: "shield", def: 3, color: "#cd7f32" },
  iron_scimitar: { name: "Iron Scimitar", type: "weapon", atk: 9, str: 8, color: "#c0c0c0" },
  iron_plate: { name: "Iron Platebody", type: "armor", def: 10, color: "#c0c0c0" },
  rune_scimitar: { name: "Rune Scimitar", type: "weapon", atk: 20, str: 18, color: "#33cccc" }
};

// Player State (Starts outside Lumbridge Castle Courtyard)
let state = {
  x: 20,
  y: 36,
  targetX: 20,
  targetY: 36,
  facing: "down",
  hp: 10,
  maxHp: 10,
  gp: 25,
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
  inventory: ["bronze_sword", "cooked_shrimp", "cooked_shrimp"],
  equipment: { weapon: null, shield: null, armor: null }
};

// Build the Open World Map
let worldMap = Array.from({ length: MAP_SIZE }, () => Array(MAP_SIZE).fill(0));
let roofs = []; // { x, y, w, h, color, label }
let worldObjects = [];
let npcs = [];

function buildWorld() {
  // 1. River Lum running North-South around x=31..34
  for (let y = 0; y < MAP_SIZE; y++) {
    const curve = Math.floor(Math.sin(y * 0.14) * 2.5);
    for (let x = 31 + curve; x <= 34 + curve; x++) {
      if (x >= 0 && x < MAP_SIZE) worldMap[y][x] = 3;
    }
    // Sandy riverbanks
    if (30 + curve >= 0) worldMap[y][30 + curve] = 7;
    if (35 + curve < MAP_SIZE) worldMap[y][35 + curve] = 7;
  }

  // 2. Dark Swamp / Ruins biome in the Southeast (x > 42, y > 44)
  for (let y = 44; y < MAP_SIZE; y++) {
    for (let x = 42; x < MAP_SIZE; x++) {
      worldMap[y][x] = 8;
    }
  }

  // 3. Main Dirt Roads & Bridges
  // East-West King's Road (y = 36)
  for (let x = 8; x < 64; x++) {
    if (worldMap[36][x] === 3) {
      worldMap[35][x] = 4;
      worldMap[36][x] = 4;
      worldMap[37][x] = 4;
    } else {
      worldMap[36][x] = 1;
      if (worldMap[37][x] !== 3) worldMap[37][x] = 1;
    }
  }
  // North Road to Stone City (x = 46, y = 12..36)
  for (let y = 12; y <= 36; y++) {
    worldMap[y][46] = 1;
    worldMap[y][47] = 1;
  }

  // 4. Helper to construct enterable Buildings with doors & roofs
  function buildHouse(bx, by, bw, bh, wallTile, floorTile, doorSide, roofColor, label) {
    for (let y = by; y < by + bh; y++) {
      for (let x = bx; x < bx + bw; x++) {
        const isEdge = x === bx || x === bx + bw - 1 || y === by || y === by + bh - 1;
        worldMap[y][x] = isEdge ? wallTile : floorTile;
      }
    }
    // Carve doorway
    const midX = bx + Math.floor(bw / 2);
    const midY = by + Math.floor(bh / 2);
    if (doorSide === "east") worldMap[midY][bx + bw - 1] = floorTile;
    if (doorSide === "west") worldMap[midY][bx] = floorTile;
    if (doorSide === "south") worldMap[by + bh - 1][midX] = floorTile;
    if (doorSide === "north") worldMap[by][midX] = floorTile;

    roofs.push({ x: bx, y: by, w: bw, h: bh, color: roofColor, label });
  }

  // Lumbridge Castle (West of River)
  buildHouse(10, 31, 8, 11, 5, 2, "east", "#595959", "Lumbridge Castle");
  // Lumbridge General Store & Smithy
  buildHouse(21, 28, 6, 5, 5, 6, "south", "#7a3b1e", "Smithy");
  // Riverbank Fishing Hut
  buildHouse(23, 41, 5, 5, 5, 6, "north", "#6e4726", "Fishing Hut");

  // Northern Town Plaza (Varrock Outskirts)
  for (let y = 10; y <= 20; y++) {
    for (let x = 40; x <= 54; x++) {
      worldMap[y][x] = 2; // Cobblestone square
    }
  }
  buildHouse(39, 8, 6, 5, 5, 6, "south", "#8a3324", "Weapon Shop");
  buildHouse(50, 8, 6, 5, 5, 6, "south", "#2e5266", "Town Hall");
  buildHouse(52, 16, 6, 6, 5, 6, "west", "#595959", "Guard Barracks");

  // 5. Place Interactive World Objects (Trees, Rocks, Anvils, Fires, Fishing)
  const addObj = (type, name, x, y) => {
    worldObjects.push({ id: worldObjects.length + 1, type, name, x, y, depleted: false, respawn: 0 });
  };

  // Anvils & Campfires
  addObj("anvil", "Anvil", 23, 30);
  addObj("anvil", "Anvil", 41, 10);
  addObj("fire", "Campfire", 21, 37);
  addObj("fire", "Campfire", 45, 16);

  // Fishing Spots along River Lum
  addObj("fish_shrimp", "Net Fishing Spot", 30, 39);
  addObj("fish_shrimp", "Net Fishing Spot", 30, 43);
  addObj("fish_trout", "Lure Fishing Spot", 35, 25);
  addObj("fish_trout", "Lure Fishing Spot", 35, 29);

  // Mining Quarry (Southwest Hills)
  const quarryRocks = [
    ["copper", "Copper Rock", 12, 47], ["copper", "Copper Rock", 14, 48], ["copper", "Copper Rock", 11, 50],
    ["tin", "Tin Rock", 16, 47], ["tin", "Tin Rock", 17, 49], ["tin", "Tin Rock", 15, 51],
    ["iron", "Iron Rock", 13, 54], ["iron", "Iron Rock", 16, 55], ["iron", "Iron Rock", 19, 53]
  ];
  quarryRocks.forEach(r => addObj(r[0], r[1], r[2], r[3]));

  // Scatter Trees & Oak Trees across grassy woodlands
  const treeCoords = [
    [19, 25], [25, 25], [27, 32], [18, 42], [22, 49], [26, 53], [9, 24], [14, 22],
    [38, 32], [40, 27], [51, 28], [56, 32], [58, 24], [38, 40], [58, 40], [62, 18]
  ];
  treeCoords.forEach(([tx, ty]) => addObj("tree", "Tree", tx, ty));

  const oakCoords = [
    [15, 26], [27, 46], [42, 23], [55, 27], [60, 34], [37, 21]
  ];
  oakCoords.forEach(([tx, ty]) => addObj("oak", "Oak Tree", tx, ty));

  // 6. Spawn Monsters ("Bad Guys") across regions
  const spawnNpc = (type, name, x, y, hp, maxHit, xp, loot) => {
    npcs.push({
      id: npcs.length + 100,
      type, name, x, y, spawnX: x, spawnY: y,
      hp, maxHp: hp, maxHit, xp, loot,
      dead: false, respawn: 0
    });
  };

  // East of Lumbridge River: Goblins (Lvl 2)
  spawnNpc("goblin", "Goblin (Lvl 2)", 38, 35, 8, 2, 25, "bones");
  spawnNpc("goblin", "Goblin (Lvl 2)", 40, 38, 8, 2, 25, "bones");
  spawnNpc("goblin", "Goblin (Lvl 2)", 42, 33, 8, 2, 25, "cooked_shrimp");
  spawnNpc("goblin", "Goblin (Lvl 2)", 39, 41, 8, 2, 25, "bones");

  // Northern City: City Guards (Lvl 9)
  spawnNpc("guard", "Guard (Lvl 9)", 45, 14, 22, 4, 65, "iron");
  spawnNpc("guard", "Guard (Lvl 9)", 49, 17, 22, 4, 65, "cooked_trout");
  spawnNpc("guard", "Guard (Lvl 9)", 47, 22, 22, 4, 65, "iron");

  // Southeast Dark Ruins: Skeletons (Lvl 14) & Dark Wizards (Lvl 20)
  spawnNpc("skeleton", "Skeleton (Lvl 14)", 47, 49, 32, 6, 110, "bones");
  spawnNpc("skeleton", "Skeleton (Lvl 14)", 52, 52, 32, 6, 110, "iron_scimitar");
  spawnNpc("wizard", "Dark Wizard (Lvl 20)", 57, 56, 48, 9, 180, "rune_scimitar");
  spawnNpc("wizard", "Dark Wizard (Lvl 20)", 54, 60, 48, 9, 180, "cooked_trout");
}

buildWorld();

// Load Save if present
if (localStorage.getItem("rsOpenWorldSave")) {
  try {
    state = JSON.parse(localStorage.getItem("rsOpenWorldSave"));
  } catch (e) {
    console.error("Save corrupted");
  }
}

let activeAction = null;
let actionTimer = 0;
let hitSplats = [];
let floatingXp = [];
let clickMarker = null;

// Zoom Control (Buttons & Mouse Wheel)
function changeZoom(delta) {
  zoom = Math.max(0.5, Math.min(2.0, +(zoom + delta).toFixed(2)));
  logChat(`Camera zoom: ${Math.round(zoom * 100)}%`);
}

canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  changeZoom(e.deltaY < 0 ? 0.25 : -0.25);
});

// Helper: Convert screen click to world grid coordinates (centered on player)
function screenToWorld(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const sx = clientX - rect.left;
  const sy = clientY - rect.top;
  const tilePx = BASE_TILE * zoom;

  const camCenterX = (state.x + 0.5) * tilePx;
  const camCenterY = (state.y + 0.5) * tilePx;

  const worldPxX = sx - canvas.width / 2 + camCenterX;
  const worldPxY = sy - canvas.height / 2 + camCenterY;

  return {
    gx: Math.floor(worldPxX / tilePx),
    gy: Math.floor(worldPxY / tilePx)
  };
}

function logChat(msg, className = "") {
  const log = document.getElementById("chat-log");
  const p = document.createElement("p");
  p.className = "log-msg " + className;
  p.textContent = msg;
  log.appendChild(p);
  log.scrollTop = log.scrollHeight;
}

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
    text: `+${amount} ${skillName}`,
    wx: state.x + 0.5,
    wy: state.y - 0.2,
    alpha: 1.0
  });

  if (skill.lvl > oldLvl) {
    logChat(`Congratulations! You advanced a ${skillName} level! You are now level ${skill.lvl}.`, "log-levelup");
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

// Hover Tooltip
canvas.addEventListener("mousemove", (e) => {
  const { gx, gy } = screenToWorld(e.clientX, e.clientY);
  const tooltip = document.getElementById("hover-tooltip");

  if (gx < 0 || gy < 0 || gx >= MAP_SIZE || gy >= MAP_SIZE) {
    tooltip.textContent = "Out of bounds";
    return;
  }

  const npc = npcs.find(n => !n.dead && n.x === gx && n.y === gy);
  if (npc) {
    tooltip.textContent = `Attack ${npc.name}`;
    tooltip.style.color = "#ff4d4d";
    return;
  }

  const obj = worldObjects.find(o => !o.depleted && o.x === gx && o.y === gy);
  if (obj) {
    let verb = "Use";
    if (obj.type === "tree" || obj.type === "oak") verb = "Chop down";
    if (obj.type === "copper" || obj.type === "tin" || obj.type === "iron") verb = "Mine";
    if (obj.type.startsWith("fish")) verb = "Fish";
    tooltip.textContent = `${verb} ${obj.name}`;
    tooltip.style.color = "#00ffff";
    return;
  }

  tooltip.textContent = WALKABLE_TILES.has(worldMap[gy][gx]) ? "Walk here" : "Blocked";
  tooltip.style.color = "#ffffff";
});

// Main Viewport Click
canvas.addEventListener("click", (e) => {
  const { gx, gy } = screenToWorld(e.clientX, e.clientY);
  handleWorldTarget(gx, gy);
});

// Minimap Click-to-Walk
miniCanvas.addEventListener("click", (e) => {
  const rect = miniCanvas.getBoundingClientRect();
  const gx = Math.floor(((e.clientX - rect.left) / miniCanvas.width) * MAP_SIZE);
  const gy = Math.floor(((e.clientY - rect.top) / miniCanvas.height) * MAP_SIZE);
  handleWorldTarget(gx, gy);
});

function handleWorldTarget(gx, gy) {
  if (gx < 0 || gy < 0 || gx >= MAP_SIZE || gy >= MAP_SIZE) return;

  const npc = npcs.find(n => !n.dead && n.x === gx && n.y === gy);
  if (npc) {
    state.targetX = npc.x;
    state.targetY = npc.y;
    activeAction = { type: "combat", target: npc };
    clickMarker = { x: gx, y: gy, color: "#ff3333", timer: 18 };
    return;
  }

  const obj = worldObjects.find(o => !o.depleted && o.x === gx && o.y === gy);
  if (obj) {
    state.targetX = obj.x;
    state.targetY = obj.y;
    activeAction = { type: "gather", target: obj };
    clickMarker = { x: gx, y: gy, color: "#ff3333", timer: 18 };
    return;
  }

  if (!WALKABLE_TILES.has(worldMap[gy][gx])) {
    logChat("You can't reach that.");
    return;
  }

  state.targetX = gx;
  state.targetY = gy;
  activeAction = null;
  clickMarker = { x: gx, y: gy, color: "#ffff00", timer: 18 };
}

// Crafting & Cooking
function craftItem(itemKey) {
  const nearAnvil = worldObjects.some(o => o.type === "anvil" && Math.hypot(state.x - o.x, state.y - o.y) <= 2.2);
  const nearFire = worldObjects.some(o => o.type === "fire" && Math.hypot(state.x - o.x, state.y - o.y) <= 2.2);

  if (itemKey === "cooked_shrimp" || itemKey === "cooked_trout") {
    if (!nearFire) {
      logChat("Stand next to a Campfire to cook food.");
      return;
    }
    const rawKey = itemKey === "cooked_shrimp" ? "raw_shrimp" : "raw_trout";
    if (removeItem(rawKey)) {
      addItem(itemKey);
      addXp("Cooking", itemKey === "cooked_shrimp" ? 30 : 55);
      logChat(`You successfully cook the ${ITEMS[itemKey].name}.`);
    } else {
      logChat(`You need ${ITEMS[rawKey].name} to cook that.`);
    }
    return;
  }

  if (!nearAnvil) {
    logChat("Stand next to an Anvil (in Lumbridge Smithy or Northern Weapon Shop) to smith.");
    return;
  }

  const count = (k) => state.inventory.filter(i => i === k).length;

  if (itemKey === "bronze_sword") {
    if (count("copper") >= 1 && count("tin") >= 1) {
      removeItem("copper"); removeItem("tin");
      addItem("bronze_sword");
      addXp("Smithing", 35);
      logChat("You smith a Bronze Sword.");
    } else logChat("Requires 1 Copper Ore and 1 Tin Ore.");
  } else if (itemKey === "bronze_shield") {
    if (state.skills.Smithing.lvl < 2) return logChat("Requires Level 2 Smithing.");
    if (count("copper") >= 2 && count("tin") >= 2) {
      removeItem("copper"); removeItem("copper"); removeItem("tin"); removeItem("tin");
      addItem("bronze_shield");
      addXp("Smithing", 65);
      logChat("You forge a Bronze Sq Shield.");
    } else logChat("Requires 2 Copper Ore and 2 Tin Ore.");
  } else if (itemKey === "iron_scimitar") {
    if (state.skills.Smithing.lvl < 5) return logChat("Requires Level 5 Smithing.");
    if (count("iron") >= 2) {
      removeItem("iron"); removeItem("iron");
      addItem("iron_scimitar");
      addXp("Smithing", 110);
      logChat("You forge a sharp Iron Scimitar.");
    } else logChat("Requires 2 Iron Ore.");
  } else if (itemKey === "iron_plate") {
    if (state.skills.Smithing.lvl < 8) return logChat("Requires Level 8 Smithing.");
    if (count("iron") >= 4) {
      removeItem("iron"); removeItem("iron"); removeItem("iron"); removeItem("iron");
      addItem("iron_plate");
      addXp("Smithing", 220);
      logChat("You hammer out an Iron Platebody.");
    } else logChat("Requires 4 Iron Ore.");
  }
}

function useInventoryItem(index) {
  const itemKey = state.inventory[index];
  const item = ITEMS[itemKey];
  if (!item) return;

  if (item.type === "food") {
    state.inventory.splice(index, 1);
    state.hp = Math.min(state.maxHp, state.hp + item.heal);
    logChat(`You eat the ${item.name}. It heals ${item.heal} HP.`);
    updateUI();
  } else if (["weapon", "shield", "armor"].includes(item.type)) {
    const slot = item.type;
    const old = state.equipment[slot];
    state.equipment[slot] = itemKey;
    state.inventory.splice(index, 1);
    if (old) state.inventory.push(old);
    logChat(`You equip the ${item.name}.`);
    updateUI();
  }
}

// Smart Step Pathfinding (Navigates around walls & water)
function stepTowards(tx, ty, stopDist) {
  const dist = Math.hypot(tx - state.x, ty - state.y);
  if (dist <= stopDist) return true; // Arrived

  const dx = Math.sign(tx - state.x);
  const dy = Math.sign(ty - state.y);

  if (Math.abs(tx - state.x) >= Math.abs(ty - state.y)) {
    state.facing = dx > 0 ? "right" : "left";
  } else {
    state.facing = dy > 0 ? "down" : "up";
  }

  // Candidate steps in priority order
  const candidates = [
    [state.x + dx, state.y + dy],
    [state.x + dx, state.y],
    [state.x, state.y + dy],
    [state.x + dx, state.y - 1],
    [state.x + dx, state.y + 1],
    [state.x - 1, state.y + dy],
    [state.x + 1, state.y + dy]
  ];

  for (const [nx, ny] of candidates) {
    if (nx >= 0 && ny >= 0 && nx < MAP_SIZE && ny < MAP_SIZE) {
      if (WALKABLE_TILES.has(worldMap[ny][nx])) {
        state.x = nx;
        state.y = ny;
        break;
      }
    }
  }
  return Math.hypot(tx - state.x, ty - state.y) <= stopDist;
}

// Update Region Label
function updateZoneLabel() {
  const lbl = document.getElementById("zone-label");
  if (state.y < 24 && state.x > 36) lbl.textContent = "Varrock Outskirts";
  else if (state.y > 43 && state.x > 41) lbl.textContent = "Dark Wizard Ruins";
  else if (state.y > 45 && state.x < 24) lbl.textContent = "Lumbridge Swamp Mine";
  else lbl.textContent = "Lumbridge";
}

// Game Tick (600ms classic RuneScape tick)
setInterval(() => {
  // Respawns
  worldObjects.forEach(o => { if (o.depleted && --o.respawn <= 0) o.depleted = false; });
  npcs.forEach(n => {
    if (n.dead && --n.respawn <= 0) {
      n.dead = false;
      n.hp = n.maxHp;
      n.x = n.spawnX;
      n.y = n.spawnY;
    }
  });

  // Wandering NPCs when out of combat
  npcs.forEach(n => {
    if (!n.dead && (!activeAction || activeAction.target !== n) && Math.random() < 0.25) {
      const wx = n.x + Math.floor(Math.random() * 3) - 1;
      const wy = n.y + Math.floor(Math.random() * 3) - 1;
      if (Math.hypot(wx - n.spawnX, wy - n.spawnY) <= 3 && WALKABLE_TILES.has(worldMap[wy]?.[wx])) {
        n.x = wx;
        n.y = wy;
      }
    }
  });

  // Movement
  const stopDist = activeAction ? 1.5 : 0;
  if (activeAction && activeAction.type === "combat") {
    state.targetX = activeAction.target.x;
    state.targetY = activeAction.target.y;
  }

  const arrived = stepTowards(state.targetX, state.targetY, stopDist);
  updateZoneLabel();

  if (!arrived || !activeAction) return;

  // Gathering Actions
  if (activeAction.type === "gather") {
    const obj = activeAction.target;
    if (obj.depleted) { activeAction = null; return; }

    actionTimer++;
    if (actionTimer >= 2) {
      actionTimer = 0;
      if (obj.type === "tree" || obj.type === "oak") {
        const isOak = obj.type === "oak";
        if (isOak && state.skills.Woodcutting.lvl < 5) {
          logChat("You need Level 5 Woodcutting to chop Oak trees.");
          activeAction = null;
          return;
        }
        if (addItem(isOak ? "oak_logs" : "logs")) {
          addXp("Woodcutting", isOak ? 45 : 25);
          logChat(`You get some ${isOak ? "oak " : ""}logs.`);
          obj.depleted = true;
          obj.respawn = 10;
          activeAction = null;
        }
      } else if (["copper", "tin", "iron"].includes(obj.type)) {
        if (obj.type === "iron" && state.skills.Mining.lvl < 5) {
          logChat("You need Level 5 Mining to mine Iron ore.");
          activeAction = null;
          return;
        }
        if (addItem(obj.type)) {
          addXp("Mining", obj.type === "iron" ? 40 : 20);
          logChat(`You manage to mine some ${obj.type} ore.`);
          obj.depleted = true;
          obj.respawn = 8;
          activeAction = null;
        }
      } else if (obj.type.startsWith("fish")) {
        const isTrout = obj.type === "fish_trout";
        if (isTrout && state.skills.Fishing.lvl < 4) {
          logChat("You need Level 4 Fishing to catch Trout.");
          activeAction = null;
          return;
        }
        if (addItem(isTrout ? "raw_trout" : "raw_shrimp")) {
          addXp("Fishing", isTrout ? 35 : 18);
          logChat(`You catch a ${isTrout ? "trout" : "shrimp"}.`);
        }
      }
    }
  }

  // Combat Actions
  if (activeAction.type === "combat") {
    const npc = activeAction.target;
    if (npc.dead) { activeAction = null; return; }

    const wpn = state.equipment.weapon ? ITEMS[state.equipment.weapon] : { atk: 0, str: 0 };
    const maxHit = Math.floor(1 + (state.skills.Strength.lvl + wpn.str) * 0.55);
    const hitChance = Math.min(0.9, 0.55 + (state.skills.Attack.lvl + wpn.atk) * 0.03);
    const dmg = Math.random() < hitChance ? Math.floor(Math.random() * (maxHit + 1)) : 0;

    npc.hp -= dmg;
    hitSplats.push({ dmg, wx: npc.x + 0.5, wy: npc.y + 0.3, timer: 25 });

    if (dmg > 0) {
      addXp("Attack", dmg * 2);
      addXp("Strength", dmg * 2);
      addXp("Hitpoints", dmg);
    }

    if (npc.hp <= 0) {
      npc.dead = true;
      npc.respawn = 15;
      activeAction = null;
      const gpDrop = Math.floor(Math.random() * (npc.maxHit * 8)) + 5;
      state.gp += gpDrop;
      logChat(`You defeated ${npc.name} and looted ${gpDrop} coins!`, "log-loot");
      if (npc.loot && Math.random() < 0.65) {
        addItem(npc.loot);
        logChat(`Drop: ${ITEMS[npc.loot].name}`, "log-loot");
      }
      updateUI();
      return;
    }

    // Monster Counter-Attack
    const shdDef = state.equipment.shield ? ITEMS[state.equipment.shield].def : 0;
    const armDef = state.equipment.armor ? ITEMS[state.equipment.armor].def : 0;
    const blockChance = Math.min(0.75, (state.skills.Defense.lvl + shdDef + armDef) * 0.035);
    const npcDmg = Math.random() < blockChance ? 0 : Math.floor(Math.random() * (npc.maxHit + 1));

    state.hp -= npcDmg;
    hitSplats.push({ dmg: npcDmg, wx: state.x + 0.5, wy: state.y + 0.3, timer: 25 });

    if (state.hp <= 0) {
      logChat("Oh dear, you are dead! You respawn outside Lumbridge Castle.", "log-combat");
      state.hp = state.maxHp;
      state.x = 20;
      state.y = 36;
      state.targetX = 20;
      state.targetY = 36;
      activeAction = null;
    }
    updateUI();
  }
}, 600);

// ==========================================
// PIXEL-ART SPRITE & WORLD RENDERING
// ==========================================
function drawObjectSprite(obj, px, py, s) {
  if (obj.depleted) {
    // Tree stump or mined rock base
    ctx.fillStyle = obj.type.includes("tree") || obj.type === "oak" ? "#5c3a1d" : "#4a4a4a";
    ctx.fillRect(px + s * 0.3, py + s * 0.45, s * 0.4, s * 0.35);
    return;
  }

  if (obj.type === "tree" || obj.type === "oak") {
    const isOak = obj.type === "oak";
    // Shadow
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.beginPath();
    ctx.ellipse(px + s * 0.5, py + s * 0.85, s * 0.42, s * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
    // Trunk
    ctx.fillStyle = "#593818";
    ctx.fillRect(px + s * 0.38, py + s * 0.45, s * 0.24, s * 0.4);
    // Layered Canopy
    ctx.fillStyle = isOak ? "#16400e" : "#1f5414";
    ctx.beginPath();
    ctx.arc(px + s * 0.5, py + s * 0.35, s * (isOak ? 0.46 : 0.38), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isOak ? "#246117" : "#2e751f";
    ctx.beginPath();
    ctx.arc(px + s * 0.44, py + s * 0.28, s * (isOak ? 0.32 : 0.25), 0, Math.PI * 2);
    ctx.fill();
  } else if (["copper", "tin", "iron"].includes(obj.type)) {
    // Grey Boulder Base
    ctx.fillStyle = "#666666";
    ctx.beginPath();
    ctx.moveTo(px + s * 0.15, py + s * 0.8);
    ctx.lineTo(px + s * 0.25, py + s * 0.3);
    ctx.lineTo(px + s * 0.75, py + s * 0.28);
    ctx.lineTo(px + s * 0.88, py + s * 0.8);
    ctx.closePath();
    ctx.fill();
    // Ore Veins
    ctx.fillStyle = obj.type === "copper" ? "#d97736" : obj.type === "tin" ? "#d0dae3" : "#783f27";
    ctx.fillRect(px + s * 0.32, py + s * 0.42, s * 0.16, s * 0.14);
    ctx.fillRect(px + s * 0.55, py + s * 0.52, s * 0.18, s * 0.15);
  } else if (obj.type.startsWith("fish")) {
    // Animated water ripples
    const pulse = Math.sin(Date.now() * 0.006) * 0.08;
    ctx.strokeStyle = "#b3e0ff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px + s * 0.5, py + s * 0.5, s * (0.28 + pulse), 0, Math.PI * 2);
    ctx.stroke();
  } else if (obj.type === "anvil") {
    ctx.fillStyle = "#2b2b2b";
    ctx.fillRect(px + s * 0.2, py + s * 0.4, s * 0.6, s * 0.35);
    ctx.fillStyle = "#595959";
    ctx.fillRect(px + s * 0.15, py + s * 0.32, s * 0.7, s * 0.15);
  } else if (obj.type === "fire") {
    // Logs + flickering flame
    ctx.fillStyle = "#5c3614";
    ctx.fillRect(px + s * 0.2, py + s * 0.65, s * 0.6, s * 0.15);
    const flicker = Math.sin(Date.now() * 0.02) * s * 0.06;
    ctx.fillStyle = "#ff5500";
    ctx.beginPath();
    ctx.arc(px + s * 0.5, py + s * 0.52, s * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffcc00";
    ctx.beginPath();
    ctx.arc(px + s * 0.5, py + s * 0.55 + flicker, s * 0.14, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCharacterSprite(px, py, s, bodyColor, headColor, isWizard, weaponColor) {
  // Shadow
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(px + s * 0.5, py + s * 0.88, s * 0.28, s * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();

  // Legs
  ctx.fillStyle = "#3b2c1d";
  ctx.fillRect(px + s * 0.34, py + s * 0.62, s * 0.12, s * 0.24);
  ctx.fillRect(px + s * 0.54, py + s * 0.62, s * 0.12, s * 0.24);

  // Torso / Robe
  ctx.fillStyle = bodyColor;
  ctx.fillRect(px + s * 0.3, py + s * 0.34, s * 0.4, s * 0.32);

  // Head
  ctx.fillStyle = headColor;
  ctx.fillRect(px + s * 0.36, py + s * 0.14, s * 0.28, s * 0.22);

  // Wizard Hat if Dark Wizard
  if (isWizard) {
    ctx.fillStyle = "#1a1a2e";
    ctx.beginPath();
    ctx.moveTo(px + s * 0.24, py + s * 0.18);
    ctx.lineTo(px + s * 0.5, py - s * 0.12);
    ctx.lineTo(px + s * 0.76, py + s * 0.18);
    ctx.closePath();
    ctx.fill();
  }

  // Equipped Weapon
  if (weaponColor) {
    ctx.fillStyle = weaponColor;
    ctx.fillRect(px + s * 0.72, py + s * 0.22, s * 0.09, s * 0.42);
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const tilePx = BASE_TILE * zoom;

  const camLeft = (state.x + 0.5) * tilePx - canvas.width / 2;
  const camTop = (state.y + 0.5) * tilePx - canvas.height / 2;

  const startCol = Math.max(0, Math.floor(camLeft / tilePx));
  const endCol = Math.min(MAP_SIZE - 1, Math.ceil((camLeft + canvas.width) / tilePx));
  const startRow = Math.max(0, Math.floor(camTop / tilePx));
  const endRow = Math.min(MAP_SIZE - 1, Math.ceil((camTop + canvas.height) / tilePx));

  // 1. Render Visible Terrain Tiles with Pixel Texture Details
  for (let r = startRow; r <= endRow; r++) {
    for (let c = startCol; c <= endCol; c++) {
      const t = worldMap[r][c];
      const px = Math.floor(c * tilePx - camLeft);
      const py = Math.floor(r * tilePx - camTop);

      ctx.fillStyle = TILE_COLORS[t];
      ctx.fillRect(px, py, Math.ceil(tilePx), Math.ceil(tilePx));

      // Subtle Grass Blades / Cobble Joints / Water Shimmer
      if (t === 0 && (r * 7 + c * 13) % 5 === 0) {
        ctx.fillStyle = "#48822b";
        ctx.fillRect(px + tilePx * 0.3, py + tilePx * 0.4, tilePx * 0.12, tilePx * 0.12);
      } else if (t === 2) {
        ctx.strokeStyle = "#5c5c5c";
        ctx.strokeRect(px + 1, py + 1, tilePx - 2, tilePx - 2);
      } else if (t === 3 && (r + c + Math.floor(Date.now() / 500)) % 4 === 0) {
        ctx.fillStyle = "#3a82d6";
        ctx.fillRect(px + tilePx * 0.2, py + tilePx * 0.45, tilePx * 0.4, tilePx * 0.08);
      } else if (t === 5) {
        // 3D Stone Wall Top & Front Face
        ctx.fillStyle = "#666666";
        ctx.fillRect(px, py, Math.ceil(tilePx), Math.ceil(tilePx * 0.65));
        ctx.strokeStyle = "#333333";
        ctx.strokeRect(px, py, Math.ceil(tilePx), Math.ceil(tilePx));
      }
    }
  }

  // 2. Click Destination Marker
  if (clickMarker && clickMarker.timer > 0) {
    const mx = (clickMarker.x + 0.5) * tilePx - camLeft;
    const my = (clickMarker.y + 0.5) * tilePx - camTop;
    ctx.strokeStyle = clickMarker.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mx - 6, my - 6); ctx.lineTo(mx + 6, my + 6);
    ctx.moveTo(mx + 6, my - 6); ctx.lineTo(mx - 6, my + 6);
    ctx.stroke();
    clickMarker.timer--;
  }

  // 3. Render World Objects
  worldObjects.forEach(obj => {
    if (obj.x >= startCol - 1 && obj.x <= endCol + 1 && obj.y >= startRow - 1 && obj.y <= endRow + 1) {
      drawObjectSprite(obj, obj.x * tilePx - camLeft, obj.y * tilePx - camTop, tilePx);
    }
  });

  // 4. Render Monsters ("Bad Guys")
  npcs.forEach(npc => {
    if (npc.dead) return;
    if (npc.x < startCol - 1 || npc.x > endCol + 1 || npc.y < startRow - 1 || npc.y > endRow + 1) return;

    const px = npc.x * tilePx - camLeft;
    const py = npc.y * tilePx - camTop;

    if (npc.type === "goblin") drawCharacterSprite(px, py, tilePx, "#6e4726", "#4d8822", false, "#8c6239");
    else if (npc.type === "guard") drawCharacterSprite(px, py, tilePx, "#a82020", "#f2c994", false, "#c0c0c0");
    else if (npc.type === "skeleton") drawCharacterSprite(px, py, tilePx, "#d9d4c7", "#ebe6d8", false, "#b0b0b0");
    else if (npc.type === "wizard") drawCharacterSprite(px, py, tilePx, "#1f1f3d", "#e0b899", true, "#8a2be2");

    // HP Bar
    ctx.fillStyle = "#990000";
    ctx.fillRect(px + tilePx * 0.15, py - 6, tilePx * 0.7, 5);
    ctx.fillStyle = "#00cc00";
    ctx.fillRect(px + tilePx * 0.15, py - 6, tilePx * 0.7 * (npc.hp / npc.maxHp), 5);
  });

  // 5. Render Player (Always Centered)
  const plPx = state.x * tilePx - camLeft;
  const plPy = state.y * tilePx - camTop;
  const wpnColor = state.equipment.weapon ? ITEMS[state.equipment.weapon].color : null;
  const bodyColor = state.equipment.armor ? ITEMS[state.equipment.armor].color : "#2b547e";
  drawCharacterSprite(plPx, plPy, tilePx, bodyColor, "#f2c994", false, wpnColor);

  // 6. Render Building Roofs (Fade away automatically when Player walks inside!)
  roofs.forEach(rf => {
    const playerInside = state.x >= rf.x && state.x < rf.x + rf.w && state.y >= rf.y && state.y < rf.y + rf.h;
    if (playerInside) return;

    const rx = rf.x * tilePx - camLeft;
    const ry = rf.y * tilePx - camTop;
    const rw = rf.w * tilePx;
    const rh = rf.h * tilePx;

    ctx.fillStyle = rf.color;
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeStyle = "#1c150e";
    ctx.lineWidth = 2;
    ctx.strokeRect(rx, ry, rw, rh);

    if (zoom >= 0.75) {
      ctx.fillStyle = "#ffff00";
      ctx.font = `bold ${Math.max(10, Math.floor(12 * zoom))}px Courier New`;
      ctx.textAlign = "center";
      ctx.fillText(rf.label, rx + rw / 2, ry + rh / 2 + 4);
    }
  });

  // 7. Hit Splats
  hitSplats.forEach((splat, idx) => {
    const sx = splat.wx * tilePx - camLeft;
    const sy = splat.wy * tilePx - camTop;
    ctx.fillStyle = splat.dmg === 0 ? "#0055ff" : "#cc0000";
    ctx.beginPath();
    ctx.arc(sx, sy, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 12px Courier New";
    ctx.textAlign = "center";
    ctx.fillText(splat.dmg, sx, sy + 4);
    splat.timer--;
    if (splat.timer <= 0) hitSplats.splice(idx, 1);
  });

  // 8. Floating XP Drops
  floatingXp.forEach((xp, idx) => {
    const sx = xp.wx * tilePx - camLeft;
    const sy = xp.wy * tilePx - camTop;
    ctx.fillStyle = `rgba(255, 255, 255, ${xp.alpha})`;
    ctx.font = "bold 12px Courier New";
    ctx.textAlign = "center";
    ctx.fillText(xp.text, sx, sy);
    xp.wy -= 0.015;
    xp.alpha -= 0.015;
    if (xp.alpha <= 0) floatingXp.splice(idx, 1);
  });

  drawMinimap();
  requestAnimationFrame(draw);
}

// Render Top-Right World Minimap
function drawMinimap() {
  const scale = miniCanvas.width / MAP_SIZE;
  for (let r = 0; r < MAP_SIZE; r++) {
    for (let c = 0; c < MAP_SIZE; c++) {
      miniCtx.fillStyle = TILE_COLORS[worldMap[r][c]];
      miniCtx.fillRect(c * scale, r * scale, Math.ceil(scale), Math.ceil(scale));
    }
  }

  // NPCs as red dots
  miniCtx.fillStyle = "#ff3333";
  npcs.forEach(n => {
    if (!n.dead) miniCtx.fillRect(n.x * scale, n.y * scale, 2.5, 2.5);
  });

  // Player as bright white dot
  miniCtx.fillStyle = "#ffffff";
  miniCtx.fillRect(state.x * scale - 1, state.y * scale - 1, 3.5, 3.5);
}

// UI Tabs & Panels
function switchTab(tabName, btn) {
  document.querySelectorAll(".tab-content").forEach(el => el.classList.remove("active"));
  document.querySelectorAll(".tab-btn").forEach(el => el.classList.remove("active"));
  document.getElementById(`tab-${tabName}`).classList.add("active");
  btn.classList.add("active");
}

function updateUI() {
  document.getElementById("hp-display").textContent = `${state.hp}/${state.maxHp}`;
  document.getElementById("gp-display").textContent = state.gp;
  const cmb = Math.floor((state.skills.Attack.lvl + state.skills.Strength.lvl + state.skills.Defense.lvl + state.skills.Hitpoints.lvl) / 4);
  document.getElementById("cmb-display").textContent = cmb;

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

  const wpn = state.equipment.weapon ? ITEMS[state.equipment.weapon] : null;
  const shd = state.equipment.shield ? ITEMS[state.equipment.shield] : null;
  const arm = state.equipment.armor ? ITEMS[state.equipment.armor] : null;
  document.getElementById("eq-weapon").textContent = wpn ? wpn.name : "None";
  document.getElementById("eq-shield").textContent = shd ? shd.name : "None";
  document.getElementById("eq-armor").textContent = arm ? arm.name : "None";
  document.getElementById("stat-atk").textContent = `+${wpn ? wpn.atk : 0}`;
  document.getElementById("stat-str").textContent = `+${wpn ? wpn.str : 0}`;
  document.getElementById("stat-def").textContent = `+${(shd ? shd.def : 0) + (arm ? arm.def : 0)}`;
}

function saveGame() {
  localStorage.setItem("rsOpenWorldSave", JSON.stringify(state));
  logChat("Game progress saved.");
}

function resetGame() {
  localStorage.removeItem("rsOpenWorldSave");
  location.reload();
}

// Init
logChat("Welcome to Gielinor Classic.");
logChat("Explore west to Lumbridge Castle, cross the River Lum bridge east to fight Goblins, or head north to Varrock Outskirts!");
updateUI();
draw();
