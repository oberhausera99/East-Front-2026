import * as THREE from 'three'
import { clamp, lerp, rng, smooth } from './terrain.ts'

/**
 * Programból készült, csempézhető anyagok: nincs letöltendő kép és nincs jogi kérdés.
 * Egy réteg = egy anyag. Szín: szorzó (0,5 = semleges); a második tömb: normál x, y, érdesség, magasság.
 */
export const K = { none: 0, plaster: 1, brick: 2, wood: 3, tile: 4, metal: 5, rust: 6, burlap: 7, cloth: 8, bark: 9, grass: 10, soil: 11, litter: 12, leaf: 13 } as const
/** Egy csempe mérete méterben, rétegenként. */
const SIZE = [1.5, 3, 2.4, 1.6, 2.2, 0.5, 2, 0.35, 0.8, 0.6, 2.6, 2.8, 2.4, 1.5]
const S = 512, N = 14
type Px = [number, number, number, number, number] // r, g, b, magasság, érdesség

function field(freq: number, oct: number, seed: number) {
  const f = new Float32Array(S * S), r = rng(seed); let sum = 0
  for (let o = 0, a = 1, n = freq; o < oct && n <= S; o++, a *= 0.5, n *= 2) {
    const g = new Float32Array(n * n).map(() => r()); sum += a
    for (let y = 0; y < S; y++) {
      const v = (y / S) * n, j = Math.floor(v), fv = v - j, sv = fv * fv * (3 - 2 * fv), j0 = j * n, j1 = ((j + 1) % n) * n
      for (let x = 0; x < S; x++) { const u = (x / S) * n, i = Math.floor(u), fu = u - i, su = fu * fu * (3 - 2 * fu), i1 = (i + 1) % n, p = g[j0 + i], q = g[j1 + i]; f[y * S + x] += a * (p + (g[j0 + i1] - p) * su + (q + (g[j1 + i1] - q) * su - p - (g[j0 + i1] - p) * su) * sv) }
    }
  }
  for (let i = 0; i < f.length; i++) f[i] /= sum
  return f
}

