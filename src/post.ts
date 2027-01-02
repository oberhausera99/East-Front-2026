import * as THREE from 'three'

export type Quality = 0 | 1 | 2
/** Grafikai fokozatok: alacsony, közepes, magas. trees: ennyi méterig leveles fa, távolabb egyszerűsített. */
export const QUALITY = [
  { name: 'Alacsony', ratio: 1, post: false, ao: 0, shadow: 1024, grass: 5000, trees: 45, samples: 0 },
  { name: 'Közepes', ratio: 1.25, post: true, ao: 0, shadow: 2048, grass: 11000, trees: 85, samples: 2 },
  { name: 'Magas', ratio: 1.75, post: true, ao: 14, shadow: 4096, grass: 20000, trees: 150, samples: 4 },
]

const V = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}'
const pass = (uniforms: Record<string, THREE.IUniform>, fragmentShader: string, defines: Record<string, number> = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: V, fragmentShader, depthTest: false, depthWrite: false, defines })
const TONE = `vec3 tone(vec3 c){float x=min(c.r,min(c.g,c.b));float o=x<.08?x-6.25*x*x:.04;c-=o;float p=max(c.r,max(c.g,c.b));if(p<.72)return c;float d=.28;float n=1.-d*d/(p+d-.72);c*=n/p;float g=1.-1./(.15*(p-n)+1.);return mix(c,vec3(n),g);}`

