import * as THREE from 'three'
import { clamp, lerp, rng, smooth, type V3 } from './terrain.ts'
import { bev, box, cyl, merge } from './models.ts'
import { K, textures } from './textures.ts'
import szin from './tex/szin.webp'
import relief from './tex/relief.webp'
import lomb from './tex/lomb.webp'
import { Post, type Quality } from './post.ts'
import type { Cmd } from './sim.ts'

/**
 * Próbajelenet az élethűbb látványhoz: nyári mező derékig érő fűvel, fasor, földút, kráterek, romos ház,
 * gyalogosként és FPV drón kameráján át. A játéktól független, a meccsekre nincs hatással.
 */
const R0 = 170, N = R0 * 4 + 1, CTRL = 1024, FAR = 1900
const SUN = new THREE.Vector3(-0.62, 0.6, -0.42).normalize()
const col = (r: number, g: number, b: number) => new THREE.Color(r, g, b)
const HAZE = col(0.62, 0.72, 0.84)

// ---- domborzat ----
const P = new Uint8Array(512); { const r = rng(4711), a = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } for (let i = 0; i < 512; i++) P[i] = a[i & 255] }
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
const grad = (h: number, x: number, y: number) => ((h & 1 ? -x : x) * (h & 4 ? 0.4 : 1) + (h & 2 ? -y : y) * (h & 4 ? 1 : 0.4))
function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, X = i & 255, Y = j & 255, a = P[X] + Y, b = P[X + 1] + Y
  return lerp(lerp(grad(P[a], u, v), grad(P[b], u - 1, v), fade(u)), lerp(grad(P[a + 1], u, v - 1), grad(P[b + 1], u - 1, v - 1), fade(u)), fade(v)) * 1.25
}
const fbm = (x: number, y: number, o = 4) => { let s = 0, a = 0.5; for (let i = 0; i < o; i++, a *= 0.5) { s += a * noise(x, y); x = x * 2.03 + 17.3; y = y * 2.03 + 9.1 } return s }
const roadX = (z: number) => 26 + 7 * Math.sin(z / 58) + 3 * Math.sin(z / 23 + 1)
const pathZ = (x: number) => 34 + 15 * Math.sin(x / 41) + 4 * Math.sin(x / 13)
const beltX = (z: number) => roadX(z) + 17
const HOUSE = { x: 6, z: -44, L: 5.6, W: 4, h: 3, rot: 0.12 }
const CRATERS = (() => { const r = rng(91), a: { x: number; z: number; r: number }[] = [{ x: -9, z: 12, r: 3.4 }, { x: 13, z: -18, r: 2.6 }, { x: -24, z: -14, r: 4.2 }, { x: roadX(-8) - 2.2, z: -8, r: 2.1 }]; while (a.length < 22) { const x = -150 + r() * 165, z = -150 + r() * 300; if (Math.hypot(x - HOUSE.x, z - HOUSE.z) > 11 && Math.hypot(x, z - 62) > 9) a.push({ x, z, r: 1.3 + r() * r() * 3.4 }) } return a })()
const broad = (x: number, z: number) => 11 * fbm(x / 210 + 3.1, z / 210 + 7.7, 3) + 1.9 * noise(x / 46, z / 46)
const bed = (x: number, z: number) => { const a = Math.cos(HOUSE.rot), b = Math.sin(HOUSE.rot), u = x - HOUSE.x, v = z - HOUSE.z; return [u * a - v * b, u * b + v * a] }
const LEVEL = broad(HOUSE.x, HOUSE.z)
/** A talaj magassága, kráterekkel és keréknyomokkal; a ház alatt elegyengetve. */
function ground(x: number, z: number) {
  const near = Math.abs(x) < R0 + 20 && Math.abs(z) < R0 + 20
  let h = broad(x, z); if (!near) return h
  if (Math.abs(x - HOUSE.x) < 24 && Math.abs(z - HOUSE.z) < 24) { const [u, v] = bed(x, z); h = lerp(LEVEL, h, smooth(3, 13, Math.hypot(Math.max(0, Math.abs(u) - HOUSE.L), Math.max(0, Math.abs(v) - HOUSE.W)))) }
  const fine = 0.2 * fbm(x / 6, z / 6, 3), dr = Math.abs(x - roadX(z)), road = smooth(4.6, 2.2, dr), rough = noise(x / 2.1, z / 2.1)
  h += fine * (1 - road) * smooth(3, 9, Math.hypot(x - HOUSE.x, z - HOUSE.z))
  h += road * (-0.2 + 0.05 * rough) + 0.2 * smooth(1.3, 0, Math.abs(dr - 4.3)) // árok és padka
  h -= 0.17 * smooth(0.5, 0.08, Math.abs(dr - 0.95 + 0.14 * noise(z / 5, 3.3))) * (0.75 + 0.5 * noise(z / 9, 1.1))
  const dp = Math.abs(z - pathZ(x)); if (x < roadX(z)) h -= 0.1 * smooth(1, 0.3, dp) * smooth(0, 5, dr)
  for (const c of CRATERS) { const d = Math.hypot(x - c.x, z - c.z) / c.r * (1 + 0.13 * noise(x * 0.9, z * 0.9)); if (d < 1.9) h += c.r * (-0.36 * smooth(1, 0.12, d) + 0.11 * smooth(1.9, 1.1, d) * smooth(0.75, 1.1, d)) }
  return h
}

type Field = { h: Float32Array; tint: THREE.DataTexture; mask: THREE.DataTexture; height: THREE.DataTexture }
function field(): Field {
  const h = new Float32Array(N * N), half = new Uint16Array(N * N)
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i; h[k] = ground(i / 2 - R0, j / 2 - R0); half[k] = THREE.DataUtils.toHalfFloat(h[k]) }
  const A = new Uint8Array(CTRL * CTRL * 4), B = new Uint8Array(CTRL * CTRL * 4)
  const dry = col(0.47, 0.35, 0.15), straw = col(0.58, 0.47, 0.235), red = col(0.37, 0.235, 0.125), green = col(0.155, 0.19, 0.062), lush = col(0.21, 0.245, 0.08), c = new THREE.Color()
  for (let j = 0; j < CTRL; j++) for (let i = 0; i < CTRL; i++) {
    const x = ((i + 0.5) / CTRL * 2 - 1) * R0, z = ((j + 0.5) / CTRL * 2 - 1) * R0, k = (j * CTRL + i) * 4
    const wx = x + 9 * noise(x / 17, z / 17), wz = z + 9 * noise(x / 17 + 50, z / 17), big = fbm(wx / 62, wz / 62, 4), m = fbm(wx / 15 + 31, wz / 15, 4), s = fbm(x / 4.2 + 7, z / 4.2, 3), lie = smooth(0.1, 0.26, fbm(wx / 11 + 90, wz / 26, 3))
    const dr = Math.abs(x - roadX(z)), dp = x < roadX(z) ? Math.abs(z - pathZ(x)) : 99, belt = smooth(11, 5.5, Math.abs(x - beltX(z)) + 2.5 * m), crop = smooth(0, 3, x - beltX(z) - 11)
    c.copy(dry).lerp(straw, smooth(-0.1, 0.25, m)).lerp(red, smooth(0.02, 0.24, fbm(wx / 21 + 70, wz / 21, 3)) * 0.6).lerp(green, smooth(0.0, 0.3, big + s * 0.35) * 0.85).lerp(lush, smooth(0.1, 0.34, -m + s * 0.4) * 0.5)
    const verge = smooth(9, 4, dr) * smooth(2.2, 4, dr); c.lerp(lush, verge * 0.65); c.lerp(green, belt * 0.85)
    let gh = 0.66 + 0.55 * big + 0.35 * m; gh *= 1 - 0.5 * lie; gh = lerp(gh, 0.34 + s * 0.3, verge * 0.75); gh = lerp(gh, 0.42, belt); gh = lerp(gh, 0.55, crop)
    let dirt = smooth(3.5, 2.5, dr + s * 2.2), lane = Math.abs(dr - 0.95), strip = smooth(0.62, 0.2, dr + s) * 0.55
    dirt = Math.max(dirt * (1 - strip), smooth(0.85, 0.3, dp + s * 0.7) * smooth(0, 4, dr)); let burn = 0
    for (const q of CRATERS) { const d = Math.hypot(x - q.x, z - q.z) / q.r + s * 0.35 + m * 0.3; if (d < 2.6) { dirt = Math.max(dirt, smooth(1.75, 1.15, d)); burn = Math.max(burn, smooth(1.9, 0.5, d) * 0.8); gh *= smooth(0.9, 2.4, d) } }
    const [u, v] = bed(x, z), hd = Math.max(Math.abs(u) - HOUSE.L, Math.abs(v) - HOUSE.W); if (hd < 5) { const e = smooth(1.9, 0.2, hd + s * 1.6); dirt = Math.max(dirt, e); gh *= smooth(0.1, 4, hd + s) }
    gh *= 1 - smooth(0.25, 0.75, dirt); const shade = 1 + s * 0.3
    A[k] = clamp(Math.sqrt(c.r * shade), 0, 1) * 255; A[k + 1] = clamp(Math.sqrt(c.g * shade), 0, 1) * 255; A[k + 2] = clamp(Math.sqrt(c.b * shade), 0, 1) * 255; A[k + 3] = clamp(gh / 1.3, 0, 1) * 255
    B[k] = clamp(dirt, 0, 1) * 255; B[k + 1] = belt * 255; B[k + 2] = Math.max(burn, smooth(0.45, 0.1, lane) * smooth(4, 3, dr) * 0.42) * 255; B[k + 3] = lie * 255
  }
  const tex = (d: Uint8Array | Uint16Array, n: number, f: THREE.PixelFormat, t: THREE.TextureDataType, mip: boolean) => { const q = new THREE.DataTexture(d as Uint8Array<ArrayBuffer>, n, n, f, t); q.magFilter = THREE.LinearFilter; q.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; q.generateMipmaps = mip; if (mip) q.anisotropy = 8; q.needsUpdate = true; return q }
  return { h, tint: tex(A, CTRL, THREE.RGBAFormat, THREE.UnsignedByteType, true), mask: tex(B, CTRL, THREE.RGBAFormat, THREE.UnsignedByteType, true), height: tex(half, N, THREE.RedFormat, THREE.HalfFloatType, false) }
}