let made: { color: THREE.DataArrayTexture; relief: THREE.DataArrayTexture } | null = null
export function textures() {
  if (made) return made
  const A = field(4, 5, 11), B = field(16, 5, 23), G = field(128, 2, 37), W = S - 1
  const at = (f: Float32Array, x: number, y: number) => f[(Math.floor(y) & W) * S + (Math.floor(x) & W)]
  const hash = (a: number, b: number) => { const q = Math.sin(a * 127.1 + b * 311.7) * 43758.5; return q - Math.floor(q) }
  /** Falazat: r sor, c oszlop; [mélység, elem véletlene]. */
  const bricks = (x: number, y: number, r: number, c: number, gap: number) => { const v = (y / S) * r, j = Math.floor(v), u = (x / S) * c + (j & 1) * 0.5, i = Math.floor(u) % c, fu = u - Math.floor(u), fv = v - j, wob = (at(B, x, y) - 0.5) * 0.12, e = Math.min(Math.min(fu, 1 - fu) * (r / c) * 1, Math.min(fv, 1 - fv)) + wob; return [smooth(gap * 0.5, gap * 1.6, e), hash(i, j)] }
  // hulló levelek és kavicsok pontjai: legközelebbi középpont egy csempézett rácson
  const cell = (x: number, y: number, n: number, seed: number) => { const u = (x / S) * n, v = (y / S) * n; let best = 9, id = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = Math.floor(u) + i, b = Math.floor(v) + j, p = ((a % n) + n) % n, q = ((b % n) + n) % n, h = hash(p + seed, q), k = hash(q + seed, p + 7), t = h * 6.28, dx = u - a - h, dy = v - b - k, d = Math.hypot((dx * Math.cos(t) + dy * Math.sin(t)) * 0.75, (dy * Math.cos(t) - dx * Math.sin(t)) * 1.5); if (d < best) { best = d; id = hash(p * 3 + seed, q * 5) } } return [best, id] }
  const g = (v: number, h: number, r = 0.95): Px => [v, v, v, h, r]
  const fn: ((x: number, y: number) => Px)[] = [
    (x, y) => g(0.5 + (at(G, x, y) - 0.5) * 0.12, at(G, x, y) * 0.3),
    (x, y) => { // vakolat, helyenként lehullva
      const a = at(A, x, y), b = at(B, x, y), off = smooth(0.625, 0.65, at(A, x + 200, y + 90) + (b - 0.5) * 0.12), v = 0.5 + (a - 0.5) * 0.34 + (b - 0.5) * 0.16 - Math.max(0, 0.03 - Math.abs(at(A, x + 77, y + 300) - 0.5)) * 6
      const [m, id] = bricks(x, y, 24, 12, 0.13), q = 0.3 + id * 0.16 + b * 0.12
      return [lerp(v, lerp(0.42, q * 1.15, m), off), lerp(v, lerp(0.4, q * 0.72, m), off), lerp(v * 0.98, lerp(0.38, q * 0.58, m), off), lerp(0.75 + (b - 0.5) * 0.2, 0.25 + m * 0.3, off), 0.95]
    },
    (x, y) => { const b = at(B, x, y), a = at(A, x, y), [m, id] = bricks(x, y, 12, 6, 0.09), v = lerp(0.3, 0.42 + id * 0.2 + (b - 0.5) * 0.3, m), moss = smooth(0.56, 0.7, a) * 0.5; return [v * lerp(1.04, 0.78, moss), v * lerp(0.98, 0.95, moss), v * lerp(0.9, 0.55, moss), m * 0.7 + b * 0.3, 0.95] },
    (x, y) => { // deszka
      const p = 9, u = (x / S) * p, i = Math.floor(u), f = Math.min(u - i, 1 - u + i), h = hash(i, 3), gr = at(B, x * 3 + i * 60, y * 0.25 + h * 400), fine = at(G, x * 2, y * 0.12 + h * 300), m = smooth(0.015, 0.06, f), v = (0.36 + h * 0.18 + (gr - 0.5) * 0.4 + (fine - 0.5) * 0.18) * lerp(0.35, 1, m)
      return [v * 1.06, v, v * 0.92, m * 0.65 + gr * 0.3, 0.85]
    },
    (x, y) => { // hullámcserép
      const r = 12, v = 1 - (y / S), q = v * r, j = Math.floor(q), f = q - j, c = 12, u = (x / S) * c, i = Math.floor(u), h = hash(i, j), b = at(B, x, y), wave = Math.abs(Math.sin((u - i) * Math.PI)), H = f * 0.55 + wave * 0.4, sh = 0.38 + h * 0.2 + (b - 0.5) * 0.35 - smooth(0.12, 0, f) * 0.22 - smooth(0.3, 0, wave) * 0.14
      return [sh * 1.05, sh, sh * 0.96, H, 0.8]
    },
    (x, y) => { const s = at(G, x * 0.2, y * 3), a = at(A, x, y), wear = smooth(0.6, 0.72, at(B, x, y)); const v = 0.44 + (s - 0.5) * 0.12 + (a - 0.5) * 0.12 + wear * 0.13; return [v, v, v * 1.01, 0.5 + (s - 0.5) * 0.1, lerp(0.5, 0.32, wear)] },
    (x, y) => { const a = at(A, x, y), b = at(B, x, y), r = smooth(0.42, 0.6, a + (b - 0.5) * 0.5), v = 0.42 + (b - 0.5) * 0.4; return [lerp(v, v * 1.55, r), lerp(v, v * 0.95, r), lerp(v, v * 0.6, r), 0.4 + r * 0.25 + b * 0.35, lerp(0.6, 0.98, r)] },
    (x, y) => { const c = 40, u = (x / S) * c * Math.PI, v = (y / S) * c * Math.PI, w = Math.abs(Math.sin(u)) * (Math.floor((y / S) * c) & 1 ? 1 : 0.6) * 0.5 + Math.abs(Math.sin(v)) * 0.5, b = at(B, x, y), q = 0.36 + w * 0.16 + (b - 0.5) * 0.3; return g(q, w * 0.7 + b * 0.3) },
    (x, y) => { // terepmintás szövet
      const a = at(A, x, y), b = at(A, x + 170, y + 260), w = Math.sin((x / S) * 804.25) * Math.sin((y / S) * 804.25) * 0.02, d = smooth(0.52, 0.54, a), l = smooth(0.55, 0.57, b), fold = at(B, x * 0.5, y * 0.5), v = 0.5 + w + (fold - 0.5) * 0.14
      return [v * lerp(1, 0.62, d) * lerp(1, 1.3, l), v * lerp(1, 0.66, d) * lerp(1, 1.24, l), v * lerp(1, 0.6, d) * lerp(1, 1.1, l), 0.5 + w * 3 + fold * 0.4, 0.97]
    },
    (x, y) => { const r = at(B, x * 1.5, y * 0.3), f = at(G, x, y * 0.4), v = 0.2 + smooth(0.3, 0.7, r) * 0.42 + (f - 0.5) * 0.16; return g(v, r) },
    (x, y) => { // fű a talajon
      const a = at(A, x, y), b = at(B, x * 2, y * 0.8), c = at(B, x * 0.8 + 90, y * 2), f = Math.max(b, c), n = at(G, x, y), v = 0.18 + f * 0.5 + (n - 0.5) * 0.25 + (a - 0.5) * 0.2, d = smooth(0.58, 0.7, a) * 0.35
      return [v * lerp(1, 1.18, d), v, v * lerp(0.86, 0.95, d), f * 0.7 + n * 0.3, 0.97]
    },
    (x, y) => { // föld, kavicsok, repedések
      const a = at(A, x, y), b = at(B, x, y), [d, id] = cell(x, y, 24, 5), s = id > 0.8 ? smooth(0.34, 0.24, d) : 0, v = 0.34 + (a - 0.5) * 0.4 + (b - 0.5) * 0.42
      return [lerp(v * 1.06, 0.5 + id * 0.12, s * 0.8), lerp(v, 0.5 + id * 0.1, s * 0.8), lerp(v * 0.92, 0.49 + id * 0.1, s * 0.8), b * 0.6 + a * 0.3 + s * 0.14, lerp(0.95, 0.8, s)]
    },
    (x, y) => { // avar
      const [d, id] = cell(x, y, 32, 9), [e, i2] = cell(x + 11, y + 7, 25, 31), b = at(B, x, y), l1 = smooth(0.42, 0.36, d), l2 = smooth(0.44, 0.38, e), v = 0.22 + b * 0.24
      const lf = (i: number): number[] => (i < 0.35 ? [0.56, 0.41, 0.27] : i < 0.65 ? [0.64, 0.53, 0.31] : i < 0.85 ? [0.42, 0.33, 0.25] : [0.37, 0.38, 0.25]), p = lf(id), q = lf(i2), k = 0.75 + b * 0.5
      const m = [0, 1, 2].map(n => lerp(lerp(v * [1.05, 1, 0.85][n], q[n] * k, l2), p[n] * k, l1)); return [m[0], m[1], m[2], b * 0.35 + l2 * 0.25 + l1 * 0.35, 0.92]
    },
    (x, y) => { const [d, id] = cell(x, y, 26, 3), b = at(B, x, y), v = 0.3 + smooth(0.6, 0.1, d) * 0.16 + id * 0.14 + (b - 0.5) * 0.3; return g(v, smooth(0.6, 0.1, d)) },
  ]
  const power = [0.6, 1.6, 3.2, 2.2, 3, 0.7, 2, 2, 1.4, 3.5, 3, 3.2, 3, 1.6]
  const c = new Uint8Array(S * S * N * 4), r = new Uint8Array(S * S * N * 4), H = new Float32Array(S * S)
  for (let l = 0; l < N; l++) {
    const o = l * S * S * 4
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const p = fn[l](x, y), i = y * S + x, k = o + i * 4; for (let q = 0; q < 3; q++) c[k + q] = clamp(p[q], 0, 1) * 255; c[k + 3] = 255; H[i] = p[3]; r[k + 2] = clamp(p[4], 0, 1) * 255; r[k + 3] = clamp(p[3], 0, 1) * 255 }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x, k = o + i * 4; r[k] = clamp(0.5 + (H[y * S + ((x - 1) & W)] - H[y * S + ((x + 1) & W)]) * power[l], 0, 1) * 255; r[k + 1] = clamp(0.5 + (H[((y - 1) & W) * S + x] - H[((y + 1) & W) * S + x]) * power[l], 0, 1) * 255 }
  }
  const tex = (d: Uint8Array) => { const t = new THREE.DataArrayTexture(d as Uint8Array<ArrayBuffer>, S, S, N); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t }
  return (made = { color: tex(c), relief: tex(r) })
}

