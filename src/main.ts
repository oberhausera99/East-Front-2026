import '@fontsource/saira/latin-500.css'
import '@fontsource/saira/latin-ext-500.css'
import '@fontsource/saira/latin-600.css'
import '@fontsource/saira/latin-ext-600.css'
import '@fontsource/saira-condensed/latin-600.css'
import '@fontsource/saira-condensed/latin-ext-600.css'
import '@fontsource/saira-condensed/latin-700.css'
import '@fontsource/saira-condensed/latin-ext-700.css'
import '@fontsource/saira-condensed/latin-800.css'
import '@fontsource/saira-condensed/latin-ext-800.css'
import './style.css'
import * as THREE from 'three'
import { C, TEAM, WEAPONS, type Team } from './config.ts'
import { World, type Cmd, type Role, type Soldier } from './sim.ts'
import { View } from './view.ts'
import { Hud, $ } from './hud.ts'
import { Input } from './input.ts'
import { Sound } from './audio.ts'
import { Trial } from './trial.ts'
import { Post, QUALITY, type Quality } from './post.ts'

declare const __VERSION__: string
const gl = $<HTMLCanvasElement>('gl')
const renderer = new THREE.WebGLRenderer({ canvas: gl, antialias: true, powerPreference: 'high-performance' })
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 0.9
// grafika: -1 = automatikus (magasról indul, és lassú gépen visszavesz)
const store = { get: () => { try { return localStorage.getItem('grafika') } catch { return null } }, set: (v: string) => { try { localStorage.setItem('grafika', v) } catch { /* beágyazva nem mindig engedélyezett */ } } }
let choice = Number(store.get() ?? -1); if (![-1, 0, 1, 2].includes(choice)) choice = -1
let quality: Quality = choice < 0 ? (matchMedia('(pointer: coarse)').matches ? 0 : 2) : (choice as Quality)
const post = new Post(), top = () => Math.min(devicePixelRatio || 1, QUALITY[quality].ratio)
let ratio = top()
const hud = new Hud(), input = new Input(gl), sound = new Sound()
hud.onMotion = () => sound.beep(1180, 0.07, 0.1)

let world = new World(newSeed()), view = new View(world, quality), me: Soldier | null = null
let state: 'menu' | 'play' | 'pause' | 'end' | 'trial' = 'menu', menuT = 0
const pick = { team: 0 as Team, role: 'inf' as Role, diff: 1 }
let trial: Trial | null = null
let viewKey = false, rideYaw: number | null = null, wasFlying = false, footLook = { yaw: 0, pitch: 0 }, mapOpen = false

function newSeed() { return Math.floor(Math.random() * 1e6) }
function resize() {
  renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false)
  view.cam.aspect = innerWidth / innerHeight; view.cam.updateProjectionMatrix(); view.fx.mat.uniforms.h.value = innerHeight * ratio; post.resize(Math.floor(innerWidth * ratio), Math.floor(innerHeight * ratio), quality); hud.resize(innerWidth, innerHeight); trial?.resize(innerWidth, innerHeight, ratio)
}
addEventListener('resize', resize)

// Az asztali ablakban a Ctrl is használható; böngészőben a Ctrl+W bezárná a lapot.
const desktop = navigator.userAgent.includes('Electron')
input.ctrl = desktop
$('ver').textContent = `Verzió: ${__VERSION__}`
$('quit').hidden = !desktop
$('quit').addEventListener('click', () => window.close())

function setQuality(q: Quality) { quality = q; ratio = top(); view.setQuality(q); trial?.setQuality(q); resize() }
for (const b of $('gfx').querySelectorAll('button')) b.setAttribute('aria-pressed', String(Number(b.dataset.v) === choice))
$('gfx').addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (!b) return; for (const q of $('gfx').querySelectorAll('button')) q.setAttribute('aria-pressed', String(q === b)); choice = Number(b.dataset.v); store.set(b.dataset.v!); slow = 0; setQuality(choice < 0 ? 2 : (choice as Quality)) })

