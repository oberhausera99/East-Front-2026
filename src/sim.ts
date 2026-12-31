import { BREAK, C, DAY, DAY_LEN, NADE, THERMAL, WEAPONS, WEATHER, side, type Slot, type Team } from './config.ts'
import { Terrain, clamp, dist, dist2, lerp, rng, smooth, v3, type Break, type V3 } from './terrain.ts'
import { Brain } from './bots.ts'
import { armed, Bikes, type Bike } from './bikes.ts'

/** Egy játékos (ember vagy bot) egy képkockányi szándéka. Többjátékos módban ez megy majd a hálózaton. */
export type Cmd = {
  mx: number; mz: number; up: number; yaw: number; pitch: number
  fire: boolean; ads: boolean; sprint: boolean; jump: boolean; use: boolean; reload: boolean
  stance: 0 | 1 | 2; drone: boolean; weapon: Slot
}
/** Hol tartunk a napban: i -> j napszak között k (0..1) arányban. */
export type Front = { from: number; to: number; kind: 'rain' | 'fog'; power: number }
/** A teljes meccs időjárása előre, a pálya magjából: később a hálózaton sem kell átküldeni. */
function forecast(seed: number): Front[] {
  const r = rng(seed ^ 0x5eed), out: Front[] = []
  for (let t = lerp(40, 130, r()); t < C.matchTime;) { const to = t + lerp(WEATHER.wet[0], WEATHER.wet[1], r()); out.push({ from: t, to, kind: r() < WEATHER.rainChance ? 'rain' : 'fog', power: lerp(0.65, 1, r()) }); t = to + lerp(WEATHER.clear[0], WEATHER.clear[1], r()) }
  return out
}
/** Napszak és időjárás együtt. view, hot: a szem és a hőkamera látótávolságának szorzója. */
export function dayAt(time: number, sky: Front[] = []) {
  const s = sunAt(time), f = sky.find(q => time >= q.from && time <= q.to), p = f ? f.power * smooth(0, WEATHER.ramp, Math.min(time - f.from, f.to - time)) : 0
  const rain = f?.kind === 'rain' ? p : 0, fog = f?.kind === 'fog' ? p : 0, cut = (k: 'eyes' | 'heat' | 'view' | 'hot') => (1 - WEATHER.rain[k] * rain) * (1 - WEATHER.fog[k] * fog)
  return { ...s, eyes: s.eyes * cut('eyes'), heat: s.heat * cut('heat'), view: cut('view'), hot: cut('hot'), rain, fog }
}
function sunAt(time: number) {
  const p = Math.max(0, time) / DAY_LEN, i = Math.floor(p) % DAY.length, j = (i + 1) % DAY.length, k = smooth(0.65, 1, p % 1)
  return { i, j, k, eyes: lerp(DAY[i].eyes, DAY[j].eyes, k), heat: lerp(DAY[i].heat, DAY[j].heat, k) }
}
export const emptyCmd = (): Cmd => ({ mx: 0, mz: 0, up: 0, yaw: 0, pitch: 0, fire: false, ads: false, sprint: false, jump: false, use: false, reload: false, stance: 0, drone: false, weapon: 3 })

export type Role = 'inf' | 'op'
export type Soldier = {
  id: number; team: Team; role: Role; nextRole: Role; name: string; human: boolean
  pos: V3; vy: number; ground: boolean; yaw: number; pitch: number; stance: 0 | 1 | 2; speed: number
  hp: number; alive: boolean; respawn: number; shield: number; hurtAt: number
  /** Kézben lévő tárgy, és tárgyanként a tárban, illetve tartalékban lévő lőszer. */
  weapon: Slot; mag: number[]; res: number[]; draw: number; cook: number; adsKey: boolean; fireKey: boolean; supply: number
  reload: number; fireCd: number; firedAt: number; bloom: number
  mode: 'foot' | 'drone'; goggles: number; drone: Drone | null; droneCd: number; droneKey: boolean; useKey: boolean
  use: number; useFlag: number; kills: number; deaths: number; flags: number; droneKills: number
  /** Motorról leugorva: a hátralévő repülés ideje és iránya. */
  tumble: number; dx: number; dz: number
  /** Előretolt drónkezelő éledési helye (null: a hátországi állásoknál kezdett). */
  camp: V3 | null
  /** A motor, amin ül. */
  bike: Bike | null
  exposure: number; aw: Float32Array; seen: Float32Array; brain: Brain; step: number
}
export type Drone = {
  id: number; team: Team; owner: Soldier; pos: V3; vel: V3; yaw: number; pitch: number
  hp: number; battery: number; signal: number; alive: boolean; aw: Float32Array; seen: Float32Array; tick: number; leafy: boolean; falling: boolean; thermal: boolean; landed: boolean; landedAt: number; motion: number
}
export type Flag = { idx: number; home: Team; pos: V3; up: boolean; progress: number; by: number }
export type How = 'knife' | 'pistol' | 'mg' | 'grenade' | 'drone' | 'collapse' | 'bike' | 'switch'
export type Grenade = { id: number; owner: Soldier; pos: V3; vel: V3; fuse: number }
export type Ev =
  | { t: 'shot'; who: Soldier; from: V3; to: V3; hit: boolean }
  | { t: 'boom'; pos: V3; armed: boolean }
  | { t: 'kill'; killer: Soldier | null; victim: Soldier; how: How; head: boolean }
  | { t: 'break'; b: Break }
  | { t: 'slash'; who: Soldier }
  | { t: 'throw'; who: Soldier }
  | { t: 'bounce'; pos: V3 }
  | { t: 'land'; drone: Drone }
  | { t: 'down'; by: Soldier; drone: Drone; how: 'shot' | 'blast' }
  | { t: 'lost'; drone: Drone; why: 'battery' | 'signal' }
  | { t: 'hit'; by: Soldier; at: V3; victim: Soldier | null }
  | { t: 'hurt'; victim: Soldier; from: V3 }
  | { t: 'flag'; flag: Flag; who: Soldier }
  | { t: 'spotted'; who: Soldier }
  | { t: 'spawn'; who: Soldier }
  | { t: 'launch'; who: Soldier }
  | { t: 'tumble'; who: Soldier }
  | { t: 'border'; who: Soldier }
  | { t: 'bike'; bike: Bike; who: Soldier | null; what: 'on' | 'off' | 'fall' | 'boom' }
  | { t: 'attack'; team: Team; breach: boolean }
  | { t: 'surge'; team: Team }
  | { t: 'end' }

const NAMES = ['Róka', 'Holló', 'Borz', 'Hiúz', 'Vidra', 'Farkas', 'Kánya', 'Sün', 'Bagoly', 'Szarvas', 'Medve', 'Nyest', 'Gém', 'Ölyv', 'Vércse', 'Hód', 'Kígyó', 'Darázs', 'Bölény', 'Menyét',
  'Görény', 'Sakál', 'Varjú', 'Harcsa', 'Csuka', 'Bika', 'Kobra', 'Szarka', 'Ürge', 'Zerge', 'Karvaly', 'Mókus']
