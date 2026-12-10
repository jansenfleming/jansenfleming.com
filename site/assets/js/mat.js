/*
 * Sunlit cutting mat background.
 * Grid, rulers and figures are drawn once per resize with Canvas 2D into a
 * texture; a WebGL2 shader adds slatted-blind light and leaf shadows.
 * Colours come from CSS custom properties (--mat, --sun, --sun-strength).
 * Reduced motion: one still frame. No WebGL2: CSS grid fallback stays visible.
 */
(function () {
  "use strict";

  var canvas = document.getElementById("mat");
  if (!canvas) return;
  var gl = canvas.getContext("webgl2", { antialias: false, alpha: false });
  var ink = document.createElement("canvas");
  var ctx = ink.getContext("2d");
  var root = document.documentElement;
  if (!gl || !ctx) { root.classList.add("no-webgl"); canvas.remove(); return; }

  var VS = "#version 300 es\nin vec2 aPos; out vec2 vUv;\nvoid main(){ vUv = aPos*0.5+0.5; gl_Position = vec4(aPos,0.0,1.0); }";
  var FS = [
    "#version 300 es",
    "precision highp float;",
    "in vec2 vUv; out vec4 outColor;",
    "uniform sampler2D uInk; uniform vec2 uResolution; uniform float uTime;",
    "uniform vec3 uMat; uniform vec3 uSun; uniform float uIntensity;",
    "float hash(vec2 p){ vec3 p3=fract(vec3(p.xyx)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }",
    "float noise(vec2 p){ vec2 i=floor(p),f=fract(p); vec2 u=f*f*(3.0-2.0*f);",
    "  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y); }",
    "float fbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<4;i++){ s+=a*noise(p); p=p*2.03+17.1; a*=0.5; } return s/0.9375; }",
    "float sunlight(vec2 p,float t){",
    "  float a=-0.72+0.03*sin(t*0.19)+0.015*sin(t*0.47+1.3);",
    "  vec2 dir=vec2(cos(a),sin(a)); vec2 nrm=vec2(-dir.y,dir.x);",
    "  float along=dot(p,dir), across=dot(p,nrm);",
    "  float pen=0.55+0.45*noise(vec2(along*0.9+4.0,t*0.03));",
    "  float s=across*3.1+0.25*sin(t*0.11)+t*0.012;",
    "  float band=sin(6.2831853*s)+0.45*sin(6.2831853*s*0.43+1.7);",
    "  float slats=smoothstep(-pen,pen,band+0.15);",
    "  vec2 wind=vec2(t*0.03+0.05*sin(t*0.37),0.04*sin(t*0.23)+0.02*sin(t*0.83));",
    "  float f=fbm(p*1.6+wind)*0.7+fbm(p*2.8-wind*1.4+9.0)*0.3;",
    "  float leaves=mix(0.3,1.0,smoothstep(0.36,0.6,f));",
    "  float pool=0.45+0.55*smoothstep(-1.1,0.7,dot(p,vec2(-0.55,0.83))+0.12*sin(t*0.05));",
    "  return slats*leaves*pool;",
    "}",
    "void main(){",
    "  vec2 frag=vUv*uResolution; float m=min(uResolution.x,uResolution.y);",
    "  vec2 p=(frag-0.5*uResolution)/m; float t=uTime; vec2 texel=1.0/uResolution;",
    "  vec4 ink=texture(uInk,vUv);",
    "  float glow=0.25*(texture(uInk,vUv+vec2(2,0)*texel).r+texture(uInk,vUv-vec2(2,0)*texel).r+texture(uInk,vUv+vec2(0,2)*texel).r+texture(uInk,vUv-vec2(0,2)*texel).r);",
    "  float grain=hash(floor(frag))-0.5; float mottle=fbm(p*5.0+3.1)-0.5;",
    "  vec3 mat=uMat*(1.0+grain*0.06+mottle*0.14); mat*=mix(1.0,0.6,ink.g);",
    "  float L=sunlight(p,t)*uIntensity;",
    "  vec3 sky=vec3(0.5,0.66,0.74);",
    "  vec3 col=mat*(sky*0.95+uSun*L*1.3);",
    "  col+=uMat*uSun*vec3(0.9,1.15,0.6)*L*0.55;",
    "  col=mix(col,vec3(0.78,0.85,0.82)+uSun*L*0.5,ink.r*0.92);",
    "  col+=vec3(0.8)*glow*(0.05+0.12*L);",
    "  col=1.0-exp(-col*1.2); vec2 v=vUv-0.5; col*=1.0-0.35*dot(v,v);",
    "  col=pow(col,vec3(1.0/2.2)); col+=(hash(frag+fract(t)*91.7)-0.5)/255.0;",
    "  outColor=vec4(col,1.0);",
    "}"
  ].join("\n");

  function shader(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; }
  var prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { root.classList.add("no-webgl"); canvas.remove(); return; }
  gl.useProgram(prog);

  gl.bindVertexArray(gl.createVertexArray());
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  var aPos = gl.getAttribLocation(prog, "aPos");
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  var tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);

  function U(n) { return gl.getUniformLocation(prog, n); }
  var uRes = U("uResolution"), uTime = U("uTime"), uMat = U("uMat"), uSun = U("uSun"), uI = U("uIntensity");
  gl.uniform1i(U("uInk"), 0);

  function toLinear(hex) {
    var h = String(hex).trim().replace("#", "");
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (!/^[0-9a-f]{6}$/i.test(h)) return [0, 0, 0];
    return [0, 2, 4].map(function (i) { return Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2); });
  }
  var theme;
  function readTheme() {
    var cs = getComputedStyle(root);
    theme = {
      mat: toLinear(cs.getPropertyValue("--mat")),
      sun: toLinear(cs.getPropertyValue("--sun")),
      strength: parseFloat(cs.getPropertyValue("--sun-strength")) || 1
    };
  }

  function drawInk(w, h, dpr, unit) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "lighter";
    var b = Math.min(30, Math.max(16, Math.round(unit * 0.72))), iw = w - 2 * b, ih = h - 2 * b;
    if (iw <= 0 || ih <= 0) return;
    ctx.fillStyle = "#0f0";
    ctx.fillRect(0, 0, w, b); ctx.fillRect(0, h - b, w, b); ctx.fillRect(0, b, b, ih); ctx.fillRect(w - b, b, b, ih);
    function fit(s) { var c = Math.max(1, Math.round(s / Math.max(4, unit))); return { count: c, step: s / c }; }
    var gx = fit(iw), gy = fit(ih);
    function X(i) { return b + i * gx.step; }
    function Y(j) { return h - b - j * gy.step; }
    function snap(v, lw) { return (Math.round(v * dpr) + (lw * dpr) % 2 / 2) / dpr; }
    function line(x0, y0, x1, y1) { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
    ctx.strokeStyle = "#f00"; ctx.fillStyle = "#f00";
    [false, true].forEach(function (major) {
      ctx.lineWidth = major ? 2 : 1; ctx.globalAlpha = major ? 0.92 : 0.2;
      var i, x, y;
      for (i = 0; i <= gx.count; i++) { if ((i % 5 === 0 || i === gx.count) !== major) continue; x = snap(X(i), ctx.lineWidth); line(x, b, x, h - b); }
      for (i = 0; i <= gy.count; i++) { if ((i % 5 === 0 || i === gy.count) !== major) continue; y = snap(Y(i), ctx.lineWidth); line(b, y, w - b, y); }
    });
    ctx.save(); ctx.beginPath(); ctx.rect(b, b, iw, ih); ctx.clip();
    ctx.lineWidth = 1.25; ctx.globalAlpha = 0.85;
    var n = Math.max(gx.count, gy.count); line(X(0), Y(0), X(n), Y(n));
    ctx.restore();
    var st = Math.min(gx.step, gy.step), every = st >= 22 ? 1 : st >= 11 ? 2 : 5, mid = b * 0.42;
    ctx.lineWidth = 1;
    ctx.font = "500 " + Math.round(b * 0.36) + "px system-ui, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    var i, len, p;
    for (i = 0; i <= gx.count; i++) {
      p = snap(X(i), 1); len = b * (i % 5 === 0 ? 0.36 : 0.2);
      ctx.globalAlpha = 0.9; line(p, b, p, b - len); line(p, h - b, p, h - b + len);
      if (i % every === 0) { ctx.globalAlpha = 0.8; ctx.fillText(String(i), X(i), mid); ctx.fillText(String(i), X(i), h - mid); }
    }
    for (i = 0; i <= gy.count; i++) {
      p = snap(Y(i), 1); len = b * (i % 5 === 0 ? 0.36 : 0.2);
      ctx.globalAlpha = 0.9; line(b, p, b - len, p); line(w - b, p, w - b + len, p);
      if (i % every === 0) { ctx.globalAlpha = 0.8; ctx.fillText(String(i), mid, Y(i)); ctx.fillText(String(i), w - mid, Y(i)); }
    }
    ctx.globalAlpha = 1;
  }

  var dirty = true;
  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    var w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
    var unit = w < 640 ? 26 : 34;
    canvas.width = ink.width = Math.round(w * dpr);
    canvas.height = ink.height = Math.round(h * dpr);
    drawInk(w, h, dpr, unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, ink);
    gl.viewport(0, 0, canvas.width, canvas.height);
    dirty = false;
  }

  var T0 = 40, sim = T0;
  function render() {
    if (dirty) resize();
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uTime, sim);
    gl.uniform3fv(uMat, theme.mat);
    gl.uniform3fv(uSun, theme.sun);
    gl.uniform1f(uI, theme.strength);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  var motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var dark = window.matchMedia("(prefers-color-scheme: dark)");
  var raf = 0, last = 0, acc = 0, FRAME = 1 / 30;

  function frame(now) {
    raf = requestAnimationFrame(frame);
    var dt = Math.min(0.1, (now - (last || now)) / 1000);
    last = now; acc += dt;
    if (acc < FRAME) return;
    sim += acc; acc = 0;
    render();
  }
  function start() {
    cancelAnimationFrame(raf); raf = 0; last = 0;
    if (motion.matches) render();
    else raf = requestAnimationFrame(frame);
  }

  readTheme();
  start();
  root.classList.add("has-mat");

  window.addEventListener("resize", function () { dirty = true; if (motion.matches) render(); });
  motion.addEventListener("change", start);
  dark.addEventListener("change", function () { readTheme(); render(); });
  canvas.addEventListener("webglcontextlost", function (e) { e.preventDefault(); cancelAnimationFrame(raf); root.classList.add("no-webgl"); });
})();
