import * as THREE from 'three'
import { C, DAY, NADE, TEAM, WEAPONS, side, type Team } from './config.ts'
import { armed, crew } from './bikes.ts'
import { clamp, dist, dist2, lerp, smooth, type V3 } from './terrain.ts'
import { nadeStep, throwVel, type How, dirOf, eye, eyeH, hitBody, type Ev, type Soldier, type World } from './sim.ts'

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const TOOL: Record<How, string> = { knife: 'kés', pistol: 'pisztoly', mg: 'géppuska', grenade: 'kézigránát', drone: 'drón', collapse: 'ráomlott ház', bike: 'baleset', switch: '' }
const BY: Record<How, string> = { knife: 'megkéselt', pistol: 'pisztollyal lőtt le', mg: 'géppuskával lőtt le', grenade: 'kézigránáttal ölt meg', drone: 'drónnal ölt meg', collapse: 'rád omlasztotta a házat', bike: '', switch: '' }

export class Hud {
  w!: World; me!: Soldier
  private c = $<HTMLCanvasElement>('over'); private g = this.c.getContext('2d')!
  private base: HTMLCanvasElement | null = null
  private hitT = 0; private hitKill = false; private hurt: { from: V3; t: number }[] = []
  private msg = ''; private msgT = 0; private noise = document.createElement('canvas'); private miniT = 0
  private killer = ''; private phase = 0; private shots = new Map<number, { pos: V3; t: number }>()
  onMotion: () => void = () => {}; private motionT = 0
  constructor() {
    $('slots').innerHTML = WEAPONS.slice(1).map((q, i) => `<span><b>${i + 1}</b>${q.name}</span>`).join('')
    this.noise.width = this.noise.height = 128
    const g = this.noise.getContext('2d')!, im = g.createImageData(128, 128)
    for (let i = 0; i < 16384; i++) { const v = Math.random() * 255; im.data.set([v, v, v, 255], i * 4) }
    g.putImageData(im, 0, 0)
  }
  resize(w: number, h: number) { const d = Math.min(2, devicePixelRatio || 1); this.c.width = w * d; this.c.height = h * d; this.g.setTransform(d, 0, 0, d, 0, 0) }
  clear() { this.g.clearRect(0, 0, innerWidth, innerHeight) }
  bind(w: World, me: Soldier) {
    this.w = w; this.me = me; this.hurt = []; this.hitT = 0; this.phase = 0; this.shots.clear(); $('log').textContent = ''; this.base = this.drawBase()
    for (const [id, t] of [['sA', me.team], ['sB', 1 - me.team]] as const) { $(id).style.color = TEAM[t].css; $(id).innerHTML = '<i></i>'.repeat(C.flags); $(id).title = TEAM[t].name }
    this.say(me.role === 'inf' ? 'Juss át a halálzónán, és tűzd ki a zászlókat!' : 'Nyomd meg az F gombot a drón indításához', 6)
  }
  /** Csapatváltás után az új oldal szemszögéből mutat mindent. */
  side(me: Soldier) { this.bind(this.w, me); this.killer = 'Csapatváltás'; this.say(`Mostantól a ${TEAM[me.team].name.toLowerCase()} csapatban vagy`, 4) }
  private wet = ''
  say(t: string, s = 3) { this.msg = t; this.msgT = s }
  /** Ki, mivel, kit: a nevek csapatszínnel. */
  private killLine(k: Soldier, v: Soldier, how: How, head: boolean) {
    const d = this.line(''), add = (t: string, css: string, cl = '') => { const s = document.createElement('span'); s.textContent = t; s.style.color = css; s.className = cl; d.append(s) }
    if (k !== v) add(k.name, TEAM[k.team].css)
    add((k === v ? 'saját ' : '') + TOOL[how] + (head ? ', fejlövés' : ''), '', 'tool'); add(v.name, TEAM[v.team].css)
    if (k === this.me || v === this.me) d.className = 'mine'
  }
  private line(t: string, css = '') {
    const d = document.createElement('div'); d.textContent = t; d.style.color = css; const l = $('log'); l.append(d)
    while (l.children.length > 6) l.firstChild!.remove()
    setTimeout(() => d.remove(), 7000); return d
  }
  event(e: Ev) {
    const me = this.me
    if (e.t === 'break') { // kráterek és romok a térképen
      const g = (e.b.kind === 'ground' || e.b.collapse) && this.base?.getContext('2d'), s = side(me.team), X = (x: number) => (x * s + C.halfW) / 2, Z = (z: number) => (z * s + C.zone + C.safe) / 2, H = e.b.collapse
      if (g && H) { g.fillStyle = '#5b5145'; g.fillRect(X(H.x) - H.hw / 2, Z(H.z) - H.hd / 2, H.hw, H.hd) }
      else if (g) { g.fillStyle = 'rgba(48,38,29,.6)'; g.beginPath(); g.arc(X(e.b.pos.x), Z(e.b.pos.z), e.b.n > 10 ? 1.5 : 0.8, 0, 7); g.fill() }
      return
    }
    if (e.t === 'shot') { if (e.who.team !== me.team) { const c = (me.drone ?? me).pos; if (dist2(e.from, c) < 350) this.shots.set(e.who.id, { pos: { ...e.from }, t: this.w.time }) } }
    else if (e.t === 'land' && e.drone.owner === me) this.say('A drón a földön pihen, az akku nem merül. Felszállás: Szóköz vagy W', 4)
    else if (e.t === 'hit' && e.by === me) { this.hitT = 0.18; this.hitKill = false }
    else if (e.t === 'hurt' && e.victim === me) this.hurt.push({ from: { ...e.from }, t: 1.4 })
    else if (e.t === 'kill') {
      const k = e.killer
      if (k) this.killLine(k, e.victim, e.how, e.head)
      if (k === me && e.victim !== me) { this.hitT = 0.4; this.hitKill = true; if (e.how === 'drone') this.say('Telitalálat', 2) }
      if (e.victim === me) this.killer = k ? (k === me ? 'Felrobbantottad magad' : `${k.name} ${BY[e.how]}${e.head ? ' (fejlövés)' : ''}`) : e.how === 'switch' ? 'Szerepváltás' : e.how === 'bike' ? 'Járműbaleset' : ''
    } else if (e.t === 'down') { const x = e.how === 'blast'; this.line(e.by === me ? (x ? 'Felrobbantottál egy drónt' : 'Lelőttél egy drónt') : `${e.by.name} ${x ? 'felrobbantott' : 'lelőtt'} egy drónt`, TEAM[e.by.team].css); if (e.by === me) this.say(x ? 'Ellenséges drón felrobbantva' : 'Drón lelőve, vigyázz, ahol becsapódik!', 2); if (e.drone.owner === me) this.say(x ? 'Felrobbantották a drónodat' : 'Lelőtték a drónodat', 2.5) }
    else if (e.t === 'lost' && e.drone.owner === me) this.say(e.why === 'battery' ? 'Lemerült a drón' : 'Megszakadt a jel', 2.5)
    else if (e.t === 'border') { if (e.who === me) this.say('Drónkezelőként itt le kell szállnod: vége a hátországnak', 2.5) }
    else if (e.t === 'boom' && me.mode === 'foot' && me.role === 'op' && me.alive) { /* a drónvesztést az üzenet a cd-ből mutatja */ }
    else if (e.t === 'surge') {
      const own = e.team === me.team, n = this.w.surges[e.team]
      this.line(`${TEAM[e.team].name}: ellentámadás!`, TEAM[e.team].css)
      this.say(own ? `Ellentámadás! Gyors utánpótlás, a front a javunkra lendül${n ? ` (még ${n} maradt)` : ' (ez volt az utolsó)'}` : 'Az ellenség ellentámadásba lendült: tartsátok a zászlókat!', 6)
    } else if (e.t === 'attack') {
      const mine = e.team === me.team
      this.say(e.breach ? (mine ? 'Betörtünk az ellenség hátországába!' : 'Betörtek a hátországunkba!') : mine ? 'A front az ellenség felé tolódott: kitűzhetitek a zászlókat' : 'Visszaszorítanak minket: lassabban éledünk újra', 4)
    } else if (e.t === 'flag') {
      const s = this.w.score(), mine = e.who.team === me.team
      this.say(e.flag.up ? (mine ? `Zászló kitűzve: ${s[me.team]} / ${C.flags}` : `Az ellenség zászlót tűzött ki: ${s[1 - me.team]} / ${C.flags}`) : mine ? 'Ellenséges zászló eltávolítva' : 'Levették egy zászlónkat', 3.5)
      this.line(`${e.who === me ? 'Te' : e.who.name}: zászló ${e.flag.up ? 'kitűzve' : 'eltávolítva'}`, TEAM[e.who.team].css)
    }
  }

