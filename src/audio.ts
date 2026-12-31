import type { V3 } from './terrain.ts'
import type { Ev, Soldier, World } from './sim.ts'

/** Minden hang szintetizált; a drónzúgás és a lépés játékinformáció, ezért térben hallható. */
export class Sound {
  ctx: AudioContext | null = null
  private out!: GainNode; private noise!: AudioBuffer
  private hum: { g: GainNode; p: StereoPannerNode; o: OscillatorNode[]; f: BiquadFilterNode }[] = []
  private motor: { g: GainNode; p: StereoPannerNode; o: OscillatorNode[]; f: BiquadFilterNode }[] = []
  private steps = new Map<number, number>()
  muted = false
  private rainF!: BiquadFilterNode; private rainG!: GainNode
  start() {
    if (this.ctx) { void this.ctx.resume(); return }
    try {
      const c = this.ctx = new AudioContext()
      this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : 0.55
      const k = c.createDynamicsCompressor(); this.out.connect(k).connect(c.destination)
      this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
      const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
      for (let i = 0; i < 4; i++) {
        const g = c.createGain(), p = c.createStereoPanner(), f = c.createBiquadFilter(); g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 1800
        const o = [1, 1.013, 2.02].map(m => { const q = c.createOscillator(); q.type = 'sawtooth'; q.frequency.value = 190 * m; q.connect(f); q.start(); return q })
        f.connect(g).connect(p).connect(this.out); this.hum.push({ g, p, o, f })
      }
      for (let i = 0; i < 3; i++) { // motorkerékpárok: mély, pufogó hang
        const g = c.createGain(), p = c.createStereoPanner(), f = c.createBiquadFilter(); g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 500
        const o = (['sawtooth', 'square', 'sawtooth'] as OscillatorType[]).map((t, k) => { const q = c.createOscillator(); q.type = t; q.frequency.value = 40 * [1, 0.5, 2.01][k]; q.connect(f); q.start(); return q })
        f.connect(g).connect(p).connect(this.out); this.motor.push({ g, p, o, f })
      }
      const w = c.createBufferSource(), wf = c.createBiquadFilter(), wg = c.createGain(); w.buffer = this.noise; w.loop = true; wf.type = 'lowpass'; wf.frequency.value = 260; wg.gain.value = 0.05; w.connect(wf).connect(wg).connect(this.out); w.start()
      const q = c.createBufferSource(); this.rainF = c.createBiquadFilter(); this.rainG = c.createGain(); q.buffer = this.noise; q.loop = true; q.playbackRate.value = 0.83; this.rainF.type = 'lowpass'; this.rainF.frequency.value = 5200; this.rainG.gain.value = 0; q.connect(this.rainF).connect(this.rainG).connect(this.out); q.start()
    } catch { this.ctx = null }
  }
  mute() { this.muted = !this.muted; if (this.ctx) this.out.gain.value = this.muted ? 0 : 0.55 }
  pause(v: boolean) { if (this.ctx) void (v ? this.ctx.suspend() : this.ctx.resume()) }

