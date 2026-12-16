// Turn engine: one keyboard turn at a time; foes declare intent, then resolve it.
import { buildWorld, stormChange, rngFrom, GEAR, FOES, W, H } from "./world.js";
import { render } from "./render.js";

const els = Object.fromEntries(["map", "regionbar", "quest", "vitals", "intent", "choice", "pack", "legend", "log", "overlay"].map((id) => [id, document.getElementById(id)]));
let state;

function newRun(seedText) {
  const world = buildWorld(seedText);
  state = {
    world, region: 0, x: 2, y: 7, hp: 24, maxHp: 24, stamina: 6, turn: 0,
    pack: [], stance: "ready", focused: false, braced: false, cursed: false,
    phase: "quest", over: false, pendingItem: null, kills: 0, gearFound: 0,
    log: [`<b>The mountain calls.</b> Seed “${seedText}”: ${world.quest.title.toLowerCase()} in region ${world.quest.region + 1}.`],
    strikeDamage() { return 3 + (this.pack.includes("pick") ? 2 : 0) + (this.focused ? 3 : 0); },
  };
  world.regions[0].visited = true;
  rollIntents();
  els.overlay.hidden = true;
  draw();
}
const region = () => state.world.regions[state.region];
const say = (m) => state.log.push(m);
const draw = () => render(state, els);
const foeAt = (x, y) => region().foes.find((f) => f.alive && f.x === x && f.y === y);
const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

function rollIntents() {
  const rnd = rngFrom(state.world.seed + state.turn * 7919 + state.region * 131);
  for (const f of region().foes) if (f.alive && f.stun <= 0) f.intent = FOES[f.kind].intents[Math.floor(rnd() * FOES[f.kind].intents.length)];
}

function endTurn() {
  if (state.over) return;
  state.turn++;
  if (state.cursed && !state.pack.includes("salt")) hurt(1, "The curse gnaws at you.");
  for (const f of [...region().foes]) if (f.alive) foeAct(f);
  state.braced = false;
  if (state.stance === "braced") state.stance = "ready";
  rollIntents();
  if (state.hp <= 0) die();
  draw();
}

function hurt(n, why) {
  if (state.braced) n = state.pack.includes("shield") ? 0 : Math.ceil(n / 2);
  if (state.stance === "focused") n += 2;
  state.hp -= n;
  say(`${why} <b>-${n} HP</b>${state.braced ? " (braced)" : ""}.`);
}

function foeAct(f) {
  if (state.hp <= 0) return;
  if (f.stun > 0) { f.stun--; say(`${FOES[f.kind].name} is stunned and loses its turn.`); return; }
  const d = dist(f, state), dx = Math.sign(state.x - f.x), dy = Math.sign(state.y - f.y);
  const darkBonus = region().biome === "dark" && !state.pack.includes("lantern") ? 2 : 0;
  if (f.intent === "maul" && d === 1) {
    hurt(FOES[f.kind].dmg + darkBonus, `${FOES[f.kind].name} mauls you`);
    if (state.braced && state.pack.includes("shield")) { f.x -= dx; f.y -= dy; say("Your shield shoves it back a tile."); }
  } else if (f.intent === "lunge" && (dx === 0 || dy === 0) && d <= 4) {
    f.x = state.x - dx; f.y = state.y - dy;
    hurt(FOES[f.kind].dmg + darkBonus, `${FOES[f.kind].name} lunges down the red line`);
  } else if (f.intent === "spit" && (f.x === state.x || f.y === state.y) && d <= 6) {
    hurt(FOES[f.kind].dmg - 1 + darkBonus, `${FOES[f.kind].name} spits across the pass`);
  } else if (f.intent === "gust" && d <= 4) {
    if (state.braced) say("You brace against the gust and hold your ground.");
    else {
      const nx = state.x + dx * (state.pack.includes("kite") ? 4 : 2), ny = state.y + dy * 2;
      if (passable(nx, ny, true)) { state.x = nx; state.y = ny; say(state.pack.includes("kite") ? "The gust catches your Gale Kite — you soar over the drop!" : "The gust shoves you across the scree."); }
      else hurt(3, "The gust slams you into the rock");
    }
  } else { // stalk: step toward the player, preferring the longer axis
    const steps = Math.abs(state.x - f.x) > Math.abs(state.y - f.y) ? [[dx, 0], [0, dy]] : [[0, dy], [dx, 0]];
    for (const [mx, my] of steps) {
      const nx = f.x + mx, ny = f.y + my;
      if ((mx || my) && passable(nx, ny) && !foeAt(nx, ny) && !(nx === state.x && ny === state.y)) { f.x = nx; f.y = ny; break; }
    }
    if (dist(f, state) === 1) say(`${FOES[f.kind].name} flanks you — it will maul next turn unless you act.`);
  }
}

function passable(x, y, forPlayer = false) {
  if (x < 0 || y < 0 || x >= W || y >= H) return false;
  const ch = region().grid[y][x];
  if (ch === "#" || ch === "^" || ch === "T") return false;
  if (ch === " ") return forPlayer && state.pack.includes("rope");
  if (ch === "R") return forPlayer && state.pack.includes("pick");
  return true;
}

