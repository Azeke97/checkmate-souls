// The rules engine: applyAction(state, action) -> new state + events.
// Pure and deterministic (docs/01-vision-and-rules.md, 1.8–1.13).
import { ENEMIES, ENEMY_STUN_PHASES } from '../content/enemies';
import { RINGS } from '../content/rings';
import { BLEED_BURST, BLEED_CAP, HERO_BASE, SPEAR_COUNTER_DAMAGE, WEAPONS } from '../content/weapons';
import { chooseMove, declare } from './ai';
import { add, cheb, eq, lineTo, manhattan, signPos, sub } from './geom';
import { makeEnemy, NO_MODS } from './state';
import { activeWeapon, attackOptions, moveOptions } from './hero';
import type { Action, AttackKind, Enemy, GameEvent, GameState, Intent, Pos, RingId, WeaponId } from './types';
import { HERO_ID } from './types';
import { intentCells, isSolid, tileAt, unitAt, type UnitRef } from './world';

export interface Result {
  state: GameState;
  events: GameEvent[];
  error?: string;
}

const clone = (s: GameState): GameState => structuredClone(s);

export function applyAction(prev: GameState, action: Action): Result {
  if (prev.status !== 'playing') return { state: prev, events: [], error: 'Партия окончена' };
  const s = clone(prev);
  const ev: GameEvent[] = [];
  const error = heroAction(s, action, ev);
  if (error) return { state: prev, events: [], error };
  if (action.type === 'swap') return { state: s, events: ev };
  if (s.status === 'playing') enemyPhase(s, ev);
  if (s.status === 'playing') startHeroTurn(s);
  return { state: s, events: ev };
}

/**
 * Applies only the hero's part of an action, without the enemy phase.
 * Used by the UI to preview the result of an action before confirming it.
 */
export function previewHeroAction(prev: GameState, action: Action): Result {
  if (prev.status !== 'playing') return { state: prev, events: [], error: 'Партия окончена' };
  const s = clone(prev);
  const ev: GameEvent[] = [];
  const error = heroAction(s, action, ev);
  return error ? { state: prev, events: [], error } : { state: s, events: ev };
}

// ---------------------------------------------------------------- hero

const hasRing = (s: GameState, r: RingId): boolean => s.hero.rings.includes(r);
const ringEvent = (r: RingId, ev: GameEvent[]) => ev.push({ t: 'ring', ring: r, text: RINGS[r].name });

