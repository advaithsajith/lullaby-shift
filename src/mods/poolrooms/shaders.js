// GLSL for the poolrooms: procedural world-space tiles, caustics, underwater tint, the Fish's shadow,
// a still-water surface that mirrors the skylights, and rain. Every pattern is periodic with a period
// that divides 14 m (the room length), so the corridor loop can teleport by 6 rooms with no seam.
import * as THREE from 'three';

export const COMMON = /* glsl */`
uniform float uTime, uLevel, uExtra, uFlick, uGloom, uQ;
uniform vec4 uFish;            // x, z, heading, strength 0..1
uniform float uRoomL[9];       // per corridor room light (rooms 7-9 mirror 1-3)
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
// 0 stair, 1 corridor, 2 learner, 3 vista, 4 passage, 5 hall, 6 glasshouse, 7 none
int region(vec3 w){
  if (w.x > -5.05 && w.x < 5.05 && w.z < 0.05 && w.z > -126.5) return 1;
  if (w.x > -3.75 && w.x < -2.25 && w.z >= 0.05 && w.z < 10.5) return 0;
  if (w.x >= 5.05 && w.x < 12.5 && w.z > -39.5 && w.z < -30.5) return 2;
  if (w.x <= -5.05 && w.x > -9.0 && w.z > -78.5 && w.z < -75.5) return 4;
  if (w.x <= -5.05 && w.x > -80. && w.z > -68.5 && w.z < -29.5) return 3;
  if (w.x <= -8.6 && w.x > -23.6 && w.z <= -72.6 && w.z > -117. - uExtra) return 5;
  if (w.x <= -8.6 && w.x > -23.6 && w.z <= -117. - uExtra && w.z > -132. - uExtra) return 6;
  return 7;
}
float boxMask(vec2 p, vec2 a, vec2 b, float m){ vec2 q = smoothstep(a - m, a + m * .2, p) * (1. - smoothstep(b - m * .2, b + m, p)); return q.x * q.y; }
// where light comes off water (for caustics thrown on ceilings and walls)
float poolMask(vec3 w, int r){
  if (r == 1) { float lz = mod(w.z, 14.); return boxMask(vec2(w.x, lz), vec2(-2.5, 3.), vec2(2.5, 11.), 1.2); }
  if (r == 2) return boxMask(w.xz, vec2(7., -37.5), vec2(10.4, -32.5), 1.);
  if (r == 3) return 1.;
  if (r == 5) return .45 + .55 * boxMask(w.xz, vec2(-19.5, -113. - uExtra), vec2(-12.5, -81.), 1.5);
  if (r == 6) return .25;
  return 0.;
}
// skylight panels: returns (inside 0..1, soft glow 0..1)
vec2 panel(vec2 p, int r){
  vec2 q;
  if (r == 1) q = vec2(abs(abs(p.x) - 2.), abs(mod(p.y, 3.5) - 1.75));
  else if (r == 3) q = abs(mod(p + 2.5, 5.) - 2.5);
  else if (r == 2) q = abs(p - vec2(8.7, -35.));
  else return vec2(0.);
  return vec2(step(q.x, .6) * step(q.y, .6), exp(-dot(q, q) * .55));
}
float ceilY(int r){ return r == 1 ? 4.6 : r == 2 ? 3.4 : r == 3 ? 6. : r == 5 ? 7.5 : r == 6 ? 8. : 3.; }
float caustic(vec2 uv, float t){
  vec2 p = mod(uv * 6.28318, 6.28318) - 250.;
  vec2 i = p; float c = 1., inten = .005;
  for (int n = 0; n < CAUSTIC_N; n++) {
    float tt = t * (1. - (3.5 / float(n + 1)));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1. / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));
  }
  c /= float(CAUSTIC_N); c = 1.17 - pow(c, 1.4);
  return clamp(pow(abs(c), 8.), 0., 2.);
}
// the Fish under the water: soft elongated shadow in fish space
float fishShade(vec2 xz){
  vec2 d = xz - uFish.xy; float s = sin(uFish.z), c = cos(uFish.z);
  vec2 l = vec2(c * d.x - s * d.y, s * d.x + c * d.y);
  float e = length(l / vec2(1.05, 3.2));
  return uFish.w * pow(smoothstep(1.5, .1, e), 1.6);
}
float zoneLight(vec3 w, int r){
  float L = 1.;
  if (r == 1) { int i = int(clamp(floor(-w.z / 14.), 0., 8.)); L = uRoomL[i]; }
  else if (r == 5) L = .42 + .42 * smoothstep(-.6, 7., w.y);
  else if (r == 6) L = .78;
  else if (r == 4) L = .7;
  else if (r == 0) L = .82;
  return L * uFlick * (1. - uGloom * .55);
}
`;