function move(dx, dy) {
  if (state.over) return;
  const nx = state.x + dx, ny = state.y + dy;
  const foe = foeAt(nx, ny);
  if (foe) return strike(foe);
  const exit = region().exits.find((e) => e.x === nx && e.y === ny);
  if (exit) {
    state.region = exit.to; region().visited = true;
    state.x = dx > 0 ? 1 : W - 2; state.y = 7;
    say(`You cross into <b>region ${state.region + 1}/9 — ${region().name}</b>.`);
    if (state.phase === "return" && state.region === 0) return win();
    return endTurn();
  }
  if (!passable(nx, ny, true)) {
    const ch = region().grid[ny]?.[nx];
    say(ch === " " ? "A chasm. A <b>rope</b> would make it a road; the bridge is the long way." :
        ch === "R" ? "Rockfall blocks the trail. An <b>ice pick</b> smashes through; otherwise detour." : "The mountain says no.");
    draw(); return;
  }
  state.x = nx; state.y = ny; state.stance = "ready";
  const ch = region().grid[ny][nx];
  if (ch === "~" && !state.pack.includes("crampons") && passable(nx + dx, ny + dy, true) && !foeAt(nx + dx, ny + dy)) {
    state.x += dx; state.y += dy; say("Ice! Without <b>crampons</b> you slide an extra tile — sometimes a gift, sometimes a grave.");
  }
  if (ch === "%" && state.world.quest.kind === "curse" && !state.pack.includes("salt")) { state.cursed = true; say("Curse-mist clings to you. <b>Salt</b> would have kept it off."); }
  pickUp();
  questCheck();
  endTurn();
}

function strike(foe) {
  const dmg = state.strikeDamage();
  foe.hp -= dmg; state.focused = false; state.stance = "ready";
  say(`You strike the ${FOES[foe.kind].name} for <b>${dmg}</b>${foe.hp > 0 ? ` — it has ${foe.hp} HP and its intent still lands.` : "."}`);
  if (foe.hp <= 0) {
    foe.alive = false; state.kills++;
    say(`<b>${FOES[foe.kind].name} driven off!</b> +2 stamina.`);
    state.stamina = Math.min(10, state.stamina + 2);
    if (foe.beast) completeQuest();
  }
  endTurn();
}

function pickUp() {
  const i = region().items.findIndex((it) => it.x === state.x && it.y === state.y);
  if (i < 0) return;
  const [item] = region().items.splice(i, 1);
  state.gearFound++;
  if (state.pack.length < 4) { state.pack.push(item.gear); say(`Picked up <b>${GEAR[item.gear].icon} ${GEAR[item.gear].name}</b> — ${GEAR[item.gear].use}.`); }
  else { state.pendingItem = item.gear; say(`Pack full (4/4). Swap a slot (1–4) for <b>${GEAR[item.gear].name}</b>, or leave it — gear you drop is a decision too.`); }
}

function questCheck() {
  const q = state.world.quest, t = region().questTile;
  if (state.phase !== "quest" || !t || state.region !== q.region || state.x !== t.x || state.y !== t.y) return;
  if (q.kind === "beast") { say("The beast's lair. Drive out its keeper first — brace its maul, sidestep its lunge."); return; }
  if (q.kind === "curse" && !state.pack.includes("salt")) { state.cursed = true; hurt(4, "You break the curse-stone bare-handed; it bites back"); }
  completeQuest();
}

function completeQuest() {
  if (state.phase === "return") return;
  state.phase = "return";
  const notes = stormChange(state.world, rngFrom(state.world.seed ^ 0x5eed));
  say(`<b>${state.world.quest.title} — done!</b> Then the storm hits: ${notes[state.region]}. Every region home has changed. <b>Return to region 1.</b>`);
}

function useGear() {
  if (state.over) return;
  const near = region().foes.filter((f) => f.alive).sort((a, b) => dist(a, state) - dist(b, state))[0];
  if (state.pack.includes("herbs") && state.hp <= state.maxHp - 6) {
    state.pack.splice(state.pack.indexOf("herbs"), 1); state.hp = Math.min(state.maxHp, state.hp + 8);
    say("You mend with the <b>Herb Kit</b>: +8 HP. The kit is spent — was now the moment?");
  } else if (state.pack.includes("chime") && near && dist(near, state) <= 4) {
    let n = 0; for (const f of region().foes) if (f.alive && dist(f, state) <= 4) { f.stun = 3; n++; }
    say(`You ring the <b>Iron Chime</b> — ${n} foe${n > 1 ? "s" : ""} stunned for 3 turns. Spend them well.`);
  } else if (state.pack.includes("bolas") && near) {
    near.stun = 2; say(`<b>Bolas</b> pin the ${FOES[near.kind].name} for 2 turns. Strike it or walk past — both are tactics.`);
  } else if (state.pack.includes("kite")) {
    const nx = Math.min(W - 2, state.x + 4);
    if (passable(nx, state.y, true)) { state.x = nx; say("You ride the <b>Gale Kite</b> four tiles east, over hazards and hunters alike."); }
  } else if (state.pack.includes("rope") && near && dist(near, state) <= 3) {
    near.x += Math.sign(state.x - near.x) * 2; near.y += Math.sign(state.y - near.y) * 2;
    say(`Your <b>rope</b> yanks the ${FOES[near.kind].name} off its line — its intent now points at empty air.`);
  } else { say("No gear answers this moment. Q uses herbs, chime, bolas, kite or rope when they matter."); draw(); return; }
  endTurn();
}

