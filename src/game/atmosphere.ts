import * as THREE from 'three';
import { clamp, smoothstep, damp, noise2, rr } from './util';
import { Terrain, WL, Biome } from './terrain';
import { biomePalette } from './biome';

export type WeatherType = 'clear' | 'partly' | 'overcast' | 'fog' | 'rain' | 'storm';
export const WEATHER_LABEL: Record<WeatherType, string> = { clear: 'Clear', partly: 'Partly Cloudy', overcast: 'Overcast', fog: 'Misty Fog', rain: 'Rain', storm: 'Thunderstorm' };
const W: Record<WeatherType, { cloud: number; rain: number; fog: number; wind: number }> = {
  clear: { cloud: 0.12, rain: 0, fog: 0, wind: 1.5 },
  partly: { cloud: 0.5, rain: 0, fog: 0, wind: 3 },
  overcast: { cloud: 0.85, rain: 0, fog: 0.12, wind: 4 },
  fog: { cloud: 0.55, rain: 0, fog: 1, wind: 0.6 },
  rain: { cloud: 0.95, rain: 0.65, fog: 0.3, wind: 5.5 },
  storm: { cloud: 1, rain: 1, fog: 0.4, wind: 9.5 },
};

const SKY_VS = `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const SKY_FS = `
uniform vec3 uSunDir, uMoonDir, uHorizon, uZenith, uSunColor, uCloudLit, uCloudDark;
uniform float uTime, uCover, uNight, uSunAmt, uFlash; uniform vec2 uWind;
varying vec3 vDir;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=p*2.03+vec2(17.,9.); a*=.5;} return s; }
void main(){
  vec3 v = normalize(vDir);
  float h = max(v.y,0.);
  vec3 col = mix(uHorizon, uZenith, pow(h,0.5));
  float sd = max(dot(v,uSunDir),0.);
  // Stage 5 — atmosphere identity: a layered sun aureole (wide glow + tight
  // disc) plus a golden-hour horizon bloom that intensifies near sunrise/
  // sunset, giving the sky a physical, atmospheric character.
  float aureole = pow(sd,2.)*0.10 + pow(sd,8.)*0.30 + pow(sd,64.)*0.6 + smoothstep(0.99955,0.9998,sd)*40.;
  col += uSunColor*uSunAmt*aureole*(1.-uCover*0.85);
  // golden-hour horizon bloom: strongest when the sun rides low
  float gold = smoothstep(0.18, -0.05, uSunDir.y) * (1. - smoothstep(-0.25, -0.1, uSunDir.y));
  float horizonGlow = smoothstep(0.16, 0.0, abs(v.y)) * gold;
  col += uSunColor * horizonGlow * (0.5 + uSunAmt) * (1. - uCover*0.7);
  float md = dot(v,uMoonDir);
  col += vec3(0.8,0.88,1.)*uNight*smoothstep(0.9993,0.9997,md)*3.0*(1.-uCover);
  col += vec3(0.5,0.6,0.9)*uNight*pow(max(md,0.),40.)*0.15*(1.-uCover);
  if (v.y>0.0 && uNight>0.01){
    vec3 sp=v*230.; vec3 id=floor(sp); float r=fract(sin(dot(id,vec3(12.9898,78.233,37.719)))*43758.5453);
    float tw = 0.7+0.3*sin(uTime*3.+r*40.); vec3 f=fract(sp)-.5;
    float star = step(0.991,r)*smoothstep(0.38,0.0,length(f));
    col += vec3(0.9,0.95,1.)*star*tw*uNight*2.5*(1.-uCover)*smoothstep(0.,0.2,v.y);
  }
  if (v.y>0.015){
    vec2 p = v.xz/(v.y+0.14)*0.9 + uWind*uTime*0.004;
    float n = fbm(p*1.3);
    float dens = smoothstep(0.6-uCover*0.4, 0.92-uCover*0.32, n);
    float lit = clamp(0.5 + (fbm(p*1.3 + uSunDir.xz*0.18)-n)*3.5 ,0.,1.);
    vec3 cc = mix(uCloudDark, uCloudLit, lit);
    dens *= smoothstep(0.015,0.22,v.y);
    col = mix(col, cc, dens*0.93);
  }
  col += uFlash*vec3(.7,.75,1.)*(0.4+0.6*h);
  gl_FragColor = vec4(col,1.);
}`;

const RAIN_VS = `
uniform float uTime, uRain; uniform vec3 uCam; uniform vec2 uWind;
attribute float aEnd;
void main(){
  vec3 p = position*vec3(40.,24.,40.);
  float r = fract(position.x*91.7 + position.z*13.3 + position.y*7.1);
  p.y = mod(p.y - uTime*(17.+r*5.), 24.);
  vec3 w = vec3(uCam.x + mod(p.x - uCam.x + 20., 40.) - 20., uCam.y - 5. + p.y, uCam.z + mod(p.z - uCam.z + 20., 40.) - 20.);
  w.xz += uWind*0.06*aEnd; w.y += aEnd*0.8;
  gl_Position = projectionMatrix*viewMatrix*vec4(w,1.);
  if (r > uRain) gl_Position = vec4(2.,2.,2.,1.);
}`;
const RAIN_FS = `uniform float uRain, uLight; void main(){ gl_FragColor = vec4(vec3(0.75,0.82,0.95)*(0.15+uLight), 0.28); }`;

const WATER_VS = `
#include <fog_pars_vertex>
attribute vec2 aFlow; varying vec3 vWorld; varying vec2 vFlow;
void main(){ vec4 wp = modelMatrix*vec4(position,1.); vWorld = wp.xyz; vFlow = aFlow; vec4 mvPosition = viewMatrix*wp; gl_Position = projectionMatrix*mvPosition;
#include <fog_vertex>
}`;
const WATER_FS = `
#include <fog_pars_fragment>
uniform float uTime, uLight; uniform sampler2D tDepth; uniform vec3 uSunDir, uSunColor, uHorizon, uZenith;
varying vec3 vWorld; varying vec2 vFlow;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float wave(vec2 p){ return vnoise(p*0.9)*0.5 + vnoise(p*2.3+7.)*0.3 + vnoise(p*5.7-3.)*0.2; }
void main(){
  vec2 uvw = (vWorld.xz + 1024.)/2048.;
  float depth = texture2D(tDepth, uvw).r*6.0;
  vec2 p = vWorld.xz + vFlow*uTime*1.4;
  float e = 0.12;
  float t = uTime*0.35;
  float h0 = wave(p + vec2(t,t*0.6)), hx = wave(p + vec2(e,0.) + vec2(t,t*0.6)), hz = wave(p + vec2(0.,e) + vec2(t,t*0.6));
  vec3 n = normalize(vec3((h0-hx)*1.6, 1., (h0-hz)*1.6));
  vec3 V = normalize(cameraPosition - vWorld);
  float ndv = max(dot(n,V),0.);
  float fres = pow(1.-ndv,4.)*0.85 + 0.03;
  vec3 R = reflect(-V,n);
  vec3 sky = mix(uHorizon, uZenith, clamp(R.y*1.4,0.,1.));
  vec3 shallow = vec3(0.16,0.30,0.25), deep = vec3(0.02,0.08,0.11);
  vec3 base = mix(shallow, deep, smoothstep(0.1,3.2,depth))*(0.12+0.88*uLight);
  vec3 col = mix(base, sky, fres);
  float sp = pow(max(dot(R,uSunDir),0.),350.);
  col += uSunColor*sp*4.0;
  float shore = 1.-smoothstep(0.0,0.4,depth);
  float foam = smoothstep(0.55,0.85, vnoise(p*1.8 + t*2.)) * shore;
  col = mix(col, vec3(0.8,0.85,0.85)*(0.1+uLight), foam*0.6);
  float rip = smoothstep(0.7,0.95,vnoise(p*3.+vFlow*uTime*2.5))*length(vFlow)*0.2;
  col += rip*(0.1+uLight)*0.3;
  float alpha = mix(0.6, 0.95, smoothstep(0.0,1.0,depth));
  alpha = max(alpha, fres);
  gl_FragColor = vec4(col, alpha);
#include <fog_fragment>
}`;

export class Atmosphere {
  hour = 7.2;
  dayCount = 1;
  timeScale = 24 / 1500;
  weather: WeatherType = 'partly';
  cloud = 0.4; rain = 0; fogAmt = 0; windSpeed = 2; windAng = 0.6;
  windVec = new THREE.Vector2(1, 0);
  flash = 0; flashT = 0; nextFlash = 5; thunderPending: number[] = [];
  nextWeather = 150;
  sunDir = new THREE.Vector3(); moonDir = new THREE.Vector3();
  sunY = 0.5; dayAmt = 1; L = 1; evNeeded = 14; properExp = 0.75; eyeExp = 0.75; night = 0;
  horizon = new THREE.Color(); zenith = new THREE.Color(); sunColor = new THREE.Color();
  sun: THREE.DirectionalLight; moon: THREE.DirectionalLight; hemi: THREE.HemisphereLight; ambient: THREE.AmbientLight;
  sky: THREE.Mesh; rainMesh: THREE.LineSegments;
  skyU: Record<string, { value: any }>;
  waterU: Record<string, { value: any }>;
  fog = new THREE.FogExp2(0xaabbcc, 0.003);
  shadowsOn = true;
  onThunder?: (delay: number) => void;
  elapsed = 0;

  constructor(public scene: THREE.Scene) {
    scene.fog = this.fog;
    this.hemi = new THREE.HemisphereLight(0xaaccff, 0x445533, 1);
    scene.add(this.hemi);
    this.ambient = new THREE.AmbientLight(0xffffff, 0.28);
    scene.add(this.ambient);
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 1; sc.far = 500;
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.6;
    scene.add(this.sun, this.sun.target);
    this.moon = new THREE.DirectionalLight(0x8899ff, 0.1);
    scene.add(this.moon, this.moon.target);
    this.skyU = {
      uSunDir: { value: this.sunDir }, uMoonDir: { value: this.moonDir }, uHorizon: { value: this.horizon }, uZenith: { value: this.zenith },
      uSunColor: { value: this.sunColor }, uCloudLit: { value: new THREE.Color() }, uCloudDark: { value: new THREE.Color() },
      uTime: { value: 0 }, uCover: { value: 0.3 }, uNight: { value: 0 }, uSunAmt: { value: 1 }, uFlash: { value: 0 }, uWind: { value: this.windVec },
    };
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(1500, 32, 20),
      new THREE.ShaderMaterial({ uniforms: this.skyU, vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false })
    );
    this.sky.renderOrder = -1000; this.sky.frustumCulled = false;
    scene.add(this.sky);

    // rain
    const cnt = 3200;
    const pos = new Float32Array(cnt * 6), end = new Float32Array(cnt * 2);
    for (let i = 0; i < cnt; i++) {
      const x = Math.random(), y = Math.random(), z = Math.random();
      pos.set([x, y, z, x, y, z], i * 6);
      end[i * 2] = 0; end[i * 2 + 1] = 1;
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    rg.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    const ru = { uTime: { value: 0 }, uRain: { value: 0 }, uCam: { value: new THREE.Vector3() }, uWind: { value: this.windVec }, uLight: { value: 1 } };
    this.rainMesh = new THREE.LineSegments(rg, new THREE.ShaderMaterial({ uniforms: ru, vertexShader: RAIN_VS, fragmentShader: RAIN_FS, transparent: true, depthWrite: false, fog: false }));
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    scene.add(this.rainMesh);

    this.waterU = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uLight: { value: 1 }, tDepth: { value: null }, uSunDir: { value: this.sunDir }, uSunColor: { value: this.sunColor },
      uHorizon: { value: this.horizon }, uZenith: { value: this.zenith },
    }]) as any;
    this.update(0, new THREE.Vector3(0, 10, 0), 0);
  }

  createWater(t: Terrain) {
    this.waterU.tDepth.value = t.waterTex;
    const mat = new THREE.ShaderMaterial({ uniforms: this.waterU, vertexShader: WATER_VS, fragmentShader: WATER_FS, transparent: true, depthWrite: false, fog: true });
    const g = new THREE.PlaneGeometry(2048, 2048, 1, 1);
    g.rotateX(-Math.PI / 2);
    g.setAttribute('aFlow', new THREE.BufferAttribute(new Float32Array(8), 2));
    const lake = new THREE.Mesh(g, mat);
    lake.position.y = WL;
    lake.renderOrder = 2;
    lake.frustumCulled = false;
    this.scene.add(lake);
    for (const r of t.rivers) {
      const n = r.length;
      const pos = new Float32Array(n * 6), flow = new Float32Array(n * 4), idx: number[] = [];
      for (let i = 0; i < n; i++) {
        const a = r[Math.max(0, i - 1)], b = r[Math.min(n - 1, i + 1)];
        let dx = b.x - a.x, dz = b.z - a.z;
        const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        const w = r[i].w * 1.7;
        pos.set([r[i].x - dz * w, r[i].h, r[i].z + dx * w, r[i].x + dz * w, r[i].h, r[i].z - dx * w], i * 6);
        flow.set([dx, dz, dx, dz], i * 4);
        if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      }
      const rg = new THREE.BufferGeometry();
      rg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      rg.setAttribute('aFlow', new THREE.BufferAttribute(flow, 2));
      rg.setIndex(idx);
      const m = new THREE.Mesh(rg, mat);
      m.frustumCulled = false;
      m.renderOrder = 3;
      this.scene.add(m);
    }
  }

  setWeather(w: WeatherType) { this.weather = w; this.nextWeather = rr(140, 320); }

  private pickWeather(): WeatherType {
    const r = Math.random();
    const early = this.hour > 4.5 && this.hour < 8.5;
    if (early && r < 0.3) return 'fog';
    switch (this.weather) {
      case 'clear': return r < 0.5 ? 'partly' : r < 0.6 ? 'fog' : 'clear';
      case 'partly': return r < 0.35 ? 'clear' : r < 0.65 ? 'overcast' : r < 0.8 ? 'partly' : 'rain';
      case 'overcast': return r < 0.3 ? 'partly' : r < 0.6 ? 'rain' : r < 0.7 ? 'fog' : 'overcast';
      case 'fog': return r < 0.5 ? 'partly' : r < 0.7 ? 'clear' : 'overcast';
      case 'rain': return r < 0.4 ? 'overcast' : r < 0.55 ? 'storm' : r < 0.8 ? 'partly' : 'rain';
      default: return r < 0.7 ? 'rain' : 'overcast';
    }
  }

  setHour(h: number) {
    if (h < this.hour) this.dayCount++;
    this.hour = h;
  }

  update(dt: number, cam: THREE.Vector3, localShade = 0, biome: Biome = Biome.Grass) {
    this.elapsed += dt;
    this.hour += dt * this.timeScale;
    if (this.hour >= 24) { this.hour -= 24; this.dayCount++; }
    this.nextWeather -= dt;
    if (this.nextWeather <= 0 && dt > 0) this.setWeather(this.pickWeather());
    const tw = W[this.weather];
    this.cloud = damp(this.cloud, tw.cloud, 0.05, dt || 1);
    this.rain = damp(this.rain, tw.rain, 0.08, dt || 1);
    this.fogAmt = damp(this.fogAmt, tw.fog, 0.04, dt || 1);
    this.windSpeed = damp(this.windSpeed, tw.wind, 0.1, dt || 1);
    this.windAng += dt * (noise2(this.elapsed * 0.01, 3) * 0.05);
    this.windVec.set(Math.cos(this.windAng), Math.sin(this.windAng));

    // sun
    const ang = ((this.hour - 6) / 24) * Math.PI * 2;
    this.sunDir.set(Math.cos(ang), Math.sin(ang), 0.35).normalize();
    this.sunY = this.sunDir.y;
    this.moonDir.set(-this.sunDir.x, -this.sunDir.y + 0.1, -0.3).normalize();
    const dayAmt = smoothstep(-0.06, 0.32, this.sunY);
    const over = clamp(this.cloud * 0.75 + this.rain * 0.25);
    this.dayAmt = dayAmt;
    this.night = 1 - smoothstep(-0.28, 0.02, this.sunY);
    this.L = 0.04 + 0.96 * dayAmt * (1 - 0.55 * over);
    this.evNeeded = 4 + 10.5 * Math.sqrt(dayAmt) - 2.4 * over - 0.6 * this.fogAmt - localShade * 0.8;
    this.properExp = clamp(0.75 * Math.pow(this.L, -0.9), 0.5, 22);
    this.eyeExp = clamp(0.75 * Math.pow(this.L, -0.4), 0.55, 4);

    // sky colours
    const dayK = smoothstep(-0.2, 0.35, this.sunY);
    const twk = smoothstep(-0.28, 0.0, this.sunY) * (1 - smoothstep(0.0, 0.3, this.sunY));
    const zenN = new THREE.Color(0.004, 0.008, 0.024), horN = new THREE.Color(0.012, 0.02, 0.045);
    const zenD = new THREE.Color(0.2, 0.42, 1.05), horD = new THREE.Color(0.7, 0.85, 1.05);
    const zenT = new THREE.Color(0.12, 0.16, 0.45), horT = new THREE.Color(1.1, 0.5, 0.26);
    this.zenith.copy(zenN).lerp(zenD, dayK).lerp(zenT, twk * 0.55);
    this.horizon.copy(horN).lerp(horD, dayK).lerp(horT, twk * 0.85);
    const lum = (c: THREE.Color) => c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
    const grey = (c: THREE.Color, k: number, tint: [number, number, number]) => {
      const l = lum(c);
      c.lerp(new THREE.Color(l * tint[0], l * tint[1], l * tint[2]), k);
    };
    grey(this.horizon, over * 0.7 + this.fogAmt * 0.5, [0.86, 0.9, 0.95]);
    grey(this.zenith, over * 0.85, [0.8, 0.85, 0.92]);
    this.horizon.lerp(new THREE.Color(0.75, 0.8, 0.85).multiplyScalar(0.25 + 0.75 * dayAmt * (1 - 0.3 * over)), this.fogAmt * 0.65);
    this.sunColor.setRGB(1.0, 0.42, 0.18).lerp(new THREE.Color(1.0, 0.94, 0.84), smoothstep(0.0, 0.45, this.sunY));
    const sunAmt = smoothstep(-0.08, 0.15, this.sunY);
    const su = this.skyU;
    su.uTime.value = this.elapsed; su.uCover.value = clamp(this.cloud * 0.9 + this.rain * 0.1);
    su.uNight.value = this.night; su.uSunAmt.value = sunAmt; su.uFlash.value = this.flash;
    (su.uCloudLit.value as THREE.Color).copy(this.sunColor).multiplyScalar(0.55 * sunAmt).add(this.zenith.clone().multiplyScalar(0.8)).addScalar(0.02 + 0.03 * this.night);
    (su.uCloudDark.value as THREE.Color).copy(su.uCloudLit.value as THREE.Color).multiplyScalar(0.42);
    this.sky.position.copy(cam);

    // lights
    const sunI = sunAmt * 3.3 * (1 - 0.82 * over);
    this.sun.intensity = sunI;
    this.sun.color.copy(this.sunColor);
    const sdist = 180;
    const cx = Math.round(cam.x / 4) * 4, cz = Math.round(cam.z / 4) * 4;
    this.sun.target.position.set(cx, 0, cz);
    this.sun.position.set(cx + this.sunDir.x * sdist, this.sunDir.y * sdist, cz + this.sunDir.z * sdist);
    this.sun.castShadow = this.shadowsOn && this.sunY > 0.02;
    const moonUp = smoothstep(-0.05, 0.2, this.moonDir.y);
    this.moon.intensity = 0.2 * moonUp * this.night * (1 - 0.6 * over);
    this.moon.position.copy(this.moonDir).multiplyScalar(100).add(cam);
    this.moon.target.position.copy(cam);
    const hs = new THREE.Color(0.55, 0.7, 1.0).multiplyScalar(0.9).lerp(new THREE.Color(0.35, 0.3, 0.45), twk * 0.4);
    const hn = new THREE.Color(0.05, 0.08, 0.2);
    // Biome identity (Stage 5): tint the hemisphere fill and ambient mood by
    // the active biome, blended with the day/night sky so the look stays
    // coherent across the day cycle.
    const bp = biomePalette(biome);
    const bSky = new THREE.Color(bp.sky[0], bp.sky[1], bp.sky[2]);
    const bGround = new THREE.Color(bp.ground[0], bp.ground[1], bp.ground[2]);
    const bAmbient = new THREE.Color(bp.ambient[0], bp.ambient[1], bp.ambient[2]);
    this.hemi.color.copy(hn).lerp(hs, dayAmt).lerp(bSky, 0.55);
    this.hemi.groundColor.copy(bGround).lerp(new THREE.Color(0.32, 0.3, 0.2), dayAmt * 0.5);
    this.hemi.intensity = (0.1 + 0.95 * dayAmt * (1 - 0.15 * over) + 0.1 * this.night * moonUp) + this.flash * 4;
    // Extra ambient tint biases the mood (warm savanna, cool alpine, murky wetland).
    this.ambient.color.copy(bAmbient);
    this.ambient.intensity = 0.12 + 0.16 * dayAmt * (1 - 0.4 * over);

    // fog — biome-tinted haze instead of a flat grey
    this.fog.color.copy(this.horizon).lerp(new THREE.Color(bp.fog[0], bp.fog[1], bp.fog[2]), 0.6);
    this.fog.density = 0.0027 + this.fogAmt * 0.011 + this.rain * 0.0022 + twk * 0.0006;

    // rain
    const ru = (this.rainMesh.material as THREE.ShaderMaterial).uniforms;
    this.rainMesh.visible = this.rain > 0.03;
    ru.uTime.value = this.elapsed; ru.uRain.value = this.rain; ru.uCam.value.copy(cam); ru.uLight.value = this.L;
    // water
    this.waterU.uTime.value = this.elapsed; this.waterU.uLight.value = this.L;
    this.waterU.fogColor.value.copy(this.fog.color); this.waterU.fogDensity.value = this.fog.density;

    // lightning
    if (this.weather === 'storm' && dt > 0) {
      this.nextFlash -= dt;
      if (this.nextFlash <= 0) {
        this.flash = 1; this.nextFlash = rr(4, 16);
        this.onThunder?.(rr(0.4, 3.5));
        if (Math.random() < 0.5) setTimeout(() => (this.flash = 0.8), 120);
      }
    }
    this.flash = Math.max(0, this.flash - dt * 4);
  }
}