// ---- menü ----
for (const id of ['team', 'role', 'diff'] as const) $(id).addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest('button'); if (!b) return
  for (const q of $(id).querySelectorAll('button')) q.setAttribute('aria-pressed', String(q === b))
  const v = b.dataset.v!
  if (id === 'team') pick.team = Number(v) as Team; else if (id === 'role') pick.role = v as Role; else pick.diff = Number(v)
})
$('keys').innerHTML = [['', 'Gyalogos'], ['WASD, egér', 'mozgás, nézelődés'], ['1 2 3 4, görgő', 'kés, pisztoly, géppuska, kézigránát'], ['Q', 'előző tárgy'], ['Bal / jobb gomb', 'lövés, szúrás / célzás'], ['Jobb gomb gránáttal', 'tartva kibiztosítja és egyre messzebbre céloz, elengedve eldobja'], ['Shift', 'futás'], [desktop ? 'Ctrl nyomva' : 'C', 'guggolás, kisebb visszarúgással'], ['X', 'hasalás, a legkisebb visszarúgással'], ['Szóköz', 'ugrás, felállás'], ['E nyomva', 'zászló kitűzése vagy levétele'], ['E járműnél', 'beszállás (a kocsinál a volánhoz, az anyósülésre vagy a platóra, ahol épp állsz), kiszállás, menet közben leugrás'], ['Járművön', 'W gáz, S fék és tolatás, A és D kormány; a motor utasa és a platón ülők lőhetnek'], ['F járművön', 'drónkezelőként utasként is indíthatsz drónt'], ['V járművön', 'külső vagy belső nézet'], ['R', 'tárazás'],
  ['', 'Drónkezelő'], ['F', 'drón indítása, kilépés gyalogos módba'], ['W, egér', 'repülés arra, amerre nézel'], [desktop ? 'Szóköz / Ctrl' : 'Szóköz / C', 'emelkedés / süllyedés'], ['Shift', 'turbó, jobban meríti az akkut'], ['Bal gomb', 'robbantás'], [desktop ? 'Ctrl nyomva' : 'C nyomva', 'a talaj közelében óvatos leszállás'], ['E', 'hőkamera ki és be, jobban meríti az akkut'],
  ['', 'Általános'], ['T kétszer', 'szerepváltás menet közben'], ['B', 'csapatváltás, kétszer megnyomva'], ['M / Tab', 'térkép / eredmények'], ['N', 'hang ki és be'], ['Esc', 'szünet'], ...(desktop ? [['F11', 'teljes képernyő']] : [])].map(([a, b]) => (a ? `<b>${a}</b><span>${b}</span>` : `<h3>${b}</h3>`)).join('')
if (matchMedia('(pointer: coarse)').matches) { input.setupTouch($('touch')); document.body.classList.add('touch') }

