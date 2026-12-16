// Rendering: ASCII map + the panels a player (or judge) reads at a glance.
import { W, H, GEAR, FOES, INTENT_TEXT, LINKS } from "./world.js";

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
export function telegraphTiles(state) {
  const tiles = new Set();
  const r = state.world.regions[state.region];
  for (const f of r.foes) {
    if (!f.alive || f.stun > 0) continue;
    const dx = Math.sign(state.x - f.x), dy = Math.sign(state.y - f.y);
    if (f.intent === "lunge" && (dx === 0 || dy === 0)) for (let i = 1; i <= 4; i++) tiles.add(`${f.x + dx * i},${f.y + dy * i}`);
    if (f.intent === "spit" && (f.x === state.x || f.y === state.y)) for (let i = 1; i <= 6; i++) tiles.add(`${f.x + dx * i},${f.y + dy * i}`);
    if (f.intent === "maul") for (const [ox, oy] of [[1,0],[-1,0],[0,1],[0,-1]]) tiles.add(`${f.x + ox},${f.y + oy}`);
  }
  return tiles;
}

export function render(state, els) {
  const r = state.world.regions[state.region];
  const tele = telegraphTiles(state);
  const dark = r.biome === "dark" && !state.pack.includes("lantern");
  let out = "";
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let ch = r.grid[y][x], cls = "";
      const item = r.items.find((i) => i.x === x && i.y === y);
      const foe = r.foes.find((f) => f.alive && f.x === x && f.y === y);
      if (item) { ch = GEAR[item.gear].icon; cls = "gear"; }
      if (ch === "#" || ch === "^") cls = "wall";
      if (ch === "T") cls = "tree";
      if (ch === "~" || ch === "»") cls = "haz";
      if (ch === "%" || ch === "R") cls = "haz2";
      if (ch === ">" || ch === "<" || ch === "=") cls = "exit";
      if (ch === "*" || ch === "§" || ch === "B") cls = "quest";
      if (tele.has(`${x},${y}`) && ch === ".") { ch = "·"; cls = "tele"; }
      else if (tele.has(`${x},${y}`)) cls = "tele";
      if (foe) { ch = FOES[foe.kind].icon; cls = foe.beast ? "foe2" : "foe"; }
      if (dark && Math.abs(x - state.x) + Math.abs(y - state.y) > 4 && !(x === state.x && y === state.y)) { ch = "░"; cls = "dim"; }
      if (x === state.x && y === state.y) { ch = "@"; cls = "p"; }
      out += cls ? `<span class="${cls}">${esc(ch)}</span>` : esc(ch);
    }
    out += "\n";
  }
  els.map.innerHTML = out;
  const trail = state.world.regions.map((g, i) => i === state.region ? `[${i + 1}]` : g.visited ? `${i + 1}` : "·").join("─");
  els.regionbar.innerHTML = `Region ${state.region + 1}/9 · ${esc(r.name)} &nbsp; ${trail}` +
    (state.phase === "return" ? ` &nbsp;<span class="storm">⛈ STORM — the pass has changed. Get home to region 1!</span>` : "") +
    ` &nbsp;<span style="color:#8fb4c9">seed “${esc(state.world.seedText)}” · turn ${state.turn}</span>`;
  const q = state.world.quest;
  els.quest.innerHTML = `<h3>QUEST — ONE PER SEED</h3><div class="big">${esc(q.title)}</div>` +
    `<div>${state.phase === "return" ? "✔ Done. Now survive the changed pass home." : `${esc(q.verb)} in <b>region ${q.region + 1}</b>, then return to region 1.`}</div>` +
    `<div style="color:#aee6b8">True clue: ${esc(q.clue)}</div>`;
  els.vitals.innerHTML = `<h3>ADVENTURER @</h3>HP <span class="bar"><i style="width:${Math.max(0, state.hp / state.maxHp * 100)}%"></i></span> <b>${state.hp}/${state.maxHp}</b><br>` +
    `Stamina <span class="bar st"><i style="width:${state.stamina * 10}%"></i></span> <b>${state.stamina}/10</b> · stance: <b>${state.stance}</b>` +
    (state.cursed ? `<br><span style="color:#ff9d7a">☠ CURSED — lose 1 HP/turn until salt or shrine</span>` : "");
  const near = r.foes.filter((f) => f.alive).sort((a, b) => dist(a, state) - dist(b, state))[0];
  els.intent.innerHTML = `<h3>⚠ ENEMY INTENT — READ IT, THEN CHOOSE</h3>` + (near
    ? `<div class="big" style="color:#ff9d7a">${FOES[near.kind].icon} ${FOES[near.kind].name} · HP ${near.hp} · ${dist(near, state)} tiles</div><div>${esc(INTENT_TEXT[near.stun > 0 ? "stunned" : near.intent])}</div>`
    : `<div>No foe in this region. The mountain is only pretending to be quiet.</div>`);
  els.choice.innerHTML = `<h3>YOUR MOVE — EVERY OPTION HAS A PRICE</h3><ul>${choiceLines(state, near).map((c) => `<li>${c}</li>`).join("")}</ul>`;
  els.pack.innerHTML = `<h3>PACK ${state.pack.length}/4 — GEAR IS THE DECISION</h3>` +
    [0, 1, 2, 3].map((i) => {
      const g = state.pack[i];
      return g ? `<div class="slot"><span>${i + 1}. <b>${GEAR[g].icon} ${GEAR[g].name}</b></span><span>${esc(GEAR[g].use)}</span></div>`
               : `<div class="slot empty"><span>${i + 1}. — empty slot —</span><span>room for a choice</span></div>`;
    }).join("") +
    (state.pendingItem ? `<div style="color:#ffd97a">Pack full! Press 1–4 to swap out a slot for <b>${GEAR[state.pendingItem].name}</b>, or walk away.</div>` : "");
  els.legend.innerHTML = `<b>@</b> you · <b>&gt;&lt;</b> exits to regions ${LINKS[state.region].map((n) => n + 1).join(", ")} · <b>~</b> ice (crampons) · <b> </b>chasm (rope) · <b>%</b> dark (lantern) · <b>»</b> gust · <b>R</b> rockfall (pick) · red <b>·</b> = telegraphed danger`;
  els.log.innerHTML = state.log.slice(-4).map((l) => `<div>${l}</div>`).join("");
}
const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