const HEAD = `uniform sampler2DArray tC;uniform sampler2DArray tR;uniform mat3 normalMatrix;varying vec3 vP;varying vec3 vO;`
/** Anyagminta a tárgyak saját koordinátáiban, három irányból vetítve. A csúcsok aK értéke az anyag sorszáma. */
export function detailed(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = s => {
    const t = textures(); s.uniforms.tC = { value: t.color }; s.uniforms.tR = { value: t.relief }
    s.vertexShader = 'attribute float aK;varying float vK;varying vec3 vP;varying vec3 vO;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvK=aK;vP=position;vO=normal;')
    s.fragmentShader = `varying float vK;${HEAD}const float SZ[${N}]=float[${N}](${SIZE.map(n => n.toFixed(2)).join(',')});vec3 dN;float dR;\n` + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        {int k=int(vK+.5);vec3 w=pow(abs(normalize(vO)),vec3(7.));vec3 p=vP/SZ[k];if(k==${K.tile}){w.y*=.02;p.y*=1.35;}w/=w.x+w.y+w.z;float L=float(k);
        vec3 a=vec3(p.zy,L),b=vec3(p.xz,L),c=vec3(p.xy,L);
        diffuseColor.rgb*=2.*(texture(tC,a).rgb*w.x+texture(tC,b).rgb*w.y+texture(tC,c).rgb*w.z);
        vec4 x=texture(tR,a),y=texture(tR,b),z=texture(tR,c);dR=x.b*w.x+y.b*w.y+z.b*w.z;
        vec2 e=x.rg-.5,f=y.rg-.5,g=z.rg-.5;dN=vec3(0.,e.y,e.x)*w.x+vec3(f.x,0.,f.y)*w.y+vec3(g.xy,0.)*w.z;}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=dR;')
      .replace('#include <normal_fragment_maps>', 'normal=normalize(normal+normalMatrix*dN*1.7*(gl_FrontFacing?1.:-1.));')
  }
  return m
}
/** Talaj: fű, föld és avar keverve; aW = (föld, erdő, láp). Két léptékben mintázva, hogy ne látszódjon az ismétlődés. */
export function groundMat() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })
  m.onBeforeCompile = s => {
    const t = textures(); s.uniforms.tC = { value: t.color }; s.uniforms.tR = { value: t.relief }; s.uniforms.uWet = WET
    s.vertexShader = 'attribute vec3 aW;attribute vec2 aR;varying vec3 vW;varying vec2 vR;varying vec3 vP;varying vec3 vO;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=aW;vR=aR;vP=position;vO=normal;')
    s.fragmentShader = `varying vec3 vW;varying vec2 vR;uniform float uWet;${HEAD}vec3 dN;float dR;\n` + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        {vec2 p=vP.xz;vec3 g=vec3(p/${SIZE[K.grass]},${K.grass}.),d=vec3(p/${SIZE[K.soil]},${K.soil}.),l=vec3(p/${SIZE[K.litter]},${K.litter}.);
        vec4 rg=texture(tR,g),rd=texture(tR,d),rl=texture(tR,l);
        float far=smoothstep(18.,95.,length(vViewPosition));
        float ro=abs(vR.x)+(rd.a-.5)*1.1,road=vR.y*smoothstep(3.1,2.3,ro),rut=road*smoothstep(.5,.15,abs(abs(vR.x)-.85+(rd.a-.5)*.15)),strip=road*smoothstep(.5,.2,abs(vR.x)+(rg.a-.5)*.5);
        float wd=max(smoothstep(.25,.6,vW.x+(rd.a-.5)*.5)*(1.-vR.y*smoothstep(6.,3.,abs(vR.x))),road*(1.-strip*.75)),wl=smoothstep(.3,.65,vW.y+(rl.a-.5)*.5)*(1.-wd);
        vec2 q=mat2(.8,.6,-.6,.8)*p;float mk=smoothstep(.4,.6,texture(tC,vec3(q/23.,${K.plaster}.)).g);vec3 gc=mix(texture(tC,g).rgb,texture(tC,vec3(q/4.3,${K.grass}.)).rgb,mk);
        vec3 c=mix(mix(gc,texture(tC,l).rgb,wl),texture(tC,d).rgb,wd);
        float macro=texture(tC,vec3(p/41.,${K.soil}.)).g+texture(tC,vec3(p.yx/17.3,${K.grass}.)).g;
        c=mix(c,vec3(.42),far*.75);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.33,.27,.19),road*.7*(1.-strip*.6));diffuseColor.rgb*=2.2*c*mix(.72,1.3,clamp(macro,0.,1.))*(1.-rut*.3);
        vec4 r=mix(mix(rg,rl,wl),rd,wd);vec2 e=(r.rg-.5)*(1.-far*.8);dN=vec3(e.x,0.,e.y);
        float w=uWet*mix(.55,1.,wd);diffuseColor.rgb*=1.-w*.32;dR=mix(r.b,.5-wd*.15,w*(1.-r.a*.6));}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=dR;')
      .replace('#include <normal_fragment_maps>', 'normal=normalize(normal+normalMatrix*dN*1.9);')
  }
  return m
}
/** Esőben nedvesen csillog a talaj. */
export const WET = { value: 0 }