function heroAction(s: GameState, a: Action, ev: GameEvent[]): string | null {
  const h = s.hero;
  if (h.stunned && a.type !== 'wait') return 'Оглушён: можно только ждать';

  switch (a.type) {
    case 'move': {
      if (!moveOptions(s).some((p) => eq(p, a.to))) return 'Сюда нельзя пойти';
      h.stamina -= HERO_BASE.moveCost;
      moveHero(s, a.to, ev);
      return null;
    }
    case 'attack': {
      const opt = attackOptions(s, a.heavy).find((o) => eq(o.target, a.target));
      if (!opt) return 'Здесь нечего атаковать';
      const w = WEAPONS[activeWeapon(s)];
      const stats = a.heavy ? w.heavy : w.light;
      h.stamina -= stats.cost;
      if (opt.moveTo) moveHero(s, opt.moveTo, ev);
      // ring bonuses for this whole blow
      let bonus = 0;
      if (hasRing(s, 'glass')) bonus += 2;
      if (h.vengeance) {
        bonus += 2;
        h.vengeance = false;
        ringEvent('vengeance', ev);
      }
      ev.push({ t: 'heroAttack', heavy: a.heavy, cells: opt.cells, weapon: w.id });
      for (const c of opt.cells) {
        if (w.id === 'hammer' && tileAt(s, c) === 'crack') {
          s.tiles[c.y][c.x] = 'floor';
          ev.push({ t: 'crackBroken', at: c });
          continue;
        }
        const u = unitAt(s, c);
        if (u?.type !== 'enemy') continue;
        const e = u.enemy;
        // daggers: a cut from where the enemy is not aiming lands "in the back"
        let backstab = false;
        if (w.id === 'daggers' && !(e.stun > 0 && e.critReady)) {
          backstab = !e.intent || !intentCells(s, e, e.intent).some((p) => eq(p, h.pos));
          if (backstab) ev.push({ t: 'backstab', id: e.id });
        }
        const hunt = hasRing(s, 'hunter') && e.hp === e.maxHp ? 1 : 0;
        const dmg = (backstab ? stats.damage * 2 : stats.damage) + bonus + hunt;
        const alive = hitEnemy(s, e, dmg, stats.poise, { light: !a.heavy, byHero: true, breaksShield: w.id === 'hammer' }, ev);
        if (alive && w.bleed) addBleed(s, e, w.bleed, ev);
        if (alive && s.enemies.includes(e) && stats.knockback > 0) push(s, u, signPos(sub(c, h.pos)), stats.knockback, ev);
      }
      return null;
    }
    case 'guard': {
      const cost = WEAPONS[activeWeapon(s)].guardCost;
      if (h.stamina < cost) return 'Не хватает выносливости';
      h.stamina -= cost;
      h.guard = activeWeapon(s);
      h.parryUsed = false;
      ev.push({ t: 'guard', weapon: h.guard });
      return null;
    }
    case 'flask': {
      if (h.flasks <= 0) return 'Фляги пусты';
      if (h.hp >= h.maxHp) return 'Здоровье полное';
      const amount = Math.min(h.flaskHeal, h.maxHp - h.hp);
      h.flasks--;
      h.hp += amount;
      ev.push({ t: 'heal', amount });
      return null;
    }
    case 'wait': {
      h.stunned = false;
      h.stamina = Math.min(h.maxStamina, h.stamina + HERO_BASE.waitBonus);
      ev.push({ t: 'wait' });
      if (hasRing(s, 'patience') && h.patience > 0 && h.hp < h.maxHp) {
        h.patience--;
        h.hp += 1;
        ev.push({ t: 'heal', amount: 1 });
        ringEvent('patience', ev);
      }
      return null;
    }
    case 'swap': {
      if (h.weapons.length < 2) return 'Второго оружия нет';
      const free = hasRing(s, 'twinBlades');
      if (h.swapped && !free) return 'Оружие уже меняли в этот ход';
      if (!free && h.stamina < HERO_BASE.swapCost) return 'Не хватает выносливости';
      if (!free) h.stamina -= HERO_BASE.swapCost;
      h.active = (h.active + 1) % h.weapons.length;
      h.swapped = true;
      ev.push({ t: 'swap', weapon: activeWeapon(s) });
      return null;
    }
  }
}

function moveHero(s: GameState, to: Pos, ev: GameEvent[]): void {
  const h = s.hero;
  ev.push({ t: 'move', id: HERO_ID, from: h.pos, to });
  h.pos = { ...to };
  const pi = s.pickups.findIndex((p) => eq(p.pos, to));
  if (pi >= 0 && !h.weapons.includes(s.pickups[pi].item)) {
    // The hero carries two weapons. A third one replaces the weapon in hand,
    // which is left lying here, so the choice can be undone.
    const item = s.pickups[pi].item;
    s.pickups.splice(pi, 1);
    let dropped: WeaponId | undefined;
    if (h.weapons.length < HERO_BASE.weaponSlots) {
      h.weapons.push(item); // a free hand: switch to it with ⇄
    } else {
      dropped = h.weapons[h.active];
      h.weapons[h.active] = item;
      s.pickups.push({ pos: { ...to }, item: dropped });
    }
    ev.push({ t: 'pickup', item, dropped });
  }
  if (s.bloodstain && eq(s.bloodstain.pos, to)) {
    s.souls += s.bloodstain.souls;
    ev.push({ t: 'souls', amount: s.bloodstain.souls });
    s.bloodstain = undefined;
  }
  if (tileAt(s, to) === 'door' && s.cleared) {
    s.status = 'exited';
    ev.push({ t: 'exit' });
  }
}