// ---- ég: térfogati gomolyfelhők, egyszer kiszámolva egy félgömb-képbe ----
function cloudNoise() {
  const S = 64, d = new Uint8Array(S * S * S * 2), r = rng(8), pts = [4, 8, 16].map(n => Float32Array.from({ length: n * n * n * 3 }, () => r()))
  const worley = (x: number, y: number, z: number, o: number) => { const n = 4 << o, p = pts[o], u = x * n, v = y * n, w = z * n, i = Math.floor(u), j = Math.floor(v), k = Math.floor(w); let b = 9; for (let c = -1; c < 2; c++) for (let q = -1; q < 2; q++) for (let a = -1; a < 2; a++) { const e = ((((k + c + n) % n) * n + ((j + q + n) % n)) * n + ((i + a + n) % n)) * 3, X = i + a + p[e] - u, Y = j + q + p[e + 1] - v, Z = k + c + p[e + 2] - w, t = X * X + Y * Y + Z * Z; if (t < b) b = t } return 1 - Math.min(1, Math.sqrt(b)) }
  for (let z = 0, i = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++, i += 2) { const a = worley(x / S, y / S, z / S, 0), b = worley(x / S, y / S, z / S, 1), c = worley(x / S, y / S, z / S, 2); d[i] = (a * 0.6 + b * 0.27 + c * 0.13) * 255; d[i + 1] = (b * 0.55 + c * 0.45) * 255 }
  const t = new THREE.Data3DTexture(d, S, S, S); t.format = THREE.RGFormat; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true
  return t
}
function bakeSky(r: THREE.WebGLRenderer, q: Quality) {
  const W = [1024, 2048, 4096][q], H = W / 4, n = cloudNoise(), rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping })
  const m = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, uniforms: { n: { value: n }, sun: { value: SUN }, haze: { value: HAZE } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `precision highp sampler3D;varying vec2 u;uniform sampler3D n;uniform vec3 sun;uniform vec3 haze;
      const float LO=1000.,HI=2350.;
      float den(vec3 p,bool fine){float h=(p.y-LO)/(HI-LO);if(h<0.||h>1.)return 0.;vec3 q=p/9800.;float cov=texture(n,vec3(q.x*.42+.13,.37,q.z*.42+.71)).r*.62+texture(n,vec3(q.x*1.3,.81,q.z*1.3)).r*.38;
        float top=clamp((cov-.47)*5.2,0.,1.);float prof=smoothstep(0.,.07,h)*smoothstep(top,top*.55,h);float b=texture(n,p/3100.).r;float d=(cov-.5)*2.6+b*.9-.52;d*=prof;if(fine)d-=texture(n,p/720.).g*.3*(1.-d)*mix(1.,.6,h);return clamp(d*1.7,0.,1.);}
      void main(){float az=u.x*6.2831853,el=u.y*u.y*1.5707963;vec3 v=vec3(cos(az)*cos(el),sin(el),sin(az)*cos(el));float mu=dot(v,sun);
        vec3 c=mix(haze*.98,vec3(.085,.215,.56),pow(smoothstep(-.02,.95,v.y),.5));c+=vec3(1.,.86,.62)*(pow(max(mu,0.),8.)*.16+pow(max(mu,0.),900.)*9.+pow(max(mu,0.),60.)*.25);
        float y=max(v.y,.012),a=LO/y,b=min(HI/y,a+9000.),T=1.,st=(b-a)/56.,t=a+st*fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5)*.6;vec3 L=vec3(0.);float ph=mix(.75,1.9,pow(max(mu,0.),5.)),D=0.;
        for(int i=0;i<56;i++){vec3 p=v*t;p.y=v.y<.012?LO+(HI-LO)*float(i)/56.:p.y;float d=den(p,true);if(d>.004){float s=0.;for(int j=1;j<5;j++)s+=den(p+sun*float(j*j)*55.,j<3)*float(j)*75.;float e=exp(-s*.016),pw=1.-exp(-d*9.);float h=(p.y-LO)/(HI-LO);
          vec3 li=vec3(1.,.95,.87)*2.5*(e*.82+exp(-s*.0035)*.2)*mix(.55,1.,pw)*ph+mix(vec3(.3,.34,.42),vec3(.5,.6,.78),h)*.75;float k=1.-exp(-d*st*.012);L+=T*k*li;D+=T*k*t;T*=1.-k;if(T<.015)break;}t+=st;}
        float al=1.-T;if(al>.001){D/=al;vec3 cl=L/al;cl=mix(cl,haze*1.02,1.-exp(-D*.000062));c=mix(c,cl,al*smoothstep(.0,.05,v.y));}
        float w=texture(n,vec3(v.xz/(v.y+.25)*.31,.2)).r*.6+texture(n,vec3(v.xz/(v.y+.25)*vec2(.9,.35),.7)).r*.4;c=mix(c,vec3(.95,.97,1.),smoothstep(.55,.85,w)*.22*T*smoothstep(.1,.4,v.y));gl_FragColor=vec4(c,1.);}`,
  })
  const s = new THREE.Scene(), c = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), tri = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); tri.frustumCulled = false; s.add(tri)
  // szeletekben, hogy gyenge videokártyán se legyen túl hosszú egyetlen rajzolás
  rt.scissorTest = true; for (let i = 0; i < 8; i++) { rt.scissor.set((W / 8) * i, 0, W / 8, H); r.setRenderTarget(rt); r.render(s, c) } r.setRenderTarget(null)
  n.dispose(); m.dispose(); tri.geometry.dispose(); return rt
}

// ---- fotózott anyagok (Poly Haven, CC0; összeállítás: tex/pack.py) ----
const F0 = { dry: 0, mud: 1, straw: 2, litter: 3, plaster: 4, brick: 5, bark: 6, tile: 7, wood: 8 } as const
type Photos = { color: THREE.DataArrayTexture; relief: THREE.DataArrayTexture; leaf: THREE.DataTexture }
async function pixels(url: string) { const i = new Image(); i.src = url; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(i, 0, 0); return g }
let photos: Promise<Photos> | null = null
function loadPhotos() {
  return (photos ??= (async () => {
    const stack = async (url: string, srgb: boolean) => {
      const g = await pixels(url), Z = g.canvas.width / 3, d = new Uint8Array(Z * Z * 4 * 9); for (let i = 0; i < 9; i++) d.set(g.getImageData((i % 3) * Z, Math.floor(i / 3) * Z, Z, Z).data, i * Z * Z * 4)
      const t = new THREE.DataArrayTexture(d, Z, Z, 9); t.format = THREE.RGBAFormat; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t
    }
    const g = await pixels(lomb), W = g.canvas.width, leaf = new THREE.DataTexture(new Uint8Array(g.getImageData(0, 0, W, W).data.buffer), W, W); leaf.minFilter = THREE.LinearMipmapLinearFilter; leaf.magFilter = THREE.LinearFilter; leaf.generateMipmaps = true; leaf.anisotropy = 8; leaf.needsUpdate = true
    return { color: await stack(szin, true), relief: await stack(relief, false), leaf }
  })())
}
/** Épületek anyaga: fotózott minta három irányból vetítve; aK a réteg sorszáma (F0), 9 felett sima szín. */
function photoMaterial(T: Photos) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 })
  m.onBeforeCompile = s => {
    s.uniforms.tP = { value: T.color }; s.uniforms.tN = { value: T.relief }
    s.vertexShader = 'attribute float aK;varying float vK;varying vec3 vP;varying vec3 vO;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvK=aK;vP=position;vO=normal;')
    s.fragmentShader = `uniform sampler2DArray tP;uniform sampler2DArray tN;uniform mat3 normalMatrix;varying float vK;varying vec3 vP;varying vec3 vO;vec3 dN=vec3(0.);\n` + s.fragmentShader
      .replace('#include <color_fragment>', `float L=floor(vK+.5);if(L<8.5){vec3 w=pow(abs(normalize(vO)),vec3(7.));w/=w.x+w.y+w.z;float z=L>7.5?.9:L>6.5?.42:L>4.5?.5:.36;vec3 p=vP*z;vec3 a=vec3(p.zy,L),b=vec3(p.xz,L),c=vec3(p.xy,L);
        diffuseColor.rgb=(texture(tP,a).rgb*w.x+texture(tP,b).rgb*w.y+texture(tP,c).rgb*w.z)*(.72+.6*vColor.g);if(L>7.5)diffuseColor.rgb*=vec3(3.4,3.1,2.7);else if(L>6.5)diffuseColor.rgb=mix(vec3(dot(diffuseColor.rgb,vec3(.4,.5,.1))),diffuseColor.rgb,.62)*.9;else if(L<4.5)diffuseColor.rgb*=1.3;vec2 e=texture(tN,a).rg-.5,f=texture(tN,b).rg-.5,g=texture(tN,c).rg-.5;dN=vec3(0.,e.y,e.x)*w.x+vec3(f.x,0.,f.y)*w.y+vec3(g.xy,0.)*w.z;}else diffuseColor.rgb*=vColor.rgb;`)
      .replace('#include <normal_fragment_maps>', 'normal=normalize(normal+normalMatrix*dN*2.);')
  }
  return m
}