function outcome(title, body) {
  state.over = true; draw();
  els.overlay.innerHTML = `<div class="card"><h1>${title}</h1><p>${body}</p>` +
    `<p>Seed “${state.world.seedText}” · ${state.turn} turns · ${state.kills} foes driven off · ${state.gearFound} gear found · pack: ${state.pack.map((g) => GEAR[g].name).join(", ") || "empty"}</p>` +
    `<p class="press">Press N — a new seed, a new quest, the same mountain.</p></div>`;
  els.overlay.hidden = false;
}
function die() { outcome("☠ THE MOUNTAIN KEEPS YOU", `Death ends the run in region ${state.region + 1} (${region().name}). The clue was true; the pack, the stance or the sidestep was wrong. That is the game.`); }
function win() { outcome("🏔 YOU ANSWERED THE CALL", `${state.world.quest.title} — done, and you walked the storm-changed pass home with ${state.hp} HP to spare. The gear you carried was the route you chose.`); }

// Screenshot presets: real game states, set up deterministically for the dossier.
function preset(name) {
  if (name === "cover") {
    newRun("bell-7");
    state.region = 7; state.world.regions.forEach((r, i) => { r.visited = i <= 7; });
    state.pack = ["crampons", "rope", "lantern", "chime"]; state.x = 20; state.y = 6; state.hp = 17; state.turn = 64;
    say("Region 8 of 9. The <b>Sun Relic (*)</b> glints where the true clue promised — and its keeper is reading your pack.");
    draw();
  } else if (name === "fight") {
    newRun("bell-7");
    state.region = 4; state.world.regions.forEach((r, i) => { r.visited = i <= 4; });
    state.pack = ["crampons", "chime", "kite"]; state.x = 12; state.y = 7; state.hp = 19;
    const r = region();
    r.foes = [{ kind: "lynx", x: 14, y: 7, hp: 6, intent: "lunge", stun: 0, alive: true },
              { kind: "crow", x: 18, y: 4, hp: 5, intent: "gust", stun: 0, alive: true }];
    r.items = [{ gear: "shield", x: 10, y: 10 }];
    say("The lynx flattens its ears — <b>LUNGE</b> down the red line. Sidestep, brace, chime, or strike first?");
    draw();
  } else if (name === "return") {
    newRun("bell-7"); state.pack = ["rope", "pick", "lantern", "herbs"];
    state.region = 6; state.world.regions.forEach((r) => { r.visited = true; });
    state.x = 10; state.y = 7; state.hp = 14; completeQuest(); draw();
  } else if (name === "end") {
    newRun("bell-7"); state.pack = ["crampons", "salt"]; state.region = 7; state.x = 20; state.y = 5;
    state.turn = 87; state.kills = 5; state.gearFound = 6; state.hp = 0; die();
  }
}

const params = new URLSearchParams(location.search);
if (params.get("shot")) preset(params.get("shot"));
else newRun(params.get("seed") || "bell-7");

addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (k === "n") return newRun("seed-" + Math.floor(Math.random() * 99999));
  if (state.over) return;
  const moves = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
  if (moves[k]) { e.preventDefault(); move(...moves[k]); }
  else if (k === "b") { state.braced = true; state.stance = "braced"; state.stamina = Math.min(10, state.stamina + 2); say("You <b>brace</b> — damage halved, +2 stamina, turn spent. Patience is a weapon."); endTurn(); }
  else if (k === "f") { state.focused = true; state.stance = "focused"; say("You <b>focus</b> — next strike hits far harder, but you are exposed (+2 damage taken)."); endTurn(); }
  else if (k === "q") useGear();
  else if (k === ".") { say("You wait, reading the intent. Sometimes the best move is the foe's mistake."); endTurn(); }
  else if (["1", "2", "3", "4"].includes(k) && state.pendingItem) {
    const i = Number(k) - 1, dropped = state.pack[i];
    region().items.push({ gear: dropped, x: state.x, y: state.y });
    state.pack[i] = state.pendingItem; state.pendingItem = null;
    say(`Swapped <b>${GEAR[dropped].name}</b> for <b>${GEAR[state.pack[i]].name}</b>. The mountain will test that choice on the way home.`);
    endTurn();
  }
});
els.map.addEventListener("click", (e) => {
  const r = els.map.getBoundingClientRect();
  const x = Math.floor((e.clientX - r.left) / r.width * W), y = Math.floor((e.clientY - r.top) / r.height * H);
  const dx = Math.sign(x - state.x), dy = Math.sign(y - state.y);
  if (Math.abs(x - state.x) >= Math.abs(y - state.y) && dx) move(dx, 0); else if (dy) move(0, dy);
});