export const dirOf = (yaw: number, pitch: number): V3 => ({ x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) })
export const yawTo = (a: V3, b: V3) => Math.atan2(a.x - b.x, a.z - b.z)
export const angDiff = (a: number, b: number) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d }
export const eyeH = [1.65, 1.08, 0.42]
export const eye = (s: Soldier): V3 => ({ x: s.pos.x, y: s.pos.y + eyeH[s.stance], z: s.pos.z })
const mid = (s: Soldier): V3 => ({ x: s.pos.x, y: s.pos.y + eyeH[s.stance] * 0.7, z: s.pos.z })

export class World {
  terrain: Terrain
  time = 0
  day = dayAt(0)
  /** Az eső- és ködszakaszok időrendben. */
  sky: Front[] = []
  soldiers: Soldier[] = []
  drones: Drone[] = []
  grenades: Grenade[] = []
  flags: Flag[] = []
  events: Ev[] = []
  /** Kinek a javára tolódott el a front (-1: kiegyenlített); csak ő tűzhet ki zászlót. */
  att: Team | -1 = -1; private broke: [number, number] = [-99, -99]
  /** A védekezésre kijelölt gyalogos botok. */
  defenders = new Set<number>()
  /** Ennyivel nyúlik túl a drónok jele a pálya közepén; a front visszahúzódását csak lassan követi. */
  radio = [0, 0]
  /** A botok az ellenséges hátország előtt gyülekeznek, és együtt rohamoznak: igaz, ha épp megy a roham. */
  assault: [boolean, boolean] = [false, false]
  /** A közös frontvonal csapatonként nézve: ennyi méterre van az ellenség oldalán (a védekezőnek negatív). */
  front: [number, number] = [0, 0]
  /** A front eddigi állásának összege (méter · mp): pozitív, ha a 0. csapat tolta többet előre. */
  pushed = 0
  /** Eddig tart a csapat ellentámadása; mióta van visszaszorítva. */
  surge: [number, number] = [-999, -999]; held = [0, 0]; surges: [number, number] = [C.surge.count, C.surge.count]
  winner: Team | -1 | null = null
  skill: [number, number] = [1, 1]
  rand: () => number
  private droneId = 0
  bikes: Bikes

  constructor(seed: number, skill: [number, number] = [1, 1]) {
    this.terrain = new Terrain(seed); this.sky = forecast(seed)
    this.rand = rng(seed ^ 0x5bd1e995)
    this.skill = skill
    for (const home of [0, 1] as Team[]) {
      const pts: V3[] = []
      for (let gap = 220, t = 0; pts.length < C.flags; t++) {
        if (t % 60 === 59) gap *= 0.9
        const x = (this.rand() * 2 - 1) * (C.halfW - 40), z = side(home) * (C.zone + 30 + this.rand() * (C.safe - 55))
        if (!this.terrain.isFree(x, z, 4) || pts.some(p => Math.hypot(p.x - x, p.z - z) < gap)) continue
        pts.push(v3(x, this.terrain.height(x, z), z))
      }
      pts.sort((a, b) => a.x - b.x).forEach((pos, idx) => this.flags.push({ idx, home, pos, up: false, progress: 0, by: -1 }))
    }
    this.terrain.keep = this.flags.map(f => f.pos)
    const n = C.teamSize * 2
    for (let id = 0; id < n; id++) {
      const team = (id % 2) as Team, role: Role = id >> 1 < C.operators ? 'op' : 'inf'
      const s = {
        id, team, role, nextRole: role, name: NAMES[id % NAMES.length], human: false, pos: v3(), vy: 0, ground: true, yaw: 0, pitch: 0, stance: 0, speed: 0,
        hp: 0, alive: false, respawn: 0, shield: 0, hurtAt: -99, weapon: 3, mag: [], res: [], draw: 0, cook: 0, adsKey: false, fireKey: false, supply: 0, reload: 0, fireCd: 0, firedAt: -99, bloom: 0,
        mode: 'foot', goggles: 0, drone: null, droneCd: 0, droneKey: false, useKey: false, use: 0, useFlag: -1, kills: 0, deaths: 0, flags: 0, droneKills: 0, exposure: 0, tumble: 0, dx: 0, dz: 0, camp: null, bike: null,
        aw: new Float32Array(n), seen: new Float32Array(n).fill(-99), step: 0,
      } as unknown as Soldier
      s.brain = new Brain(this, s)
      this.soldiers.push(s)
      this.spawn(s)
    }
    this.bikes = new Bikes(this)
  }

  /** Az ember átveszi egy bot helyét. */
  join(team: Team, role: Role): Soldier {
    const s = this.soldiers.find(q => q.team === team && q.role === role)!
    s.human = true; s.name = 'Te'
    this.spawn(s)
    return s
  }
  /** Szerepváltás a következő éledéskor; egy bot átveszi a megüresedő helyet, így az arány marad. */
  setRole(s: Soldier, role: Role) {
    if (s.nextRole === role) return
    const swap = this.soldiers.find(q => q.team === s.team && !q.human && q.nextRole === role)
    const wait = (q: Soldier, to: Role) => { if (!q.alive && q.nextRole !== to) q.respawn = Math.max(0, q.respawn + (this.wait(q.team, 'op') - this.wait(q.team, 'inf')) * (to === 'op' ? 1 : -1)); q.nextRole = to }
    if (swap) wait(swap, s.nextRole)
    wait(s, role)
  }

  /** Csapatváltás: az ember helyet cserél a másik csapat egyik botjával, így marad 16-16. A régi katonáját bot viszi tovább, ő az új csapatban éled. */
  private owed = [0, 0] // aki holtan áll át, visszaváltva sem éled hamarabb a régi oldalon
  switchTeam(s: Soldier): Soldier {
    if (!s.alive) this.owed[s.team] = Math.max(this.owed[s.team], this.time + s.respawn)
    const role = s.alive ? s.role : s.nextRole, l = this.soldiers.filter(q => q.team !== s.team && !q.human && q.nextRole === role)
    const q = l.find(q => !q.alive) ?? l.reduce((a, b) => (Math.abs(b.pos.z - side(b.team) * C.zone) < Math.abs(a.pos.z - side(a.team) * C.zone) ? b : a)) // lehetőleg épp halottat, különben a hátországához legközelebbit
    this.bikes.leave(q, 'dead')
    if (q.drone) this.plummet(q.drone)
    q.alive = false; q.hp = 0; q.mode = 'foot'; q.useFlag = -1; q.use = 0; q.respawn = Math.max(C.switchTime, this.owed[q.team] - this.time)
    this.defenders.delete(q.id)
    for (const k of ['human', 'name', 'kills', 'deaths', 'flags', 'droneKills'] as const) { const v = s[k]; (s[k] as unknown) = q[k]; (q[k] as unknown) = v }
    s.brain.reset(); q.brain.reset()
    return q
  }