// ---- növények ----
type Kind = { h: number; spread: number; base: number; lvl: number; leaf: number; size: number; tone: [number, number, number]; slim?: boolean; stems?: number }
const KINDS: Kind[] = [
  { h: 9.5, spread: 0.36, base: 0.24, lvl: 15, leaf: 7, size: 0.5, tone: [0.105, 0.135, 0.042] },
  { h: 8, spread: 0.42, base: 0.18, lvl: 13, leaf: 7, size: 0.48, tone: [0.13, 0.15, 0.048] },
  { h: 11, spread: 0.24, base: 0.16, lvl: 18, leaf: 7, size: 0.48, tone: [0.118, 0.142, 0.058], slim: true },
  { h: 2.6, spread: 0.55, base: 0.02, lvl: 5, leaf: 8, size: 0.34, tone: [0.145, 0.175, 0.045], stems: 5 },
  { h: 3.6, spread: 0.5, base: 0.03, lvl: 6, leaf: 8, size: 0.36, tone: [0.165, 0.18, 0.066], stems: 4, slim: true },
  { h: 7, spread: 0.34, base: 0.3, lvl: 10, leaf: 0, size: 0, tone: [0, 0, 0] },
]
/** Egy növény: elágazó törzs és a hajtásvégeken lombfürtök. lod = 1, 2: távoli, egyre kevesebb és nagyobb fürt. */
function plantGeo(K0: Kind, seed: number, lod: number) {
  if (lod === 2) K0 = { ...K0, lvl: Math.ceil(K0.lvl * 0.5), size: K0.size * 1.35 }
  const r = rng(seed), V = THREE.Vector3, wood: number[] = [], wn: number[] = [], wi: number[] = [], wu: number[] = [], tips: { p: THREE.Vector3; d: THREE.Vector3 }[] = [], UP = new V(0, 1, 0)
  const tube = (pts: THREE.Vector3[], r0: number, r1: number, n: number) => {
    const at = wood.length / 3, t = new V(), a = new V(), b = new V()
    pts.forEach((p, i) => { t.subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(0, i - 1)]).normalize(); a.set(t.y, -t.x, 0.13).cross(t).normalize(); b.crossVectors(t, a); const q = lerp(r0, r1, i / (pts.length - 1)); for (let k = 0; k < n; k++) { const f = (k / n) * 6.283, x = Math.cos(f), y = Math.sin(f); wood.push(p.x + (a.x * x + b.x * y) * q, p.y + (a.y * x + b.y * y) * q, p.z + (a.z * x + b.z * y) * q); wn.push(a.x * x + b.x * y, a.y * x + b.y * y, a.z * x + b.z * y); wu.push(-1 - k / n) } })
    for (let i = 0; i + 1 < pts.length; i++) for (let k = 0; k < n; k++) { const q = at + i * n, e = (k + 1) % n; wi.push(q + k, q + n + k, q + e, q + e, q + n + k, q + n + e) }
  }
  const grow = (p: THREE.Vector3, d: THREE.Vector3, len: number, steps: number, bend: number, lift: number) => { const a = [p.clone()], q = d.clone().normalize(); for (let i = 0; i < steps; i++) { q.add(new V(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(bend)); q.y += lift; q.normalize(); a.push(a[i].clone().addScaledVector(q, len / steps)) } return a }
  const H = K0.h, stems = K0.stems ?? 1
  for (let s = 0; s < stems; s++) {
    const a0 = (s / stems) * 6.28 + r(), trunk = grow(new V(stems > 1 ? Math.cos(a0) * 0.2 : 0, -0.3, stems > 1 ? Math.sin(a0) * 0.2 : 0), stems > 1 ? new V(Math.cos(a0) * 0.75, 1, Math.sin(a0) * 0.75) : new V((r() - 0.5) * 0.15, 1, (r() - 0.5) * 0.15), H * (stems > 1 ? 0.85 : 0.97), lod ? 4 : 9, 0.17, 0.03), R = H * (stems > 1 ? 0.011 : 0.017)
    tube(trunk, R, R * 0.14, lod ? 4 : 8)
    const on = (t: number) => { const q = t * (trunk.length - 1), i = Math.min(Math.floor(q), trunk.length - 2); return trunk[i].clone().lerp(trunk[i + 1], q - i) }
    for (let i = 0; i < K0.lvl; i++) {
      const t = lerp(K0.base, 0.96, (i + r() * 0.7) / K0.lvl), a = i * 2.4 + r() * 0.8, y = (t - K0.base) / (1 - K0.base), env = Math.pow(Math.sin(Math.PI * clamp(0.2 + y * 0.74, 0, 1)), 0.7), l = H * K0.spread * env * (0.75 + r() * 0.5), d = new V(Math.cos(a), 0.35 + y * 0.9, Math.sin(a)), b = grow(on(t), d, l, lod ? 2 : 5, 0.35, 0.05)
      if (!lod || i % 3 === 0) tube(b, R * lerp(0.42, 0.16, y), R * 0.05, lod || stems > 1 ? 3 : 5)
      const sub = lod ? 2 : stems > 1 ? 4 : 5
      for (let k = 0; k < sub; k++) { const q = b[Math.min(b.length - 1, 1 + Math.floor(((k + 0.5) / sub) * (b.length - 1)))], e = grow(q, new V(r() - 0.5, r() * 0.7 - 0.05, r() - 0.5).addScaledVector(d, 0.45), l * 0.42, lod ? 1 : 3, 0.5, 0.02); if (!lod && stems === 1) tube(e, R * 0.1, R * 0.03, 3); for (let w = 1; w < e.length; w++) tips.push({ p: e[w], d: e[w].clone().sub(e[w - 1]).normalize() }) }
      tips.push({ p: b[b.length - 1], d: d.normalize() })
    }
  }
  const pos = [...wood], nor = [...wn], uv: number[] = [], co: number[] = [], idx = [...wi]
  for (let i = 0; i < wood.length / 3; i++) { uv.push(wu[i], wood[i * 3 + 1]); const v = 0.13 + r() * 0.03; co.push(v, v * 0.86, v * 0.7) }
  const mid = new V(0, H * lerp(K0.base, 1, 0.45), 0), rad = H * K0.spread, n = new V(), u = new V(), v = new V(), t = new V()
  const leaves = K0.leaf ? (lod ? 2 : Math.max(1, Math.round(K0.leaf / 2.5))) : 0
  for (const q of tips) for (let k = 0; k < leaves; k++) {
    const S = K0.size * (lod ? 2.3 : 1) * (0.7 + r() * 0.6), c = q.p.clone().add(t.set(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(S * 0.9)); if (c.y < 0.15) c.y = 0.15 + r() * 0.3
    v.copy(q.d).add(t.set(r() - 0.5, r() * 0.9, r() - 0.5)).normalize(); u.set(r() - 0.5, (r() - 0.5) * 0.7, r() - 0.5).cross(v).normalize()
    n.copy(c).sub(mid); n.y *= 1.1; const out = clamp(n.length() / (rad * 1.25), 0, 1); n.normalize().multiplyScalar(0.85).addScaledVector(UP, 0.35).add(t.set(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(0.75)).normalize()
    const cell = (K0.slim ? 2 : 0) + (r() < 0.5 ? 1 : 0), cu = (cell & 1) * 0.5, cv = (cell >> 1) * 0.5, at = pos.length / 3, ao = lerp(0.34, 1.12, out * out) * lerp(0.72, 1.08, clamp(c.y / H, 0, 1)) * (0.82 + r() * 0.36), warm = (r() - 0.35) * 0.25
    for (const [x, y] of [[-1, 0], [1, 0], [1, 2], [-1, 2]]) { pos.push(c.x + (u.x * x + v.x * (y - 0.85)) * S, c.y + (u.y * x + v.y * (y - 0.85)) * S, c.z + (u.z * x + v.z * (y - 0.85)) * S); nor.push(n.x, n.y, n.z); uv.push(cu + 0.004 + (x + 1) * 0.248, cv + 0.496 - y * 0.246); co.push(K0.tone[0] * ao * (1 + warm), K0.tone[1] * ao, K0.tone[2] * ao) }
    idx.push(at, at + 1, at + 2, at, at + 2, at + 3)
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(co, 3)); g.setIndex(idx); return g
}
const time = { value: 0 }, eye = { value: new THREE.Vector3() }
const WIND = 'float gustAt(vec2 p){return .5+.5*sin(p.x*.071+p.y*.043-uT*1.25+1.7*sin(p.y*.029+uT*.21)+.8*sin(p.x*.19-uT*.8));}\n'
/** Átsütő nap: a fény felé nézve világosabb a fű és a lomb, árnyékban nem. */
const BACK = (k: string) => `#include <lights_fragment_end>\nreflectedLight.directDiffuse*=1.+${k}*pow(max(dot(-normalize(vViewPosition),normalize(mat3(viewMatrix)*vec3(${SUN.toArray().map(n => n.toFixed(4)).join(',')}))),0.),3.);`
function leafMaterial(T: Photos) {
  const map = T.leaf
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, map, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.72 })
  m.onBeforeCompile = s => {
    s.uniforms.uT = time; s.uniforms.tP = { value: T.color }
    s.vertexShader = 'uniform float uT;varying float vLf;\n' + WIND + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvLf=step(0.,uv.x);
      #ifdef USE_INSTANCING
      {vec2 q=instanceMatrix[3].xz;float g=gustAt(q),b=position.y*position.y*.0011;transformed.x+=(sin(uT*1.2+q.x)*.6+g)*b;transformed.z+=cos(uT*1.05+q.y)*b*.6;transformed+=vLf*vec3(sin(uT*4.1+position.z*9.+q.x),sin(uT*5.3+position.x*11.),cos(uT*4.6+position.y*8.))*.018*(.35+g);}
      #endif`)
    s.fragmentShader = 'varying float vLf;uniform sampler2DArray tP;\n' + s.fragmentShader
      .replace('#include <map_fragment>', `if(vLf>.5){vec4 q=texture2D(map,vMapUv);vec2 dx=dFdx(vMapUv)*1024.,dy=dFdy(vMapUv)*1024.;float lod=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy))));q.a*=1.+lod*.1;diffuseColor*=q;diffuseColor.rgb*=vec3(2.3,2.15,1.8);}else{diffuseColor.rgb*=7.*texture(tP,vec3(vMapUv.x,vMapUv.y*.45,${F0.bark}.)).rgb;}`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif(vLf>.5)normal=normalize(vNormal);').replace('#include <lights_fragment_end>', BACK('2.1*vLf'))
  }
  return m
}
const SAMPLE = `uniform sampler2D tH;uniform sampler2D tA;uniform sampler2D tB;const float RR=${R0}.;vec2 uvA(vec2 p){return p/(2.*RR)+.5;}float hAt(vec2 p){return texture2D(tH,(p+RR)*2./${N}.+${(0.5 / N).toFixed(7)}).r;}`
/** Fű: a szálak helye a világhoz kötött, a kamera körüli ablakon belül a videokártya számolja, így nincs újraültetés. */
function grassRing(F: Field, count: number, size: number, blades: number, seg: number, wide: number, from: number) {
  const r = rng(blades * 7 + seg), a: number[] = [], b: number[] = [], idx: number[] = []
  for (let i = 0; i < blades; i++) {
    const q = Math.sqrt((i + 0.5) / blades) * (0.13 + 0.1 * wide), f = i * 2.4, d = [Math.cos(f) * q, Math.sin(f) * q, r() * 6.283, 0.12 + r() * 0.55], hf = 0.55 + r() * 0.55, kind = r(), at = a.length / 4
    for (let s = 0; s <= seg; s++) for (const e of s === seg ? [0] : [-1, 1]) { a.push(...d); b.push(s / seg, e, hf, kind) }
    for (let s = 0; s < seg; s++) { const k = at + s * 2; if (s === seg - 1) idx.push(k, k + 1, k + 2); else idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3) }
  }
  const g = new THREE.InstancedBufferGeometry(), o = new Float32Array(count * 4); for (let i = 0; i < count * 4; i++) o[i] = r()
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((a.length / 4) * 3), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array((a.length / 4) * 3).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
  g.setAttribute('a', new THREE.Float32BufferAttribute(a, 4)); g.setAttribute('b', new THREE.Float32BufferAttribute(b, 4)); g.setAttribute('o', new THREE.InstancedBufferAttribute(o, 4)); g.setIndex(idx); g.instanceCount = count
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.85 })
  const win = { value: new THREE.Vector2() }
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uT: time, uE: eye, uW: win, tH: { value: F.height }, tA: { value: F.tint }, tB: { value: F.mask } })
    s.vertexShader = `attribute vec4 a;attribute vec4 b;attribute vec4 o;uniform float uT;uniform vec3 uE;uniform vec2 uW;varying vec3 vG;varying float vT;${SAMPLE}${WIND}\n` + s.vertexShader
      .replace('#include <beginnormal_vertex>', `const float S=${size.toFixed(1)};vec2 w0=o.xy*S;vec2 wp=uW+mod(w0-uW,S)-S*.5;vec2 cell=floor((wp-w0)/S+.5);float rn=fract(o.z+dot(cell,vec2(.37,.71))),rm=fract(o.w+dot(cell,vec2(.53,.19)));
        vec2 rt=wp+mat2(cos(rn*6.28),sin(rn*6.28),-sin(rn*6.28),cos(rn*6.28))*a.xy;vec4 A=texture2D(tA,uvA(rt)),B=texture2D(tB,uvA(rt));vec3 tint=A.rgb*A.rgb;
        vec2 ed=abs(wp-uW)/(S*.5);float dist=length(vec3(rt.x,hAt(rt),rt.y)-uE);float keep=smoothstep(1.,.45,max(ed.x,ed.y))*${from > 0 ? `smoothstep(${(from * 0.55).toFixed(1)},${from.toFixed(1)},dist)` : '1.'}*step(max(abs(rt.x),abs(rt.y)),RR-1.);
        float H=A.a*1.3*b.z*(.72+.5*rm)*step(fract(rm*7.3+.01),keep*1.02-.01);if(H<.09)H=0.;float ang=a.z+rn*6.28,lean=a.w*(.7+B.a*1.5)+.12;vec2 dir=vec2(cos(ang),sin(ang));dir=normalize(dir+vec2(1.3,.55)*B.a*1.6);
        float gust=gustAt(rt),t=b.x;vec2 bend=dir*lean*t*t+vec2(.85,.4)*(.1+.33*gust+.07*sin(uT*3.1+rt.x*1.7+rn*9.))*t*t;
        vec3 ctr=vec3(rt.x,hAt(rt)-.03,rt.y)+vec3(bend.x,t*(1.-.38*dot(bend,bend)),bend.y)*H;vec2 sd=vec2(-dir.y,dir.x);bool ear=b.w>.62;
        float wd=ear?(t>.99?.0:mix(.0035,.0075,smoothstep(.55,.8,t))):.0062*(1.-t*t*.9);wd=max(wd*${wide.toFixed(2)},dist*${(0.00045 * Math.sqrt(wide)).toFixed(6)})*(t>.99&&!ear?.1:1.);ctr.xz+=sd*b.y*wd*step(.01,H);
        vec3 fn=normalize(vec3(dir.x*-(1.-lean*.5),.9,dir.y*-(1.-lean*.5)));vec3 objectNormal=normalize(mix(vec3(0.,1.,0.),fn,.55));
        vT=t;float tone=.78+.44*rm;vec3 gc=tint*tone;gc=mix(gc,gc*vec3(.62,.86,.55),step(b.w,.3)*.7);if(ear)gc=mix(gc,tint*vec3(1.28,1.2,1.12)*tone,smoothstep(.5,.8,t));
        float fl=fract(b.w*57.+rn*13.);float patchy=smoothstep(.45,.8,sin(rt.x*.11+1.)*sin(rt.y*.09+.4)+.35*sin(rt.x*.31+rt.y*.27));if(fl>.9&&patchy*t>.25&&b.w<.62)gc=mix(gc,fl>.965?vec3(.17,.13,.42):vec3(.78,.56,.03),smoothstep(.74,.86,t));
        float soft=smoothstep(10.,45.,dist);vG=gc*mix(mix(.2,.62,soft),mix(1.16,.92,soft),pow(t,.8))*(1.+.2*(gust-.5)*t);
        #ifdef USE_TANGENT
        vec3 objectTangent=vec3(0.);
        #endif`)
      .replace('#include <begin_vertex>', 'vec3 transformed=ctr;')
    s.fragmentShader = 'varying vec3 vG;varying float vT;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb=vG*1.28;').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);').replace('#include <lights_fragment_end>', BACK('2.4*vT'))
  }
  const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.receiveShadow = true; return { mesh: q, win, size }
}
function groundMaterial(F: Field, T: Photos) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.96 })
  m.onBeforeCompile = s => {
    const t = textures(); Object.assign(s.uniforms, { tC: { value: t.color }, tP: { value: T.color }, tN: { value: T.relief }, tA: { value: F.tint }, tB: { value: F.mask }, uT: time })
    s.vertexShader = 'varying vec3 vP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position;')
    s.fragmentShader = `uniform sampler2DArray tC;uniform sampler2DArray tP;uniform sampler2DArray tN;uniform sampler2D tA;uniform sampler2D tB;uniform float uT;uniform mat3 normalMatrix;varying vec3 vP;vec3 dN;\n${WIND}` + s.fragmentShader
      .replace('#include <color_fragment>', `{vec2 p=vP.xz,uvw=p/${2 * R0}.+.5;float d=length(vViewPosition),inside=smoothstep(${R0}.,${R0 - 14}.,max(abs(p.x),abs(p.y)));vec4 A=texture2D(tA,uvw),B=texture2D(tB,uvw)*inside;
        vec2 q=mat2(.8,.6,-.6,.8)*p;float n1=texture(tC,vec3(q/97.,${K.soil}.)).g,n2=texture(tC,vec3(p.yx/231.,${K.plaster}.)).g;
        vec3 outer=mix(vec3(.33,.265,.12),vec3(.17,.2,.06),smoothstep(.35,.62,n2+n1*.3));outer=mix(outer,vec3(.235,.19,.125),smoothstep(.52,.6,texture(tC,vec3(q/610.,${K.soil}.)).g+n1*.25));
        vec3 g=mix(outer,A.rgb*A.rgb,inside);float gh=A.a*1.3*inside;
        float st=texture(tC,vec3(p.x/5.3,p.y/2.1,${K.grass}.)).g*.5+texture(tC,vec3(q/13.,${K.grass}.)).g*.5,fi=texture(tC,vec3(q.x/1.9,q.y/3.1,${K.grass}.)).g;
        float far=smoothstep(7.,48.,d);g*=mix(mix(.5,.3,smoothstep(.1,.5,gh))*(.5+fi*1.6),.42+st*1.7+(fi-.4)*.6+(texture(tC,vec3(q/2.3,${K.soil}.)).g-.38)*.9*smoothstep(.05,.3,gh+.3*(1.-inside)),far)*(1.+.14*(gustAt(p)-.5)*far);
        vec3 rs=texture(tN,vec3(p/2.3,${F0.dry}.)).rgb,rm=texture(tN,vec3(q/2.9,${F0.mud}.)).rgb,rw=texture(tN,vec3(q/1.7,${F0.straw}.)).rgb;float di=smoothstep(.3,.58,B.r+(rs.b-.5)*.34),mu=smoothstep(.3,.62,B.b+(rm.b-.5)*.3);
        vec3 c0=mix(texture(tP,vec3(p/2.3,${F0.dry}.)).rgb,texture(tP,vec3(q/6.1,${F0.dry}.)).rgb,.35)*vec3(1.5,1.68,2.05),c1=mix(texture(tP,vec3(q/2.9,${F0.mud}.)).rgb,texture(tP,vec3(p/7.3,${F0.mud}.)).rgb,.35)*vec3(1.62,1.6,1.5);vec3 so=mix(c0,c1,mu)*(.8+.4*texture(tC,vec3(q/19.,${K.plaster}.)).g);
        vec3 ph=texture(tP,vec3(q/1.7,${F0.straw}.)).rgb;g*=mix(mix(vec3(1.),vec3(ph.g/.34),.8),vec3(1.),far);
        vec3 li=texture(tP,vec3(p/1.9,${F0.litter}.)).rgb*1.3;g=mix(g,li,B.g*.8*(1.-far*.7));diffuseColor.rgb=mix(g,so,di);
        vec2 e=mix(rw.rg-.5,mix(rs.rg,rm.rg,mu)-.5,di)*2.;dN=vec3(e.x,0.,e.y)*(1.-far*.7);}`)
      .replace('#include <normal_fragment_maps>', 'normal=normalize(normal+normalMatrix*dN);')
  }
  return m
}