function startHeroTurn(s: GameState): void {
  const h = s.hero;
  h.stamina = Math.min(h.maxStamina, h.stamina + HERO_BASE.regen);
  h.swapped = false;
  h.guard = null;
  h.parryUsed = false;
  s.turn++;
}

// ---------------------------------------------------------------- damage

function stunEnemy(e: Enemy, ev: GameEvent[]): void {
  e.stun = ENEMY_STUN_PHASES;
  e.poise = 0;
  e.intent = null;
  e.critReady = true;
  if (e.kind === 'captain') e.attackCount = 0; // a stun breaks the combo
  ev.push({ t: 'stun', id: e.id });
}

function killEnemy(s: GameState, e: Enemy, ev: GameEvent[]): void {
  const i = s.enemies.indexOf(e);
  if (i < 0) return;
  s.enemies.splice(i, 1);
  const souls = ENEMIES[e.kind].souls;
  s.souls += souls;
  ev.push({ t: 'death', id: e.id, souls });
  if (s.enemies.length === 0 && !s.cleared) {
    if (s.reinforce?.kinds.length) {
      // nobody left to fight: the next one comes right away
      s.reinforce.next = Math.min(s.reinforce.next, s.turn);
      return;
    }
    s.cleared = true;
    ev.push({ t: 'roomCleared' });
  }
}

interface HitOpts {
  /** A hero light attack: stopped by shields. */
  light?: boolean;
  /** The hammer goes through shields. */
  breaksShield?: boolean;
  /** Only the hero's own blows can land the double-damage finisher on a stunned enemy. */
  byHero?: boolean;
}

/** Damages an enemy. Returns true if it survived. */
function hitEnemy(s: GameState, e: Enemy, damage: number, poiseDamage: number, opts: HitOpts, ev: GameEvent[]): boolean {
  let dmg = damage;
  if (opts.light && !opts.breaksShield && ENEMIES[e.kind].shield && e.stun === 0) dmg = Math.min(dmg, 1);
  let crit = false;
  if (opts.byHero && e.stun > 0 && e.critReady) {
    dmg *= 2;
    crit = true;
    e.critReady = false;
  }
  e.hp = Math.max(0, e.hp - dmg);
  ev.push({ t: 'damage', id: e.id, amount: dmg, hp: e.hp, crit: crit || undefined });
  if (e.hp <= 0) {
    killEnemy(s, e, ev);
    if (opts.byHero && hasRing(s, 'butcher')) {
      s.hero.stamina = Math.min(s.hero.maxStamina, s.hero.stamina + 2);
      ringEvent('butcher', ev);
    }
    return false;
  }
  if (e.stun === 0 && poiseDamage > 0) {
    e.poise = Math.max(0, e.poise - poiseDamage);
    if (e.poise === 0) stunEnemy(e, ev);
  }
  return true;
}

/** Adds bleed charges; the third one bursts (docs 1.11). Returns true if the enemy survived. */
function addBleed(s: GameState, e: Enemy, n: number, ev: GameEvent[]): boolean {
  if (!s.enemies.includes(e)) return false;
  e.bleed += n;
  if (e.bleed < BLEED_CAP) {
    ev.push({ t: 'bleed', id: e.id, stacks: e.bleed });
    return true;
  }
  e.bleed = 0;
  ev.push({ t: 'bleedBurst', id: e.id });
  return hitEnemy(s, e, BLEED_BURST, 0, {}, ev);
}

/**
 * Damages the hero, applying guard (parry / block). Returns 'parried' if the attack was
 * fully deflected, 'hit' otherwise.
 */
