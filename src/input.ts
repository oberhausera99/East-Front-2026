import type { Slot } from './config.ts'
import { emptyCmd, type Cmd } from './sim.ts'
import { clamp } from './terrain.ts'

/** Billentyűzet, egér és érintés -> Cmd. */
export class Input {
  keys = new Set<string>(); yaw = 0; pitch = 0
  fire = false; ads = false; stance: 0 | 1 | 2 = 0
  weapon: Slot = 3; private prev: Slot = 2
  /** Másik ablakban van a játékos: a játék megy tovább, csak nem irányít. */
  away = false
  locked = false; free = false; touch = false; active = false
  ctrl = false; sens = 1; flying = false
  onKey: (code: string) => void = () => {}
  onLost: () => void = () => {}
  private el: HTMLElement; private stick = { id: -1, x: 0, y: 0 }; private look = { id: -1, x: 0, y: 0 }; held = new Set<string>()

  constructor(el: HTMLElement) {
    this.el = el
    addEventListener('keydown', e => {
      if (!this.active) return
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault()
      if (this.ctrl && e.ctrlKey) e.preventDefault()
      if (!e.repeat) { this.press(e.code); this.onKey(e.code) }
      this.keys.add(e.code)
    })
    addEventListener('keyup', e => this.keys.delete(e.code))
    addEventListener('blur', () => { this.clear(); if (this.touch) { if (this.active) this.onLost() } else this.away = true })
    addEventListener('focus', () => { if (this.away && this.active && !this.locked) void this.grab(); this.away = false })
    addEventListener('mousemove', e => { if (this.active && (this.locked || this.free)) this.turn(e.movementX, e.movementY, 0.0021) })
    addEventListener('mousedown', e => { if (!this.active || !(this.locked || this.free)) return; if (this.free) void this.grab(); if (e.button === 0) this.fire = true; if (e.button === 2) this.ads = true })
    addEventListener('mouseup', e => { if (e.button === 0) this.fire = false; if (e.button === 2) this.ads = false })
    addEventListener('wheel', e => { if (this.active && !this.flying && (this.locked || this.free) && Math.abs(e.deltaY) > 2) this.pick((((this.weapon - 1 + (e.deltaY > 0 ? 1 : 3)) % 4) + 1) as Slot) })
    addEventListener('contextmenu', e => e.preventDefault())
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked; this.locked = document.pointerLockElement === this.el
      // Esc-re szünet; ablakváltáskor viszont nem (a két esemény sorrendje változó, ezért vár egy kicsit)
      if (was && !this.locked) setTimeout(() => { if (this.active && !this.locked && !this.away && document.hasFocus()) this.onLost() }, 150)
    })
  }
  clear() { this.keys.clear(); this.held.clear(); this.fire = this.ads = false }
  private turn(dx: number, dy: number, k: number) {
    this.yaw -= dx * k * this.sens; this.pitch = clamp(this.pitch - dy * k * this.sens, -1.5, 1.5)
  }
  pick(w: Slot) { if (w !== this.weapon) { this.prev = this.weapon; this.weapon = w } }
  private press(c: string) {
    if (this.flying) return
    if (/^Digit[1-4]$/.test(c)) this.pick(Number(c[5]) as Slot)
    if (c === 'Next') this.pick(((this.weapon % 4) + 1) as Slot)
    if (c === 'KeyQ') this.pick(this.prev)
    if (this.ctrl && c.startsWith('Control')) this.stance = 0 // felengedve feláll
    if (c === 'KeyC') this.stance = this.stance === 1 ? 0 : 1
    if (c === 'KeyX') this.stance = this.stance === 2 ? 0 : 2
    if (c === 'Space' && this.stance) { this.stance = this.stance === 2 ? 1 : 0 }
  }
  async grab() {
    if (this.touch) return
    try { await this.el.requestPointerLock(); this.free = false } catch { this.free = true }
  }
  release() { this.active = false; this.clear(); if (document.pointerLockElement) document.exitPointerLock() }

  cmd(): Cmd {
    const k = (...c: string[]) => c.some(q => this.keys.has(q) || this.held.has(q)), c = emptyCmd(), s = this.stick, low = this.ctrl && k('ControlLeft', 'ControlRight')
    c.mz = clamp((k('KeyW', 'ArrowUp') ? 1 : 0) - (k('KeyS', 'ArrowDown') ? 1 : 0) - s.y, -1, 1); c.mx = clamp((k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0) + s.x, -1, 1)
    c.up = (k('Space') ? 1 : 0) - (k('KeyC') || low ? 1 : 0)
    c.sprint = k('ShiftLeft', 'ShiftRight') || (s.id >= 0 && s.y < -0.92); c.jump = k('Space') && !this.stance; c.use = k('KeyE'); c.reload = k('KeyR'); c.drone = k('KeyF')
    c.fire = this.fire || k('Fire'); c.ads = this.ads || k('Ads'); c.stance = low ? 1 : this.stance; c.weapon = this.weapon; c.yaw = this.yaw; c.pitch = this.pitch
    return c
  }

  /** Érintőképernyős kezelőszervek. */
  setupTouch(root: HTMLElement) {
    this.touch = true
    const pad = root.querySelector<HTMLElement>('#stick')!, nub = pad.querySelector('b')!
    const btn = (label: string, code: string, right: number, bottom: number, big = false, toggle = false) => {
      const b = document.createElement('button'); b.textContent = label; b.style.right = right + 'px'; b.style.bottom = bottom + 'px'; if (big) b.className = 'big'
      b.addEventListener('pointerdown', e => { e.stopPropagation(); b.setPointerCapture(e.pointerId); if (toggle && this.held.has(code)) this.held.delete(code); else { this.held.add(code); this.press(code); this.onKey(code) } b.classList.toggle('on', this.held.has(code)) })
      const up = () => { if (!toggle) { this.held.delete(code); b.classList.remove('on') } }
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); root.append(b)
    }
    btn('Tűz', 'Fire', 24, 40, true); btn('Célzás / dobás', 'Ads', 122, 26); btn('Tárgy', 'Next', 170, 230); btn('Nézet', 'KeyV', 24, 322); btn('Guggol / le', 'KeyC', 122, 98); btn('Hasal', 'KeyX', 24, 136); btn('Ugrik / fel', 'Space', 96, 172)
    btn('Zászló / jármű', 'KeyE', 24, 210); btn('Drón', 'KeyF', 170, 160); btn('Tár', 'KeyR', 194, 60); btn('Térkép', 'KeyM', 96, 246); btn('Szünet', 'KeyP', 24, 284)
    root.addEventListener('pointerdown', e => {
      if (e.clientX < innerWidth * 0.42 && this.stick.id < 0) { this.stick.id = e.pointerId; move(e) } else if (this.look.id < 0) this.look = { id: e.pointerId, x: e.clientX, y: e.clientY }
      try { root.setPointerCapture(e.pointerId) } catch { /* mindegy */ }
    })
    const move = (e: PointerEvent) => {
      if (e.pointerId === this.stick.id) {
        const r = pad.getBoundingClientRect(); let x = (e.clientX - r.left - 65) / 60, y = (e.clientY - r.top - 65) / 60; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l }
        this.stick.x = x; this.stick.y = y; nub.style.transform = `translate(${x * 44}px,${y * 44}px)`
      } else if (e.pointerId === this.look.id) { this.turn(e.clientX - this.look.x, e.clientY - this.look.y, 0.0055); this.look.x = e.clientX; this.look.y = e.clientY }
    }
    root.addEventListener('pointermove', move)
    const end = (e: PointerEvent) => { if (e.pointerId === this.stick.id) { this.stick = { id: -1, x: 0, y: 0 }; nub.style.transform = '' } if (e.pointerId === this.look.id) this.look.id = -1 }
    root.addEventListener('pointerup', end); root.addEventListener('pointercancel', end)
  }
}