  /** Azonnali szerepváltás: a katona kiesik, és kis idő múlva az új szerepben éled újra. */
  switchRole(s: Soldier, role: Role) {
    this.setRole(s, role)
    if (!s.alive || s.role === role) return
    s.alive = false; s.hp = 0
    this.bikes.leave(s, 'dead')
    if (s.drone) this.plummet(s.drone)
    s.mode = 'foot'; s.useFlag = -1; s.use = 0; s.respawn = role === 'op' ? this.wait(s.team, role) : C.switchTime
    this.events.push({ t: 'kill', killer: null, victim: s, how: 'switch', head: false })
  }
  /** Hány élő gyalogos jutott `d` méternél mélyebbre az ellenség oldalán. */
  deep(t: Team, d = 0) { let n = 0; for (const s of this.soldiers) if (s.alive && s.team === t && s.role === 'inf' && -s.pos.z * side(t) > d) n++; return n }
  /** Újraéledési idő: minél közelebb van a front a saját hátországhoz, annál hosszabb. */
  wait(t: Team, r: Role) {
    if (this.surging(t)) return r === 'op' ? C.respawnOp / 2 : C.respawnInf
    const w = this.slow(t, r); return this.surging((1 - t) as Team) ? Math.max(w, C.surge.foe) : w
  }
  surging(t: Team) { return this.time < this.surge[t] }
  /** Indulhat-e most ellentámadása: van még neki, letelt a szünet, és épp senkié sem tart. */
  ready(t: Team) { return this.surges[t] > 0 && this.time <= C.matchTime && this.time >= this.surge[t] + C.surge.cool && !this.surging((1 - t) as Team) }
  /** Ellentámadás indul: a halottak azonnal visszatérnek, a front visszalendül. */
  private rally(t: Team) {
    if (!this.ready(t)) return
    this.surges[t]--; this.surge[t] = this.time + C.surge.time; this.held[t] = 0
    for (const s of this.soldiers) if (s.team === t && !s.alive) s.respawn = Math.min(s.respawn, 1 + this.rand() * 3)
    this.events.push({ t: 'surge', team: t })
  }
  private slow(t: Team, r: Role) { return lerp(r === 'op' ? C.respawnOp : C.respawnInf, C.respawnMax, clamp(-this.front[t] / C.frontMax, 0, 1)) }
  /** A frontot a beszivárgók számának különbsége tolja, lassan. */
  private moveFront(dt: number) {
    for (const t of [0, 1] as Team[]) {
      this.held[t] = this.front[t] < -C.surge.front && !this.surging((1 - t) as Team) ? this.held[t] + dt : 0
      if (this.held[t] > C.surge.hold) this.rally(t)
    }
    const kick = this.surging(0) ? C.surge.kick : this.surging(1) ? -C.surge.kick : 0
    const goal = clamp((this.deep(0) - this.deep(1)) * C.frontStep + kick, -C.frontMax, C.frontMax)
    this.front[0] += (goal - this.front[0]) * Math.min(1, dt * C.frontRate); this.front[1] = -this.front[0]; this.pushed += this.front[0] * dt
    for (const t of [0, 1]) this.radio[t] = Math.max(0, this.front[t], this.radio[t] - C.radioFade * dt)
    // a határ körül nem ugrál: megszerezni plant, elveszíteni a fele alatt lehet
    const f = this.front[0], was = this.att, need = C.plant * clamp(1 - (this.time - C.matchTime) / 480, 0.1, 1), att: Team | -1 = f > need ? 0 : f < -need ? 1 : was !== -1 && this.front[was] > need / 2 ? was : -1 // hosszabbításban egyre kisebb fölény is elég
    if (att !== this.att) { this.att = att; if (att !== -1) this.events.push({ t: 'attack', team: att, breach: false }) }
    if (this.tick % 30 === 0) for (const t of [0, 1] as Team[]) {
      if (this.deep(t, C.zone)) { if (this.time - this.broke[t] > 40) this.events.push({ t: 'attack', team: t, breach: true }); this.broke[t] = this.time }
      this.assign(t)
      const near = this.deep(t, C.zone - C.gather - 40), wave = this.time > C.matchTime + 300 ? 1 : this.time > C.matchTime ? 2 : C.wave // hosszabbításban már ketten, aztán egyedül is rohamoznak
      this.assault[t] = this.att === t && near >= (this.assault[t] ? Math.max(1, wave - 1) : wave)
    }
  }
  /** Annyi bot véd, amennyi betörő indokolja: visszaszorítva szinte mindenki, nyomulás közben csak néhányan. */
  private assign(t: Team) {
    const sd = side(t), foes = this.deep((1 - t) as Team), up = !this.late && this.flags.some(f => f.home === t && f.up), n = foes * (this.att === 1 - t ? C.guardBack : C.guardEven)
    const men = this.soldiers.filter(s => s.team === t && s.role === 'inf' && s.alive && !s.human && s.pos.z * sd > 0)
      .sort((a, b) => (b.pos.z * sd + (this.defenders.has(b.id) ? 150 : 0)) - (a.pos.z * sd + (this.defenders.has(a.id) ? 150 : 0)))
    const want = Math.ceil(Math.min(this.time > C.matchTime ? Math.max(1, C.guardMax / 2 - (this.time - C.matchTime) / 120) : C.guardMax, Math.max(n, up ? 3 : 0)))
    for (const s of this.soldiers) if (s.team === t) this.defenders.delete(s.id)
    for (const s of men.slice(0, want)) this.defenders.add(s.id)
  }
  /** A hátország széle a pálya közepétől a saját oldalon: az előretolt fronttal együtt mozog, visszaszorítva az eredeti helyén marad. */
  base(t: Team) { return C.zone - Math.max(0, this.front[t]) }
  /** Takart, ellenségtől távoli hely a saját (a fronttal előrébb tolódó) hátországban. */
  private spawnPoint(s: Soldier) {
    const T = this.terrain, sd = side(s.team), edge = this.base(s.team)
    let best = v3((this.rand() * 2 - 1) * (C.halfW - 30), 0, sd * (edge + 40)), bs = -1e9
    for (let i = 0; i < 24; i++) {
      const p = v3((this.rand() * 2 - 1) * (C.halfW - 30), 0, sd * (edge + 20 + this.rand() * (C.safe - 50)))
      if (!T.isFree(p.x, p.z, 1.5)) continue
      p.y = T.height(p.x, p.z)
      let score = T.sample(T.forest, p.x, p.z) + T.sample(T.dirt, p.x, p.z) * 0.4 + this.rand() * 0.5
      for (const q of this.soldiers) if (q.alive && q.team !== s.team && dist2(q.pos, p) < 80) score -= 3
      for (const d of this.drones) if (d.team !== s.team && dist2(d.pos, p) < 90) score -= 2
      if (score > bs) { bs = score; best = p }
    }
    return best
  }