// ---- romos ház ----
function ruin(m: THREE.Material, walls: { x: number; z: number; hw: number; hd: number }[]) {
  const r = rng(55), g: THREE.BufferGeometry[] = [], { L, W, h } = HOUSE, B = 0xcfc6b4, IN = 0xc2bbab, BR = 0xa0674c, tk = (q: THREE.BufferGeometry, k: number) => { q.setAttribute('aK', new THREE.Float32BufferAttribute(new Float32Array(q.attributes.position.count).fill(k), 1)); return q }
  const side = (len: number, at: number, along: boolean, holes: [number, number, number, number][], top: (t: number) => number) => {
    const step = 0.24
    for (let a = -len; a < len - 0.01; a += step) {
      const c = a + step / 2, H = clamp(Math.round((top(c / len) + (r() - 0.5) * 0.22) / 0.15) * 0.15, 0.3, 5.5), put = (y0: number, y1: number) => { if (y1 - y0 < 0.05) return; const q = box(along ? step + 0.002 : 0.36, y1 - y0, along ? 0.36 : step + 0.002, along ? B : IN, along ? c : at, (y0 + y1) / 2, along ? at : c); tk(q, F0.plaster); g.push(q); if (y1 === H && H < h - 0.1) g.push(tk(box(along ? step : 0.34, 0.1, along ? 0.34 : step, BR, along ? c : at, H + 0.05, along ? at : c), F0.brick)) }
      const o = holes.find(q => Math.abs(c - q[0]) < q[1]); if (o) { put(-0.8, Math.min(H, o[2])); if (H > o[3]) put(o[3], H) } else put(-0.8, H)
    }
    for (const q of holes) if (q[2] > 0) { const A = along ? 0 : Math.PI / 2, p = (u: number, y: number, w: number, hh: number, t: number) => { const e = box(w, hh, 0.07, 0xb9b4a4, 0, 0, 0, 0, 0, t); e.rotateY(A); e.translate(along ? q[0] + u : at, y, along ? at : q[0] + u); g.push(tk(e, F0.wood)) }; p(0, q[2] + 0.04, q[1] * 2, 0.08, 0); p(-q[1] + 0.04, (q[2] + q[3]) / 2, 0.07, q[3] - q[2], 0.02); if (r() < 0.6) p(0, (q[2] + q[3]) / 2, 0.06, q[3] - q[2], 0.06) }
  }
  const brk = (a: number, b: number, lo: number) => (t: number) => lerp(h, lo, smooth(a, b, t)) + 0.22 * noise(t * 9 + a * 7, b * 13)
  side(L, W, true, [[-L * 0.55, 0.55, 0.85, 2.2], [0, 0.5, -0.1, 2.15], [L * 0.55, 0.55, 0.85, 2.2]], brk(0.15, 0.75, 1)); side(L, -W, true, [[-L * 0.5, 0.55, 0.85, 2.2], [L * 0.3, 0.55, 0.85, 2.2]], brk(0.5, 1, 1.9))
  const gable = (t: number) => h + 2.3 * (1 - Math.abs(t)); side(W, -L, false, [[0, 0.5, 0.85, 2.2]], t => gable(t) - 0.25 * Math.max(0, noise(t * 4, 2))); side(W, L, false, [], t => 0.9 + 1.5 * smooth(-0.2, -0.9, t) + 0.3 * noise(t * 6, 8)); side(W, -0.4, false, [[1.4, 0.45, -0.1, 2.1]], t => 2.6 - 1.3 * smooth(-0.3, 0.6, t) + 0.3 * noise(t * 5, 4))
  for (let x = -L + 0.3; x < L * 0.3; x += 0.85) for (const s of [-1, 1]) { const q = box(0.1, 0.15, W * 1.24 * (x > -1 ? 0.5 + r() * 0.4 : 1), 0x6b5b4a, 0, 0, 0); q.translate(0, 0, s * W * 0.58); q.rotateX(s * 0.53); g.push(tk(q.translate(x, h + 2.25, 0), F0.wood)) } // szarufák
  for (let x = -L - 0.2; x < -L * 0.28; x += 0.5) for (const s of [-1, 1]) for (let k = 0; k < 9; k++) if (r() > 0.1 + (x + L) * 0.16) { const q = bev(0.52, 0.045, 0.52, 0x8c5a44, 0, 0, 0, 0, (r() - 0.5) * 0.06); q.rotateX(s * 0.53); const t = (k + 0.5) / 9; g.push(tk(q.translate(x, h + 2.4 - t * 2.42, s * t * W * 1.1), F0.tile)) }
  for (const [x, z, rx, rz] of [[1.6, 0.6, 0.35, 0.5], [2.6, -1, -0.5, 0.9], [3.4, 1.5, 0.2, -0.7], [0.9, -2, 0.5, 0.2], [L + 1.2, 0.4, 0.1, 1.2]]) g.push(tk(box(0.13, 3.4, 0.13, 0x5c4d3e, x, 1.1, z, rx * 2, 0, rz * 1.4), F0.wood))
  const heap = (X: number, Z: number, n: number, R: number, H: number) => { for (let i = 0; i < n; i++) { const a = r() * 6.28, q = Math.pow(r(), 0.7) * R, big = r() < 0.12, s = big ? 0.28 + r() * 0.35 : 0.08 + r() * 0.13, y = H * Math.max(0, 1 - q / R) + s * 0.1; const e = bev(s * 1.9, s * (big ? 0.55 : 0.8), s, big ? 0x8d8577 : r() < 0.55 ? BR : 0x8a7f70, X + Math.cos(a) * q, y, Z + Math.sin(a) * q, r() * 1.4, r() * 3, r() * 1.4); g.push(tk(e, big ? F0.plaster : F0.brick)) } }
  heap(L * 0.75, 0.6, 520, 3.2, 1.25); heap(L + 1.4, 1.2, 320, 3, 0.45); heap(L * 0.5, W + 0.9, 260, 2.2, 0.4); heap(1, -1, 160, 2.4, 0.2); heap(-L * 0.4, W + 0.7, 90, 1.6, 0.12)
  const q = merge(g); q.rotateY(HOUSE.rot); const o = new THREE.Mesh(q, m); o.position.set(HOUSE.x, LEVEL, HOUSE.z); o.castShadow = o.receiveShadow = true
  for (const s of [-1, 1]) walls.push({ x: -L * 0.55, z: s * W, hw: L * 0.43, hd: 0.3 }, { x: L * 0.55, z: s * W, hw: L * 0.43, hd: 0.3 }, { x: s * L, z: 0, hw: 0.3, hd: W })
  return o
}