/** Utófeldolgozás: sarokárnyék (AO), fényudvar, színkezelés, enyhe élesítés. */
export class Post {
  private rt: THREE.WebGLRenderTarget | null = null; private ao!: THREE.WebGLRenderTarget; private b1!: THREE.WebGLRenderTarget; private b2!: THREE.WebGLRenderTarget
  private tri = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private sc = new THREE.Scene()
  private mAO = pass({ d: { value: null }, iP: { value: new THREE.Matrix4() }, P: { value: new THREE.Vector2() }, px: { value: new THREE.Vector2() } }, `
    varying vec2 u;uniform sampler2D d;uniform mat4 iP;uniform vec2 P;uniform vec2 px;
    vec3 at(vec2 q){vec4 p=iP*vec4(q*2.-1.,texture2D(d,q).r*2.-1.,1.);return p.xyz/p.w;}
    void main(){vec3 p=at(u);float z=-p.z;if(z>170.){gl_FragColor=vec4(1.,z,0.,1.);return;}
    vec3 r=at(u+vec2(px.x,0.))-p,l=p-at(u-vec2(px.x,0.)),t=at(u+vec2(0.,px.y))-p,b=p-at(u-vec2(0.,px.y));
    vec3 n=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(t.z)<abs(b.z)?t:b));
    vec2 c4=mod(floor(gl_FragCoord.xy),4.);float a=mod(c4.x*5.+c4.y*4.+floor(c4.y*.5)*2.+c4.x*c4.y,16.)/16.*6.283,R=z<1.6?.12:.9,o=0.;
    for(int i=0;i<N;i++){float k=(float(i)+.5)/float(N);float g=a+float(i)*2.4;vec2 q=u+vec2(cos(g),sin(g))*k*min(vec2(.16),R*P*.5/z);vec3 v=at(q)-p;float L=dot(v,v);o+=max(0.,dot(n,v)-.012*z*.2-.01)/(L+.02*R)*smoothstep(R*R*2.,0.,L);}
    gl_FragColor=vec4(clamp(1.-o*R*1.9/float(N),0.,1.),z,0.,1.);}`, { N: 14 })
  private mBright = pass({ t: { value: null }, px: { value: new THREE.Vector2() } }, 'varying vec2 u;uniform sampler2D t;uniform vec2 px;void main(){vec3 c=vec3(0.);for(int i=0;i<4;i++)for(int j=0;j<4;j++){vec3 q=min(texture2D(t,u+(vec2(i,j)-1.5)*px*2.).rgb,vec3(12.));float l=max(q.r,max(q.g,q.b));c+=q*smoothstep(.95,2.2,l)/16.;}gl_FragColor=vec4(c,1.);}')
  private mBlur = pass({ t: { value: null }, px: { value: new THREE.Vector2() } }, 'varying vec2 u;uniform sampler2D t;uniform vec2 px;void main(){vec3 c=texture2D(t,u).rgb*.16;for(int i=1;i<6;i++){float w=exp(-float(i*i)*.09)*.147;vec2 o=px*(float(i)*2.-.5);c+=(texture2D(t,u+o).rgb+texture2D(t,u-o).rgb)*w;}gl_FragColor=vec4(c,1.);}')
  private mOut = pass({ t: { value: null }, ao: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() }, ap: { value: new THREE.Vector2() }, useAO: { value: 0 }, ex: { value: 1 }, hot: { value: 0 } }, `
    varying vec2 u;uniform sampler2D t;uniform sampler2D ao;uniform sampler2D b;uniform vec2 px;uniform vec2 ap;uniform float useAO;uniform float ex;uniform float hot;${TONE}
    void main(){vec3 c=texture2D(t,u).rgb;vec3 s=(texture2D(t,u+vec2(px.x,0.)).rgb+texture2D(t,u-vec2(px.x,0.)).rgb+texture2D(t,u+vec2(0.,px.y)).rgb+texture2D(t,u-vec2(0.,px.y)).rgb)*.25;
    c=max(c+clamp(c-s,-.12,.12)*.45,0.);
    if(useAO>.5){float z=texture2D(ao,u).g,w=0.,a=0.;for(int i=0;i<4;i++)for(int j=0;j<4;j++){vec2 q=texture2D(ao,u+(vec2(i,j)-1.5)*ap).rg;float k=1./(.02+abs(q.g-z)/max(z,.5));a+=q.r*k;w+=k;}a/=w;c*=mix(1.,mix(.28,1.,a),smoothstep(170.,60.,z));}
    c+=texture2D(b,u).rgb*.55;c=tone(c*ex);
    float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,1.-hot*0.);c*=mix(vec3(.965,.99,1.03),vec3(1.03,1.,.965),smoothstep(.1,.8,l));
    vec2 v=u-.5;c*=1.-dot(v,v)*.42;gl_FragColor=vec4(c,1.);\n#include <colorspace_fragment>\n}`)
  /** Ide kerül a kész kép (null: a képernyőre). */
  target: THREE.WebGLRenderTarget | null = null
  constructor() { this.tri.frustumCulled = false; this.sc.add(this.tri) }
  resize(w: number, h: number, q: Quality) {
    this.rt?.dispose(); this.rt?.depthTexture?.dispose(); if (this.rt) { this.ao.dispose(); this.b1.dispose(); this.b2.dispose() }
    this.rt = null; if (!QUALITY[q].post) return
    const o = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter } as const, a = Math.max(1, w >> 1), b = Math.max(1, h >> 1), c = Math.max(1, w >> 2), d = Math.max(1, h >> 2)
    this.rt = new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: true, samples: QUALITY[q].samples, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) })
    this.ao = new THREE.WebGLRenderTarget(a, b, { ...o, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.b1 = new THREE.WebGLRenderTarget(c, d, o); this.b2 = new THREE.WebGLRenderTarget(c, d, o)
    this.mBright.uniforms.px.value.set(1 / w, 1 / h); this.mOut.uniforms.px.value.set(1 / w, 1 / h); this.mOut.uniforms.ap.value.set(1 / a, 1 / b); this.mAO.uniforms.px.value.set(1 / w, 1 / h)
    this.mOut.uniforms.useAO.value = QUALITY[q].ao ? 1 : 0
  }
  render(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, hot: boolean) {
    if (!this.rt) { r.setRenderTarget(this.target); r.render(scene, cam); return }
    const go = (m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) => { this.tri.material = m; r.setRenderTarget(to); r.render(this.sc, this.cam) }
    r.setRenderTarget(this.rt); r.render(scene, cam)
    const O = this.mOut.uniforms, L = this.mBlur.uniforms; O.hot.value = hot ? 1 : 0; O.ex.value = r.toneMappingExposure
    if (O.useAO.value) { const A = this.mAO.uniforms; A.d.value = this.rt.depthTexture; A.iP.value.copy(cam.projectionMatrixInverse); A.P.value.set(cam.projectionMatrix.elements[0], cam.projectionMatrix.elements[5]); go(this.mAO, this.ao) }
    this.mBright.uniforms.t.value = this.rt.texture; go(this.mBright, this.b1)
    for (const k of [1, 2.2]) { L.t.value = this.b1.texture; L.px.value.set(k / this.b1.width, 0); go(this.mBlur, this.b2); L.t.value = this.b2.texture; L.px.value.set(0, k / this.b1.height); go(this.mBlur, this.b1) }
    O.t.value = this.rt.texture; O.ao.value = this.ao.texture; O.b.value = this.b1.texture; go(this.mOut, this.target)
  }
}
