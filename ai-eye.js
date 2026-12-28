import * as THREE from "./assets/three.module.js";

const host = document.querySelector(".ai-eye");
const load = new IntersectionObserver(([entry]) => {
  if (!entry.isIntersecting) return;
  load.disconnect();
  init().catch(() => { host.hidden = true; });
}, { rootMargin: "400px" });
load.observe(host);

async function init() {
  // Adapted iris paths from blueyard.com/webgl/models/eye.glb.
  // Each sample stores normalized XY, progress along the strand and a phase.
  const response = await fetch("./assets/ai-iris.bin");
  if (!response.ok) throw new Error("Missing iris paths");
  const raw = new Uint16Array(await response.arrayBuffer());
  // Subdivide only the inner bend. Pulse tracks use the same samples as the fibres.
  const bendLength = .4;
  const refined = new Uint16Array(raw.length * 2);
  let end = 0;
  for (let i = 0; i < raw.length; i += 4) {
    if (i && raw[i + 2] !== 0 && raw[i - 2] < bendLength * 65535) {
      for (let k = 0; k < 4; k++) refined[end++] = (raw[i - 4 + k] + raw[i + k]) >> 1;
    }
    for (let k = 0; k < 4; k++) refined[end++] = raw[i + k];
  }
  const samples = refined.subarray(0, end);
  const data = new THREE.InterleavedBuffer(samples, 4);
  const positions = new THREE.InterleavedBufferAttribute(data, 3, 0, true);
  const phases = new THREE.InterleavedBufferAttribute(data, 1, 3, true);
  const indices = [];
  const tracks = [];
  let strand = 0;
  for (let i = 1; i < samples.length / 4; i++) {
    if (samples[i * 4 + 2] === 0) {
      strand++;
      continue;
    }
    indices.push(i - 1, i);
    if (strand % 4 === 0) tracks.push(i - 1);
  }

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  const camera = new THREE.OrthographicCamera(-1.04, 1.04, 1.04, -1.04, .1, 10);
  camera.position.z = 3;
  const scene = new THREE.Scene();
  const eye = new THREE.Group();
  scene.add(eye);
  const uniforms = {
    time: { value: 0 },
    ink: { value: new THREE.Vector3() },
    pixel: { value: 1 },
    density: { value: 1 },
    texel: { value: 0 },
  };
  const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 96), new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `
      varying vec3 local, view;
      void main() {
        local = position;
        view = normalMatrix * normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform vec3 ink;
      uniform float time;
      varying vec3 local, view;
      float hex(vec2 p) {
        vec2 cell = vec2(1., 1.73205);
        vec2 a = mod(p, cell) - cell * .5;
        vec2 b = mod(p + cell * .5, cell) - cell * .5;
        vec2 q = abs(dot(a,a) < dot(b,b) ? a : b);
        return .5 - max(q.x, dot(q, vec2(.5, .866025)));
      }
      void main() {
        vec3 n = normalize(local);
        float facing = max(0., normalize(view).z);
        float angle = acos(clamp(n.z, -1., 1.));
        vec2 uv = n.xy * angle / max(.001, length(n.xy));
        float d = hex(uv * 14.);
        float width = max(.001, fwidth(d));
        float line = (1. - smoothstep(0., width, d)) * (1. - smoothstep(.16, .45, width));
        // Travel outwards from the iris, including on touch screens.
        float wave = .5 + .5 * cos(6. * (angle - .6) - 2.4 * time);
        float pulse = wave * wave * wave;
        float halo = 1. - smoothstep(0., min(.23, width * 5.), d);
        float mesh = smoothstep(.55, 1.16, angle) * (.46 + .35 * (1. - facing));
        float alpha = mesh * (line * (1. + pulse) + halo * pulse * .52);
        gl_FragColor = vec4(ink, alpha);
      }`,
  }));
  eye.add(shell);

  // Curve the inner ends back into a recessed pupil, keeping its centre clear.
  for (const dots of [false, true]) {
    const paths = dots ? new THREE.BufferGeometry() : new THREE.InstancedBufferGeometry();
    if (!dots) paths.instanceCount = 5;
    paths.setAttribute("position", positions);
    paths.setAttribute("strand", phases);
    paths.setIndex(dots ? tracks : indices);
    if (dots) {
      const next = new THREE.InterleavedBuffer(samples.subarray(4), 4);
      paths.setAttribute("nextPoint", new THREE.InterleavedBufferAttribute(next, 3, 0, true));
    }
    const material = new THREE.ShaderMaterial({
      defines: dots ? { PARTICLES: 1 } : {},
      uniforms, transparent: true, depthWrite: false,
      vertexShader: `
        uniform float time, pixel, density;
        attribute float strand;
        #ifdef PARTICLES
          attribute vec3 nextPoint;
        #else
          uniform float texel;
          const vec2 offsets[5] = vec2[5](vec2(0.), vec2(1.,0.), vec2(-1.,0.), vec2(0.,1.), vec2(0.,-1.));
        #endif
        varying float alpha;
        void main() {
          float phase = strand;
          float pulse = fract(time * .29 + phase);
          vec3 samplePoint = position;
          #ifdef PARTICLES
            // Only the segment containing the pulse draws a point, between samples.
            if (pulse < position.z || pulse >= nextPoint.z) {
              gl_Position = vec4(2., 2., 2., 1.);
              gl_PointSize = 1.;
              return;
            }
            samplePoint = mix(position, nextPoint, (pulse - position.z) / (nextPoint.z - position.z));
          #endif
          float t = samplePoint.z;
          vec2 xy = samplePoint.xy * 2. - 1.;
          float inner = 1. - smoothstep(0., .38, t);
          // Keep the original uneven tips and vary the lip in small radial groups.
          float angle = atan(xy.y, xy.x) + inner * .23 * (phase - .5);
          float edge = .006 * sin(11. * angle + .7) + .004 * sin(23. * angle);
          float radius = length(xy) - inner * (.042 - edge + .012 * (phase - .5));
          radius *= 1. + .045 * sin(time * 1.3) * (1. - t);
          xy = vec2(cos(angle), sin(angle)) * radius;
          // Start inside the pupil on a slope and meet the sphere tangentially.
          float u = min(t / ${bendLength}, 1.);
          float depth = (.105 + .018 * phase) * pow(1. - u, 3.) * (1. + 1.65 * u);
          vec3 point = vec3(xy, sqrt(max(0., 1. - dot(xy,xy))) - depth);
          float front = smoothstep(.0, .23, (normalMatrix * point).z);
          float light = 1. - smoothstep(0., .09, abs(t - pulse));
          alpha = density * front * (.12 + phase * .31 + light * .38) * (1. - smoothstep(.44, 1.05, t));
          #ifdef PARTICLES
            alpha = front * smoothstep(.06, .24, t) * (1. - smoothstep(.91, 1., t));
            gl_PointSize = pixel * (2.8 + phase * 2.2);
          #endif
          gl_Position = projectionMatrix * modelViewMatrix * vec4(point, 1.);
          #ifndef PARTICLES
            // Five weighted samples soften only the fibres, not the travelling dots.
            gl_Position.xy += offsets[gl_InstanceID] * texel * pixel * .95;
            float weight = gl_InstanceID == 0 ? .4 : .15;
            alpha = 1. - pow(1. - alpha, weight);
          #endif
        }`,
      fragmentShader: `
        uniform vec3 ink;
        varying float alpha;
        void main() {
          gl_FragColor = vec4(ink, alpha);
          #ifdef PARTICLES
            gl_FragColor.a *= 1. - smoothstep(.28, .5, length(gl_PointCoord - .5));
          #endif
        }`,
    });
    const layer = dots ? new THREE.Points(paths, material) : new THREE.LineSegments(paths, material);
    layer.frustumCulled = false;
    layer.renderOrder = dots ? 2 : 1;
    eye.add(layer);
  }
  host.append(renderer.domElement);
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const target = new THREE.Vector2();
  const gaze = new THREE.Vector2();
  let visible = false;
  let frame = 0;
  let last = 0;
  function draw(now) {
    frame = 0;
    if (!visible || document.hidden) return;
    const dt = Math.min((now - last) / 1000, .1);
    last = now;
    if (!motion.matches) uniforms.time.value += dt;
    const t = uniforms.time.value;
    gaze.lerp(target, 1 - Math.exp(-dt * 4));
    eye.rotation.set(-.48 + gaze.y + .032 * Math.sin(t * .62), -.65 + gaze.x + .05 * Math.sin(t * .44), .08);
    renderer.render(scene, camera);
    if (!motion.matches) schedule();
  }
  function schedule() {
    if (!frame && visible && !document.hidden) frame = requestAnimationFrame(draw);
  }
  function resize() {
    const size = host.clientWidth;
    if (!size) return;
    uniforms.pixel.value = Math.min(2, window.devicePixelRatio, 2048 / size);
    uniforms.density.value = Math.min(1, size * uniforms.pixel.value / 530);
    renderer.setPixelRatio(uniforms.pixel.value);
    renderer.setSize(size, size, false);
    uniforms.texel.value = 2 / renderer.domElement.width;
    schedule();
  }
  function theme() {
    const ink = getComputedStyle(host).getPropertyValue("--ink-rgb").split(",").map(n => Number(n) / 255);
    uniforms.ink.value.fromArray(ink);
    schedule();
  }
  const backdrop = host.parentElement;
  window.addEventListener("pointermove", e => {
    if (!visible || motion.matches || e.pointerType !== "mouse") return;
    target.set((e.clientX / innerWidth - .5) * .24, (e.clientY / innerHeight - .5) * .3);
  });
  document.addEventListener("pointerleave", () => target.set(0, 0));
  motion.addEventListener("change", schedule);
  document.addEventListener("visibilitychange", schedule);
  new ResizeObserver(resize).observe(host);
  new MutationObserver(theme).observe(document.documentElement, { attributeFilter: ["data-theme"] });
  new IntersectionObserver(entries => {
    // Resizing and restoring scroll can queue both an exit and a re-entry.
    visible = entries.at(-1).isIntersecting;
    schedule();
  }).observe(backdrop);
  theme();
  resize();
}