function damageHero(s: GameState, amount: number, kind: AttackKind, attacker: Enemy | null, ev: GameEvent[]): 'parried' | 'hit' {
  const h = s.hero;
  let dmg = amount;
  // the dagger feint dodges anything, even a red blow, but only the first one
  if (h.guard && WEAPONS[h.guard].guard === 'feint' && !h.parryUsed && attacker) {
    h.parryUsed = true;
    ev.push({ t: 'feint' });
    return 'parried';
  }
  if (h.guard && kind !== 'crush' && WEAPONS[h.guard].block > 0) {
    const w = WEAPONS[h.guard];
    if (kind === 'melee' && w.guard === 'parry' && !h.parryUsed && attacker) {
      h.parryUsed = true;
      ev.push({ t: 'parry', id: attacker.id });
      stunEnemy(attacker, ev);
      if (hasRing(s, 'keeper') && h.hp < h.maxHp) {
        const heal = Math.min(2, h.maxHp - h.hp);
        h.hp += heal;
        ev.push({ t: 'heal', amount: heal });
        ringEvent('keeper', ev);
      }
      return 'parried';
    }
    if (h.stamina >= 1) {
      h.stamina -= 1;
      const blocked = Math.ceil(dmg * w.block);
      dmg -= blocked;
      ev.push({ t: 'block', amount: blocked });
    } else {
      h.guard = null;
      h.stunned = !hasRing(s, 'ironWill');
      ev.push({ t: 'guardBreak' });
    }
  }
  if (dmg > 0 && hasRing(s, 'glass')) dmg += 1;
  h.hp = Math.max(0, h.hp - dmg);
  ev.push({ t: 'damage', id: HERO_ID, amount: dmg, hp: h.hp });
  if (h.hp <= 0) {
    s.status = 'dead';
    ev.push({ t: 'heroDied' });
    return 'hit';
  }
  if (dmg > 0 && hasRing(s, 'vengeance')) h.vengeance = true;
  // scythe guard "Жатва": whoever strikes the hero point-blank starts to bleed
  if (h.guard && WEAPONS[h.guard].guard === 'reap' && attacker && cheb(attacker.pos, h.pos) <= 1) addBleed(s, attacker, 1, ev);
  return 'hit';
}

/** Collision damage (knockback into walls and other pieces): unblockable, no poise damage. */
function bump(s: GameState, u: UnitRef, ev: GameEvent[]): void {
  if (u.type === 'hero') damageHero(s, 1, 'crush', null, ev);
  else hitEnemy(s, u.enemy, 1, 0, {}, ev);
}

/** Knocks a piece back `n` cells along `dir` (docs 1.10, "Отброс"). */
function push(s: GameState, u: UnitRef, dir: Pos, n: number, ev: GameEvent[]): void {
  // hammer guard "Стойка": the hero cannot be moved
  if (u.type === 'hero' && s.hero.guard && WEAPONS[s.hero.guard].guard === 'stance') return;
  if (u.type === 'hero' && hasRing(s, 'ironWill')) return;
  for (let i = 0; i < n; i++) {
    if (s.status !== 'playing') return;
    const from = u.type === 'hero' ? s.hero.pos : u.enemy.pos;
    const id = u.type === 'hero' ? HERO_ID : u.enemy.id;
    if (u.type === 'enemy' && !s.enemies.includes(u.enemy)) return;
    const next = add(from, dir);
    if (isSolid(s, next)) {
      ev.push({ t: 'collide', id, at: next });
      bump(s, u, ev);
      return;
    }
    const other = unitAt(s, next, u.type === 'enemy' ? u.enemy : undefined);
    if (other) {
      ev.push({ t: 'collide', id, at: next });
      bump(s, u, ev);
      bump(s, other, ev);
      return;
    }
    ev.push({ t: 'push', id, from, to: next });
    if (u.type === 'hero') s.hero.pos = next;
    else u.enemy.pos = next;
    if (tileAt(s, next) === 'pit') {
      ev.push({ t: 'fall', id, at: next });
      if (u.type === 'enemy') {
        killEnemy(s, u.enemy, ev);
      } else {
        const h = s.hero;
        h.hp = Math.max(0, h.hp - HERO_BASE.pitDamage);
        ev.push({ t: 'damage', id: HERO_ID, amount: HERO_BASE.pitDamage, hp: h.hp });
        const back = unitAt(s, h.entry) ? next : h.entry;
        h.pos = { ...back };
        ev.push({ t: 'move', id: HERO_ID, from: next, to: back });
        if (h.hp <= 0) {
          s.status = 'dead';
          ev.push({ t: 'heroDied' });
        }
      }
      return;
    }
  }
}