  private burst(vol: number, pan: number, freq: number, len: number, type: BiquadFilterType = 'lowpass', delay = 0) {
    const c = this.ctx!; if (vol < 0.004) return
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(), t = c.currentTime + delay
    s.buffer = this.noise; f.type = type; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.25), t + len)
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len); p.pan.value = pan
    s.connect(f).connect(g).connect(p).connect(this.out); s.start(t, Math.random()); s.stop(t + len)
  }
  beep(freq: number, len = 0.09, vol = 0.12, delay = 0) {
    const c = this.ctx; if (!c) return
    const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + delay; o.type = 'triangle'; o.frequency.value = freq
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(this.out); o.start(t); o.stop(t + len)
  }
  private at(p: V3, ear: V3, yaw: number, ref: number) {
    const dx = p.x - ear.x, dz = p.z - ear.z, d = Math.hypot(dx, p.y - ear.y, dz)
    return { v: 1 / (1 + (d / ref) ** 1.6), pan: d < 0.5 ? 0 : Math.max(-0.9, Math.min(0.9, (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / d)), d }
  }
  event(e: Ev, me: Soldier | null, ear: V3, yaw: number) {
    if (!this.ctx) return
    if (e.t === 'slash') { const a = this.at(e.who.pos, ear, yaw, 5); this.burst(a.v * 0.25, a.pan, 2600, 0.14, 'bandpass'); return }
    if (e.t === 'break') {
      if (e.b.kind === 'ground') return
      const big = e.b.collapse ? 3 : e.b.kind === 'tree' ? 1.3 : e.b.n > 7 ? 1 : 0.35, a = this.at(e.b.pos, ear, yaw, 18 * big)
      if (a.v > 0.02) this.burst(Math.min(1.2, a.v * 0.6 * Math.max(0.6, big)), a.pan, e.b.kind === 'tree' || e.b.kind === 'crate' ? 700 : 420, 0.3 + big * 0.5, 'lowpass', Math.min(1, a.d / 340) + 0.05)
      return
    }
    if (e.t === 'throw') { const a = this.at(e.who.pos, ear, yaw, 7); this.burst(a.v * 0.2, a.pan, 1400, 0.18, 'bandpass'); return }
    if (e.t === 'bike') { const a = this.at(e.bike.pos, ear, yaw, 14); if (e.what === 'fall' || e.what === 'boom') { this.burst(a.v * 0.6, a.pan, 1500, 0.4); this.burst(a.v * 0.35, a.pan, 3200, 0.16, 'bandpass', 0.08) } else if (e.what === 'on') this.burst(a.v * 0.3, a.pan, 380, 0.3); return }
    if (e.t === 'tumble') { const a = this.at(e.who.pos, ear, yaw, 9); this.burst(a.v * 0.3, a.pan, 500, 0.35); return }
    if (e.t === 'bounce') { const a = this.at(e.pos, ear, yaw, 9); this.burst(a.v * 0.35, a.pan, 1900, 0.06); return }
    if (e.t === 'shot' && e.who.weapon === 2) { const a = this.at(e.from, ear, yaw, 26); this.burst(a.v * 0.42, a.pan, 4200 / (1 + a.d / 100), 0.09, 'lowpass', Math.min(0.6, a.d / 340)) }
    else if (e.t === 'shot') { const a = this.at(e.from, ear, yaw, 38); this.burst(a.v * 0.5, a.pan, 2600 / (1 + a.d / 120), 0.13 + Math.min(0.2, a.d / 900), 'lowpass', Math.min(0.6, a.d / 340)) }
    else if (e.t === 'boom') { const a = this.at(e.pos, ear, yaw, e.armed ? 70 : 12); this.burst(a.v * (e.armed ? 1.3 : 0.4), a.pan, e.armed ? 900 : 2200, e.armed ? 1.5 : 0.25, 'lowpass', Math.min(1, a.d / 340)) }
    else if (e.t === 'surge') for (const [i, f] of (me && e.team === me.team ? [392, 523, 659, 784] : [392, 370, 349, 294]).entries()) this.beep(f, 0.24, 0.15, i * 0.15)
    else if (e.t === 'land' && e.drone.owner === me) this.beep(520, 0.12)
    else if (e.t === 'hit' && e.by === me) this.beep(e.victim ? 900 : 1300, 0.05)
    else if (e.t === 'kill' && e.killer === me) { this.beep(660, 0.1); this.beep(990, 0.16, 0.14, 0.09) }
    else if (e.t === 'hurt' && e.victim === me) this.burst(0.5, 0, 500, 0.2)
    else if (e.t === 'flag') { const good = me && e.who.team === me.team; for (const [i, f] of (good ? [440, 554, 659] : [440, 349, 294]).entries()) this.beep(f, 0.3, 0.14, i * 0.13) }
  }
  update(w: World, me: Soldier | null, ear: V3, yaw: number) {
    const c = this.ctx; if (!c) return
    const t = c.currentTime, roof = me?.alive && me.mode === 'foot' && w.terrain.roofed(me.pos)
    this.rainG.gain.setTargetAtTime(w.day.rain * (roof ? 0.045 : 0.075), t, 0.4); this.rainF.frequency.setTargetAtTime(roof ? 900 : 5200, t, 0.3) // fedél alatt tompább
    // a kezelő szemüvegben, a drónja nélkül hallgatózik: repülés közben nincs motorzúgás
    const near = (me?.mode === 'drone' ? [] : w.drones.filter(d => !d.landed)).map(d => ({ d, a: this.at(d.pos, ear, yaw, 26) })).sort((a, b) => a.a.d - b.a.d)
    this.hum.forEach((h, i) => {
      const n = near[i]
      h.g.gain.setTargetAtTime(n ? n.a.v * 0.1 : 0, t, 0.06)
      if (n) { h.p.pan.setTargetAtTime(n.a.pan, t, 0.06); const sp = Math.hypot(n.d.vel.x, n.d.vel.y, n.d.vel.z), f = (105 + sp * 2.6) * (1 + (n.d.id % 5) * 0.03); h.o.forEach((o, k) => o.frequency.setTargetAtTime(f * [1, 1.013, 2.02][k], t, 0.08)); h.f.frequency.setTargetAtTime(350 + 900 * n.a.v, t, 0.1) }
    })
    const run = w.bikes.list.filter(b => b.alive && !b.down && (b.driver || Math.abs(b.speed) > 0.5)).map(b => ({ b, a: this.at(b.pos, me?.mode === 'drone' ? me.pos : ear, yaw, 24) })).sort((a, b) => a.a.d - b.a.d)
    this.motor.forEach((h, i) => {
      const n = run[i]; h.g.gain.setTargetAtTime(n ? n.a.v * (n.b === me?.bike ? 0.085 : 0.13) * (n.b.truck ? 1.35 : 1) : 0, t, 0.08); if (!n) return
      const v = Math.abs(n.b.speed), gear = v < 6 ? v / 6 : v < 13 ? 0.45 + (v - 6) / 13 : 0.55 + (v - 13) / 16, f = (32 + gear * 62 + (n.b.id % 4) * 2) * (n.b.truck ? 0.68 : 1)
      h.p.pan.setTargetAtTime(n.a.pan, t, 0.06); h.o.forEach((o, k) => o.frequency.setTargetAtTime(f * [1, 0.5, 2.01][k], t, 0.07)); h.f.frequency.setTargetAtTime(260 + gear * 650 * (0.3 + n.a.v), t, 0.1)
    })
    // lépések: drónozás közben is a kezelő füle számít
    if (me) for (const s of w.soldiers) {
      if (!s.alive || s.bike || s.speed < 0.5) continue
      const n = Math.floor(s.step / (s.stance === 2 ? 0.9 : 1.45))
      if (this.steps.get(s.id) === n) continue
      this.steps.set(s.id, n)
      const a = s === me ? { v: 0.35, pan: 0, d: 0 } : this.at(s.pos, me.pos, me.yaw, 7)
      if (a.d < 40) { const m = w.terrain.sample(w.terrain.marsh, s.pos.x, s.pos.z) > 0.4; this.burst(a.v * [0.3, 0.12, 0.07][s.stance] * (s.speed > 4.5 ? 1.6 : 1) * (s === me ? 0.6 : 1.8), a.pan, m ? 1500 : 620, m ? 0.18 : 0.09, m ? 'bandpass' : 'lowpass') }
    }
  }
}
