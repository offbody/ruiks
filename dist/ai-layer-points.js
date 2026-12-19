(() => {
  const root = document.querySelector('[data-ai-points]');
  if (!root) return;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const coarsePointer = window.matchMedia('(pointer: coarse)');
  const globe = document.querySelector('[data-hero-globe]');

  // Match the front-facing land dots in hero-globe.js before scroll zoom.
  function heroDotSize() {
    const width = globe?.clientWidth || window.innerWidth;
    const height = globe?.clientHeight || window.innerHeight;
    let diameter = height * 1.08;
    if (window.innerWidth <= 720) diameter = Math.min(height * .57, width * 1.1);
    else if (window.innerWidth <= 1180) diameter = Math.min(height * .91, width * .72);
    return Math.max(2.4, diameter * 1.2 * .0043) * .8;
  }

  const preload = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    preload.disconnect();
    import('./assets/three.module.js')
      .then((THREE) => initAiPoints(THREE))
      .catch(() => root.classList.add('is-unavailable'));
  }, { rootMargin: '900px 0px' });
  preload.observe(root);

  async function initAiPoints(THREE) {
    const response = await fetch('./assets/ai-layer-points.json');
    if (!response.ok) throw new Error('AI point model unavailable');
    const data = await response.json();
    const source = Array.isArray(data.points) ? data.points : [];
    if (source.length < 3) throw new Error('AI point model is empty');

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    renderer.setClearColor(0x000000, 0);
    root.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    camera.position.set(0, 0, 4.8);

    const group = new THREE.Group();
    const baseRotation = { x: -0.1, y: -0.18, z: Math.PI / 4 };
    const pointerRotation = { x: 0, y: 0, z: 0 };
    const targetPointerRotation = { x: 0, y: 0, z: 0 };
    group.rotation.set(baseRotation.x, baseRotation.y, baseRotation.z);
    scene.add(group);

    const positions = new Float32Array(source.length);
    const startPositions = new Float32Array(source.length);
    const delays = new Float32Array(source.length / 3);
    let seed = 20260702;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < source.length; i += 3) {
      positions[i] = source[i];
      positions[i + 1] = source[i + 1];
      positions[i + 2] = source[i + 2];

      const pointIndex = i / 3;
      const direction = random() > 0.5 ? 1 : -1;
      const breath = 1 + random() * 0.18;
      startPositions[i] = ((random() - 0.5) * 6.8 + direction * (1.2 + random() * 1.3)) * breath;
      startPositions[i + 1] = ((random() - 0.5) * 4.6 + 0.12) * breath;
      startPositions[i + 2] = (random() - 0.5) * 3.4;
      delays[pointIndex] = random() * 0.58;
      random(); // Keep the original seeded assembly paths after removing size jitter.
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aStart', new THREE.BufferAttribute(startPositions, 3));
    geometry.setAttribute('aDelay', new THREE.BufferAttribute(delays, 1));

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Vector3() },
        uOpacity: { value: 0.0 },
        uSize: { value: 1 },
        uAssemble: { value: reducedMotion.matches ? 1.0 : 0.0 },
      },
      vertexShader: 'uniform float uSize; uniform float uAssemble; attribute vec3 aStart; attribute float aDelay; void main(){ float p = smoothstep(aDelay, 1.0, uAssemble); p = p * p * (3.0 - 2.0 * p); vec3 assembled = mix(aStart, position, p); vec4 mvPosition = modelViewMatrix * vec4(assembled, 1.0); gl_PointSize = uSize; gl_Position = projectionMatrix * mvPosition; }',
      fragmentShader: 'uniform vec3 uColor; uniform float uOpacity; void main(){ float d = distance(gl_PointCoord, vec2(0.5)); float alpha = 1.0 - smoothstep(0.32, 0.5, d); if (alpha <= 0.01) discard; gl_FragColor = vec4(uColor, alpha * uOpacity); }',
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.NormalBlending,
    });

    // Same display-space colors as the land dots in the globe shader.
    const updateColor = () => {
      const ink = material.uniforms.uColor.value;
      if (document.documentElement.dataset.theme === 'dark') ink.set(1, 1, 1);
      else ink.set(.18, .2, .23);
    };
    updateColor();
    const cloud = new THREE.Points(geometry, material);
    group.add(cloud);

    let frameId = 0;
    let active = true;
    let visible = false;
    let lastTime = performance.now();
    let reveal = 0;
    let assemblyStarted = reducedMotion.matches;
    let assemblyProgress = reducedMotion.matches ? 1 : 0;

    const place = () => {
      const width = root.clientWidth || 1;
      const height = root.clientHeight || 1;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();

      material.uniforms.uSize.value = heroDotSize() * renderer.getPixelRatio();
      // Fit the unit-length model along the background diagonal, cropping the wrists.
      const viewHeight = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      baseRotation.z = Math.atan2(1, camera.aspect * .82);
      group.rotation.z = baseRotation.z + pointerRotation.z;
      group.scale.setScalar(viewHeight * 1.28 / Math.sin(baseRotation.z));
    };

    const requestRender = () => {
      if (!frameId) {
        lastTime = performance.now();
        frameId = requestAnimationFrame(render);
      }
    };

    const observer = new IntersectionObserver((entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
      if (visible) assemblyStarted = true;
      requestRender();
    }, { threshold: 0.12 });
    observer.observe(root.closest('.ai-section') || root);

    const handlePointerMove = (event) => {
      if (coarsePointer.matches || reducedMotion.matches) return;
      const x = (event.clientX / Math.max(1, window.innerWidth)) - 0.5;
      const y = (event.clientY / Math.max(1, window.innerHeight)) - 0.5;
      targetPointerRotation.x = y * -0.11;
      targetPointerRotation.y = x * 0.15;
      targetPointerRotation.z = x * 0.032;
      if (visible || reveal > 0.01) requestRender();
    };

    const resetPointerTilt = () => {
      targetPointerRotation.x = 0;
      targetPointerRotation.y = 0;
      targetPointerRotation.z = 0;
      if (visible || reveal > 0.01) requestRender();
    };

    if (!coarsePointer.matches) {
      window.addEventListener('pointermove', handlePointerMove, { passive: true });
      window.addEventListener('pointerleave', resetPointerTilt, { passive: true });
    }

    const render = (time) => {
      frameId = 0;
      const delta = Math.min(50, time - lastTime);
      lastTime = time;
      const targetReveal = visible ? 1 : 0;
      reveal += (targetReveal - reveal) * (reducedMotion.matches ? 1 : 0.038);

      if (assemblyStarted && assemblyProgress < 1) {
        assemblyProgress = Math.min(1, assemblyProgress + delta / 2850);
      }

      material.uniforms.uOpacity.value = 0.58 * reveal;
      material.uniforms.uAssemble.value = assemblyProgress;

      if (!reducedMotion.matches) {
        pointerRotation.x += (targetPointerRotation.x - pointerRotation.x) * 0.08;
        pointerRotation.y += (targetPointerRotation.y - pointerRotation.y) * 0.08;
        pointerRotation.z += (targetPointerRotation.z - pointerRotation.z) * 0.08;
      }

      group.rotation.set(
        baseRotation.x + pointerRotation.x,
        baseRotation.y + pointerRotation.y,
        baseRotation.z + pointerRotation.z,
      );
      cloud.rotation.set(0, 0, 0);

      renderer.render(scene, camera);
      const pointerSettling = Math.abs(pointerRotation.x - targetPointerRotation.x) + Math.abs(pointerRotation.y - targetPointerRotation.y) + Math.abs(pointerRotation.z - targetPointerRotation.z) > 0.001;
      if (active && visible && !reducedMotion.matches && (reveal < 0.999 || assemblyProgress < 1 || pointerSettling)) {
        frameId = requestAnimationFrame(render);
      }
    };

    const resize = () => {
      place();
      renderer.render(scene, camera);
    };

    place();
    root.classList.add('is-ready');
    renderer.render(scene, camera);
    window.addEventListener('resize', resize, { passive: true });
    new ResizeObserver(resize).observe(root);
    window.addEventListener('ruiks:theme', () => {
      updateColor();
      if (visible) requestRender();
    });
    window.addEventListener('beforeunload', () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerleave', resetPointerTilt);
    });
    document.addEventListener('visibilitychange', () => {
      active = !document.hidden;
      if (active && (visible || reveal > 0.01)) requestRender();
    });
  }
})();
