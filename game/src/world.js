// Seeded world: nine connected regions of one mountain pass, one quest per seed.
export function hashSeed(text) {
  let h = 2166136261;
  for (const c of String(text)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function rngFrom(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const W = 30, H = 15;
export const REGIONS = [
  { name: "Trailhead Pines", glyph: "T", biome: "pines" },
  { name: "Goat Steps", glyph: "^", biome: "steps" },
  { name: "Scree Shelf", glyph: ":", biome: "scree" },
  { name: "Frozen Tarn", glyph: "~", biome: "ice" },
  { name: "Wind Gap", glyph: "»", biome: "wind" },
  { name: "Lantern Dark", glyph: "%", biome: "dark" },
  { name: "Chasm Bridges", glyph: "=", biome: "chasm" },
  { name: "Bell Shrine", glyph: "†", biome: "shrine" },
  { name: "The Summit Maw", glyph: "M", biome: "summit" },
];
// A winding chain with two shortcuts: every region connects onward, 2<->5 and 4<->7 loop back.
export const LINKS = { 0: [1], 1: [0, 2, 4], 2: [1, 3], 3: [2, 4, 6], 4: [3, 5, 1], 5: [4, 6], 6: [5, 7, 3], 7: [6, 8], 8: [7] };

export const GEAR = {
  crampons: { icon: "c", name: "Crampons", use: "ice never slips you; +1 strike on ice" },
  rope: { icon: "r", name: "Climbing Rope", use: "cross chasms; Q: yank a foe 2 tiles" },
  lantern: { icon: "l", name: "Storm Lantern", use: "see in the dark; wraiths lose their bonus" },
  chime: { icon: "!", name: "Iron Chime", use: "Q: ring — stun every foe in earshot (3 turns)" },
  salt: { icon: "s", name: "Warding Salt", use: "break a curse safely; curses can't drain you" },
  kite: { icon: "k", name: "Gale Kite", use: "Q: ride the gust 4 tiles; storm winds carry you home" },
  pick: { icon: "p", name: "Ice Pick", use: "+2 strike; smash rockfall blocking the trail" },
  herbs: { icon: "+", name: "Herb Kit", use: "Q: mend 8 HP (consumed)" },
  bolas: { icon: "o", name: "Bolas", use: "Q: throw — pin the nearest foe for 2 turns" },
  shield: { icon: ")", name: "Kite Shield", use: "brace blocks all damage and shoves the attacker" },
};

export const FOES = {
  goat: { icon: "g", name: "Ridge Goat", hp: 7, dmg: 3, intents: ["lunge", "stalk", "maul"] },
  lynx: { icon: "x", name: "Pass Lynx", hp: 6, dmg: 4, intents: ["stalk", "maul", "lunge"] },
  wraith: { icon: "W", name: "Tarn Wraith", hp: 8, dmg: 4, intents: ["spit", "stalk", "maul"] },
  crow: { icon: "v", name: "Gust Crow", hp: 5, dmg: 3, intents: ["gust", "spit", "stalk"] },
  keeper: { icon: "K", name: "Bell Keeper", hp: 16, dmg: 5, intents: ["maul", "gust", "lunge", "spit"] },
};
export const INTENT_TEXT = {
  lunge: "LUNGE — charges in a straight line (red tiles). Sidestep or brace!",
  maul: "MAUL — heavy hit if you stay beside it. Strike first, brace, or step away.",
  spit: "SPIT — ranged shot down its row/column. Break line of sight or close in.",
  gust: "GUST — shoves you 2 tiles toward the drop. Brace, or let it carry you somewhere useful.",
  stalk: "STALK — moves to flank you. It will maul next turn if it ends beside you.",
  stunned: "STUNNED — it loses this turn. Hit it hard or walk past.",
};

const QUESTS = [
  { kind: "relic", title: "Recover the Sun Relic", verb: "Take the relic", item: "Sun Relic" },
  { kind: "curse", title: "Break the Tarn Curse", verb: "Break the curse-stone", item: "Cursed Stone" },
  { kind: "beast", title: "Drive Out the Summit Beast", verb: "Drive out the beast", item: "Summit Beast" },
];

export function buildWorld(seedText) {
  const seed = hashSeed(seedText), rnd = rngFrom(seed);
  const quest = { ...QUESTS[Math.floor(rnd() * 3)], region: 6 + Math.floor(rnd() * 3) };
  const dirWord = ["east and up", "north-east, past the wind", "up where the bells hang"][quest.region - 6];
  quest.clue = `The old cairn reads true: “${quest.item} waits ${dirWord} — region ${quest.region + 1} of 9. ` +
    (quest.kind === "curse" ? "Salt keeps the curse off your skin.”" : quest.kind === "beast" ? "It hates iron bells and a braced stance.”" : "Gear, not greed, opens the way.”");
  // Gear placement: the gating piece for each hazard sits 1-2 regions before it; extras are choices.
  const gearPlan = [
    [0, "herbs"], [1, "crampons"], [2, "bolas"], [2, "pick"], [3, "lantern"],
    [4, "kite"], [5, "rope"], [5, "salt"], [6, "chime"], [7, "shield"], [4, "herbs"],
  ];
  const regions = REGIONS.map((meta, i) => makeRegion(meta, i, rnd, quest, gearPlan));
  return { seedText, seed, quest, regions };
}

function makeRegion(meta, idx, rnd, quest, gearPlan) {
  const grid = [];
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) {
      let ch = ".";
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) ch = "#";
      else if (rnd() < 0.07) ch = meta.biome === "pines" ? "T" : "^";
      else if (meta.biome === "ice" && rnd() < 0.3) ch = "~";
      else if (meta.biome === "dark" && rnd() < 0.22) ch = "%";
      else if (meta.biome === "wind" && rnd() < 0.16) ch = "»";
      else if (meta.biome === "scree" && rnd() < 0.14) ch = ":";
      row.push(ch);
    }
    grid.push(row);
  }
  // A chasm band with one narrow natural bridge: rope turns it into a highway.
  if (meta.biome === "chasm") {
    const bridgeY = 3 + Math.floor(rnd() * (H - 6));
    for (let y = 1; y < H - 1; y++) for (const x of [14, 15]) grid[y][x] = y === bridgeY ? "=" : " ";
  }
  if (meta.biome === "ice") for (let x = 8; x < 22; x++) grid[7][x] = "~";
  // Exits on the east/west walls (and a north shortcut where the graph loops).
  const exits = [];
  const midY = 7;
  if (LINKS[idx].some((n) => n > idx)) { grid[midY][W - 1] = ">"; exits.push({ x: W - 1, y: midY, to: Math.min(...LINKS[idx].filter((n) => n > idx)) }); }
  if (LINKS[idx].some((n) => n < idx)) { grid[midY][0] = "<"; exits.push({ x: 0, y: midY, to: Math.max(...LINKS[idx].filter((n) => n < idx)) }); }
  for (let x = 1; x < W - 1; x++) { if (grid[midY][x] === "#" || grid[midY][x] === "^" || grid[midY][x] === "T") grid[midY][x] = "."; }
  const free = (x, y) => grid[y] && grid[y][x] !== "#" && grid[y][x] !== "^" && grid[y][x] !== "T" && grid[y][x] !== " ";
  const spot = () => { for (let i = 0; i < 200; i++) { const x = 2 + Math.floor(rnd() * (W - 4)), y = 2 + Math.floor(rnd() * (H - 4)); if (free(x, y) && y !== midY) return { x, y }; } return { x: 3, y: 3 }; };
  const items = gearPlan.filter(([r]) => r === idx).map(([, g]) => ({ gear: g, ...spot() }));
  const foes = [];
  const foeKinds = ["goat", "lynx", "crow", "wraith"];
  const count = idx === 0 ? 1 : 1 + Math.floor(rnd() * 2) + (idx > 5 ? 1 : 0);
  for (let i = 0; i < count; i++) {
    const kind = idx >= 5 && rnd() < 0.4 ? "wraith" : foeKinds[Math.floor(rnd() * 3)];
    foes.push({ kind, ...spot(), hp: FOES[kind].hp, intent: "stalk", stun: 0, alive: true });
  }
  let questTile = null;
  if (quest.region === idx) {
    questTile = { x: W - 4, y: 3 };
    grid[questTile.y][questTile.x] = quest.kind === "beast" ? "B" : quest.kind === "relic" ? "*" : "§";
    if (quest.kind === "beast") foes.push({ kind: "keeper", x: W - 5, y: 3, hp: 22, intent: "maul", stun: 0, alive: true, beast: true });
  }
  return { ...meta, idx, grid, exits, items, foes, questTile, visited: false };
}

// The storm rewrites the pass for the walk home: rockfall, flood-ice, fresh hunters.
export function stormChange(world, rnd) {
  const notes = [];
  for (const r of world.regions) {
    for (let i = 0; i < 7; i++) {
      const x = 2 + Math.floor(rnd() * (W - 4)), y = 2 + Math.floor(rnd() * (H - 4));
      if (y === 7) continue;
      if (r.grid[y][x] === ".") r.grid[y][x] = r.biome === "ice" || r.biome === "chasm" ? "~" : "R";
    }
    if (r.idx > 0 && r.idx < 8) r.foes.push({ kind: r.idx > 4 ? "wraith" : "lynx", x: W - 4, y: 4, hp: 7, intent: "stalk", stun: 0, alive: true, storm: true });
    notes.push(`${r.name}: ${r.biome === "chasm" ? "meltwater over the bridge" : "rockfall (R) and storm hunters"}`);
  }
  return notes;
}