// ---------------------------------------------------------------- enemies

/** An enemy attack landing on a piece. */
function strike(s: GameState, attacker: Enemy, target: UnitRef, it: Intent, dir: Pos, ev: GameEvent[]): void {
  if (target.type === 'hero') {
    const res = damageHero(s, it.damage, it.kind, attacker, ev);
    if (res === 'hit' && it.knockback && s.status === 'playing') push(s, target, dir, it.knockback, ev);
  } else {
    const alive = hitEnemy(s, target.enemy, it.damage, 1, {}, ev);
    if (alive && it.knockback) push(s, target, dir, it.knockback, ev);
  }
}

function executeIntent(s: GameState, e: Enemy, ev: GameEvent[]): void {
  const it = e.intent!;
  const cells = intentCells(s, e, it);
  e.intent = null;
  e.attackCount++;
  ev.push({ t: 'enemyAttack', id: e.id, cells, kind: it.kind });

  if (it.attack === 'charge') {
    e.cooldown = 1;
    const dir = it.dir!;
    let p = e.pos;
    for (;;) {
      const n = add(p, dir);
      if (isSolid(s, n)) {
        if (!eq(p, e.pos)) ev.push({ t: 'charge', id: e.id, from: e.pos, to: p });
        e.pos = p;
        ev.push({ t: 'wallSlam', id: e.id });
        stunEnemy(e, ev);
        return;
      }
      const u = unitAt(s, n, e);
      if (u) {
        if (!eq(p, e.pos)) ev.push({ t: 'charge', id: e.id, from: e.pos, to: p });
        e.pos = p;
        strike(s, e, u, it, dir, ev);
        return;
      }
      if (tileAt(s, n) === 'pit') {
        ev.push({ t: 'charge', id: e.id, from: e.pos, to: n });
        e.pos = n;
        ev.push({ t: 'fall', id: e.id, at: n });
        killEnemy(s, e, ev);
        return;
      }
      p = n;
    }
  }

  if (it.attack === 'leap') {
    // Hit and run: bite whoever is on the target cell and spring back. If the cell is
    // empty (the hero dodged), the hound lands there off balance: stunned and exposed.
    e.cooldown = 1;
    const target = cells[0];
    if (!target) return;
    const u = unitAt(s, target, e);
    // a pack animal: it will not leap onto another monster, it just waits for a new chance
    if (u && u.type !== 'hero') return;
    if (u) {
      ev.push({ t: 'leap', id: e.id, from: e.pos, to: target, landed: false });
      strike(s, e, u, it, signPos(sub(target, e.pos)), ev);
      return;
    }
    if (tileAt(s, target) === 'floor') {
      ev.push({ t: 'leap', id: e.id, from: e.pos, to: target, landed: true });
      e.pos = { ...target };
      ev.push({ t: 'miss', id: e.id });
      stunEnemy(e, ev);
    }
    return;
  }

  if (it.attack === 'bolt') {
    e.cooldown = 1; // reload
    const last = cells[cells.length - 1];
    const u = last ? unitAt(s, last, e) : null;
    if (u) strike(s, e, u, it, it.dir!, ev);
    return;
  }

  for (const c of cells) {
    if (s.status !== 'playing') return;
    if (!s.enemies.includes(e)) return;
    const u = unitAt(s, c, e);
    if (u) strike(s, e, u, it, signPos(sub(c, e.pos)), ev);
  }
}