// ---------------------------------------------------------------- tile material (MeshPhong + injected code)
export function tileMaterial(U, { quality = 1 } = {}) {
  const m = new THREE.MeshPhongMaterial({ color: 0xffffff, specular: 0x6a7370, shininess: 70, vertexColors: true });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.defines = Object.assign(sh.defines || {}, { CAUSTIC_N: quality < .6 ? 3 : 4 });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vWN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 wp = vec4(transformed, 1.);
          #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
          #endif
          wp = modelMatrix * wp; vW = wp.xyz; vWN = normalize(mat3(modelMatrix) * objectNormal); }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vWN;\n' + COMMON)
      .replace('#include <color_fragment>', `#include <color_fragment>
        int R = region(vW);
        vec3 wn = normalize(vWN); vec3 an = abs(wn);
        float depth = max(0., uLevel - vW.y);
        float under = smoothstep(0., .02, depth);
        vec2 uv = an.y > .5 ? vW.xz : (an.x > .5 ? vW.zy : vW.xy);
        float fsh = (R == 5 || R == 1 || R == 3) ? fishShade(vW.xz) : 0.;
        // refraction wobble under water; grout lines bend around the Fish
        uv += under * (sin(uv.yx * 7. + uTime * 1.1) * .007 * min(depth * 2., 1.));
        { vec2 fd = vW.xz - uFish.xy; uv += vec2(-fd.y, fd.x) * .09 * fsh * (an.y > .5 ? 1. : .3); }
        float ts = .25; vec2 tg = uv / ts; vec2 tid = floor(tg); vec2 tf = fract(tg);
        vec2 gd = min(tf, 1. - tf);
        float grout = 1. - smoothstep(.028, .06, min(gd.x, gd.y));
        vec2 fw = fwidth(tg); grout = mix(grout, .12, clamp(max(fw.x, fw.y) * 2.5 - .35, 0., 1.));
        float th = hash12(mod(tid, 56.) + floor(wn * 3.).xz * 17.3 + floor(wn.y * 2.) * 5.1);
        vec3 tileCol = mix(vec3(.93, .975, .955), vec3(.9, .96, .97), step(.55, hash12(mod(tid, 56.) * 1.7 + 3.1))) * (.95 + .07 * th);
        tileCol *= .92 + .08 * smoothstep(.05, .17, min(gd.x, gd.y));   // rounded tile edges
        { float ab = vW.y - uLevel; float tide = smoothstep(-.02, .03, ab) * (1. - smoothstep(.04, .26, ab)) * step(an.y, .5); tileCol *= 1. - tide * vec3(.12, .14, .2); }
        if (R == 5) tileCol *= mix(vec3(.78, .82, .78), vec3(1.), smoothstep(-.4, 2.5, vW.y));
        if (th > .985) tileCol *= vec3(.86, .9, .86);            // the odd stained tile
        if (vW.y < -.3 && an.y > .5 && (abs(vW.x) < .13 || abs(vW.x + 16.) < .13 || abs(vW.x - 8.7) < .1)) tileCol = vec3(.18, .33, .38); // lane line
        vec3 groutCol = vec3(.68, .66, .6);
        if (R == 6 || R == 4) { tileCol *= vec3(.86, .88, .84); groutCol *= .8; }
        diffuseColor.rgb *= mix(tileCol, groutCol, grout);
        diffuseColor.rgb *= 1. - fsh * .7 * max(under, R == 5 ? 1. : 0.);
      `)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          float zl = zoneLight(vW, R);
          vec2 pn = panel(vW.xz, R);
          float ceilingFace = step(.5, -wn.y);
          if (R <= 4) totalEmissiveRadiance += diffuseColor.rgb * ceilingFace * .2 * zl;
          // light pooled under each skylight and the overexposed glow around it on the ceiling
          totalEmissiveRadiance += diffuseColor.rgb * pn.y * zl * (ceilingFace > .5 ? .55 : (an.y > .5 ? .28 : .14));
          // caustics: under water (strong) and thrown up onto ceilings and walls (soft)
          float pm = poolMask(vW, R);
          float ca = 0.;
          float above = vW.y - uLevel;
          float cw = under * clamp(1.1 - depth * .35, .35, 1.) + (1. - under) * pm * (ceilingFace > .5 ? .55 : (an.y < .5 ? .5 * exp(-above * .9) : 0.));
          if (cw > .01) {
            vec2 cuv = (an.y > .5 ? vW.xz : (an.x > .5 ? vec2(vW.z, vW.y * .7) : vec2(vW.x, vW.y * .7))) / 3.5;
            ca = caustic(cuv, uTime * .45 + (ceilingFace > .5 ? 1.7 : 0.));
          }
          vec3 cc = (R == 5 || R == 6) ? vec3(.55, .62, .6) : vec3(.75, 1., .92);
          totalEmissiveRadiance += cc * ca * cw * zl * (under > .5 ? .55 : .32);
          // wet floor sheen: grazing reflection of the bright ceiling
          vec3 V = normalize(vViewPosition);
          float fres = pow(1. - clamp(dot(-V, normal), 0., 1.), 4.);
          if (an.y > .5 && wn.y > 0.) totalEmissiveRadiance += vec3(.6, .7, .66) * fres * .35 * zl * (1. - grout * .6) * (1. - under);
          if (R == 6) totalEmissiveRadiance += diffuseColor.rgb * vec3(.35, .2, .08) * exp(-dot(vW.xz - vec2(-12.2, -125. - uExtra), vW.xz - vec2(-12.2, -125. - uExtra)) * .06);
        }
      `)
      .replace('#include <aomap_fragment>', `reflectedLight.directSpecular *= 1. - grout * .85;\n#include <aomap_fragment>`)
      .replace('#include <opaque_fragment>', `
        {
          float zl = zoneLight(vW, R);
          outgoingLight *= mix(1., zl, .75);
          vec3 tint = (R == 5 || R == 6) ? vec3(.42, .6, .55) : vec3(.55, .86, .8);
          outgoingLight = mix(outgoingLight, outgoingLight * tint, under * clamp(.35 + depth * 1.1, 0., 1.));
          outgoingLight = mix(outgoingLight, tint * .32 * zl, under * clamp(depth * .45, 0., .55));
        }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'poolTile' + (quality < .6 ? 3 : 4);
  return m;
}

// ---------------------------------------------------------------- water surface
export function waterMaterial(U) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uRip: { value: Array.from({ length: 16 }, () => new THREE.Vector4(0, 0, -99, 0)) } }]),
    defines: { CAUSTIC_N: 3 },
    vertexShader: /* glsl */`
      varying vec3 vW;
      #include <fog_pars_vertex>
      void main(){ vec4 wp = modelMatrix * vec4(position, 1.); vW = wp.xyz; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vW;
      uniform vec4 uRip[16];
      ${COMMON}
      #include <fog_pars_fragment>
      float rainZone(vec2 p){
        float g = (p.x > -23. && p.x < -9. && p.y < -117. - uExtra && p.y > -131. - uExtra) ? 1. : 0.;
        // broken panes over the Long Pool
        if (p.x > -21. && p.x < -16. && p.y < -88. && p.y > -95.) g = .7;
        if (p.x > -14. && p.x < -10. && p.y < -100. - uExtra && p.y > -106. - uExtra) g = .7;
        return g;
      }
      void main(){
        int R = region(vW);
        vec2 p = vW.xz; float t = uTime;
        vec2 g = vec2(0.);
        // near-still water: a few slow swells
        g += vec2(.9, .4) * cos(dot(p, vec2(.9, .4)) * 1.3 + t * .5) * .006;
        g += vec2(-.3, 1.) * cos(dot(p, vec2(-.3, 1.)) * 2.1 - t * .7) * .004;
        g += vec2(.7, -.7) * cos(dot(p, vec2(.7, -.7)) * 4.7 + t * 1.1) * .0025;
        // ripples (steps, drips)
        for (int k = 0; k < 16; k++) {
          vec4 r = uRip[k]; float age = t - r.z; if (age < 0. || age > 4.) continue;
          vec2 d = p - r.xy; float L = length(d) + 1e-4; float rr = age * .55;
          float env = r.w * exp(-age * 1.1) * exp(-(L - rr) * (L - rr) * 18.);
          g += d / L * sin((L - rr) * 30.) * env * .5;
        }
        // rain rings
        float rz = rainZone(p);
        if (rz > 0.) {
          vec2 cell = floor(p / .55); vec2 f = fract(p / .55) - .5;
          float h = hash12(cell); vec2 o = vec2(hash12(cell + 7.1), hash12(cell + 3.3)) - .5;
          float ph = fract(t * (1.1 + h) + h * 9.);
          vec2 d = f - o * .5; float L = length(d) + 1e-4; float rr = ph * .45;
          g += d / L * sin((L - rr) * 50.) * exp(-(L - rr) * (L - rr) * 300.) * (1. - ph) * .25 * rz;
        }
        // the Fish's wake: a slow bulge and the ripples running the wrong way (inwards)
        float fsh = fishShade(p);
        { vec2 d = p - uFish.xy; float L = length(d) + 1e-3; g += d / L * fsh * (.05 + .03 * sin(L * 9. + t * 2.6)); }
        vec3 N = normalize(vec3(-g.x, 1., -g.y));
        vec3 V = normalize(cameraPosition - vW);
        float cosi = clamp(dot(N, V), 0., 1.);
        float fres = .02 + .98 * pow(1. - cosi, 5.);
        vec3 Rv = reflect(-V, N);
        float zl = zoneLight(vW, R);
        // reflection: trace to the ceiling plane and read the skylight pattern there
        vec3 ceilCol = R == 5 ? vec3(.5, .57, .55) : R == 6 ? vec3(.55, .6, .6) : vec3(.86, .93, .9);
        vec3 refl = ceilCol * .8;
        if (Rv.y > .02) {
          float hgt = ceilY(R) - vW.y; vec3 hit = vW + Rv * (hgt / Rv.y);
          vec2 pn = panel(hit.xz, R);
          refl = ceilCol * (.7 + .3 * pn.y) + vec3(1.6, 1.7, 1.6) * pn.x;
          if (R == 5 || R == 6) { vec2 fr = abs(fract(hit.xz / 1.75) - .5); float beam = step(.47, max(fr.x, fr.y)); refl = mix(vec3(.62, .68, .66), vec3(.08, .1, .09), beam); }
          refl = mix(refl, fogColor, clamp(hgt / Rv.y / 30., 0., .7));
        }
        refl *= zl;
        vec3 body = (R == 5 || R == 6) ? vec3(.07, .13, .12) : vec3(.42, .7, .66);
        body *= zl;
        vec3 col = mix(body, refl, fres);
        float a = mix(.16, .94, fres) + .06;
        // the Fish: a darkness that the light does not go into
        col = mix(col, vec3(.02, .05, .045), fsh * .5);
        a = max(a, fsh * .5);
        // subtle caustic sparkle on the surface
        col += vec3(.6, .8, .75) * caustic(p / 3.5, t * .45) * .05 * zl * (1. - fsh);
        gl_FragColor = vec4(col, clamp(a, 0., 1.));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  });
}

// ---------------------------------------------------------------- rain (segments animated in the vertex shader)
export function rainMaterial(U) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTop: { value: 8 } }]),
    vertexShader: /* glsl */`
      attribute float aEnd; attribute float aSeed;
      uniform float uTop, uLevel, uTime, uExtra;
      varying float vA;
      #include <fog_pars_vertex>
      void main(){
        vec3 p = position;
        float span = uTop - uLevel;
        float y = uTop - mod(uTime * 9. + aSeed * span * 7.31, span);
        p.y = y + aEnd * .45;
        vA = aEnd > .5 ? .0 : .55;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      varying float vA;
      #include <fog_pars_fragment>
      void main(){ gl_FragColor = vec4(vec3(.72, .78, .76), vA);
        #include <fog_fragment>
      }`
  });
}