  spawn(s: Soldier) {
    const T = this.terrain, sd = side(s.team)
    s.role = s.nextRole
    if (s.bike) this.bikes.leave(s, 'dead')
    // előretolt fronttal a drónkezelő is fedezék nélkül kezd; a homokzsákos állások csak az eredeti hátországban vannak
    s.camp = null
    if (s.role === 'inf' || this.front[s.team] > C.plant) {
      const p = this.spawnPoint(s); s.pos.x = p.x; s.pos.z = p.z; T.push(s.pos, 0.4, 2); if (s.role === 'op') s.camp = v3(s.pos.x, 0, s.pos.z)
    } else {
      const ps = T.posts.filter(p => p.team === s.team), used = this.soldiers.filter(q => q !== s && q.alive && q.team === s.team && q.role === 'op')
      const free = ps.filter(p => used.every(q => dist2(q.pos, p) > 12)), l = free.length ? free : ps
      const p = l[Math.floor(this.rand() * l.length)]
      s.pos.x = p.x + (this.rand() - 0.5) * 3; s.pos.z = p.z + sd * this.rand()
    }
    s.pos.y = T.height(s.pos.x, s.pos.z)
    s.yaw = sd < 0 ? Math.PI : 0; s.pitch = 0; s.vy = 0; s.stance = 0; s.speed = 0
    s.hp = C.hp; s.alive = true; s.shield = C.spawnShield; s.mag = WEAPONS.map(q => q.mag); s.res = WEAPONS.map(q => q.reserve); s.weapon = 3; s.draw = 0; s.cook = 0; s.reload = 0;
    s.tumble = 0; s.mode = 'foot'; s.goggles = 0; s.droneCd = Math.min(s.droneCd, 4); s.use = 0; s.useFlag = -1; s.exposure = 0; s.firedAt = -99
    for (const q of this.soldiers) { q.aw[s.id] = 0; q.seen[s.id] = -99 }
    for (const d of this.drones) { d.aw[s.id] = 0; d.seen[s.id] = -99 }
    s.aw.fill(0); s.seen.fill(-99)
    s.brain.reset()
    this.events.push({ t: 'spawn', who: s })
  }

  /** Mennyire feltűnő most ez a katona: kb. 0,05 (szinte láthatatlan) .. 2 (világít). */
  visibility(s: Soldier) {
    const T = this.terrain, st = s.stance
    const f = T.sample(T.forest, s.pos.x, s.pos.z), m = T.sample(T.marsh, s.pos.x, s.pos.z), d = T.sample(T.dirt, s.pos.x, s.pos.z)
    const open = lerp([1, 0.65, 0.34][st], [1, 0.7, 0.42][st], d)
    let v = lerp(open, [0.45, 0.27, 0.12][st], f)
    v = lerp(v, [0.75, 0.38, 0.17][st], m)
    v *= s.speed < 0.3 ? 0.5 : s.speed < 2.4 ? 0.8 : s.speed < 4.5 ? 1 : 1.6
    if (s.bike) v *= (s.bike.speed > 3 ? 1.35 : 1.15) * (s.bike.truck ? 1.35 : 1) // a jármű és a porfelhője messziről feltűnő
    v *= this.day.eyes
    if (this.time - s.firedAt < 1.5) v += 0.9
    return v
  }
  /** Mennyire világít a hőkamerán: a fű és a terepszín nem rejt, a mozdulatlanság sem, csak a lomb és a domborzat. */
  heat(s: Soldier) {
    const T = this.terrain
    return [1.5, 1.25, 1][s.stance] * lerp(1, 0.65, T.sample(T.forest, s.pos.x, s.pos.z)) * this.day.heat
  }

  /** Egy megfigyelő (katona vagy drón) észlelésének frissítése. */
  private observe(o: { aw: Float32Array; seen: Float32Array }, from: V3, team: Team, air: boolean, yaw: number, dt: number, thermal = false) {
    const range = thermal ? THERMAL.view * this.day.hot : (air ? C.airView : C.groundView) * this.day.view
    for (const s of this.soldiers) {
      if (s.team === team) continue
      let rate = 0
      const d = dist(from, s.pos)
      if (s.alive && s.shield <= 0 && d < range) {
        const near = d < 9 && !air, facing = air || near || Math.abs(angDiff(yawTo(from, s.pos), yaw)) < 1.05
        if (facing) {
          const see = this.terrain.sight(from, mid(s))
          if (see > 0.02) {
            const k = air ? C.airSense : 1.6
            rate = near ? 4 : (thermal ? this.heat(s) : this.visibility(s)) * Math.sqrt(see) * Math.pow(1 - d / range, 1.1) * 2.3 * k
          }
        }
      }
      const was = o.aw[s.id]
      if (rate > 0.07) { o.aw[s.id] = Math.min(1.5, was + rate * dt); if (o.aw[s.id] >= 1) o.seen[s.id] = this.time }
      else o.aw[s.id] = Math.max(0, was - dt * 0.35)
      if (was < 1 && o.aw[s.id] >= 1) this.events.push({ t: 'spotted', who: s })
      s.exposure = Math.max(s.exposure, Math.min(1, o.aw[s.id]))
    }
  }

  private tick = 0
  step(dt: number, humans: Map<number, Cmd>) {
    if (this.winner !== null) return
    this.time += dt; this.tick++; this.day = dayAt(this.time, this.sky)
    this.moveFront(dt)
    const live = this.time
    for (const s of this.soldiers) {
      if (!s.alive) {
        s.respawn -= dt
        if (s.respawn <= 0 && !s.human) this.spawn(s)
        continue
      }
      s.exposure = Math.max(0, s.exposure - dt * 0.8)
      const cmd = s.human ? humans.get(s.id) ?? emptyCmd() : s.brain.think(dt)
      this.control(s, cmd, dt)
      if ((this.tick + s.id) % 8 === 0 && s.alive && s.mode === 'foot') this.observe(s, eye(s), s.team, false, s.yaw, dt * 8)
    }
    this.bikes.step(dt)
    for (const d of this.drones) if (d.falling) this.fall(d, dt)
    for (const d of this.drones) if (d.alive && !d.falling && (this.tick + d.id) % 6 === 0) {
      this.observe(d, d.landed ? v3(d.pos.x, d.pos.y + 0.4, d.pos.z) : d.pos, d.team, true, 0, dt * 6, d.thermal)
      if (d.landed) this.sense(d)
    }
    this.drones = this.drones.filter(d => d.alive)
    for (const g of this.grenades) this.flyNade(g, dt)
    this.grenades = this.grenades.filter(g => g.fuse > 0)
    for (const f of this.flags) if (f.by >= 0) {
      const s = this.soldiers[f.by]
      if (!s.alive || s.useFlag !== this.flags.indexOf(f)) { f.by = -1; f.progress = 0 }
    }
    const score = this.score(), lead = this.lead()
    if (score[0] === C.flags || score[1] === C.flags || live >= C.matchTime + C.overtime) {
      this.winner = lead
      this.events.push({ t: 'end' })
    }
  }
  /** Az egyes csapatok által az ellenfél területén kitűzött zászlók száma. */
  score(): [number, number] {
    const n = (home: Team) => this.flags.filter(f => f.home === home && f.up).length
    return [n(1), n(0)]
  }

  /** Végjáték: a kitűzött zászló már nem vehető le. */
  get late() { return this.time >= C.endgame }
  /** Ki nyerne, ha most járna le az idő: több zászló, egyenlőségnél az, aki a meccs során többet tolta előre a frontot. */
  lead(): Team | -1 { const [a, b] = this.score(), f = this.pushed; return a !== b ? (a > b ? 0 : 1) : f > 0 ? 0 : f < 0 ? 1 : -1 }