/** A drón kamerájának feliratai kis felbontáson, mint az analóg kijelzőkön. */
class Osd {
  c = document.createElement('canvas'); tex: THREE.CanvasTexture; private g: CanvasRenderingContext2D; private last = ''
  constructor() { this.c.width = 480; this.c.height = 270; this.g = this.c.getContext('2d', { willReadFrequently: true })!; this.tex = new THREE.CanvasTexture(this.c); this.tex.magFilter = this.tex.minFilter = THREE.NearestFilter; this.tex.generateMipmaps = false }
  draw(alt: number, spd: number, bat: number, t: number) {
    const s = `${alt.toFixed(1)}|${spd.toFixed(0)}|${bat.toFixed(1)}|${t.toFixed(0)}`; if (s === this.last) return; this.last = s
    const g = this.g; g.clearRect(0, 0, 480, 270); g.font = 'bold 12px monospace'; g.textBaseline = 'top'; (g as unknown as { letterSpacing: string }).letterSpacing = '3px'
    const put = (q: string, x: number, y: number) => { g.fillStyle = '#000'; for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) g.fillText(q, x + a, y + b); g.fillStyle = '#fff'; g.fillText(q, x, y) }
    put('SZÖG', 16, 146); put(`${bat.toFixed(1)}V`, 16, 246); put(`${alt.toFixed(1)}M`, 412, 128); put(`${spd.toFixed(0)}KM/H`, 400, 246); put(`${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`, 216, 246); put('PRÓBA', 210, 12)
    for (const k of [-12, -8, -4, 4, 8, 12]) { g.fillStyle = '#000'; g.fillRect(238 + k, 133, 3, 4); g.fillRect(238, 133 + k, 3, 4); g.fillStyle = '#fff'; g.fillRect(239 + k, 134, 2, 2); g.fillRect(239, 134 + k, 2, 2) }
    const im = g.getImageData(0, 0, 480, 270); for (let i = 3; i < im.data.length; i += 4) { const w = im.data[i - 3] > 110; im.data[i - 3] = im.data[i - 2] = im.data[i - 1] = w ? 255 : 0; im.data[i] = im.data[i] > 110 ? 255 : 0 } g.putImageData(im, 0, 0); this.tex.needsUpdate = true
  }
}