$('go').addEventListener('click', () => {
  sound.start(); void input.grab()
  $('load').hidden = false; $('menu').hidden = true
  setTimeout(() => {
    view.dispose()
    const skill: [number, number] = [1, 1]; skill[1 - pick.team] = pick.diff
    world = new World(newSeed(), skill); view = new View(world, quality)
    me = world.join(pick.team, pick.role); world.events.length = 0
    hud.bind(world, me); input.clear(); input.stance = 0; input.weapon = 3; input.yaw = me.yaw; input.pitch = 0; wasFlying = false
    resize(); $('load').hidden = true; $('hud').hidden = false; play()
  }, 60)
})
// ---- próbajelenet ----
$('try').addEventListener('click', () => {
  void input.grab(); $('load').hidden = false; $('menu').hidden = true
  setTimeout(async () => {
    try { trial = await Trial.load(renderer, quality) } catch (e) { console.error(e); $('load').hidden = true; $('menu').hidden = false; input.release(); return }
    state = 'trial'; input.clear(); input.active = true; input.stance = 0; input.yaw = -0.12; input.pitch = -0.03; input.flying = false; input.sens = 1; slow = 0; resize()
    $('load').hidden = true; $('tip').hidden = false; $('touch').hidden = !input.touch; if (!input.touch) setTimeout(() => { if (trial && !input.locked) input.free = true }, 600)
  }, 60)
})
function endTrial() { trial?.dispose(); trial = null; input.release(); $('tip').hidden = $('touch').hidden = true; state = 'menu'; $('menu').hidden = false; resize() }
let fps = 60, tipT = 0
function stepTrial(t: Trial, dt: number, raw: number) {
  const c = input.cmd(); t.update(dt, c); t.render(renderer, post, c.ads); fps += (1 / Math.max(raw, 0.001) - fps) * 0.05
  if ((tipT -= raw) < 0) { tipT = 0.5; $('tip').textContent = `${t.drone ? 'W és egér: repülés, Szóköz / ' + (desktop ? 'Ctrl' : 'C') + ': fel, le, F: vissza gyalogosnak' : 'WASD, Shift, ' + (desktop ? 'Ctrl' : 'C') + ': guggolás, X: hasalás, F: drón'}, Esc: főmenü · ${Math.round(fps)} kép/mp` }
}
function play() {
  state = 'play'; input.active = true; $('modal').hidden = true; $('touch').hidden = !input.touch; sound.pause(false)
  // Ha a kurzor zárolása közben megszakadt, szünettel kezdünk.
  if (!input.touch) setTimeout(() => { if (state === 'play' && !input.locked) input.free = true }, 600)
}
function modal(title: string, text: string, go: string) {
  $('mT').textContent = title; $('mS').textContent = text; $('mGo').textContent = go; $('mRole').hidden = $('mTeam').hidden = true; $('mB').innerHTML = hud.table(); $('modal').hidden = false; $('touch').hidden = true; toggleMap(false); input.release()
}
function pause() { if (state !== 'play') return; state = 'pause'; sound.pause(true); modal('Szünet', 'A csata megállt.', 'Folytatás'); $('mRole').hidden = $('mTeam').hidden = false; $('mTeam').textContent = `Átállás: ${TEAM[1 - me!.team].name}`; $('mRole').textContent = `Váltás: ${ROLE[me!.role === 'inf' ? 'op' : 'inf']}` }
function toMenu() { me = null; state = 'menu'; sound.pause(false); $('modal').hidden = true; $('hud').hidden = true; $('feed').hidden = true; $('menu').hidden = false; hud.clear() }
function toggleMap(v: boolean) { mapOpen = v; $('map').hidden = !v }
$('mGo').addEventListener('click', () => { if (state === 'pause') { void input.grab(); play() } else { toMenu(); $('go').click() } })
$('mQuit').addEventListener('click', toMenu)
let asked = -1e9, askedRole: Role | 'team' = 'inf'
function swapTeam() { if (!me || world.winner !== null) return; me = world.switchTeam(me); hud.side(me); input.yaw = me.yaw; input.pitch = 0; input.stance = 0; rideYaw = null; wasFlying = false }
$('mTeam').addEventListener('click', () => { if (me && state === 'pause') { swapTeam(); $('mGo').click() } })
const ROLE = { inf: 'Gyalogos', op: 'Drónkezelő' }
$('mRole').addEventListener('click', () => { if (me && state === 'pause') { const to: Role = me.role === 'inf' ? 'op' : 'inf'; if (me.alive) world.switchRole(me, to); else world.setRole(me, to); $('mGo').click() } })
input.onLost = () => (trial ? endTrial() : pause())
input.onKey = c => {
  if (trial) { if (c === 'Escape' || c === 'KeyP') endTrial(); if (c === 'KeyF') { const on = trial.toggle(); input.flying = on; tipT = 0; input.stance = 0 } return }
  if (c === 'Escape' || c === 'KeyP') { if (mapOpen) toggleMap(false); else pause() }
  if (c === 'KeyM') toggleMap(!mapOpen)
  if (c === 'KeyN') sound.mute()
  if (me && !me.alive && (c === 'Digit1' || c === 'Digit2')) world.setRole(me, c === 'Digit1' ? 'inf' : 'op')
  if (me && c === 'KeyB' && state === 'play') {
    if (!me.alive) swapTeam()
    else if (performance.now() - asked < 3000 && askedRole === 'team') { asked = -1e9; swapTeam() }
    else { asked = performance.now(); askedRole = 'team'; hud.say(`Átállsz a másik csapatba (${TEAM[1 - me.team].name})? Nyomd meg még egyszer a B-t`, 3) }
  }
  if (me && c === 'KeyT') {
    const role: Role = (me.alive ? me.role : me.nextRole) === 'inf' ? 'op' : 'inf'
    if (!me.alive) world.setRole(me, role)
    else { // véletlen megnyomás ellen kétszer kell
      if (performance.now() - asked < 3000 && askedRole === role) { asked = -1e9; world.switchRole(me, role) }
      else { asked = performance.now(); askedRole = role; hud.say(`${ROLE[role]} leszel? Nyomd meg még egyszer a T-t (most kiesel)`, 3) }
    }
  }
}
$('map').addEventListener('pointerdown', () => toggleMap(false))
$('dead').addEventListener('pointerdown', e => { e.stopPropagation(); const r = (e.target as HTMLElement).closest<HTMLElement>('button')?.dataset.r; if (r && me && !me.alive) { if (r === 'team') swapTeam(); else world.setRole(me, r as Role) } })