  /** A drónkezelő járművel sem hagyhatja el a hátországot: ha ő vezet, a jármű a határon megáll, utasként ott leszáll. */
  private border(s: Soldier, b: Bike) {
    const sd = side(s.team), out = this.base(s.team) + 2 - b.pos.z * sd, v = Math.cos(b.yaw) * b.speed * sd // v > 0: kifelé tart
    if (b.driver === s) { if (v > 0.05 && out > -v * v / 14) b.speed *= out > 0 ? 0 : 0.85; return }
    if (out > 0 && v > 0.05) { const k = b.speed; b.speed = 0; this.bikes.leave(s, 'off'); b.speed = k; this.events.push({ t: 'border', who: s }) }
  }

  private control(s: Soldier, c: Cmd, dt: number) {
    s.shield = Math.max(0, s.shield - dt); s.droneCd = Math.max(0, s.droneCd - dt); s.fireCd -= dt;
    s.bloom = Math.max(0, s.bloom - dt * 2.5)
    if (this.time - s.hurtAt > C.regenDelay) s.hp = Math.min(C.hp, s.hp + C.regen * dt)
    const press = c.drone && !s.droneKey
    s.droneKey = c.drone
    if (s.role === 'op' && press) {
      if (s.mode === 'drone') this.leaveDrone(s)
      else if (s.droneCd <= 0 && s.ground && !s.cook && s.bike?.driver !== s) { // járműről utasként is indíthat, vezetés közben nem
        s.mode = 'drone'; s.goggles = C.goggles; s.speed = 0; s.useFlag = -1; s.use = 0; s.reload = 0; s.stance = 1 }
    }
    if (s.bike && s.role === 'op') this.border(s, s.bike)
    if (s.mode === 'drone') { s.speed = 0; this.pilot(s, c, dt); return }
    s.yaw = c.yaw; s.pitch = clamp(c.pitch, -1.5, 1.5)
    // E: motorra fel és le (zászlónál a zászlóé az elsőbbség)
    const tap = c.use && !s.useKey; s.useKey = c.use
    if (s.bike) {
      if (tap) this.bikes.leave(s, 'off')
      if (s.bike) { if (s.bike.driver === s) this.bikes.steer(s, c)
        if (armed(s)) { if (s.bike.truck) s.stance = c.stance ? 1 : 0; this.arms(s, c, dt) } else { s.adsKey = c.ads; s.fireKey = c.fire }
        return }
    } else if (tap && s.ground && !s.cook && s.tumble <= 0) {
      const b = this.bikes.near(s); if (b && !this.flags.some(f => dist2(f.pos, s.pos) < C.flagRadius && this.canUse(s, f))) { this.bikes.board(s, b); return }
    }
    this.walk(s, c, dt)
    this.arms(s, c, dt)
    // lőszer-utánpótlás a saját kezelőállásoknál
    if (this.terrain.posts.some(q => q.team === s.team && dist2(q, s.pos) < 7)) { if ((s.supply += dt) > 4) { s.supply = 0; s.res = WEAPONS.map(q => q.reserve); s.mag[4] = Math.min(3, s.mag[4] + 1) } } else s.supply = 0
    this.useFlag(s, c, dt)
  }
  /** A kézben tartott tárgy használata. */
  private arms(s: Soldier, c: Cmd, dt: number) {
    s.draw = Math.max(0, s.draw - dt)
    if (c.weapon !== s.weapon && !s.cook && c.weapon >= 1 && WEAPONS[c.weapon]) { s.weapon = c.weapon; s.draw = WEAPONS[c.weapon].draw; s.reload = 0; s.bloom = 0 }
    if (s.weapon === 4) this.nade(s, c, dt); else if (s.weapon === 1) this.knife(s, c); else this.gun(s, c)
    s.adsKey = c.ads; s.fireKey = c.fire
    if (s.reload > 0 && (s.reload -= dt) <= 0) { const i = s.weapon, n = Math.min(WEAPONS[i].mag - s.mag[i], s.res[i]); s.reload = 0; s.mag[i] += n; s.res[i] -= n }
  }