export class Trial {
  scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(72, 1, 0.08, 3600); drone = false
  pos: V3 = { x: -4, y: 0, z: 60 }; private vel = { x: 0, y: 0, z: 0 }; private eyeH = 1.68; private bob = 0; private vy = 0; private air = 0
  fly = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, t: 0, roll: 0, pitch: 0 }
  private F = field(); private rings: ReturnType<typeof grassRing>[] = []; private sun = new THREE.DirectionalLight(0xfff0d6, 5.6); private sky: THREE.WebGLRenderTarget; private trunks: { x: number; z: number; r: number }[] = []; private walls: { x: number; z: number; hw: number; hd: number }[] = []
  private osd = new Osd(); private lens: THREE.ShaderMaterial; private lensRT: THREE.WebGLRenderTarget | null = null; private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); private qs = new THREE.Scene(); private qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private q: Quality; private made: Quality

  static async load(r: THREE.WebGLRenderer, q: Quality) { return new Trial(r, q, await loadPhotos()) }
  private constructor(r: THREE.WebGLRenderer, q: Quality, T: Photos) {
    this.q = this.made = q; const s = this.scene, F = this.F; this.sky = bakeSky(r, q)
    s.fog = new THREE.FogExp2(HAZE, 0.00078); s.add(this.cam, new THREE.HemisphereLight(0xa9c4ea, 0x6b5a38, 2.5), this.sun, this.sun.target)
    this.sun.castShadow = true; const c = this.sun.shadow; c.mapSize.setScalar([1024, 2048, 4096][q]); Object.assign(c.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 1, far: 300 }); c.bias = -0.0006; c.normalBias = 0.06; c.radius = 2
    const dome = new THREE.Mesh(new THREE.SphereGeometry(3000, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { t: { value: this.sky.texture }, h: { value: HAZE } }, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);}', fragmentShader: 'varying vec3 d;uniform sampler2D t;uniform vec3 h;void main(){vec3 v=normalize(d);float el=asin(clamp(v.y,0.,1.));float a=atan(v.z,v.x)/6.2831853;vec3 c=texture2DLodEXT(t,vec2(a,sqrt(el/1.5707963)),0.).rgb;gl_FragColor=vec4(mix(h,c,smoothstep(-.005,.02,v.y)),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'.replace('texture2DLodEXT', 'textureLod') })); dome.frustumCulled = false; dome.renderOrder = -1; s.add(dome)
    this.land(F, T); this.plants(T); const house = photoMaterial(T); s.add(ruin(house, this.walls)); this.poles(house); this.stones()
    const k = [0.22, 0.5, 1][q]
    this.rings = [grassRing(F, Math.round(46000 * k), 34, 11, 3, 1, 0), grassRing(F, Math.round(42000 * k), 110, 8, 2, 2.6, 14), grassRing(F, Math.round(40000 * k), 330, 6, 1, 6.5, 44)]; for (const g of this.rings) s.add(g.mesh)
    this.lens = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null }, o: { value: this.osd.tex }, T: time, as: { value: 1 }, sg: { value: 1 }, k: { value: new THREE.Vector2() }, res: { value: new THREE.Vector2() } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `
      varying vec2 u;uniform sampler2D t;uniform sampler2D o;uniform float T;uniform float as;uniform float sg;uniform vec2 k;uniform vec2 res;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      vec2 eye(vec2 q){vec2 p=(q-.5)*2.;p.y/=as;float r=length(p)+1e-5;float a=tan(r*1.02)/r;p*=a;return vec2(p.x/k.x,p.y/k.y)*.5+.5;}
      vec3 at(vec2 q){vec3 c=texture2D(t,clamp(eye(q),.001,.999)).rgb;return pow(clamp(c,0.,1.),vec3(.4545));}
      float lu(vec3 c){return dot(c,vec3(.3,.59,.11));}
      void main(){vec2 q=u;float line=floor(u.y*288.),bad=1.-sg;float tear=step(.9975-bad*.05,h(vec2(floor(line/7.),floor(T*9.))));q.x+=tear*(h(vec2(line,floor(T*30.)))-.5)*.05+(h(vec2(line,T))-.5)*.0012*(1.+bad*6.);
        vec2 px=vec2(1./res.x,1./res.y);vec3 c=at(q);vec3 b=(at(q+vec2(px.x,0.)*1.6)+at(q-vec2(px.x,0.)*1.6)+at(q+vec2(0.,px.y)*1.6)+at(q-vec2(0.,px.y)*1.6))*.25;float y=lu(c);y+=clamp(y-lu(b),-.16,.16)*1.5;
        vec3 cr=(at(q+vec2(px.x*5.,0.))+at(q+vec2(px.x*9.,0.))+at(q-vec2(px.x*2.,0.)))/3.;vec3 ch=(cr-lu(cr))*1.3;float hf=abs(lu(c)-lu(b));ch+=vec3(.5,-.35,.9)*hf*sin(u.x*res.x*1.3+line*3.14)*.55;c=vec3(y)+ch;
        c=(c-.5)*1.16+.5;c*=vec3(.985,1.,1.03);float g=h(floor(u*res)+fract(T)*71.);c+=(g-.5)*(.05+bad*.25);c+=step(.9993-bad*.02,h(vec2(line,floor(u.x*24.)+floor(T*25.))))*.35;
        vec2 v=u-.5;c*=1.-dot(v,v)*.6;c*=.975+.025*sin(u.y*res.y*3.14159);
        for(int i=0;i<2;i++){float sd=i==0?1.:-1.;vec2 e=vec2(sd*(u.x-.5)*2.,u.y);float w=.006+.011*smoothstep(.62,1.,e.x);float yy=.885+(e.x-.62)*.13+.006*sin(T*90.);float m=smoothstep(w,w*.35,abs(e.y-yy))*smoothstep(.62,.72,e.x);c=mix(c,vec3(.035,.04,.07),m*.93);}
        vec4 f=texture2D(o,u);c=mix(c,f.rgb*.94,f.a*.95);gl_FragColor=vec4(c,1.);}` })
    this.quad.frustumCulled = false; this.quad.material = this.lens; this.qs.add(this.quad); this.pos.y = ground(this.pos.x, this.pos.z)
  }
  private land(F: Field, T: Photos) {
    const m = groundMaterial(F, T), at = (x: number, z: number) => { const i = Math.round((x + R0) * 2), j = Math.round((z + R0) * 2); return i >= 0 && j >= 0 && i < N && j < N ? F.h[j * N + i] : ground(x, z) }, C = 34
    for (let Z = -R0; Z < R0; Z += C) for (let X = -R0; X < R0; X += C) {
      const busy = Math.abs(X + C / 2 - roadX(Z + C / 2)) < C * 0.5 + 9 || CRATERS.some(c => Math.abs(c.x - X - C / 2) < C / 2 + 9 && Math.abs(c.z - Z - C / 2) < C / 2 + 9) || Math.hypot(HOUSE.x - X - C / 2, HOUSE.z - Z - C / 2) < 32
      const st = busy ? 0.5 : 1, n = C / st, w = n + 3, pos = new Float32Array(w * w * 3), nor = new Float32Array(w * w * 3), idx: number[] = []
      for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { // a szélső sor lefelé hajtott szoknya a hézagok ellen
        const a = clamp(i - 1, 0, n), b = clamp(j - 1, 0, n), x = X + a * st, z = Z + b * st, k = (j * w + i) * 3, sk = a !== i - 1 || b !== j - 1, gx = at(x - 0.5, z) - at(x + 0.5, z), gz = at(x, z - 0.5) - at(x, z + 0.5), l = Math.hypot(gx, 1, gz)
        pos.set([x, at(x, z) - (sk ? 0.5 : 0), z], k); nor.set([gx / l, 1 / l, gz / l], k); if (i < w - 1 && j < w - 1) { const q = j * w + i; idx.push(q, q + w, q + 1, q + 1, q + w, q + w + 1) }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(idx); const q = new THREE.Mesh(g, m); q.receiveShadow = true; this.scene.add(q)
    }
    // távoli táj gyűrűkben, egyre ritkábban
    const pos: number[] = [], idx: number[] = [], ring: number[] = []; for (let d = R0; d < FAR; d *= 1.09) ring.push(d); const S = 240
    ring.forEach((d, j) => { for (let i = 0; i <= S; i++) { const t = (i / S) * 4, e = Math.floor(t) % 4, f = (t - Math.floor(t)) * 2 - 1, [x, z] = [[f, -1], [1, f], [-f, 1], [-1, -f]][e], rd = lerp(1, 1 / Math.hypot(x, z) * 1.15, smooth(0, 12, j)); pos.push(x * d * rd, ground(x * d * rd, z * d * rd) - (j ? 0 : 0.05), z * d * rd); if (i < S && j < ring.length - 1) { const k = j * (S + 1) + i; idx.push(k, k + 1, k + S + 1, k + 1, k + S + 2, k + S + 1) } } })
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); if (g.attributes.normal.getY(0) < 0) { idx.reverse(); g.setIndex(idx); g.computeVertexNormals() } this.scene.add(new THREE.Mesh(g, m))
  }
  private plants(T: Photos) {
    const r = rng(33), m = leafMaterial(T), put: { k: number; x: number; z: number; s: number; far: boolean }[] = [], far = (x: number, z: number) => Math.abs(x) > R0 + 5 || Math.abs(z) > R0 + 5
    for (let z = -R0; z < R0; z += 2.5) for (let i = 0; i < 3; i++) { const e = (i - 1) * 4.4 + (r() - 0.5) * 3.4, Z = z + r() * 2.5; if (r() < 0.75) put.push({ k: r() < 0.09 ? 5 : r() < 0.42 ? 0 : r() < 0.65 ? 1 : 2, x: beltX(Z) + e, z: Z, s: 0.72 + r() * 0.5, far: false }) }
    for (let z = -R0; z < R0; z += 0.95) for (const s of [-1, 1]) { const Z = z + r(), e = s * (6.8 + (r() - 0.5) * 3.6); if (r() < 0.8) put.push({ k: r() < 0.6 ? 3 : 4, x: beltX(Z) + e, z: Z, s: 0.5 + r() * 0.75, far: false }) }
    for (let i = 0; i < 34; i++) { const x = -150 + r() * 160, z = -150 + r() * 300; if (Math.hypot(x - HOUSE.x, z - HOUSE.z) > 12 && Math.hypot(x - this.pos.x, z - this.pos.z) > 14 && Math.abs(z - pathZ(x)) > 3) put.push({ k: r() < 0.75 ? 3 : 4, x, z, s: 0.3 + r() * 0.5, far: false }) }
    for (const [x, z, k, s] of [[-5, -50, 1, 0.8], [-3.5, -36, 3, 0.9], [14, -50, 4, 0.9], [13.5, -36.5, 3, 0.7], [0, -54, 0, 0.75], [9, -53, 2, 0.7], [-1.5, -38.5, 4, 0.55]]) put.push({ k, x, z, s, far: false })
    const line = (x0: number, z0: number, x1: number, z1: number, gap: number) => { const l = Math.hypot(x1 - x0, z1 - z0); for (let t = 0; t < l; t += gap) { const q = t / l, w = 9; if (noise(t / 40, x0) < -0.42) continue; for (let i = 0; i < 2; i++) { const x = lerp(x0, x1, q) + (r() - 0.5) * w, z = lerp(z0, z1, q) + (r() - 0.5) * w; put.push({ k: r() < 0.3 ? 3 : r() < 0.55 ? 0 : 1, x, z, s: 0.85 + r() * 0.5, far: true }) } } }
    line(-620, -215, 20, -235, 3.4); line(beltX(-R0), -R0 - 2, 60, -640, 3.4); line(beltX(R0), R0 + 2, 30, 600, 4); line(-230, 260, -560, 300, 5); line(-700, -520, 640, -600, 5.5); line(-330, -200, -380, 420, 4.5); line(190, -420, 210, 380, 4.5); line(420, -700, 460, 600, 7); line(-900, -900, 900, -980, 9); line(-820, -800, -860, 800, 9)
    const o = new THREE.Object3D(), c = new THREE.Color(), add = (k: number, v: number, lod: number, L: typeof put) => {
      if (!L.length) return; const q = new THREE.InstancedMesh(this.geo(k, v, lod), m, L.length)
      L.forEach((t, i) => { o.position.set(t.x, ground(t.x, t.z) - 0.05, t.z); o.rotation.set((r() - 0.5) * 0.09, r() * 6.28, (r() - 0.5) * 0.09); o.scale.set(t.s * (0.9 + r() * 0.2), t.s * (0.88 + r() * 0.24), t.s * (0.9 + r() * 0.2)); o.updateMatrix(); q.setMatrixAt(i, o.matrix); const b = 0.82 + r() * 0.36, w = (r() - 0.5) * 0.24; q.setColorAt(i, c.setRGB(b * (1 + w), b, b * (1 - w * 0.6))) })
      q.castShadow = q.receiveShadow = !lod; q.computeBoundingSphere(); this.scene.add(q); if (lod) return
      const w = new THREE.InstancedMesh(this.geo(k, v, 1), m, L.length); w.instanceMatrix = q.instanceMatrix; w.instanceColor = q.instanceColor; w.boundingSphere = q.boundingSphere; w.castShadow = w.receiveShadow = true; w.visible = false; this.scene.add(w); this.groves.push({ near: q, wide: w })
    }
    const near = put.filter(t => !t.far && !far(t.x, t.z)); for (const t of near) if (t.k < 3 || t.k === 5) this.trunks.push({ x: t.x, z: t.z, r: 0.2 * t.s })
    for (let k = 0; k < 6; k++) { for (let v = 0; v < 2; v++) for (let Z = -R0; Z < R0; Z += 20) add(k, v, 0, near.filter((t, i) => t.k === k && i % 2 === v && t.z >= Z && t.z < Z + 20)); add(k, 0, 2, put.filter(t => t.k === k && (t.far || far(t.x, t.z)))) }
  }
  /** Facsoportok: közel részletes, távolabb egyszerűsített alak. */
  private groves: { near: THREE.InstancedMesh; wide: THREE.InstancedMesh }[] = []
  private geos = new Map<string, THREE.BufferGeometry>()
  private geo(k: number, v: number, lod: number) { const id = `${k},${v},${lod}`; let g = this.geos.get(id); if (!g) this.geos.set(id, g = plantGeo(KINDS[k], 100 + k * 7 + v, lod)); return g }
  private poles(wood: THREE.Material) {
    const g: THREE.BufferGeometry[] = [], tops: THREE.Vector3[][] = [], r = rng(12)
    for (let z = -R0 - 200; z < R0 + 200; z += 36) { const x = roadX(z) - 6.6, y = ground(x, z), tx = (r() - 0.5) * 0.08, tz = (r() - 0.5) * 0.1; g.push(cyl(0.085, 0.13, 8.6, 9, 0x8a7a66, x, y + 3.9, z, tx, tz), box(1.7, 0.1, 0.1, 0x6d5f50, x, y + 7.7, z)); tops.push([-0.75, 0, 0.75].map(e => { g.push(cyl(0.035, 0.045, 0.16, 6, 0x9fa59c, x + e, y + 7.83, z)); return new THREE.Vector3(x + e, y + 7.9, z) })) }
    const q = merge(g), y = q.attributes.position, K1 = q.attributes.aK; for (let i = 0; i < y.count; i++) K1.setX(i, F0.wood); const m = new THREE.Mesh(q, wood); m.castShadow = true; this.scene.add(m)
    const p: number[] = []; for (let i = 0; i + 1 < tops.length; i++) for (let k = 0; k < 3; k++) { if (i === 8 && k === 2) continue; const a = tops[i][k], b = tops[i + 1][k]; for (let s = 0; s < 14; s++) for (const t of [s / 14, (s + 1) / 14]) p.push(lerp(a.x, b.x, t), lerp(a.y, b.y, t) - 1.1 * 4 * t * (1 - t), lerp(a.z, b.z, t)) }
    const l = new THREE.BufferGeometry(); l.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); this.scene.add(new THREE.LineSegments(l, new THREE.LineBasicMaterial({ color: 0x23262a })))
  }
  /** Rögök és kövek a kráterek körül és az úton. */
  private stones() {
    const r = rng(77), n = 1800, g = new THREE.IcosahedronGeometry(1, 1), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const k = 1 + 0.3 * noise(a.getX(i) * 1.7 + 5, a.getY(i) * 1.7 + a.getZ(i) * 2.3); a.setXYZ(i, a.getX(i) * k, a.getY(i) * k * 0.75, a.getZ(i) * k) } g.computeVertexNormals()
    const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 1 }), n), o = new THREE.Object3D(), c = new THREE.Color()
    for (let i = 0; i < n; i++) { let x: number, z: number, s: number; if (i < 1300) { const q = CRATERS[i % CRATERS.length], t = r() * 6.28, d = q.r * (0.5 + 1.3 * r()); x = q.x + Math.cos(t) * d; z = q.z + Math.sin(t) * d; s = 0.025 + r() * r() * r() * 0.16 } else { z = (r() * 2 - 1) * 120; x = roadX(z) + (r() - 0.5) * 6; s = 0.015 + r() * r() * 0.05 }
      o.position.set(x, ground(x, z) + s * 0.2, z); o.rotation.set(r() * 6, r() * 6, r() * 6); o.scale.setScalar(s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); const v = 0.11 + r() * 0.16; m.setColorAt(i, c.setRGB(v, v * 0.8, v * 0.58)) }
    m.castShadow = m.receiveShadow = true; this.scene.add(m)
  }

  /** F: drón indítása a játékos mellől, vagy vissza gyalogosnak. */
  toggle() { this.drone = !this.drone; if (this.drone) Object.assign(this.fly, { pos: { x: this.pos.x + 1.5, y: this.pos.y + 3, z: this.pos.z - 2 }, vel: { x: 0, y: 2, z: 0 }, t: 0, roll: 0, pitch: 0 }); return this.drone }
  private block(x: number, z: number) {
    for (const t of this.trunks) { const d = Math.hypot(x - t.x, z - t.z), q = t.r + 0.3; if (d < q && d > 0) { x = t.x + ((x - t.x) / d) * q; z = t.z + ((z - t.z) / d) * q } }
    const a = Math.cos(HOUSE.rot), b = Math.sin(HOUSE.rot); let [u, v] = bed(x, z); for (const w of this.walls) { const dx = u - w.x, dz = v - w.z, ox = w.hw + 0.3 - Math.abs(dx), oz = w.hd + 0.3 - Math.abs(dz); if (ox > 0 && oz > 0) { if (ox < oz) u += Math.sign(dx) * ox; else v += Math.sign(dz) * oz } }
    return [HOUSE.x + u * a + v * b, HOUSE.z - u * b + v * a]
  }
  update(dt: number, c: Cmd) {
    time.value += dt; const s = Math.sin(c.yaw), k = Math.cos(c.yaw), lim = R0 - 8
    if (this.drone) {
      const f = this.fly, v = f.vel, sp = c.sprint ? 31 : 19, pitch = clamp(c.pitch, -1.45, 1.2), cp = Math.cos(pitch), fx = -s * cp, fy = Math.sin(pitch), fz = -k * cp, e = 1 - Math.exp(-dt * 1.9)
      v.x += ((fx * c.mz + k * c.mx * 0.7) * sp - v.x) * e; v.y += (fy * c.mz * sp + c.up * 9 - v.y) * e; v.z += ((fz * c.mz - s * c.mx * 0.7) * sp - v.z) * e
      const P0 = f.pos; P0.x = clamp(P0.x + v.x * dt, -lim, lim); P0.y += v.y * dt; P0.z = clamp(P0.z + v.z * dt, -lim, lim); f.t += dt
      const g = ground(P0.x, P0.z) + 0.35; if (P0.y < g) { P0.y = g; v.y = Math.abs(v.y) * 0.2; v.x *= 0.9; v.z *= 0.9 } P0.y = Math.min(P0.y, g + 130)
      const side = v.x * k - v.z * s, fwd = -v.x * s - v.z * k; f.roll = lerp(f.roll, -side * 0.035 - c.mx * 0.16, Math.min(1, dt * 5)); f.pitch = lerp(f.pitch, -fwd * 0.004, Math.min(1, dt * 4)); const j = 0.0016 + Math.hypot(v.x, v.y, v.z) * 0.00009
      this.cam.position.set(P0.x, P0.y, P0.z); this.cam.rotation.set(pitch + f.pitch + Math.sin(f.t * 61) * j, c.yaw + Math.sin(f.t * 47) * j, f.roll + Math.sin(f.t * 1.7) * 0.012, 'YXZ')
      this.osd.draw(P0.y - ground(P0.x, P0.z), Math.hypot(v.x, v.y, v.z) * 3.6, 16.6 - f.t * 0.008, f.t)
    } else {
      const sp = (c.stance === 2 ? 0.9 : c.stance === 1 ? 2 : c.sprint && c.mz > 0 ? 6.2 : 3.6), l = Math.max(1, Math.hypot(c.mx, c.mz)), e = 1 - Math.exp(-dt * 9), v = this.vel
      v.x += (((-s * c.mz + k * c.mx) / l) * sp - v.x) * e; v.z += (((-k * c.mz - s * c.mx) / l) * sp - v.z) * e; const [x, z] = this.block(clamp(this.pos.x + v.x * dt, -lim, lim), clamp(this.pos.z + v.z * dt, -lim, lim)); this.pos.x = x; this.pos.z = z
      const g = ground(x, z); if (c.jump && this.air <= 0) { this.vy = 4.3; this.air = 0.001 } if (this.air > 0) { this.vy -= 10 * dt; this.air = Math.max(0, this.air + this.vy * dt) } this.pos.y = g
      const w = Math.hypot(v.x, v.z); this.bob += w * dt * 1.75; this.eyeH = lerp(this.eyeH, [1.68, 1.05, 0.42][c.stance], Math.min(1, dt * 8)); const b = Math.min(1, w / 4)
      this.cam.position.set(x + k * Math.sin(this.bob) * 0.022 * b, g + this.air + this.eyeH + Math.abs(Math.cos(this.bob)) * 0.045 * b + Math.sin(time.value * 1.3) * 0.004, z - s * Math.sin(this.bob) * 0.022 * b); this.cam.rotation.set(c.pitch, c.yaw, Math.sin(this.bob) * 0.0035 * b, 'YXZ')
    }
    const p = this.cam.position, fx = -s, fz = -k, low = smooth(-1.2, -0.3, c.pitch); eye.value.copy(p)
    const up = p.y - ground(p.x, p.z); this.rings.forEach((g, i) => { g.win.value.set(p.x + fx * g.size * 0.3 * low, p.z + fz * g.size * 0.3 * low); g.mesh.visible = up < [16, 50, 140][i] })
    for (const g of this.groves) { const b = g.near.boundingSphere!, n = b.center.distanceTo(p) - b.radius < [14, 26, 45][this.q]; g.near.visible = n; g.wide.visible = !n }
    const y = ground(p.x, p.z), cx = p.x + fx * 42, cz = p.z + fz * 42, tx = 124 / this.sun.shadow.mapSize.x * 4; this.sun.target.position.set(Math.round(cx / tx) * tx, y, Math.round(cz / tx) * tx); this.sun.position.copy(this.sun.target.position).addScaledVector(SUN, 150)
  }
  /** Lassú gépen menet közben ritkább fű és kisebb árnyékkép. */
  setQuality(q: Quality) { const k = [0.22, 0.5, 1], f = Math.min(1, k[q] / k[this.made]); this.q = q; for (const g of this.rings) { const e = g.mesh.geometry as THREE.InstancedBufferGeometry; e.instanceCount = Math.round(e.getAttribute('o').count * f) } const c = this.sun.shadow; c.mapSize.setScalar([1024, 2048, 4096][q]); c.map?.dispose(); c.map = null }
  resize(w: number, h: number, ratio: number) { this.cam.aspect = w / h; const W = Math.floor(w * ratio), H = Math.floor(h * ratio); this.lensRT?.dispose(); this.lensRT = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: true }); const n = Math.min(620, H); this.lens.uniforms.res.value.set(Math.round(n * w / h), n); this.lens.uniforms.as.value = w / h }
  render(r: THREE.WebGLRenderer, post: Post, ads: boolean) {
    const c = this.cam
    if (this.drone) { const a = c.aspect, cr = Math.hypot(1, 1 / a) * 1.02, ty = Math.tan(cr) * (1 / a / Math.hypot(1, 1 / a)), tx = ty * a; c.fov = Math.atan(ty) * 2 * 57.29578; c.updateProjectionMatrix(); this.lens.uniforms.k.value.set(tx, ty); const d = Math.hypot(this.fly.pos.x - this.pos.x, this.fly.pos.z - this.pos.z); this.lens.uniforms.sg.value = 1 - smooth(70, 230, d) * 0.55; this.lens.uniforms.t.value = this.lensRT!.texture }
    else { const f = ads ? 38 : 72; if (c.fov !== f) c.fov += Math.abs(c.fov - f) < 0.5 ? f - c.fov : (f - c.fov) * 0.25; c.updateProjectionMatrix() }
    post.target = this.drone ? this.lensRT : null; post.render(r, this.scene, c, false); post.target = null
    if (this.drone) { r.setRenderTarget(null); r.render(this.qs, this.qc) }
  }
  dispose() {
    const seen = new Set<{ dispose(): void }>(); this.scene.traverse(o => { const m = o as THREE.Mesh; if (m.geometry) seen.add(m.geometry); if (m.material) seen.add(m.material as THREE.Material) }); for (const q of seen) q.dispose()
    for (const t of [this.F.tint, this.F.mask, this.F.height, this.osd.tex, this.sky, this.lens, this.quad.geometry]) t.dispose(); this.lensRT?.dispose(); this.sun.shadow.map?.dispose()
  }
}