/** Spear guard "Острие": counter enemies that end their move on the spear's lines, within 2. */
function spearCounter(s: GameState, e: Enemy, ev: GameEvent[]): void {
  const h = s.hero;
  if (h.guard !== 'spear') return;
  const line = lineTo(h.pos, e.pos);
  if (!line || line.dist > 2 || (line.dir.x !== 0 && line.dir.y !== 0)) return;
  if (line.dist === 2) {
    const mid = add(h.pos, line.dir);
    if (isSolid(s, mid) || unitAt(s, mid)) return;
  }
  ev.push({ t: 'counter', id: e.id });
  hitEnemy(s, e, SPEAR_COUNTER_DAMAGE, 1, { byHero: true }, ev);
}

/** A free cell for a newcomer: away from the hero, as close to the gate as possible. */
function spawnCell(s: GameState): Pos | null {
  let door: Pos = { x: Math.floor(s.width / 2), y: 0 };
  for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++) if (s.tiles[y][x] === 'door') door = { x, y };
  for (const minDist of [3, 2]) {
    let best: Pos | null = null;
    let bestD = Infinity;
    for (let y = 0; y < s.height; y++)
      for (let x = 0; x < s.width; x++) {
        const p = { x, y };
        if (s.tiles[y][x] !== 'floor' || unitAt(s, p) || cheb(p, s.hero.pos) < minDist) continue;
        const d = manhattan(p, door);
        if (d < bestD) {
          best = p;
          bestD = d;
        }
      }
    if (best) return best;
  }
  return null;
}

/** Reinforcements: announce the cell two turns ahead, then bring the enemy in. */
function reinforce(s: GameState, ev: GameEvent[]): void {
  const r = s.reinforce;
  if (!r || r.kinds.length === 0) return;
  if (s.turn >= r.next) {
    const free = (p: Pos | null) => p && !unitAt(s, p) && cheb(p, s.hero.pos) >= 2;
    const at = free(r.at) ? r.at! : spawnCell(s);
    if (!at) return; // try again next phase
    const e = makeEnemy(s.nextId++, r.kinds.shift()!, at.x, at.y, s.mods ?? NO_MODS);
    s.enemies.push(e);
    ev.push({ t: 'reinforce', id: e.id, at });
    r.next = s.turn + r.every;
    r.at = null;
  }
  if (r.kinds.length && !r.at && s.turn >= r.next - 2) {
    r.at = spawnCell(s);
    if (r.at) ev.push({ t: 'summon', at: r.at });
  }
}

function enemyPhase(s: GameState, ev: GameEvent[]): void {
  if (s.enemies.length > 0 || s.reinforce?.kinds.length) ev.push({ t: 'enemyPhase' });
  // 1. Declared attacks fire in order.
  const attackers = s.enemies.filter((e) => e.intent).sort((a, b) => a.intent!.order - b.intent!.order);
  for (const e of attackers) {
    if (s.status !== 'playing') return;
    if (!s.enemies.includes(e) || !e.intent) continue;
    executeIntent(s, e, ev);
  }
  if (s.status !== 'playing') return;

  // 2–5. Move and declare new intents, top to bottom, left to right.
  s.nextOrder = 1;
  const order = [...s.enemies].sort((a, b) => a.pos.y - b.pos.y || a.pos.x - b.pos.x);
  for (const e of order) {
    if (!s.enemies.includes(e)) continue;
    if (e.stun > 0) {
      e.stun--;
      if (e.stun > 0) continue;
      e.poise = e.maxPoise;
      e.critReady = false;
      ev.push({ t: 'recover', id: e.id });
    }
    const to = chooseMove(s, e);
    if (!eq(to, e.pos)) {
      ev.push({ t: 'move', id: e.id, from: e.pos, to });
      e.pos = to;
      spearCounter(s, e, ev);
      if (!s.enemies.includes(e) || e.stun > 0) continue;
    }
    if (declare(s, e)) ev.push({ t: 'intent', id: e.id });
  }
  reinforce(s, ev);
}