  private walk(s: Soldier, c: Cmd, dt: number) {
    const T = this.terrain, p = s.pos
    s.stance = c.stance
    const oz = p.z, ox = p.x
    if (s.tumble > 0) { // repülés közben nem irányítható
      s.tumble -= dt; s.stance = 2; p.x += s.dx * C.tumble.speed * dt; p.z += s.dz * C.tumble.speed * dt
    }
    const len = s.tumble > 0 ? 0 : Math.hypot(c.mx, c.mz), k = len > 1 ? 1 / len : 1
    const run = c.sprint && c.mz > 0.3 && s.stance === 0 && s.useFlag < 0 && (!c.ads || s.weapon === 1) && s.reload <= 0
    let v = s.stance === 2 ? C.prone : s.stance === 1 ? C.crouch : run ? C.sprint : C.walk
    if (c.ads && (s.weapon === 2 || s.weapon === 3)) v *= 0.6
    v *= WEAPONS[s.weapon].speed
    v *= lerp(1, C.marshSpeed, T.sample(T.marsh, p.x, p.z)) * lerp(1, C.forestSpeed, T.sample(T.forest, p.x, p.z))
    const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw)
    const dx = (fx * c.mz - fz * c.mx) * k, dz = (fz * c.mz + fx * c.mx) * k
    const slope = (T.height(p.x + dx, p.z + dz) - T.height(p.x, p.z))
    v *= clamp(1 - slope * 0.55, 0.3, 1.1)
    p.x += dx * v * dt; p.z += dz * v * dt
    T.push(p, 0.35, [1.6, 1.15, 0.5][s.stance]); this.bikes.block(p, 0.35)
    p.x = clamp(p.x, -C.halfW, C.halfW); p.z = clamp(p.z, -C.zone - C.safe, C.zone + C.safe)
    if (s.role === 'op') { const sd = side(s.team), l = Math.min(this.base(s.team) + 1, oz * sd); if (p.z * sd < l) p.z = sd * l } // ha a front visszahúzódik, ottmaradhat, de előrébb nem mehet
    const moved = Math.hypot(p.x - ox, p.z - oz) / Math.max(dt, 1e-4)
    s.speed = lerp(s.speed, Math.min(moved, 8), Math.min(1, dt * 12)); s.step += moved * dt
    if (c.jump && s.ground && s.stance === 0) { s.vy = 4.4; s.ground = false }
    const fl = T.floor(p)
    s.vy -= 12 * dt; p.y += s.vy * dt
    if (p.y <= fl || (s.ground && p.y - fl < 0.6)) { p.y = fl; s.vy = 0; s.ground = true } else s.ground = false
  }

  private gun(s: Soldier, c: Cmd) {
    const W = WEAPONS[s.weapon], i = s.weapon
    if (s.reload <= 0 && s.res[i] > 0 && s.mag[i] < W.mag && (c.reload || s.mag[i] <= 0)) s.reload = W.reload
    if (!c.fire || (!W.auto && s.fireKey) || s.reload > 0 || s.draw > 0 || s.mag[i] <= 0 || s.fireCd > 0 || s.useFlag >= 0 || s.tumble > 0) return
    s.fireCd = Math.max(s.fireCd, -0.03) + W.rate
    s.mag[i]--; s.firedAt = this.time; s.shield = 0
    const spread = W.spread * (C.spread[s.stance] * (c.ads ? 0.35 : 1) + Math.min(s.speed, 6) * 0.006) * (1 + s.bloom * [1.1, 0.65, 0.4][s.stance])
    s.bloom = Math.min(1.2, s.bloom + 0.13)
    const a = this.rand() * 6.283, r = Math.sqrt(this.rand()) * spread
    const o = eye(s), d = dirOf(s.yaw + Math.cos(a) * r / Math.max(0.3, Math.cos(s.pitch)), s.pitch + Math.sin(a) * r)
    const ground = this.terrain.ray(o, d, W.range)
    let t = ground.t, victim: Soldier | null = null, head = false, drone: Drone | null = null
    for (const q of this.soldiers) {
      if (q.team === s.team || !q.alive || dist(q.pos, o) > t + 3) continue
      const h = hitBody(o, d, q)
      if (h && h.t < t) { t = h.t; victim = q; head = h.head }
    }
    for (const q of this.drones) {
      if (q.team === s.team || !q.alive || q.falling) continue
      const w = (q.pos.x - o.x) * d.x + (q.pos.y - o.y) * d.y + (q.pos.z - o.z) * d.z
      if (w > 0 && w < t && Math.hypot(q.pos.x - o.x - d.x * w, q.pos.y - o.y - d.y * w, q.pos.z - o.z - d.z * w) < C.droneRadius) { t = w; victim = null; drone = q }
    }
    const to = v3(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t)
    this.events.push({ t: 'shot', who: s, from: o, to, hit: t < W.range })
    if (!victim && !drone && t < W.range) this.wreck(this.terrain.chip(to, d, ground, BREAK.bullet[i], this.rand), s)
    if (victim) { this.events.push({ t: 'hit', by: s, at: to, victim }); this.hurt(victim, head ? W.head : W.dmg, s, i === 2 ? 'pistol' : 'mg', o, head) }
    if (drone) {
      this.events.push({ t: 'hit', by: s, at: to, victim: null })
      drone.hp -= W.drone
      if (drone.hp <= 0) { s.droneKills++; this.events.push({ t: 'down', by: s, drone, how: 'shot' }); this.drop(drone) }
    }
  }

  /** Késelés: hangtalan, hátulról azonnal halálos. */
  private knife(s: Soldier, c: Cmd) {
    if (!c.fire || s.fireCd > 0 || s.draw > 0 || s.useFlag >= 0) return
    s.fireCd = WEAPONS[1].rate; s.shield = 0
    this.events.push({ t: 'slash', who: s })
    let best: Soldier | null = null, bd = WEAPONS[1].range
    for (const q of this.soldiers) if (q.alive && q.team !== s.team) { const d = dist(q.pos, s.pos); if (d < bd && (d < 0.8 || Math.abs(angDiff(yawTo(s.pos, q.pos), s.yaw)) < 0.8) && this.terrain.sight(eye(s), mid(q)) > 0) { bd = d; best = q } }
    if (!best) { const d = dirOf(s.yaw, s.pitch), o = eye(s), h = this.terrain.ray(o, d, WEAPONS[1].range); if (h.t < WEAPONS[1].range) this.wreck(this.terrain.chip(v3(o.x + d.x * h.t, o.y + d.y * h.t, o.z + d.z * h.t), d, h, BREAK.bullet[1], this.rand), s); return }
    const back = Math.abs(angDiff(yawTo(best.pos, s.pos), best.yaw)) > 1.9
    this.events.push({ t: 'hit', by: s, at: mid(best), victim: best })
    this.hurt(best, back ? 200 : WEAPONS[1].dmg, s, 'knife', s.pos)
  }

  /** Kézigránát: a jobb gomb kibiztosítja, elengedve eldobja; a gyújtó közben is ketyeg. */
  private nade(s: Soldier, c: Cmd, dt: number) {
    if (!s.cook) {
      if (c.ads && !s.adsKey && s.mag[4] > 0 && s.draw <= 0 && s.fireCd <= 0 && s.useFlag < 0) { s.cook = dt; s.shield = 0 }
      return
    }
    s.cook += dt
    if (c.ads && s.cook < NADE.fuse) return
    const v = throwVel(s, s.cook); this.release4(s, v)
  }
  private nadeId = 0
  private release4(s: Soldier, vel: V3) {
    const o = eye(s), g: Grenade = { id: ++this.nadeId, owner: s, pos: v3(o.x, o.y - 0.05, o.z), vel, fuse: NADE.fuse - s.cook }
    s.mag[4]--; s.cook = 0; s.fireCd = WEAPONS[4].rate
    if (g.fuse <= 0) { this.events.push({ t: 'boom', pos: g.pos, armed: true }); this.explode(g.pos, s, NADE.radius, NADE.kill, 'grenade', true); return }
    this.grenades.push(g); this.events.push({ t: 'throw', who: s })
  }
  private flyNade(g: Grenade, dt: number) {
    g.fuse -= dt
    if (g.fuse <= 0) { this.events.push({ t: 'boom', pos: { ...g.pos }, armed: true }); this.explode(g.pos, g.owner, NADE.radius, NADE.kill, 'grenade', true); return }
    if (nadeStep(this.terrain, g.pos, g.vel, dt)) this.events.push({ t: 'bounce', pos: { ...g.pos } })
  }

  hurt(v: Soldier, dmg: number, by: Soldier | null, how: How, from: V3, head = false) {
    if (!v.alive || v.shield > 0) return
    v.hp -= dmg; v.hurtAt = this.time
    this.events.push({ t: 'hurt', victim: v, from })
    if (by && by !== v) { v.brain.hurtBy(by, from) }
    if (v.hp > 0) return
    v.alive = false; this.bikes.leave(v, 'dead'); v.deaths++; v.respawn = this.wait(v.team, v.nextRole)
    if (by && by !== v) by.kills++
    this.events.push({ t: 'kill', killer: by, victim: v, how, head })
    if (v.cook) this.release4(v, v3(0, 1, 0)) // a kibiztosított gránát kiesik a kezéből
    if (v.drone) this.drop(v.drone)
    v.mode = 'foot'; v.useFlag = -1; v.use = 0
  }

  private useFlag(s: Soldier, c: Cmd, dt: number) {
    let i = -1
    if (c.use && s.ground) i = this.flags.findIndex(f => dist2(f.pos, s.pos) < C.flagRadius && this.canUse(s, f) && (f.by === -1 || f.by === s.id))
    if (i < 0) { s.useFlag = -1; s.use = 0; return }
    const f = this.flags[i]
    if (s.useFlag !== i) { s.useFlag = i; s.use = 0 }
    f.by = s.id; s.use += dt; f.progress = s.use / this.need(f)
    if (s.use >= this.need(f)) {
      f.up = !f.up; f.progress = 0; f.by = -1; s.use = 0; s.useFlag = -1; s.flags++
      this.events.push({ t: 'flag', flag: f, who: s })
      if (f.up) this.rally(f.home)
    }
  }
  /** Saját területen mindig levehető az ellenség zászlaja; kitűzni csak az tud, akinek a javára tolódott a front. */
  /** Ennyi idő a kitűzés, illetve a leszedés; ez utóbbi annál tovább tart, minél jobban vissza van szorítva a védő. */
  need(f: Flag) { return f.up && !this.surging(f.home) ? lerp(C.flagTime, C.flagDown, clamp(-this.front[f.home] / C.frontMax, 0, 1)) : C.flagTime }
  canUse(s: Soldier, f: Flag) { return f.home === s.team ? f.up && !this.late : !f.up && this.att === s.team }

  private leaveDrone(s: Soldier) {
    if (s.drone) this.plummet(s.drone)
    s.mode = 'foot'; s.goggles = 0
  }
  private killDrone(d: Drone, explode: boolean) {
    if (!d.alive) return
    d.alive = false
    this.events.push({ t: 'boom', pos: { ...d.pos }, armed: explode })
    this.release(d)
  }
  private release(d: Drone) {
    const o = d.owner
    if (o.drone !== d) return
    o.drone = null; o.droneCd = C.droneReload; o.mode = 'foot'
  }
  /** Elveszett az irányítás (lelőtték, lemerült, magára hagyták): zuhan, és becsapódáskor robban. */
  private drop(d: Drone) {
    if (d.falling || !d.alive) return
    d.falling = true
    this.release(d)
  }
  /** A kezelő magára hagyta: a drón azonnal, kő módjára lezuhan. */
  private plummet(d: Drone) { d.vel.x *= 0.1; d.vel.z *= 0.1; d.vel.y = Math.min(d.vel.y, -12); this.drop(d) }
  private fall(d: Drone, dt: number) {
    d.vel.y -= 11 * dt; d.vel.x *= 1 - dt * 0.25; d.vel.z *= 1 - dt * 0.25; d.yaw += dt * 9
    const v = Math.hypot(d.vel.x, d.vel.y, d.vel.z), u = v3(d.vel.x / v, d.vel.y / v, d.vel.z / v), hit = this.terrain.ray(d.pos, u, v * dt + 0.2), go = Math.min(v * dt, Math.max(0, hit.t - 0.1))
    d.pos.x += u.x * go; d.pos.y += u.y * go; d.pos.z += u.z * go
    if (hit.t < v * dt + 0.19 || d.pos.y < this.terrain.height(d.pos.x, d.pos.z) + 0.15) this.detonate(d)
  }

  private pilot(s: Soldier, c: Cmd, dt: number) {
    const T = this.terrain
    if (!s.drone) {
      s.goggles -= dt
      if (s.goggles > 0) return
      const n = this.soldiers.length, from = v3(s.pos.x, s.pos.y + 5, s.pos.z), home = T.inside(s.pos)
      if (home) { // házból az ajtón kívülről indul
        const q = home.doors.reduce((a, b) => (dist2(v3(a.x, 0, a.z), s.pos) < dist2(v3(b.x, 0, b.z), s.pos) ? a : b)); from.x = q.x + q.nx * 2.2; from.z = q.z + q.nz * 2.2; from.y = home.y + 1.6
      }
      s.drone = {
        id: ++this.droneId, team: s.team, owner: s, pos: from, vel: v3(0, 6, 0), yaw: s.yaw, pitch: 0, hp: C.droneHp, battery: C.battery,
        signal: 1, alive: true, aw: new Float32Array(n), seen: new Float32Array(n).fill(-99), tick: 0, leafy: false, falling: false, thermal: false, landed: false, landedAt: -99, motion: -99,
      }
      this.drones.push(s.drone)
      this.events.push({ t: 'launch', who: s })
    }
    const d = s.drone, sd = side(s.team)
    d.yaw = c.yaw; d.pitch = clamp(c.pitch, -1.5, 1.2)
    const f = dirOf(d.yaw, d.pitch), rx = Math.cos(d.yaw), rz = -Math.sin(d.yaw)
    const top = c.sprint ? C.droneTurbo : C.droneSpeed
    d.leafy = T.inCanopy(d.pos)
    const cap = d.leafy ? 7 : top
    let x = f.x * c.mz + rx * c.mx * 0.6, y = f.y * c.mz + c.up * 0.45, z = f.z * c.mz + rz * c.mx * 0.6
    const l = Math.hypot(x, y, z); if (l > 1) { x /= l; y /= l; z /= l }
    // leszállás segítése: függőleges süllyedéskor a talaj közelében lassít
    if (c.up < 0 && Math.abs(c.mz) < 0.2) y = Math.max(y, -clamp((d.pos.y - T.floor(d.pos)) * 0.55, 2, 12) / cap)
    const a = Math.min(1, dt * C.droneAccel * (d.leafy ? 3 : 1))
    d.vel.x += (x * cap - d.vel.x) * a; d.vel.y += (y * cap - d.vel.y) * a; d.vel.z += (z * cap - d.vel.z) * a
    if (c.use && !s.useKey) d.thermal = !d.thermal
    s.useKey = c.use
    if (d.landed) { // a földön nem merül; gázadásra felszáll
      if (c.fire) { this.detonate(d); return }
      if (this.time - d.landedAt < 0.5 || (c.up <= 0 && c.mz <= 0.1)) return
      d.landed = false; d.pos.y += 0.5; d.vel.y = 7
    }
    d.battery -= dt * (c.sprint ? 1.8 : 1) * (d.thermal ? THERMAL.drain : 1)
    const v = Math.hypot(d.vel.x, d.vel.y, d.vel.z), step = v * dt
    let crash = false, touch = false
    if (step > 1e-4) {
      const u = v3(d.vel.x / v, d.vel.y / v, d.vel.z / v), hit = T.ray(d.pos, u, step + 0.35)
      if (hit.t < step + 0.34) crash = touch = true
      const go = crash ? Math.max(0, hit.t - 0.2) : step
      // közvetlen becsapódás ellenséges katonába
      for (const q of this.soldiers) if (q.alive && q.team !== s.team && dist(q.pos, d.pos) < go + 3) {
        const h = hitBody(d.pos, u, q, 0.35)
        if (h && h.t < go + 0.3) { crash = true; touch = false; break }
      }
      // ütközés ellenséges drónnal: a két mozgás legközelebbi pontja számít, így nagy sebességnél sem mennek át egymáson
      for (const o of this.drones) if (o !== d && o.alive && !o.falling && o.team !== d.team) {
        const x = o.pos.x - d.pos.x, y = o.pos.y - d.pos.y, z = o.pos.z - d.pos.z, a = u.x * go - o.vel.x * dt, b = u.y * go - o.vel.y * dt, e = u.z * go - o.vel.z * dt, t = clamp((x * a + y * b + z * e) / Math.max(1e-6, a * a + b * b + e * e), 0, 1)
        if (Math.hypot(x - a * t, y - b * t, z - e * t) < C.airHit) { crash = true; touch = false; break }
      }
      d.pos.x += u.x * go; d.pos.y += u.y * go; d.pos.z += u.z * go
    }
    d.pos.x = clamp(d.pos.x, -C.halfW - 40, C.halfW + 40); d.pos.y = Math.min(d.pos.y, 130)
    d.pos.z = sd * Math.min(d.pos.z * sd, C.zone + C.safe)
    if (d.pos.y < T.height(d.pos.x, d.pos.z) + 0.1) { if (!crash) touch = true; crash = true }
    if (touch && !c.fire && this.touchdown(d, v)) return
    d.signal = 1 - smooth(C.signalFade, C.signalLost, -d.pos.z * sd - this.radio[s.team])
    if (d.signal <= 0.01 || d.battery <= 0) { this.events.push({ t: 'lost', drone: d, why: d.battery <= 0 ? 'battery' : 'signal' }); this.drop(d); return }
    if (this.bikes.struck(d.pos)) crash = true
    if (c.fire || crash) this.detonate(d)
  }

  /** A földön pihenő drón mozgásérzékelője. */
  private sense(d: Drone) {
    const o = v3(d.pos.x, d.pos.y + 0.6, d.pos.z)
    for (const s of this.soldiers) if (s.alive && s.team !== d.team && s.speed > 0.4 && dist(s.pos, d.pos) < C.motion && this.terrain.sight(o, mid(s)) > 0.05) d.motion = this.time
  }
  /** Óvatos leszállás: függőlegesen lassan ér talajt vagy tetőt. */
  private touchdown(d: Drone, v: number) {
    const gap = d.pos.y - this.terrain.floor(d.pos)
    if (v > C.landSpeed || d.vel.y > 0.5 || gap > 0.75) return false
    d.landed = true; d.landedAt = this.time; d.motion = -99; d.vel.x = d.vel.y = d.vel.z = 0; d.pos.y = this.terrain.floor(d.pos) + 0.2
    this.events.push({ t: 'land', drone: d })
    return true
  }

  detonate(d: Drone) {
    this.killDrone(d, true)
    this.explode(d.pos, d.owner, C.blast, C.blastKill, 'drone', false)
  }
  /** Rombolás következményei: események, és az összedőlő ház maga alá temeti a bent lévőket. */
  private wreck(bs: Break[], by: Soldier) {
    for (const b of bs) {
      this.events.push({ t: 'break', b })
      if (b.kind === 'ground') for (const d of this.drones) if (d.landed && dist2(d.pos, b.pos) < 4) d.pos.y = this.terrain.floor(d.pos) + 0.2
      if (b.collapse) for (const s of this.soldiers) if (s.alive && (s.team !== by.team || s === by) && this.terrain.inside(s.pos, 0.3) === b.collapse) this.hurt(s, 200, by, 'collapse', b.pos)
    }
  }
  private explode(at: V3, by: Soldier, R: number, K: number, how: How, self: boolean) {
    for (const d of this.drones) if (d.alive && !d.falling && d.team !== by.team && dist(d.pos, at) < (how === 'drone' ? C.airKill : K)) {
      by.droneKills++; this.events.push({ t: 'down', by, drone: d, how: 'blast' }); if (how === 'drone') this.killDrone(d, true); else this.drop(d) // a drón robbanása a levegőben szétveti, nem hullik alá
    }
    for (const s of this.soldiers) {
      if (!s.alive || (s.team === by.team && !(self && s === by))) continue
      const r = dist(mid(s), at)
      if (r > R) continue
      // A repeszek egyenes vonalban szállnak: a test három pontjából annyi sérül, amennyit nem véd fedezék.
      const from = v3(at.x, at.y + 0.4, at.z), h = eyeH[s.stance]
      let open = 0
      for (const k of [0.3, 0.65, 1]) if (this.terrain.sight(from, v3(s.pos.x, s.pos.y + h * k, s.pos.z)) > 0) open += 1 / 3
      const k = clamp((r - K) / (R - K), 0, 1)
      let dmg = (k === 0 ? 170 : 15 + 125 * (1 - k)) * open
      if (s.stance === 2 && k > 0) dmg *= 0.6
      if (r < 3) dmg = Math.max(dmg, 45) // a lökéshullám fedezék mögött is sebez
      if (dmg > 1) this.hurt(s, dmg, by, how, at)
    }
    this.bikes.blast(at, K)
    this.wreck(this.terrain.blast(at, how === 'drone' ? BREAK.drone : BREAK.grenade, this.rand), by) // a fedezék előbb véd, csak aztán omlik le
  }
}