// ---- fő ciklus ----
let last = performance.now(), slow = 0, scoreShown = false, tableHtml = ''
const cmds = new Map<number, Cmd>()
/** A szimuláció eseményeinek továbbadása a képnek, a hangnak és a kijelzőnek. */
function handle(loud: boolean) {
  const ear = view.cam.position, yaw = view.cam.rotation.y
  for (const e of world.events) {
    view.event(e, me)
    if (me) { if (loud) sound.event(e, me, ear, yaw); hud.event(e) }
    if (e.t === 'shot' && e.who === me) { const k = C.recoil[me.stance] * WEAPONS[me.weapon].recoil * (input.cmd().ads ? 0.75 : 1); input.pitch += k; input.yaw += (Math.random() - 0.5) * k * 1.5 }
  }
  world.events.length = 0
}
/** Háttérben (kis méretben, másik lapon) nincs képkocka: a meccs időzítőről megy tovább. A címsorban látszik, mikor lehet éledni. */
let ready = false
setInterval(() => {
  const now = performance.now(), gap = (now - last) / 1000
  if (state === 'play' && me && !input.touch && (input.away || document.hidden) && gap > 0.4) {
    last = now; cmds.set(me.id, input.cmd())
    for (let t = Math.min(gap, 65); t > 0; t -= 1 / 30) { world.step(1 / 30, cmds); handle(gap < 1.5) }
  }
  const dead = state === 'play' && me && !me.alive && input.away, can = !!dead && me!.respawn <= 0
  if (can && !ready) sound.beep(880, 0.25, 0.16)
  ready = can
  const t = dead ? `${can ? 'Éledhetsz!' : `${Math.ceil(me!.respawn)} mp`} · Halálzóna` : 'Halálzóna'; if (document.title !== t) document.title = t
}, 250)
function frame(now: number) {
  requestAnimationFrame(frame)
  const raw = Math.max(0, now - last) / 1000, dt = Math.min(0.05, raw); last = now
  if (state === 'menu' || state === 'play' || state === 'trial') {
    // ha lassú a gép: előbb a felbontás csökken, automatikus módban utána a grafikai fokozat is
    if (document.visibilityState === 'visible' && !input.away && raw < 0.5) { slow = raw > 0.024 ? slow + (raw > 0.1 ? 10 : raw > 0.05 ? 4 : 1) : Math.max(0, slow - 1)
      if (slow > 70) { slow = 0; if (choice < 0 && quality > 0 && ratio <= top() * 0.85) setQuality((quality - 1) as Quality); else if (ratio > 0.65) { ratio = Math.max(0.65, ratio * 0.82); resize() } } }
    if (trial) { stepTrial(trial, dt, raw); return }
    if (state === 'menu') menuT += dt
    if (me) {
      const flying = me.mode === 'drone' && me.alive
      if (flying && !wasFlying) { footLook = { yaw: input.yaw, pitch: input.pitch }; hud.say('', 0) }
      if (!flying && wasFlying) { input.yaw = footLook.yaw; input.pitch = footLook.pitch; input.stance = 1; input.fire = false }
      wasFlying = flying; input.flying = flying; input.sens = !flying && input.cmd().ads && (me.weapon === 2 || me.weapon === 3) ? 0.55 : 1
      if (me.alive && me.weapon === 4 && !me.mag[4] && !me.cook && input.weapon === 4) input.pick(me.mag[3] + me.res[3] > 0 ? 3 : 2)
      if (me.tumble > 0 && input.stance !== 2) input.stance = 2 // motorról leugorva hasalva marad
      if (me.bike && me.alive && me.mode === 'foot') { // a tekintet együtt fordul a motorral
        if (rideYaw !== null) input.yaw += me.bike.yaw - rideYaw
        else if (me.bike.driver === me) input.yaw = me.bike.yaw
        rideYaw = me.bike.yaw; input.stance = me.bike.bed.includes(me) && input.stance ? 1 : 0
        const v = input.keys.has('KeyV') || input.held.has('KeyV'); if (v && !viewKey) view.tps = !view.tps; viewKey = v
      } else rideYaw = null
      const c = input.cmd()
      cmds.set(me.id, c)
      if (!me.alive && me.respawn <= 0 && !input.away) { // másik ablakban nem éled fel védtelenül: megvárja, amíg visszatér
        world.spawn(me); input.yaw = me.yaw; input.pitch = 0; input.stance = 0; input.weapon = 3; hud.say(me.role === 'inf' ? (world.att === 1 - me.team ? 'Betörők a térfelünkön: verd vissza őket!' : 'Indulj a front felé, és szivárogj át!') : (me.camp ? 'Előretolt helyen vagy, fedezék nélkül. ' : '') + 'Nyomd meg az F gombot a drón indításához', 3) }
    }
    if (world.winner !== null && state === 'menu') { view.dispose(); world = new World(newSeed()); view = new View(world, quality); resize() }
    world.step(dt, cmds)
    const ear = view.cam.position, yaw = view.cam.rotation.y
    handle(true)
    view.update(dt, me, !!me && !!cmds.get(me.id)?.ads && (me.weapon === 2 || me.weapon === 3), menuT)
    if (me) {
      sound.update(world, me, ear, yaw); hud.update(dt, view.cam, view.tps)
      if (mapOpen) hud.bigMap()
      const tab = input.keys.has('Tab')
      if (tab !== scoreShown) { scoreShown = tab; if (tab) { $('map').hidden = true; $('alert').textContent = '' } $('modal').hidden = !tab; $('mT').textContent = 'Állás'; $('mS').textContent = ''; $('mB').innerHTML = hud.table(); document.querySelector<HTMLElement>('.btns')!.hidden = tab; tableHtml = '' }
      if (tab && world.winner === null) { const t = hud.table(); if (t !== tableHtml) $('mB').innerHTML = tableHtml = t } // élő visszaszámlálás
      if (world.winner !== null) {
        const v = world.winner, s = world.score(); state = 'end'; scoreShown = false; document.querySelector<HTMLElement>('.btns')!.hidden = false
        modal(v === -1 ? 'Döntetlen' : v === me.team ? 'Győzelem' : 'Vereség', v === -1 ? `Az idő lejárt, az állás ${s[0]}–${s[1]}.` : `${TEAM[v].name} csapat: ${s[v]} zászló, ellenfél: ${s[1 - v]}.${s[v] === C.flags ? '' : s[v] === s[1 - v] ? ' Az idő lejárt, a front állása döntött.' : ' Az idő lejárt.'}`, 'Új meccs')
        sound.pause(true)
      }
    }
    post.render(renderer, view.scene, view.cam, view.thermal)
  }
}
resize(); requestAnimationFrame(frame)
Object.assign(window, { halalzona: { get world() { return world }, get me() { return me }, get view() { return view }, get trial() { return trial }, input, setQuality, get quality() { return quality }, renderer, post } })
