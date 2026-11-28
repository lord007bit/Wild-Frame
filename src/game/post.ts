import * as THREE from 'three';

const VS = `varying vec2 vUv; void main(){ vUv = position.xy*0.5+0.5; gl_Position = vec4(position.xy, 0., 1.); }`;
const FS = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tColor, tDepth;
uniform vec2 uRes; uniform float uNear, uFar;
uniform float uExposure, uFocus, uCoc, uCocMax, uDof, uVig, uNoise, uTime, uFade, uHurt, uFlash, uSat, uMb, uSubjOn;
uniform vec3 uWB;
uniform vec2 uMbDir, uSubjVel;
uniform vec4 uSubj;
uniform float uCine, uCa, uDistort;

float linDepth(vec2 uv){ float z = texture2D(tDepth, uv).x*2.-1.; return 2.*uNear*uFar/(uFar+uNear - z*(uFar-uNear)); }
float cocOf(float d){ d = min(d, 30000.); return min(uCoc * abs(d-uFocus)/max(d,0.05), uCocMax); }
float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.,1.); }
vec3 toSRGB(vec3 c){ return mix(c*12.92, 1.055*pow(c, vec3(1./2.4))-0.055, step(0.0031308, c)); }
float lum(vec3 c){ return dot(c, vec3(0.2126,0.7152,0.0722)); }

void main(){
  vec2 uv = vUv;
  float aspect = uRes.x/uRes.y;
  // --- Lens optical identity (Stage 5) ------------------------------------
  // Barrel/pincushion distortion + radial chromatic aberration, applied to
  // the base sample before depth-of-field. uv is in [0,1]; we work in a
  // centre-relative, aspect-corrected coordinate for the radial terms.
  vec2 q = (uv - 0.5) * vec2(aspect, 1.0);
  float r2 = dot(q, q);
  vec2 duv = uv - q * uDistort * r2 * 1.4;
  vec2 caOff = q * (uCa * 0.004) * (0.25 + r2 * 2.2);
  vec3 col;
  col.r = texture2D(tColor, duv + caOff).r;
  col.g = texture2D(tColor, duv).g;
  col.b = texture2D(tColor, duv - caOff).b;
  float d0 = linDepth(uv);
  if (uDof > 0.5) {
    float c0 = cocOf(d0)*0.5;
    float G = uCocMax*0.5;
    vec3 acc = col; float ws = 1.0;
    const int TAPS = 30;
    for (int i=0;i<TAPS;i++){
      float fi = float(i)+0.5;
      float r = sqrt(fi/float(TAPS));
      float a = fi*2.39996323 + uTime*0.0;
      vec2 off = vec2(cos(a), sin(a))*r*G;
      vec2 suv = uv + off/uRes;
      float di = linDepth(suv);
      float ci = cocOf(di)*0.5;
      float dist = r*G;
      float w = smoothstep(dist-1.0, dist+1.0, ci);
      float behind = step(d0*1.04, di);
      w *= mix(1.0, smoothstep(0.4, 3.0, c0), behind);
      vec3 s = texture2D(tColor, suv).rgb;
      w *= 1.0 + max(0.0, lum(s)-1.2)*0.6*step(1.5, ci);
      acc += s*w; ws += w;
    }
    col = acc/ws;
  }
  if (uMb > 0.5) {
    vec2 sp = (uv-uSubj.xy)*vec2(aspect,1.);
    float inf = (1.-smoothstep(uSubj.z*0.6, uSubj.z, length(sp))) * (1.-smoothstep(0.0,0.3,abs(d0-uSubj.w)/max(uSubj.w,1.))) * uSubjOn;
    vec2 v = mix(uMbDir, uSubjVel, inf);
    float lenPx = length(v*uRes);
    if (lenPx > 0.8) {
      vec3 mb = vec3(0.);
      for (int i=0;i<10;i++){ float t = float(i)/9.-0.5; mb += texture2D(tColor, uv + v*t).rgb; }
      mb /= 10.;
      col = mix(col, mb, clamp(lenPx/3.0, 0., 1.));
    }
  }
  col *= uExposure * uWB;
  vec3 tm = aces(col);
  float l = lum(tm);
  tm = mix(vec3(l), tm, uSat);
  tm = mix(tm, tm*tm*(3.-2.*tm), 0.18);
  float rr = length(q);
  tm *= 1.0 - uVig*smoothstep(0.3, 1.0, rr);
  // ISO grain
  float n1 = hash(floor(uv*uRes*0.8) + fract(uTime)*91.7) - 0.5;
  float n2 = hash(floor(uv*uRes*0.8) + fract(uTime)*37.1 + 11.3) - 0.5;
  float n3 = hash(floor(uv*uRes*0.8) + fract(uTime)*53.9 + 5.7) - 0.5;
  float nl = n1*(0.6+0.8*(1.-l));
  tm += uNoise*(vec3(nl) + 0.45*vec3(n1-n2, n2-n3, n3-n1));
  tm = max(tm, 0.);
  tm = mix(tm, vec3(0.75,0.02,0.02)*(0.4+0.6*smoothstep(0.2,1.0,rr)), uHurt*(0.25+0.55*smoothstep(0.2,1.0,rr)));
  tm += uFlash*0.6;
  tm *= 1.0 - uFade;
  vec3 o = toSRGB(clamp(tm, 0., 1.));
  o += (hash(uv*uRes+3.1)-0.5)/255.;
  gl_FragColor = vec4(o, 1.);
}`;

export class PostFX {
  rt: THREE.WebGLRenderTarget;
  mat: THREE.ShaderMaterial;
  scene = new THREE.Scene();
  cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  w = 1; h = 1;
  constructor(public renderer: THREE.WebGLRenderer, samples = 4) {
    const dt = new THREE.DepthTexture(2, 2);
    this.rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples, depthTexture: dt, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, depthTest: false, depthWrite: false,
      uniforms: {
        tColor: { value: null }, tDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uNear: { value: 0.1 }, uFar: { value: 2500 },
        uExposure: { value: 1 }, uFocus: { value: 10 }, uCoc: { value: 0 }, uCocMax: { value: 20 }, uDof: { value: 0 }, uVig: { value: 0.25 }, uNoise: { value: 0 },
        uTime: { value: 0 }, uFade: { value: 0 }, uHurt: { value: 0 }, uFlash: { value: 0 }, uSat: { value: 1.08 }, uMb: { value: 0 }, uSubjOn: { value: 0 },
        uWB: { value: new THREE.Vector3(1, 1, 1) }, uMbDir: { value: new THREE.Vector2() }, uSubjVel: { value: new THREE.Vector2() }, uSubj: { value: new THREE.Vector4() }, uCine: { value: 0 },
        uCa: { value: 0 }, uDistort: { value: 0 },
      },
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const m = new THREE.Mesh(g, this.mat);
    m.frustumCulled = false;
    this.scene.add(m);
  }
  resize(w: number, h: number) {
    this.w = w; this.h = h;
    this.rt.setSize(w, h);
    this.mat.uniforms.uRes.value.set(w, h);
  }
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const r = this.renderer;
    r.setRenderTarget(this.rt);
    r.clear();
    r.render(scene, camera);
    r.setRenderTarget(null);
    this.mat.uniforms.tColor.value = this.rt.texture;
    this.mat.uniforms.tDepth.value = this.rt.depthTexture;
    this.mat.uniforms.uNear.value = camera.near;
    this.mat.uniforms.uFar.value = camera.far;
    r.render(this.scene, this.cam);
  }
}