/** A dobás kezdősebessége a tartás ideje szerint. */
export function throwVel(s: { yaw: number; pitch: number }, held: number): V3 {
  const v = lerp(NADE.vMin, NADE.vMax, clamp(held / NADE.charge, 0, 1)), d = dirOf(s.yaw, clamp(s.pitch + NADE.lift, -1.5, 1.5))
  return v3(d.x * v, d.y * v, d.z * v)
}
/** A gránát egy lépése; true, ha nagyobbat pattant. A HUD ugyanezzel rajzolja az ívet. */
export function nadeStep(T: Terrain, p: V3, v: V3, dt: number) {
  v.y -= NADE.gravity * dt
  const l = Math.hypot(v.x, v.y, v.z); if (l < 0.05) return false
  const d = v3(v.x / l, v.y / l, v.z / l), t = T.ray(p, d, l * dt + 0.08).t
  if (t >= l * dt + 0.07 && p.y + v.y * dt > T.height(p.x + v.x * dt, p.z + v.z * dt) + 0.06) { p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt; return false }
  const go = Math.max(0, t - 0.08); p.x += d.x * go; p.y += d.y * go; p.z += d.z * go
  const n = T.normal(p, d), k = v.x * n.x + v.y * n.y + v.z * n.z
  if (k < 0) { v.x = (v.x - n.x * k) * 0.6 - n.x * k * 0.35; v.y = (v.y - n.y * k) * 0.6 - n.y * k * 0.35; v.z = (v.z - n.z * k) * 0.6 - n.z * k * 0.35 }
  p.y = Math.max(p.y, T.height(p.x, p.z) + 0.07)
  return k < -2
}

