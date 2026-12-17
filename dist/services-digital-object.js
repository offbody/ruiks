(() => {
  const root = document.querySelector('[data-services-digital]');
  if (!root) return;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const coarsePointer = window.matchMedia('(pointer: coarse)');

  import('./assets/three.module.js')
    .then((THREE) => initServicesDigital(THREE))
    .catch(() => root.classList.add('is-unavailable'));

  function seededRandom(seed) {
    let state = seed >>> 0;
    return () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }

  function rotatePoint(point, rotation) {
    let [x, y, z] = point;
    const cx = Math.cos(rotation.x);
    const sx = Math.sin(rotation.x);
    const cy = Math.cos(rotation.y);
    const sy = Math.sin(rotation.y);
    const cz = Math.cos(rotation.z);
    const sz = Math.sin(rotation.z);

    let y1 = y * cx - z * sx;
    let z1 = y * sx + z * cx;
    y = y1;
    z = z1;

    let x1 = x * cy + z * sy;
    z1 = -x * sy + z * cy;
    x = x1;
    z = z1;

    x1 = x * cz - y * sz;
    y1 = x * sz + y * cz;
    return [x1, y1, z];
  }

  function pushPoint(points, point, size = 1) {
    points.positions.push(point[0], point[1], point[2]);
    points.sizes.push(size);
  }

  function pushLine(points, from, to, steps, size = 1) {
    for (let i = 0; i <= steps; i += 1) {
      const t = i / Math.max(1, steps);
      pushPoint(points, [
        from[0] + (to[0] - from[0]) * t,
        from[1] + (to[1] - from[1]) * t,
        from[2] + (to[2] - from[2]) * t,
      ], size);
    }
  }

  function localToWorld(local, panel) {
    const rotated = rotatePoint([local[0], local[1], 0], panel.rotation);
    return [rotated[0] + panel.position.x, rotated[1] + panel.position.y, rotated[2] + panel.position.z];
  }

  function pushPanelLine(points, panel, from, to, steps, size) {
    pushLine(points, localToWorld(from, panel), localToWorld(to, panel), steps, size);
  }

  function pushPanelRect(points, panel, x, y, w, h, density = 18, size = 1) {
    pushPanelLine(points, panel, [x, y, 0], [x + w, y, 0], Math.max(2, Math.round(w * density)), size);
    pushPanelLine(points, panel, [x + w, y, 0], [x + w, y - h, 0], Math.max(2, Math.round(h * density)), size);
    pushPanelLine(points, panel, [x + w, y - h, 0], [x, y - h, 0], Math.max(2, Math.round(w * density)), size);
    pushPanelLine(points, panel, [x, y - h, 0], [x, y, 0], Math.max(2, Math.round(h * density)), size);
  }

  function addPanel(points, config) {
    const panel = {
      width: config.width,
      height: config.height,
      position: config.position,
      rotation: config.rotation,
    };
    const left = -panel.width / 2;
    const top = panel.height / 2;
    const right = panel.width / 2;
    const bottom = -panel.height / 2;

    pushPanelRect(points, panel, left, top, panel.width, panel.height, 19, 0.92);

    const cols = config.cols || 7;
    const rows = config.rows || 4;
    for (let c = 1; c < cols; c += 1) {
      const x = left + (panel.width / cols) * c;
      pushPanelLine(points, panel, [x, top, 0], [x, bottom, 0], rows * 2, 0.42);
    }
    for (let r = 1; r < rows; r += 1) {
      const y = top - (panel.height / rows) * r;
      pushPanelLine(points, panel, [left, y, 0], [right, y, 0], cols * 2, 0.42);
    }

    (config.blocks || []).forEach((block) => {
      pushPanelRect(points, panel, left + block.x * panel.width, top - block.y * panel.height, block.w * panel.width, block.h * panel.height, 23, block.size || 1.08);
      if (block.lines) {
        for (let i = 0; i < block.lines; i += 1) {
          const y = top - (block.y + block.h * (0.28 + i * 0.22)) * panel.height;
          const x1 = left + (block.x + block.w * 0.16) * panel.width;
          const x2 = left + (block.x + block.w * (0.78 - i * 0.08)) * panel.width;
          pushPanelLine(points, panel, [x1, y, 0], [x2, y, 0], 8, 0.72);
        }
      }
    });

    (config.nodes || []).forEach((node) => {
      const center = [left + node.x * panel.width, top - node.y * panel.height, 0];
      const count = node.count || 18;
      for (let i = 0; i < count; i += 1) {
        const a = (Math.PI * 2 * i) / count;
        const radius = node.r || 0.045;
        pushPoint(points, localToWorld([center[0] + Math.cos(a) * radius, center[1] + Math.sin(a) * radius, 0], panel), node.size || 0.95);
      }
    });
  }

  function createInterfacePoints() {
    const random = seededRandom(202607071);
    const points = { positions: [], sizes: [] };
    addPanel(points, {
      width: 1.5,
      height: 0.86,
      position: { x: -0.05, y: 0.02, z: 0.04 },
      rotation: { x: -0.12, y: -0.52, z: -0.05 },
      cols: 8,
      rows: 4,
      blocks: [
        { x: 0.08, y: 0.14, w: 0.25, h: 0.22, lines: 2, size: 1.02 },
        { x: 0.42, y: 0.12, w: 0.46, h: 0.18, lines: 2, size: 1.06 },
        { x: 0.10, y: 0.52, w: 0.36, h: 0.28, lines: 3, size: 0.98 },
        { x: 0.55, y: 0.50, w: 0.34, h: 0.30, lines: 2, size: 1.08 },
      ],
      nodes: [
        { x: 0.78, y: 0.28, r: 0.038, count: 18, size: 1.05 },
        { x: 0.23, y: 0.82, r: 0.032, count: 16, size: 0.9 },
      ],
    });

    addPanel(points, {
      width: 0.76,
      height: 0.52,
      position: { x: 0.42, y: 0.39, z: -0.16 },
      rotation: { x: -0.06, y: -0.26, z: 0.08 },
      cols: 4,
      rows: 3,
      blocks: [
        { x: 0.12, y: 0.18, w: 0.72, h: 0.18, lines: 1, size: 1 },
        { x: 0.12, y: 0.58, w: 0.30, h: 0.22, lines: 1, size: 0.92 },
        { x: 0.52, y: 0.58, w: 0.30, h: 0.22, lines: 1, size: 0.92 },
      ],
    });

    addPanel(points, {
      width: 0.58,
      height: 0.72,
      position: { x: -0.48, y: -0.20, z: -0.22 },
      rotation: { x: -0.1, y: -0.7, z: 0.1 },
      cols: 3,
      rows: 5,
      blocks: [
        { x: 0.18, y: 0.12, w: 0.64, h: 0.16, lines: 1, size: 0.98 },
        { x: 0.18, y: 0.42, w: 0.64, h: 0.34, lines: 3, size: 0.94 },
      ],
    });

    addPanel(points, {
      width: 1.0,
      height: 0.34,
      position: { x: 0.12, y: -0.52, z: -0.1 },
      rotation: { x: -0.18, y: -0.38, z: -0.02 },
      cols: 5,
      rows: 2,
      blocks: [
        { x: 0.08, y: 0.20, w: 0.20, h: 0.46, lines: 1, size: 0.86 },
        { x: 0.38, y: 0.20, w: 0.20, h: 0.46, lines: 1, size: 0.86 },
        { x: 0.68, y: 0.20, w: 0.20, h: 0.46, lines: 1, size: 0.86 },
      ],
    });

    for (let i = 0; i < 170; i += 1) {
      const x = -0.72 + random() * 1.52;
      const y = -0.62 + random() * 1.2;
      const z = -0.36 + random() * 0.3;
      if (random() > 0.42) pushPoint(points, [x, y, z], 0.38 + random() * 0.22);
    }

    return points;
  }

  async function initServicesDigital(THREE) {
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    renderer.setClearColor(0x000000, 0);
    root.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    camera.position.set(0, 0, 5.4);

    const group = new THREE.Group();
    const baseRotation = { x: -0.08, y: -0.18, z: 0.03 };
    const pointerRotation = { x: 0, y: 0, z: 0 };
    const targetPointerRotation = { x: 0, y: 0, z: 0 };
    const layoutPosition = { x: -0.72, y: 0.98, z: 0 };
    let liftDistance = 0.16;
    group.rotation.set(baseRotation.x, baseRotation.y, baseRotation.z);
    scene.add(group);

    const generated = createInterfacePoints();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(generated.positions), 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(generated.sizes), 1));

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0x2a2e35) },
        uOpacity: { value: 0 },
        uSize: { value: coarsePointer.matches ? 3.8 : 3.1 },
      },
      vertexShader: 'uniform float uSize; attribute float aSize; void main(){ vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_PointSize = uSize * aSize * (0.82 + 0.44 / max(0.1, -mvPosition.z)); gl_Position = projectionMatrix * mvPosition; }',
      fragmentShader: 'uniform vec3 uColor; uniform float uOpacity; void main(){ float d = distance(gl_PointCoord, vec2(0.5)); float alpha = 1.0 - smoothstep(0.28, 0.5, d); if (alpha <= 0.01) discard; gl_FragColor = vec4(uColor, alpha * uOpacity); }',
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.NormalBlending,
    });

    const points = new THREE.Points(geometry, material);
    group.add(points);

    let frameId = 0;
    let visible = false;
    let active = true;
    let reveal = 0;
    let lastTime = performance.now();

    const applyRevealPosition = () => {
      const offset = reducedMotion.matches ? 0 : (1 - reveal) * liftDistance;
      group.position.set(layoutPosition.x, layoutPosition.y - offset, layoutPosition.z);
    };

    const place = () => {
      const width = Math.max(1, root.clientWidth);
      const height = Math.max(1, root.clientHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();

      if (width <= 720) {
        layoutPosition.x = -0.28;
        layoutPosition.y = 0.72;
        layoutPosition.z = 0;
        liftDistance = 0.12;
        group.scale.setScalar(0.56);
        material.uniforms.uSize.value = 3.5;
      } else if (width <= 1180) {
        layoutPosition.x = -0.42;
        layoutPosition.y = 0.84;
        layoutPosition.z = 0;
        liftDistance = 0.14;
        group.scale.setScalar(0.66);
        material.uniforms.uSize.value = 3.2;
      } else {
        layoutPosition.x = -0.86;
        layoutPosition.y = 0.98;
        layoutPosition.z = 0;
        liftDistance = 0.16;
        group.scale.setScalar(0.78);
        material.uniforms.uSize.value = 3.05;
      }
      applyRevealPosition();
    };

    const requestRender = () => {
      if (!frameId) {
        lastTime = performance.now();
        frameId = requestAnimationFrame(render);
      }
    };

    const observer = new IntersectionObserver((entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
      root.classList.toggle('is-visible', visible);
      if (visible || reveal > 0.01) requestRender();
    }, { threshold: 0.12, rootMargin: '8% 0px 8% 0px' });
    observer.observe(root.closest('.services') || root);

    const handlePointerMove = (event) => {
      if (coarsePointer.matches || reducedMotion.matches) return;
      const rect = root.getBoundingClientRect();
      if (event.clientY < rect.top - 120 || event.clientY > rect.bottom + 120) return;
      const x = event.clientX / Math.max(1, window.innerWidth) - 0.5;
      const y = event.clientY / Math.max(1, window.innerHeight) - 0.5;
      targetPointerRotation.x = y * -0.08;
      targetPointerRotation.y = x * 0.12;
      targetPointerRotation.z = x * -0.026;
      requestRender();
    };

    const resetPointer = () => {
      targetPointerRotation.x = 0;
      targetPointerRotation.y = 0;
      targetPointerRotation.z = 0;
      requestRender();
    };

    if (!coarsePointer.matches) {
      window.addEventListener('pointermove', handlePointerMove, { passive: true });
      window.addEventListener('pointerleave', resetPointer, { passive: true });
    }

    const render = (time) => {
      frameId = 0;
      const delta = Math.min(50, time - lastTime);
      lastTime = time;
      const targetReveal = visible ? 1 : 0;
      reveal += (targetReveal - reveal) * (reducedMotion.matches ? 1 : 0.055);

      material.uniforms.uOpacity.value = 0.54 * reveal;
      applyRevealPosition();

      if (!reducedMotion.matches) {
        pointerRotation.x += (targetPointerRotation.x - pointerRotation.x) * 0.07;
        pointerRotation.y += (targetPointerRotation.y - pointerRotation.y) * 0.07;
        pointerRotation.z += (targetPointerRotation.z - pointerRotation.z) * 0.07;
        group.rotation.y += delta * 0.000018 * reveal;
      }

      group.rotation.x += (baseRotation.x + pointerRotation.x - group.rotation.x) * 0.048;
      group.rotation.z += (baseRotation.z + pointerRotation.z - group.rotation.z) * 0.048;
      group.rotation.y += (baseRotation.y + pointerRotation.y - group.rotation.y) * 0.032;

      renderer.render(scene, camera);
      const settling = Math.abs(targetPointerRotation.x - pointerRotation.x) + Math.abs(targetPointerRotation.y - pointerRotation.y) + Math.abs(targetPointerRotation.z - pointerRotation.z) > 0.001;
      if (active && (visible || reveal > 0.01 || settling)) frameId = requestAnimationFrame(render);
    };

    const resize = () => {
      place();
      renderer.render(scene, camera);
    };

    place();
    root.classList.add('is-ready');
    renderer.render(scene, camera);
    window.addEventListener('resize', resize, { passive: true });
    document.addEventListener('visibilitychange', () => {
      active = !document.hidden;
      if (active && (visible || reveal > 0.01)) requestRender();
    });
    window.addEventListener('beforeunload', () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerleave', resetPointer);
      observer.disconnect();
    });
  }

})();