/** Lombtextúra: balra kéreg, középen levélfürt, jobbra fenyőág. Átlátszó képpontjai is levélszínűek, hogy ne legyen világos szegély. */
let leaves: THREE.DataTexture | null = null
export function leafAtlas() {
  if (leaves) return leaves
  const c = document.createElement('canvas'), Z = 512; c.width = Z * 3; c.height = Z
  const g = c.getContext('2d', { willReadFrequently: true })!, r = rng(77)
  for (let i = 0; i < 1500; i++) { const v = 90 + r() * 120; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(r() * Z, r() * Z, 3 + r() * 9, 30 + r() * 130) }
  g.save(); g.beginPath(); g.rect(0, 0, Z, Z); g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#777'; g.fill(); g.restore()
  g.clearRect(Z, 0, Z * 2, Z)
  g.strokeStyle = '#4a4038'; for (let i = 0; i < 9; i++) { const a = r() * 6.28, q = Z * (0.25 + r() * 0.18); g.lineWidth = 3; g.beginPath(); g.moveTo(Z * 1.5, Z / 2); g.quadraticCurveTo(Z * 1.5 + Math.cos(a) * q * 0.5, Z / 2 + Math.sin(a) * q * 0.7, Z * 1.5 + Math.cos(a) * q, Z / 2 + Math.sin(a) * q); g.stroke() }
  for (let i = 0; i < 330; i++) {
    const a = r() * 6.28, q = Math.pow(r(), 0.6) * Z * 0.44, v = 110 + r() * 145, l = 13 + r() * 13; g.save(); g.translate(Z * 1.5 + Math.cos(a) * q, Z / 2 + Math.sin(a) * q); g.rotate(a + (r() - 0.5) * 2.4)
    g.fillStyle = `rgb(${v},${v * (0.93 + r() * 0.12)},${v * 0.92})`; g.beginPath(); g.moveTo(-l, 0); g.quadraticCurveTo(0, -l * 0.75, l, 0); g.quadraticCurveTo(0, l * 0.75, -l, 0); g.fill(); g.strokeStyle = 'rgba(40,30,20,.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-l, 0); g.lineTo(l, 0); g.stroke(); g.restore()
  }
  // fenyőág: a tő alul középen, a hegye fent
  const twig = (x: number, y: number, a: number, len: number, depth: number) => {
    g.strokeStyle = '#4d4034'; g.lineWidth = depth ? 3 : 6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke()
    for (let q = 0; q < len; q += 3) for (const s of [-1, 1]) { const X = x + Math.cos(a) * q, Y = y + Math.sin(a) * q, b = a + s * (0.65 + r() * 0.5), n = 15 + r() * 12, v = 95 + r() * 150; g.strokeStyle = `rgb(${v * 0.93},${v},${v * 0.9})`; g.lineWidth = 3; g.beginPath(); g.moveTo(X, Y); g.lineTo(X + Math.cos(b) * n, Y + Math.sin(b) * n); g.stroke() }
    if (!depth) for (let q = 0.1; q < 0.93; q += 0.125) for (const s of [-1, 1]) twig(x + Math.cos(a) * len * q, y + Math.sin(a) * len * q, a + s * (0.95 - q * 0.3), len * 0.44 * (1 - q * 0.75), 1)
  }
  twig(Z * 2.5, Z - 6, -Math.PI / 2, Z * 0.94, 0)
  const im = g.getImageData(0, 0, Z * 3, Z), d = new Uint8Array(im.data.buffer.slice(0)); for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) d[i] = d[i + 1] = d[i + 2] = 135
  leaves = new THREE.DataTexture(d, Z * 3, Z); leaves.flipY = true; leaves.colorSpace = THREE.NoColorSpace; leaves.minFilter = THREE.LinearMipmapLinearFilter; leaves.magFilter = THREE.LinearFilter; leaves.generateMipmaps = true; leaves.anisotropy = 4; leaves.needsUpdate = true
  return leaves
}