/** Sugár és egy katona teste (kapszula) metszése. */
export function hitBody(o: V3, d: V3, s: Soldier, extra = 0): { t: number; head: boolean } | null {
  const H = [1.72, 1.2, 0.35][s.stance]
  let a: V3, b: V3
  if (s.stance === 2) { const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw); a = v3(s.pos.x - fx * 0.9, s.pos.y + 0.22, s.pos.z - fz * 0.9); b = v3(s.pos.x + fx * 0.5, s.pos.y + 0.32, s.pos.z + fz * 0.5) }
  else { a = v3(s.pos.x, s.pos.y + 0.25, s.pos.z); b = v3(s.pos.x, s.pos.y + H - 0.16, s.pos.z) }
  let best = 1e9, bt = 0, bk = 0
  for (let i = 0; i <= 6; i++) {
    const k = i / 6, x = lerp(a.x, b.x, k), y = lerp(a.y, b.y, k), z = lerp(a.z, b.z, k)
    const t = Math.max(0, (x - o.x) * d.x + (y - o.y) * d.y + (z - o.z) * d.z)
    const r = Math.hypot(x - o.x - d.x * t, y - o.y - d.y * t, z - o.z - d.z * t) - (i === 6 ? 0.17 : 0.27) - extra
    if (r < best) { best = r; bt = t; bk = i }
  }
  return best < 0 && bt > 0 ? { t: bt, head: bk === 6 } : null
}