export function choiceLines(state, near) {
  if (state.over) return ["The run is over. Press <b>N</b> for a new seed."];
  if (!near) return ["<b>Push on</b> toward the quest — every region you skip is gear you chose not to carry.",
                      "<b>Detour</b> for gear: a full pack forces a swap you will feel later."];
  const d = dist(near, state), dmg = state.strikeDamage();
  const lines = [];
  if (d === 1) lines.push(`<b>Strike</b> (bump it): deal ${dmg}${near.hp <= dmg ? " — that kills it before its intent lands" : `, it survives at ${near.hp - dmg} HP and answers`}.`);
  else lines.push(`<b>Close in</b>: ${d - 1} step${d > 2 ? "s" : ""} to striking range — its intent resolves on the way.`);
  lines.push(`<b>Brace (B)</b>: ${state.pack.includes("shield") ? "block ALL of it and shove it back" : "halve its damage"}, +2 stamina, but you give up the turn.`);
  lines.push(`<b>Focus (F)</b>: next strike ×2 (${dmg * 2}), but you take +2 damage this turn — a bet, not a button.`);
  if (near.intent === "lunge" || near.intent === "spit") lines.push(`<b>Sidestep</b> off the red line: its ${near.intent} whiffs completely — positioning beats stats.`);
  if (near.intent === "gust") lines.push(`<b>Ride the gust</b>: let it shove you — free movement if the landing is safe${state.pack.includes("kite") ? ", and your Gale Kite turns it into flight" : ""}.`);
  const usable = state.pack.find((g) => ["chime", "bolas", "herbs", "kite", "rope"].includes(g));
  if (usable) lines.push(`<b>Use ${GEAR[usable].name} (Q)</b>: ${esc(GEAR[usable].use)} — spend the gear now or save it for the storm return?`);
  return lines.slice(0, 4);
}