  // ---- térkép: mindig az ellenség van felül ----
  private drawBase() {
    const T = this.w.terrain, s = side(this.me.team), W = 400, H = 850, c = document.createElement('canvas'); c.width = W; c.height = H
    const g = c.getContext('2d')!, im = g.createImageData(W, H), mix = (a: number[], b: number[], k: number) => a.map((v, i) => lerp(v, b[i], k))
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = (i * 2 - C.halfW) * s, z = (j * 2 - C.zone - C.safe) * s, h = T.height(x, z)
      let q = [150, 143, 98]; q = mix(q, [56, 74, 48], T.sample(T.forest, x, z) * 0.9); q = mix(q, [78, 108, 116], T.sample(T.marsh, x, z)); q = mix(q, [104, 82, 62], T.sample(T.dirt, x, z) * 0.7); q = mix(q, [205, 184, 138], smooth(4.6, 2.6, T.roadGap(x, z)) * 0.9)
      const l = clamp(1 + (h - T.height(x + 5 * s, z + 5 * s)) * 0.11, 0.6, 1.4), con = Math.abs(((h / 8) % 1) - 0.5) < 0.035 ? 0.86 : 1
      im.data.set([q[0] * l * con, q[1] * l * con, q[2] * l * con, 255], (j * W + i) * 4)
    }
    g.putImageData(im, 0, 0); g.fillStyle = '#e4dcc4'
    for (const b of T.houses) g.fillRect((b.x * s + C.halfW) / 2 - b.hw / 2, (b.z * s + C.zone + C.safe) / 2 - b.hd / 2, b.hw, b.hd)
    for (const b of T.boxes) if ( b.kind === 'wall') g.fillRect((b.x * s + C.halfW) / 2 - b.hw / 2, (b.z * s + C.zone + C.safe) / 2 - b.hd / 2, Math.max(1.2, b.hw), Math.max(1.2, b.hd))
    return c
  }
  /** Térkép rajzolása adott középponttal és méretaránnyal (képpont / méter). */
  private drawMap(g: CanvasRenderingContext2D, W: number, H: number, cx: number, cz: number, k: number, u: number, names = false) {
    const w = this.w, me = this.me, s = side(me.team), X = (p: V3) => (p.x * s - cx) * k + W / 2, Y = (p: V3) => (p.z * s - cz) * k + H / 2
    g.fillStyle = '#2a2d22'; g.fillRect(0, 0, W, H)
    g.drawImage(this.base!, (-C.halfW - cx) * k + W / 2, (-C.zone - C.safe - cz) * k + H / 2, C.halfW * 2 * k, (C.zone + C.safe) * 2 * k)
    const y = (z: number) => (z - cz) * k + H / 2, L = (-C.halfW - cx) * k + W / 2, R = C.halfW * 2 * k, fz = -w.front[me.team], B = w.base(me.team), E = w.base((1 - me.team) as Team) // a közös frontvonal
    g.globalAlpha = 0.16; g.fillStyle = TEAM[1 - me.team].css; g.fillRect(L, y(-E), R, (E + fz) * k); g.fillStyle = TEAM[me.team].css; g.fillRect(L, y(fz), R, (B - fz) * k); g.globalAlpha = 1
    g.lineWidth = u * 2; g.strokeStyle = '#f4efdf'; g.setLineDash([u * 7, u * 5]); g.beginPath(); g.moveTo(L, y(fz)); g.lineTo(L + R, y(fz)); g.stroke()
    g.setLineDash([]); g.lineWidth = u; g.beginPath(); for (const q of [-w.base((1 - me.team) as Team), w.base(me.team)]) { g.moveTo(L, y(q)); g.lineTo(L + R, y(q)) } g.stroke() // a hátországok (éledési területek) széle
    g.globalAlpha = 0.45; g.setLineDash([u * 2, u * 4]); g.beginPath(); for (const q of [-C.zone, C.zone]) { g.moveTo(L, y(q)); g.lineTo(L + R, y(q)) } g.stroke(); g.setLineDash([]); g.globalAlpha = 1
    const dot = (p: V3, r: number, c: string) => { g.fillStyle = c; g.strokeStyle = '#14160f'; g.lineWidth = u; g.beginPath(); g.arc(X(p), Y(p), r * u, 0, 7); g.fill(); g.stroke() }
    for (const f of w.flags) {
      const a = X(f.pos), b = Y(f.pos); g.strokeStyle = '#14160f'; g.lineWidth = u; g.fillStyle = f.up ? TEAM[1 - f.home].css : '#f4efdf'
      g.fillRect(a - u, b - 11 * u, 2 * u, 12 * u); g.beginPath(); g.moveTo(a + u, b - 11 * u); g.lineTo(a + 11 * u, b - 7.5 * u); g.lineTo(a + u, b - 4 * u); g.closePath(); g.fill(); g.stroke()
    }
    for (const b of w.bikes.list) if (b.alive && b.truck) { // platós kocsi: felülnézeti jel
      if (crew(b).some(q => q.team !== me.team)) continue
      const yw = b.yaw + (s < 0 ? Math.PI : 0); g.save(); g.translate(X(b.pos), Y(b.pos)); g.rotate(-yw); g.fillStyle = '#ffd98a'; g.strokeStyle = '#14160f'; g.lineWidth = 1.2 * u; g.beginPath(); g.rect(-3.6 * u, -8 * u, 7.2 * u, 16 * u); g.fill(); g.stroke(); g.beginPath(); g.moveTo(-3.6 * u, -2 * u); g.lineTo(3.6 * u, -2 * u); g.stroke(); g.restore()
    } else if (b.alive && !b.driver && !b.rider) { // gazdátlan motorok: két kerék
      const a = X(b.pos), d = Y(b.pos); g.lineWidth = 3.4 * u; g.strokeStyle = '#14160f'; for (let k = 0; k < 2; k++) { g.beginPath(); g.arc(a - 3 * u, d, 1.9 * u, 0, 7); g.moveTo(a + 4.9 * u, d); g.arc(a + 3 * u, d, 1.9 * u, 0, 7); g.stroke(); g.lineWidth = 1.5 * u; g.strokeStyle = '#ffd98a' }
    }
    for (const q of w.soldiers) {
      if (!q.alive || q === me) continue
      if (q.team === me.team) { dot(q.pos, 3, TEAM[q.team].css); if (names) { g.font = `600 ${12 * u}px "Saira Condensed",sans-serif`; g.textAlign = 'left'; g.lineWidth = 3 * u; g.strokeStyle = '#14160f'; g.strokeText(q.name, X(q.pos) + 6 * u, Y(q.pos) + 4 * u); g.fillText(q.name, X(q.pos) + 6 * u, Y(q.pos) + 4 * u) } } else if (this.known(q, 1.5) || this.radio(q)) dot(q.pos, 4, TEAM[q.team].css)
    }
    for (const d of w.drones) {
      if (d.team !== me.team && dist2(d.pos, me.pos) > 110) continue
      const a = X(d.pos), b = Y(d.pos), r = 4 * u; g.strokeStyle = TEAM[d.team].css; g.lineWidth = 2 * u; g.beginPath(); g.moveTo(a - r, b - r); g.lineTo(a + r, b + r); g.moveTo(a + r, b - r); g.lineTo(a - r, b + r); g.stroke()
    }
    const src = me.drone ?? me, yaw = src.yaw + (s < 0 ? Math.PI : 0)
    g.save(); g.translate(X(src.pos), Y(src.pos)); g.rotate(-yaw); g.fillStyle = '#ffe9a8'; g.strokeStyle = '#14160f'; g.lineWidth = u; g.beginPath(); g.moveTo(0, -9 * u); g.lineTo(6 * u, 7 * u); g.lineTo(0, 3 * u); g.lineTo(-6 * u, 7 * u); g.closePath(); g.fill(); g.stroke(); g.restore()
  }
  private late = false; private over = false
  /** Honnan szólnak az ellenséges lövések: ív a minimap szélén, közelről hozzávetőleges folt is. */
  private drawShots(g: CanvasRenderingContext2D, S: number, cx: number, cz: number, k: number) {
    const s = side(this.me.team)
    for (const [id, q] of this.shots) {
      const age = this.w.time - q.t; if (age > 1.6) { this.shots.delete(id); continue }
      const dx = q.pos.x * s - cx, dz = q.pos.z * s - cz, d = Math.hypot(dx, dz), a = Math.atan2(dz, dx), al = 1 - age / 1.6, R = S / 2 - 12
      const half = clamp(0.34 - d / 1400, 0.1, 0.34)
      g.lineCap = 'butt'; g.strokeStyle = `rgba(20,22,15,${al * 0.8})`; g.lineWidth = 20; g.beginPath(); g.arc(S / 2, S / 2, R, a - half - 0.02, a + half + 0.02); g.stroke()
      g.strokeStyle = `rgba(255,${d < 120 ? 70 : 170},40,${al})`; g.lineWidth = 14; g.beginPath(); g.arc(S / 2, S / 2, R, a - half, a + half); g.stroke()
      if (d * k < R - 14) { const j = Math.sin(id * 7.3) * 7, j2 = Math.cos(id * 5.1) * 7; g.fillStyle = `rgba(255,110,50,${al * 0.55})`; g.beginPath(); g.arc(S / 2 + (dx + j) * k, S / 2 + (dz + j2) * k, 17, 0, 7); g.fill() }
    }
  }
  /** Látja-e most a csapatunkból valaki ezt az ellenséget? */
  private known(q: Soldier, t: number) {
    const w = this.w, m = this.me.team
    return w.drones.some(d => d.team === m && w.time - d.seen[q.id] < t) || w.soldiers.some(o => o.team === m && o.alive && w.time - o.seen[q.id] < t)
  }
  /** Gyalogosként az ellenség hátországában vagyunk-e. */
  private deep() { const m = this.me; return m.alive && m.role === 'inf' && m.pos.z * side(m.team) < -C.zone }
  /** Az ellenséges hátországban rádiójel alapján bemért ellenfél. */
  private radio(q: Soldier) { return this.deep() && q.alive && q.team !== this.me.team && q.pos.z * side(q.team) > C.zone }
  bigMap() {
    const c = $<HTMLCanvasElement>('mapC'), h = Math.min(innerHeight * 0.94, innerWidth * 0.96 * 2.125), d = Math.min(2, devicePixelRatio || 1)
    c.width = (h / 2.125) * d; c.height = h * d; c.style.height = h + 'px'
    const k = c.height / ((C.zone + C.safe) * 2), g = c.getContext('2d')!; this.drawMap(g, c.width, c.height, 0, 0, k, d * 1.15, true)
    g.font = `600 ${15 * d}px "Saira Condensed",sans-serif`; g.textAlign = 'center'; g.fillStyle = '#fff'; g.shadowColor = '#000'; g.shadowBlur = 5 * d
    for (const [t, z] of [['Ellenséges hátország', -C.zone - C.safe + 22], ['Ellenséges halálzóna', (-this.w.base((1 - this.me.team) as Team) - this.w.front[this.me.team]) / 2], ['Frontvonal', -10 - this.w.front[this.me.team]], ['Saját halálzóna', (this.w.base(this.me.team) - this.w.front[this.me.team]) / 2], ['Saját hátország', C.zone + C.safe - 12]] as const) g.fillText(t, c.width / 2, (z + C.zone + C.safe) * k)
    g.shadowBlur = 0
  }

  update(dt: number, cam: THREE.PerspectiveCamera, view3 = false) {
    const { w, me, g } = this, W = innerWidth, H = innerHeight, d = me.drone, fly = me.mode === 'drone' && me.alive
    this.clear(); this.hitT -= dt; this.msgT -= dt
    const v = new THREE.Vector3(), proj = (p: V3, up = 0) => { v.set(p.x, p.y + up, p.z).project(cam); return v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05 ? { x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H } : null }
    const font = (n: number) => { g.font = `600 ${n}px "Saira Condensed",sans-serif`; g.textAlign = 'center' }
    const out = (t: string, x: number, y: number, c: string) => { g.lineWidth = 3; g.strokeStyle = 'rgba(15,17,12,.7)'; g.strokeText(t, x, y); g.fillStyle = c; g.fillText(t, x, y) }
    const cp = cam.position as V3
    if (me.alive) {
      // társak nevei és zászlópontok
      const tag = (at: V3, up: number, name: string, l: number, css = TEAM[me.team].css) => {
        const p = proj(at, up); if (!p) return
        g.globalAlpha = clamp(1.25 - l / 400, 0.5, 1); font(l < 60 ? 18 : 15); out(l < 40 ? name : `${name} · ${Math.round(l)} m`, p.x, p.y - 11, css)
        g.beginPath(); g.moveTo(p.x - 6, p.y - 6); g.lineTo(p.x + 6, p.y - 6); g.lineTo(p.x, p.y + 2); g.closePath(); g.fillStyle = css; g.strokeStyle = 'rgba(15,17,12,.7)'; g.lineWidth = 2; g.stroke(); g.fill(); g.globalAlpha = 1
      }
      if (!fly || d) for (const q of w.soldiers) if (q !== me && q.team === me.team && q.alive && !(q.bike && (q.bike === me.bike || (q.bike.driver && q.bike.driver !== q)))) { // járművön csak a vezető neve látszik
        const l = dist(q.pos, cp); if (l < 400) tag(q.pos, eyeH[q.stance] + 0.45, q.name, l) }
      if (!fly && this.deep()) for (const q of w.soldiers) if (this.radio(q)) tag(q.pos, eyeH[q.stance] + 0.45, q.name + (q.role === 'op' ? ' (drónkezelő)' : ''), dist(q.pos, cp), TEAM[q.team].css)
      if (!fly) for (const q of w.drones) if (!q.falling && q.team === me.team) { const l = dist(q.pos, cp); if (l < 200) tag(q.pos, 0.6, 'Saját drón', l) }
      if (!d) for (const f of w.flags) {
        const l = dist2(f.pos, me.pos), lock = !f.up && f.home !== me.team && !w.canUse(me, f); if ((!lock && !w.canUse(me, f)) || l > (lock ? 60 : 320)) continue
        const p = proj(f.pos, 6.2); if (p) { font(15); out(lock ? 'Előbb toljátok el a frontot' : `${f.home === me.team ? 'Vedd le' : 'Tűzd ki'} · ${Math.round(l)} m`, p.x, Math.max(p.y, 150), lock ? '#cfc8b3' : '#ffe9a8') }
      }
    }
    // drón kamerakép: célkeretek
    $('feed').hidden = !fly
    if (fly) {
      if (d) {
        for (const q of w.drones) if (q.team !== me.team && !q.falling) { // közeli ellenséges drón: keret, robbantási távolságon belül piros
          const l = dist(q.pos, d.pos); if (l > 90 || w.terrain.sight(d.pos, q.pos) <= 0) continue
          const p = proj(q.pos, 0); if (!p) continue
          const r = clamp(420 / l, 9, 60), hot = l < C.airKill; g.strokeStyle = hot ? '#ff5a3c' : '#ffd98a'; g.lineWidth = hot ? 3 : 1.5; g.strokeRect(p.x - r, p.y - r, r * 2, r * 2); font(14); out(hot ? 'Drón: robbants!' : `Drón ${Math.round(l)} m`, p.x, p.y + r + 16, hot ? '#ff7a5c' : '#ffd98a')
        }
        for (const q of w.soldiers) if (q.team !== me.team && q.alive && w.time - d.seen[q.id] < 0.8) {
          const p = proj(q.pos, eyeH[q.stance] * 0.55), l = dist(q.pos, d.pos); if (!p) continue
          const r = clamp(900 / l, 11, 70); g.strokeStyle = '#ff5f3c'; g.lineWidth = 2.5; g.beginPath()
          for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.moveTo(p.x + a * r, p.y + b * r * 0.45); g.lineTo(p.x + a * r, p.y + b * r); g.lineTo(p.x + a * r * 0.45, p.y + b * r) }
          g.stroke(); font(16); out(`${Math.round(l)} m`, p.x, p.y + r + 18, '#ff9a80')
        }
        g.strokeStyle = 'rgba(244,239,223,.9)'; g.lineWidth = 2; g.beginPath(); g.moveTo(W / 2 - 26, H / 2); g.lineTo(W / 2 - 8, H / 2); g.moveTo(W / 2 + 8, H / 2); g.lineTo(W / 2 + 26, H / 2); g.moveTo(W / 2, H / 2 - 6); g.lineTo(W / 2, H / 2 + 6); g.stroke()
        const bad = Math.max(1 - d.signal, d.leafy ? 0.45 : 0, smooth(8, 0, d.battery) * 0.5)
        this.static(W, H, 0.04 + bad * 0.75 + (d.thermal ? (1 - w.day.heat) * 0.13 : 0) + w.day.rain * 0.03)
      } else { g.fillStyle = '#14160f'; g.fillRect(0, 0, W, H); this.static(W, H, 0.35); font(24); out('Kapcsolódás a drónhoz…', W / 2, H / 2, '#f4efdf') }
    } else if (me.alive) {
      // kire mutat a célkereszt: társ vagy ellenség
      const o = eye(me), v3d = dirOf(me.yaw, me.pitch); let near = w.terrain.ray(o, v3d, 160).t, aimed: Soldier | null = null
      for (const q of w.soldiers) if (q !== me && q.alive) { const h = hitBody(o, v3d, q, 0.12); if (h && h.t < near) { near = h.t; aimed = q } }
      const foe = aimed && aimed.team !== me.team, aimCss = aimed ? TEAM[aimed.team].css : 'rgba(255,250,235,.9)'
      if (aimed && !(me.bike && aimed.bike === me.bike)) { font(18); out(foe ? 'Ellenség' : `Társ: ${aimed.name}`, W / 2, H / 2 + 52, aimCss) }
      const gunUp = me.weapon === 2 || me.weapon === 3, rides = !armed(me) || (!!me.bike && view3)
      if (me.cook) this.arc(proj, W, H)
      const r = 5 + (1 + me.bloom) * [7, 5, 3][me.stance] + me.speed * 2.5
      if (rides) { /* vezetés közben nincs célzás */ }
      else if (cam.fov <= 60) { g.fillStyle = '#ff5f3c'; g.beginPath(); g.arc(W / 2, H / 2, 2.6, 0, 7); g.fill(); g.strokeStyle = 'rgba(255,250,235,.55)'; g.lineWidth = 1.5; g.beginPath(); g.strokeStyle = aimCss; g.arc(W / 2, H / 2, 20, 0, 7); g.stroke() }
      else if (!gunUp) { g.fillStyle = aimCss; g.beginPath(); g.arc(W / 2, H / 2, 2.5, 0, 7); g.fill() }
      else { g.strokeStyle = aimCss; g.lineWidth = 2; g.beginPath(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(W / 2 + a * r, H / 2 + b * r); g.lineTo(W / 2 + a * (r + 7), H / 2 + b * (r + 7)) } g.stroke() }
    }
    if (this.hitT > 0) { g.strokeStyle = this.hitKill ? '#ff5f3c' : '#fff'; g.lineWidth = 2.5; g.beginPath(); for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { g.moveTo(W / 2 + a * 7, H / 2 + b * 7); g.lineTo(W / 2 + a * 15, H / 2 + b * 15) } g.stroke() }
    // sebzés iránya
    this.hurt = this.hurt.filter(h => (h.t -= dt) > 0)
    for (const h of this.hurt) {
      const dx = h.from.x - me.pos.x, dz = h.from.z - me.pos.z, a = Math.atan2(dx * Math.cos(me.yaw) - dz * Math.sin(me.yaw), -(dx * Math.sin(me.yaw) + dz * Math.cos(me.yaw)))
      g.strokeStyle = `rgba(255,80,50,${Math.min(0.9, h.t)})`; g.lineWidth = 9; g.beginPath(); g.arc(W / 2, H / 2, 95, a - Math.PI / 2 - 0.35, a - Math.PI / 2 + 0.35); g.stroke()
    }
    const low = me.alive ? smooth(60, 10, me.hp) : 0
    if (low > 0) { const q = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.85); q.addColorStop(0, 'rgba(120,20,10,0)'); q.addColorStop(1, `rgba(120,20,10,${low * 0.75})`); g.fillStyle = q; g.fillRect(0, 0, W, H) }

    // ---- szöveges rész ----
    const sc = w.score(), over = w.time > C.matchTime, t = Math.abs(C.matchTime - w.time); $('clock').textContent = `${over ? '+' : ''}${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
    const ph = w.day.k > 0.5 ? w.day.j : w.day.i; const wet = w.day.rain > 0.15 ? 'eső' : w.day.fog > 0.15 ? 'köd' : ''
    $('phase').textContent = (w.late ? (over ? 'Hosszabbítás · ' : 'Végjáték · ') : '') + DAY[ph].name + (wet ? `, ${wet}` : '')
    if (w.late && !this.late) this.say('Végjáték! A kitűzött zászlót már nem lehet levenni', 6)
    if (over && !this.over) this.say('Hosszabbítás: a harmadik zászlóig megy a meccs', 6)
    this.late = w.late; this.over = over
    const fr = Math.round(w.front[me.team] / 10) * 10, lag = Math.round(fr < 0 ? w.wait(me.team, me.nextRole) : w.wait((1 - me.team) as Team, 'inf')), at = Math.abs(fr) < 20 ? 'Kiegyenlített front' : fr > 0 ? `Front és éledés: +${fr} m · ellenséges utánpótlás ${lag} mp` : `Front: −${-fr} m · újraéledésed ${lag} mp`
    const sg: number = w.surging(me.team) ? me.team : w.surging((1 - me.team) as Team) ? 1 - me.team : -1, soon = sg < 0 && w.held[me.team] > 0 && w.ready(me.team) ? ` · ellentámadás ${Math.max(1, Math.ceil(C.surge.hold - w.held[me.team]))} mp múlva` : ''
    const txt = sg < 0 ? at + soon : `${sg === me.team ? 'Ellentámadásunk' : 'Ellenséges ellentámadás'}: ${Math.ceil(w.surge[sg as Team] - w.time)} mp · front ${fr > 0 ? '+' : fr < 0 ? '−' : ''}${Math.abs(fr)} m`
    if ($('att').textContent !== txt) $('att').textContent = txt; $('att').style.color = sg >= 0 ? TEAM[sg].css : Math.abs(fr) < 20 ? '' : TEAM[fr > 0 ? me.team : 1 - me.team].css
    if (wet !== this.wet) { if (wet) this.say(wet === 'eső' ? 'Eleredt az eső: a drónok rosszabbul látnak' : 'Leszállt a köd: a drónok rosszabbul látnak', 4); else this.say(this.wet === 'eső' ? 'Elállt az eső' : 'Felszállt a köd', 3); this.wet = wet }
    if (ph !== this.phase) { this.phase = ph; if (ph === 4) this.say('Beesteledett: nehezebb észrevenni, a hőkamera is gyenge', 4); if (ph === 0) this.say('Megvirradt', 3) }
    for (const [id, n] of [['sA', sc[me.team]], ['sB', sc[1 - me.team]]] as const) [...$(id).children].forEach((e, i) => e.classList.toggle('on', i < n))
    $('bHp').style.width = clamp(me.hp, 0, 100) + '%'; $('bHp').style.background = me.hp < 40 ? '#ff5f3c' : ''
    const vis = clamp(w.visibility(me) / 1.6, 0.03, 1); $('bVis').style.width = vis * 100 + '%'; $('bVis').style.background = vis > 0.55 ? '#ff5f3c' : vis > 0.25 ? '#e8c25a' : '#9cc07a'
    $('stat').hidden = !me.alive || fly; $('ammo').hidden = !me.alive || fly; $('osd').hidden = !fly || !d
    const wp = me.weapon; $('aN').textContent = wp === 1 ? '' : String(me.mag[wp]); $('aR').textContent = wp === 2 || wp === 3 ? `/ ${me.res[wp]}` : ''
    ;[...$('slots').children].forEach((e, i) => { const n = i + 1; e.classList.toggle('on', n === wp); e.classList.toggle('out', n > 1 && me.mag[n] + me.res[n] <= 0) })
    $('aT').textContent = me.reload > 0 ? 'Tárazás…' : wp === 4 && !me.cook ? 'Tartsd nyomva a jobb gombot' : wp > 1 && me.mag[wp] + me.res[wp] <= 0 ? 'Nincs lőszer' : me.role === 'op' ? (me.droneCd > 0 ? `Új drón: ${Math.ceil(me.droneCd)} mp` : me.bike?.driver === me ? 'Drón kész, de vezetés közben nem indítható' : 'Drón kész [F]') : ''
    if (d) {
      const T = w.terrain
      $('oBat').textContent = `Akku ${Math.ceil((d.battery / C.battery) * 100)}%`; $('oBat').style.color = d.battery < 20 ? '#ff7a5c' : ''
      $('oSig').textContent = `Jel ${Math.round(d.signal * 100)}%`; $('oSig').style.color = d.signal < 0.6 ? '#ff7a5c' : ''
      $('oAlt').textContent = `${Math.round(d.pos.y - T.height(d.pos.x, d.pos.z))} m`; $('oSpd').textContent = `${Math.round(Math.hypot(d.vel.x, d.vel.y, d.vel.z) * 3.6)} km/h`
      $('oHot').textContent = d.thermal ? (w.day.heat < 0.5 ? 'Hőkép: gyenge' : 'Hőkép be') : 'Hőkép [E]'; $('oHot').style.color = d.thermal ? '#ffe9a8' : '#cfc8b3'
    }
    // figyelmeztetések
    let a = '', c = ''
    if (me.alive) {
      const spotted = me.exposure > 0.98 && me.role === 'inf'
      const drones = w.drones.filter(q => !q.falling && !q.landed && q.team !== me.team && dist(q.pos, me.pos) < 130)
      const steps = me.role === 'op' && w.soldiers.some(q => q.team !== me.team && q.alive && q.speed > 0.4 && dist2(q.pos, me.pos) < (q.speed > 4.5 ? 28 : q.speed > 2.5 ? 19 : 8))
      const moving = !!d?.landed && w.time - d.motion < 1.2
      if (moving && (this.motionT -= dt) <= 0) { this.motionT = 0.6; this.onMotion() }
      const nade = w.grenades.some(q => (q.owner.team !== me.team || q.owner === me) && dist(q.pos, me.pos) < NADE.radius)
      if (me.cook > NADE.fuse - 1.8) { a = 'Dobd el!'; c = '#ff7a5c' }
      else if (nade && !fly) { a = 'Gránát a közelben!'; c = '#ff7a5c' }
      else if (steps) { a = 'Lépéseket hallasz a közelben!'; c = '#ff7a5c' }
      else if (moving) { a = 'Mozgás a drón közelében!'; c = '#ff7a5c' }
      else if (this.msgT > 0) a = this.msg
      else if (d?.landed) a = 'Lesben a földön'
      else if (spotted) { a = 'Észrevettek'; c = '#ff7a5c' }
      else if (drones.length && !fly) { const near = drones.some(q => dist(q.pos, me.pos) < 35); a = near ? me.bike ? 'Drón! Ugorj le: E' : 'Drón a közelben!' : 'Drónt hallasz'; c = near ? '#ff7a5c' : '#ffd98a' }
      else if (d && d.signal < 0.6) { a = 'Gyenge jel, fordulj vissza'; c = '#ff7a5c' }
    }
    if ($('alert').textContent !== a) $('alert').textContent = a
    $('alert').style.color = c
    const f = me.alive && !fly && !me.bike ? w.flags.find(q => dist2(q.pos, me.pos) < C.flagRadius && w.canUse(me, q)) : null
    const mk = me.alive && !fly && !f && me.ground ? (me.bike ?? w.bikes.near(me)) : null
    $('use').hidden = !f && !mk; $('useB').parentElement!.hidden = !f; $('use').classList.toggle('ride', !!me.bike)
    if (mk) $('useT').textContent = me.bike ? `${Math.round(Math.abs(mk.speed) * 3.6)} km/h · ${mk.driver === me ? me.role === 'op' && w.base(me.team) - mk.pos.z * side(me.team) > -6 ? 'Drónkezelőként eddig mehetsz' : 'W A S D: vezetés' : mk.driver ? `${mk.driver.name} vezet` : 'nincs sofőr'} · E: ${Math.abs(mk.speed) < 4 ? 'leszállás' : 'leugrás'} · V: ${view3 ? 'belső' : 'külső'} nézet` : `E: ${mk.truck ? { driver: 'beszállás a volánhoz', rider: 'beszállás az anyósülésre', bed: 'felmászás a platóra' }[w.bikes.which(mk, me)] : mk.driver ? `felülsz ${mk.driver.name} mögé` : 'motorra szállás'}`
    if (f) { $('useT').textContent = me.useFlag >= 0 ? (f.up ? 'Zászló levétele…' : 'Zászló kitűzése…') : `Tartsd nyomva az E gombot: ${f.up ? 'zászló levétele' : 'zászló kitűzése'}`; $('useB').style.width = (me.use / w.need(f)) * 100 + '%' }
    $('dead').hidden = me.alive; $('dC').textContent = `Átállás: ${TEAM[1 - me.team].name}`
    if (!me.alive) {
      $('dT').textContent = this.killer || 'Elestél'; $('dS').textContent = `Újraéledés ${Math.max(0, Math.ceil(me.respawn))} mp múlva. Válassz szerepet:`
      document.querySelectorAll<HTMLElement>('#dead button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.r === me.nextRole)))
    }
    if ((this.miniT -= dt) <= 0) { this.miniT = 0.07; const m = $<HTMLCanvasElement>('mini'), p = (d ?? me).pos, s = side(me.team); this.drawMap(m.getContext('2d')!, 360, 360, p.x * s, p.z * s, 360 / 260, 2); this.drawShots(m.getContext('2d')!, 360, p.x * s, p.z * s, 360 / 260) }
  }
  /** A dobás várható íve és a gyújtó állása. */
  private arc(proj: (p: V3, up?: number) => { x: number; y: number } | null, W: number, H: number) {
    const { me, w, g } = this, p = eye(me), v = throwVel(me, me.cook), left = NADE.fuse - me.cook
    p.y -= 0.05; g.fillStyle = '#ffe9a8'
    let end: V3 = p
    for (let i = 1; i <= 110 && i / 30 < left; i++) { const b = nadeStep(w.terrain, p, v, 1 / 30); end = p; if (i % 3 === 0) { const q = proj(p); if (q) { g.globalAlpha = 0.9 - i / 160; g.beginPath(); g.arc(q.x, q.y, 3, 0, 7); g.fill() } } if (b) break }
    g.globalAlpha = 1
    const q = proj(end); if (q) { g.strokeStyle = '#ff5f3c'; g.lineWidth = 3; g.beginPath(); g.ellipse(q.x, q.y, 15, 7, 0, 0, 7); g.stroke() }
    g.lineWidth = 6; g.strokeStyle = 'rgba(20,22,15,.6)'; g.beginPath(); g.arc(W / 2, H / 2, 34, 0, 7); g.stroke()
    g.strokeStyle = left < 1.8 ? '#ff5f3c' : '#ffe9a8'; g.beginPath(); g.arc(W / 2, H / 2, 34, -Math.PI / 2, -Math.PI / 2 + (left / NADE.fuse) * Math.PI * 2); g.stroke()
  }
  private static(W: number, H: number, a: number) {
    const g = this.g; g.save(); g.globalAlpha = clamp(a, 0, 0.95); g.imageSmoothingEnabled = false
    const S = 384, ox = -Math.random() * S, oy = -Math.random() * S
    for (let y = oy; y < H; y += S) for (let x = ox; x < W; x += S) g.drawImage(this.noise, x, y, S, S)
    if (a > 0.3) for (let i = 0; i < 4; i++) { g.fillStyle = 'rgba(230,230,220,.5)'; g.fillRect(0, Math.random() * H, W, Math.random() * 14) }
    g.restore()
  }
  /** Eredménytábla; meccs közben a halottak szürkék, és látszik, mikor élednek újra. */
  table() {
    const live = this.w.winner === null
    const rows = [...this.w.soldiers].sort((a, b) => b.kills + b.flags * 3 - a.kills - a.flags * 3)
    return ([this.me.team, 1 - this.me.team] as Team[]).map(t => `<table><thead><tr><th style="color:${TEAM[t].css};font-weight:700">${TEAM[t].name}</th><th>Kiiktatás</th><th>Drón</th><th>Zászló</th><th>Halál</th>${live ? '<th>Újraéled</th>' : ''}</tr></thead><tbody>` +
      rows.filter(s => s.team === t).map(s => `<tr class="${s === this.me ? 'me' : ''}${live && !s.alive ? ' dead' : ''}"><td>${s.name}${(s.alive ? s.role : s.nextRole) === 'op' ? ' (drónos)' : ''}</td><td>${s.kills}</td><td>${s.droneKills}</td><td>${s.flags}</td><td>${s.deaths}</td>${live ? `<td>${s.alive ? '' : Math.max(1, Math.ceil(s.respawn)) + ' mp'}</td>` : ''}</tr>`).join('') + '</tbody></table>').join('')
  }
}
