// Lullaby Shift / world: post-processing, built for phones.
// One scene render into a target, a small bloom chain at quarter resolution (or eighth on phones), then a single composite
// pass: bloom, vignette, film grain, a slow exposure "breath", and colour fringing plus tunnel vision that grow with fear.
//
//   const post = createPost(renderer, { quality });   // quality 0.3..1, same as createWorld
//   each frame:   post.render(scene, camera, dt)        // instead of renderer.render(scene, camera)
//   post.setFear(0..1)   post.hit(strength)  (a one-shot jolt for a scare)   post.resize()   post.dispose()
//   post.enabled = false  falls back to a plain renderer.render.
import * as THREE from 'three';

const VS = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export function createPost(renderer, { quality = 1, scale } = {}) {
  quality = Math.max(0.3, Math.min(1, quality));
  const phone = quality < 0.7;
  const sc = scale ?? (phone ? 0.8 : 1);   // phones render the scene at 80% and upscale in the composite: ~36% less fill
  const type = renderer.capabilities.isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const rt = (w, h) => new THREE.WebGLRenderTarget(w, h, { type, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
  const main = new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: true });
  const useAO = quality >= 0.8;   // screen-space ambient occlusion: desktop only
  if (useAO) { main.depthTexture = new THREE.DepthTexture(1, 1); main.depthTexture.type = THREE.UnsignedIntType; }
  const aoA = rt(1, 1), aoB = rt(1, 1);
  const div = phone ? 8 : 4;
  const bA = rt(1, 1), bB = rt(1, 1), cA = rt(1, 1), cB = rt(1, 1);   // two bloom levels: 1/div and 1/(2*div)

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  const pScene = new THREE.Scene(); pScene.add(quad); const pCam = new THREE.Camera();
  quad.frustumCulled = false;

  const bright = new THREE.ShaderMaterial({ uniforms: { tSrc: { value: null }, uTh: { value: 1.0 }, uBig: { value: 1e4 } }, vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: /* glsl */`uniform sampler2D tSrc; uniform float uTh, uBig; varying vec2 vUv;
      void main(){ vec3 c = texture2D(tSrc, vUv).rgb;
        // one NaN or Inf pixel (a degenerate normal, a stray value in the reflection probe) would be smeared by the blur
        // into a flashing black block, so drop bad pixels and clamp the rest before blurring
        // isnan() can be folded away by some drivers (old ANGLE, llvmpipe); a compare against a uniform cannot
        // clamp first: min/max drop a NaN on D3D (Windows ANGLE), Metal and Vulkan, where the compare below can be folded
        c = clamp(c, vec3(0.0), vec3(64.0)); if (!(abs(c.r) + abs(c.g) + abs(c.b) < uBig)) c = vec3(0.0);
        float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(uTh, uTh + 0.6, l), 1.0); }` });
  const blur = new THREE.ShaderMaterial({ uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } }, vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: /* glsl */`uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
      void main(){ // 9-tap gaussian folded into 5 linear taps
        vec3 c = texture2D(tSrc, vUv).rgb * 0.227;
        c += (texture2D(tSrc, vUv + uDir * 1.385).rgb + texture2D(tSrc, vUv - uDir * 1.385).rgb) * 0.316;
        c += (texture2D(tSrc, vUv + uDir * 3.231).rgb + texture2D(tSrc, vUv - uDir * 3.231).rgb) * 0.070;
        gl_FragColor = vec4(clamp(c, vec3(0.0), vec3(64.0)), 1.0); }` });   // a bad texel can never spread through the chain
  const copy = new THREE.ShaderMaterial({ uniforms: { tSrc: { value: null } }, vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: /* glsl */`uniform sampler2D tSrc; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tSrc, vUv); }` });

  // SSAO from depth alone: view position reconstructed per pixel, normal from its screen derivatives, 10 samples in a
  // spiral disc around the normal, range-checked so a near object doesn't shadow the wall far behind it.
  const ssao = new THREE.ShaderMaterial({ uniforms: { tDepth: { value: null }, uInvProj: { value: new THREE.Matrix4() }, uProj: { value: new THREE.Matrix4() }, uRad: { value: 0.45 }, uTime: { value: 0 } },
    vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: /* glsl */`uniform sampler2D tDepth; uniform mat4 uInvProj, uProj; uniform float uRad, uTime; varying vec2 vUv;
      vec3 viewPos(vec2 uv){ float d = texture2D(tDepth, uv).r; vec4 p = uInvProj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
      void main(){
        // derivatives first, in uniform control flow (after an early return they are undefined on real GPUs, which gave NaN
        // normals, NaN occlusion and, after the blur, flashing black squares)
        float d0 = texture2D(tDepth, vUv).r;
        vec3 P = viewPos(vUv); vec3 cr = cross(dFdx(P), dFdy(P)); float cl = length(cr);
        if (d0 >= 0.9999 || !(cl > 1e-10)) { gl_FragColor = vec4(1.0); return; }
        vec3 N = cr / cl;
        float occ = 0.0; float ang = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831;
        vec3 T = normalize(abs(N.y) < 0.9 ? cross(N, vec3(0,1,0)) : cross(N, vec3(1,0,0))), Bt = cross(N, T);
        for (int i = 0; i < 10; i++) {
          float fi = float(i) + 0.5, r = sqrt(fi / 10.0) * uRad, a = ang + fi * 2.39996;
          vec3 S = P + (T * cos(a) + Bt * sin(a)) * r + N * (0.05 + 0.25 * r);
          vec4 q = uProj * vec4(S, 1.0); if (q.w < 0.05) continue;   // a sample beside or behind the eye (a wall you are pressed against)
          vec2 uv = q.xy / q.w * 0.5 + 0.5;
          if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) continue;
          float sz = viewPos(uv).z;
          float range = smoothstep(0.0, 1.0, uRad / max(abs(P.z - sz), 1e-3));
          occ += (sz >= S.z + 0.02 ? 1.0 : 0.0) * range;
        }
        float ao = clamp(1.0 - occ / 10.0, 0.0, 1.0); if (isnan(ao)) ao = 1.0;
        // nothing in the first half metre gets AO: that is your own hands and phone, or a wall you have walked into, and the
        // disc (uRad) is wider than the gap between them, so the whole wall went dark around the hand
        ao = mix(1.0, ao, smoothstep(0.35, 0.9, -P.z));
        gl_FragColor = vec4(vec3(ao), 1.0);
      }` });

  const comp = new THREE.ShaderMaterial({
    uniforms: { tSrc: { value: null }, tB1: { value: null }, tB2: { value: null }, tAO: { value: null }, uAO: { value: 0 }, uTime: { value: 0 }, uFear: { value: 0 }, uHit: { value: 0 },
      uBloom: { value: 0.65 }, uGrain: { value: 0.02 }, uRes: { value: new THREE.Vector2(1, 1) }, uBreath: { value: 0 }, uBig: { value: 1e4 } },
    vertexShader: VS, depthTest: false, depthWrite: false, toneMapped: true,
    fragmentShader: /* glsl */`
      uniform sampler2D tSrc, tB1, tB2, tAO; uniform float uAO, uBig; uniform float uTime, uFear, uHit, uBloom, uGrain, uBreath; uniform vec2 uRes; varying vec2 vUv;
      float h12(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      void main(){
        vec2 d = vUv - 0.5; float r2 = dot(d, d);
        float ca = (0.0012 + uFear * 0.006 + uHit * 0.02) * (0.3 + r2 * 4.0);   // colour fringing, mostly at the edges
        vec2 sh = vUv + d * (uHit * 0.03) * sin(uTime * 40.0);                  // a jolt: the frame swells for a moment
        vec3 c;
        c.r = texture2D(tSrc, sh + d * ca).r; c.g = texture2D(tSrc, sh).g; c.b = texture2D(tSrc, sh - d * ca).b;
        c = clamp(c, vec3(0.0), vec3(64.0)); if (!(abs(c.r) + abs(c.g) + abs(c.b) < uBig)) c = vec3(0.0);
        float aoS = texture2D(tAO, vUv).r; aoS = clamp(aoS, 0.0, 1.0); if (!(abs(aoS) < uBig)) aoS = 1.0;
        c *= mix(1.0, pow(aoS, 1.5), min(uAO, 1.0));
        // v2 look pass: weight the tight level over the wide one, so a bright thing gets a thin hot edge with haze falling
        // off around it, not a flat uniform halo (v1: tB1 + tB2 * 1.3)
        vec3 bl = clamp(texture2D(tB1, vUv).rgb * 1.2 + texture2D(tB2, vUv).rgb * 0.6, vec3(0.0), vec3(64.0)); if (!(abs(bl.r) + abs(bl.g) + abs(bl.b) < uBig)) bl = vec3(0.0);
        c += bl * uBloom;
        float lum = dot(c, vec3(0.299, 0.587, 0.114));
        c = mix(c, vec3(lum), uFear * 0.35);                                     // fear drains colour
        c *= 1.0 + uBreath;
        float vig = smoothstep(1.05 - uFear * 0.4, 0.3 - uFear * 0.2, sqrt(r2) * 1.25);
        c *= mix(0.55 - uFear * 0.25, 1.0, vig);
        gl_FragColor = vec4(max(c, 0.0), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        // film grain, in display space so it stays even; a little stronger in the dark and when afraid.
        // v2 look pass: base 0.02 (v1 0.035), the fear ramp unchanged

        float g = h12(gl_FragCoord.xy + fract(uTime * 7.13) * 917.0) - 0.5;
        float dl = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
        gl_FragColor.rgb += g * (uGrain + uFear * 0.04) * (0.6 + 0.4 * (1.0 - dl));
        if (uAO > 1.5) gl_FragColor = vec4(texture2D(tAO, vUv).rrr, 1.0);   // debug view: post.ao = 2
      }` });

  let W = 1, H = 1, time = 0, fear = 0, fearT = 0, hit = 0;
  const size = new THREE.Vector2();
  function resize() {
    renderer.getDrawingBufferSize(size); W = Math.max(1, size.x); H = Math.max(1, size.y);
    const mw = Math.max(1, Math.round(W * sc)), mh = Math.max(1, Math.round(H * sc)); main.setSize(mw, mh);
    const w1 = Math.max(1, Math.round(mw / div)), h1 = Math.max(1, Math.round(mh / div));
    bA.setSize(w1, h1); bB.setSize(w1, h1); cA.setSize(Math.max(1, w1 >> 1), Math.max(1, h1 >> 1)); cB.setSize(Math.max(1, w1 >> 1), Math.max(1, h1 >> 1));
    comp.uniforms.uRes.value.set(W, H);
    if (useAO) { aoA.setSize(Math.max(1, mw >> 1), Math.max(1, mh >> 1)); aoB.setSize(Math.max(1, mw >> 1), Math.max(1, mh >> 1)); }
  }
  function pass(mat, target) { quad.material = mat; renderer.setRenderTarget(target); renderer.render(pScene, pCam); }
  function blurInto(src, tmp, w, h) {
    blur.uniforms.tSrc.value = src.texture; blur.uniforms.uDir.value.set(1 / w, 0); pass(blur, tmp);
    blur.uniforms.tSrc.value = tmp.texture; blur.uniforms.uDir.value.set(0, 1 / h); pass(blur, src);
  }
  resize();

  const api = { _dbg: { comp, bright, ssao, main, aoA, bA },
    enabled: true,
    ao: useAO ? 0.85 : 0,   // SSAO strength (desktop only)
    render(scene, camera, dt = 1 / 60) {
      if (!api.enabled) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
      renderer.getDrawingBufferSize(size); if (size.x !== W || size.y !== H) resize();
      time += dt; fear += (fearT - fear) * Math.min(1, dt * 2.5); hit = Math.max(0, hit - dt * 2.2);
      renderer.setRenderTarget(main); renderer.render(scene, camera);
      if (useAO) {
        ssao.uniforms.tDepth.value = main.depthTexture; ssao.uniforms.uProj.value.copy(camera.projectionMatrix); ssao.uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
        pass(ssao, aoA); blurInto(aoA, aoB, aoA.width, aoA.height);
        comp.uniforms.tAO.value = aoA.texture; comp.uniforms.uAO.value = api.ao;
      }
      bright.uniforms.tSrc.value = main.texture; pass(bright, bA);
      blurInto(bA, bB, bA.width, bA.height);
      copy.uniforms.tSrc.value = bA.texture; pass(copy, cA);
      blurInto(cA, cB, cA.width, cA.height);
      const u = comp.uniforms;
      u.tSrc.value = main.texture; u.tB1.value = bA.texture; u.tB2.value = cA.texture;
      u.uTime.value = time; u.uFear.value = fear; u.uHit.value = hit;
      u.uBreath.value = (Math.sin(time * 0.7) * 0.5 + 0.5) * 0.03 * fear;   // the exposure creeps with your breathing when afraid
      pass(comp, null);
    },
    setFear(v) { fearT = Math.max(0, Math.min(1, v)); },
    get fear() { return fear; },
    hit(s = 1) { hit = Math.max(hit, Math.min(1, s)); },
    set bloom(v) { comp.uniforms.uBloom.value = v; }, get bloom() { return comp.uniforms.uBloom.value; },
    set grain(v) { comp.uniforms.uGrain.value = v; },
    resize,
    dispose() { for (const t of [main, bA, bB, cA, cB, aoA, aoB]) t.dispose(); for (const m of [bright, blur, copy, comp, ssao]) m.dispose(); quad.geometry.dispose(); },
  };
  return api;
}
