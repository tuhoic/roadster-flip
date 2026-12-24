// ---------- GLSL (ShaderMaterial, GLSL1 syntax; three.js converts for WebGL2) ----------
const GLSL_NOISE = /* glsl */`
float hash13(vec3 p){ p = fract(p*0.1031); p += dot(p, p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float vnoise(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  float n000=hash13(i), n100=hash13(i+vec3(1,0,0)), n010=hash13(i+vec3(0,1,0)), n110=hash13(i+vec3(1,1,0));
  float n001=hash13(i+vec3(0,0,1)), n101=hash13(i+vec3(1,0,1)), n011=hash13(i+vec3(0,1,1)), n111=hash13(i+vec3(1,1,1));
  return mix(mix(mix(n000,n100,f.x),mix(n010,n110,f.x),f.y), mix(mix(n001,n101,f.x),mix(n011,n111,f.x),f.y), f.z);
}
float fbm(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*vnoise(p); p*=2.03; a*=0.5; } return s; }
`;

const SH = {
  // fullscreen quad
  quadVert: /* glsl */`
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,

  // bright pass (input is linear HDR scene, output exposure-scaled highlights)
  brightFrag: /* glsl */`
    uniform sampler2D tSrc; uniform float uExposure; uniform float uThreshold; uniform vec2 uTexel;
    varying vec2 vUv;
    void main(){
      vec3 c = vec3(0.0);
      c += texture2D(tSrc, vUv + uTexel*vec2(-0.5,-0.5)).rgb;
      c += texture2D(tSrc, vUv + uTexel*vec2( 0.5,-0.5)).rgb;
      c += texture2D(tSrc, vUv + uTexel*vec2(-0.5, 0.5)).rgb;
      c += texture2D(tSrc, vUv + uTexel*vec2( 0.5, 0.5)).rgb;
      c *= 0.25 * uExposure;
      c = min(c, vec3(60.0));
      float l = max(max(c.r, c.g), c.b);
      float k = max(l - uThreshold, 0.0); k = k*k/(k + 0.6);
      gl_FragColor = vec4(c * (k / max(l, 1e-4)), 1.0);
    }`,

  // separable 9-tap gaussian (linear-sampled)
  blurFrag: /* glsl */`
    uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tSrc, vUv).rgb * 0.2270270270;
      c += texture2D(tSrc, vUv + uDir*1.3846153846).rgb * 0.3162162162;
      c += texture2D(tSrc, vUv - uDir*1.3846153846).rgb * 0.3162162162;
      c += texture2D(tSrc, vUv + uDir*3.2307692308).rgb * 0.0702702703;
      c += texture2D(tSrc, vUv - uDir*3.2307692308).rgb * 0.0702702703;
      gl_FragColor = vec4(c, 1.0);
    }`,

  // final: exposure, bloom, chromatic aberration, grade, vignette, grain, ACES, sRGB
  compositeFrag: /* glsl */`
    uniform sampler2D tScene, tB1, tB2, tB3, tB4;
    uniform float uExposure, uBloom, uTime, uCA, uGrain, uVig, uFlash;
    uniform vec2 uRes;
    varying vec2 vUv;
    vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
    float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
    vec3 toSRGB(vec3 c){ return mix(c*12.92, 1.055*pow(c, vec3(1.0/2.4))-0.055, step(0.0031308, c)); }
    void main(){
      vec2 dc = vUv - 0.5;
      float r2 = dot(dc*vec2(uRes.x/uRes.y,1.0), dc*vec2(uRes.x/uRes.y,1.0));
      vec2 off = dc * uCA * (0.25 + r2);
      vec3 col;
      col.r = texture2D(tScene, vUv - off).r;
      col.g = texture2D(tScene, vUv).g;
      col.b = texture2D(tScene, vUv + off).b;
      col *= uExposure;
      vec3 bl = texture2D(tB1, vUv).rgb*0.45 + texture2D(tB2, vUv).rgb*0.55 + texture2D(tB3, vUv).rgb*0.7 + texture2D(tB4, vUv).rgb*0.9;
      col += bl * uBloom;
      // veiling glare: a little of the widest bloom lifts the whole frame
      col += texture2D(tB4, vec2(0.5)).rgb * 0.02 + uFlash;
      // sodium/LED night grade: cool shadows, neutral highlights
      float l = dot(col, vec3(0.2126,0.7152,0.0722));
      col = mix(col, col*vec3(0.80,0.93,1.20), (1.0 - smoothstep(0.0, 0.35, l))*0.55);
      col = col*0.985 + vec3(0.0016,0.0019,0.0026);   // broadcast black lift
      col = aces(col);
      float v = smoothstep(1.05, 0.25, length(dc*vec2(1.0, uRes.y/uRes.x)*vec2(1.25,1.9)));
      col *= mix(1.0, v, uVig);
      float g = h12(gl_FragCoord.xy + fract(uTime*13.17)*vec2(417.3, 231.9)) + h12(gl_FragCoord.xy*1.7 + fract(uTime*7.31)*vec2(93.1, 711.3)) - 1.0;
      col += g * uGrain * (0.35 + 0.65*(1.0 - smoothstep(0.0, 0.6, l)));
      gl_FragColor = vec4(toSRGB(clamp(col, 0.0, 1.0)), 1.0);
    }`,

  // night sky dome
  skyVert: /* glsl */`
    varying vec3 vDir;
    void main(){ vDir = normalize((modelMatrix * vec4(position,1.0)).xyz - cameraPosition);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  skyFrag: /* glsl */`
    uniform float uScale; varying vec3 vDir;
    ${GLSL_NOISE}
    void main(){
      vec3 d = normalize(vDir);
      float el = d.y;
      vec3 zen = vec3(0.0012, 0.0016, 0.0032);
      vec3 hor = vec3(0.0105, 0.0072, 0.0050);
      float az = atan(d.x, d.z);
      float waco = exp(-pow((az - 0.9)/0.55, 2.0)) * 0.9 + 0.35;  // town glow to the north-east
      vec3 c = mix(hor*waco, zen, smoothstep(-0.02, 0.35, el));
      // thin high clouds lit from below
      float cl = fbm(vec3(d.xz/(0.25+max(el,0.02))*2.2, 0.0));
      c += vec3(0.0040,0.0030,0.0024) * smoothstep(0.55, 0.9, cl) * smoothstep(0.0, 0.08, el) * (1.0 - smoothstep(0.1, 0.6, el)) * waco;
      // stars (sparse, light-polluted sky)
      vec3 sp = d*420.0; vec3 ci = floor(sp); float hs = hash13(ci);
      float star = step(0.9965, hs) * smoothstep(0.42, 0.0, length(fract(sp)-0.5));
      c += vec3(0.020,0.021,0.024) * star * smoothstep(0.08, 0.4, el) * (0.4 + 0.6*hash13(ci+7.0));
      if (el < 0.0) c = hor*waco*0.35;
      gl_FragColor = vec4(c * uScale, 1.0);
    }`,

  // cold-gas particles: instanced camera-facing quads, lit by spotlights with forward scattering
  gasVert: /* glsl */`
    attribute vec3 iPos; attribute vec4 iData;   // size, alpha, rotation, type+seed
    uniform vec3 uLPos[5]; uniform vec3 uLDir[5]; uniform vec3 uLCol[5]; uniform vec2 uLCone[5];
    uniform vec3 uAmb; uniform float uGain;
    varying vec2 vUv; varying vec3 vCol; varying float vA; varying float vSeed; varying float vType;
    float hg(float c, float g){ float g2=g*g; return (1.0-g2)/(12.566*pow(max(1.0+g2-2.0*g*c, 1e-3),1.5)); }
    void main(){
      float size = iData.x;
      vType = floor(iData.w); vSeed = fract(iData.w);
      vec3 V = normalize(cameraPosition - iPos);
      vec3 col = uAmb;
      for(int i=0;i<5;i++){
        vec3 L = uLPos[i] - iPos; float d2 = max(dot(L,L), 1.0); vec3 Ln = L*inversesqrt(d2);
        float cone = smoothstep(uLCone[i].x, uLCone[i].y, dot(-Ln, uLDir[i]));
        float ph = 0.0796*0.55 + hg(dot(-Ln, V), 0.6)*0.45;
        col += uLCol[i] * cone * ph / d2;
      }
      vec3 tint = vType > 1.5 ? vec3(0.95,0.82,0.66) : vec3(0.97,0.99,1.0);
      vCol = col * uGain * tint;
      vA = iData.y;
      vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
      float r = iData.z; vec2 c = position.xy;
      mv.xy += vec2(c.x*cos(r) - c.y*sin(r), c.x*sin(r) + c.y*cos(r)) * size;
      vUv = position.xy + 0.5;
      gl_Position = projectionMatrix * mv;
      if (size <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    }`,
  gasFrag: /* glsl */`
    uniform sampler2D tPuff;
    varying vec2 vUv; varying vec3 vCol; varying float vA; varying float vSeed; varying float vType;
    void main(){
      float cell = floor(vSeed*4.0);
      vec2 uv = (vUv + vec2(mod(cell,2.0), floor(cell/2.0))) * 0.5;
      float a = texture2D(tPuff, uv).a * vA;
      if (a < 0.002) discard;
      gl_FragColor = vec4(vCol * a, a);   // premultiplied
    }`,

  // volumetric floodlight beams (additive cone shells)
  beamVert: /* glsl */`
    varying vec3 vW; varying vec3 vN;
    void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * w; }`,
  beamFrag: /* glsl */`
    uniform vec3 uApex; uniform vec3 uDir; uniform float uLen; uniform vec3 uCol; uniform float uTime;
    varying vec3 vW; varying vec3 vN;
    ${GLSL_NOISE}
    void main(){
      vec3 V = normalize(cameraPosition - vW);
      float t = clamp(dot(vW - uApex, uDir) / uLen, 0.0, 1.0);
      float edge = pow(abs(dot(normalize(vN), V)), 2.2);
      float n = 0.55 + 0.45*fbm(vW*0.18 + vec3(0.0, uTime*0.05, uTime*0.11));
      float fall = pow(1.0 - t, 1.6) * smoothstep(0.0, 0.04, t) / (1.0 + t*6.0);
      float ground = smoothstep(0.0, 3.0, vW.y);
      gl_FragColor = vec4(uCol * edge * fall * n * ground, 0.0);
    }`,

  // out-of-focus background lights (bokeh discs sized by circle of confusion)
  bokehVert: /* glsl */`
    attribute vec3 iPos; attribute vec4 iCol;  // rgb intensity, blink phase
    uniform float uFocusDist, uFocal, uFNum, uFilmH, uViewH, uTime, uFogD;
    varying vec2 vUv; varying vec3 vCol;
    void main(){
      vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
      float d = -mv.z;
      float f = uFocal * 0.001;
      float coc = (f*f/uFNum) * abs(d - uFocusDist) / (d * max(uFocusDist - f, 0.01));  // metres on sensor
      float px = max(coc / (uFilmH*0.001) * uViewH, 2.2);                              // diameter in px
      float sizeW = px * 2.0 * d / (projectionMatrix[1][1] * uViewH);   // world diameter giving px pixels
      float blink = iCol.a < 0.0 ? 1.0 : step(0.5, fract(uTime*0.75 + iCol.a));
      float fog = exp(-pow(uFogD*d, 2.0));
      float energy = 2.2*2.2 / (px*px);    // same total light spread over a larger disc
      vCol = iCol.rgb * blink * fog * energy;
      mv.xy += position.xy * sizeW * 0.5;
      vUv = position.xy;
      gl_Position = projectionMatrix * mv;
    }`,
  bokehFrag: /* glsl */`
    varying vec2 vUv; varying vec3 vCol;
    void main(){
      float r = length(vUv);
      if (r > 1.0) discard;
      float disc = smoothstep(1.0, 0.86, r) * (0.82 + 0.18*smoothstep(0.55, 0.95, r));
      gl_FragColor = vec4(vCol * disc, 0.0);
    }`,
};
