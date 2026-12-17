(() => {
  const root = document.querySelector("[data-hero-globe]");
  if (!root) return;

  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const coarsePointerQuery = window.matchMedia("(pointer: coarse)");

  import("./assets/three.module.js")
    .then((THREE) => initGlobe(THREE, root, reducedMotionQuery, coarsePointerQuery))
    .catch(() => {
      root.classList.add("is-unavailable");
      window.__ruixGlobeReady = true;
      window.dispatchEvent(new CustomEvent("ruix:globe-ready"));
    });

  function initGlobe(THREE, container, reducedMotion, coarsePointer) {
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    camera.position.set(0, 0, 5.15);

    const frontRotation = { x: -0.18, y: -0.22, z: 0.06 };
    const globe = new THREE.Group();
    globe.rotation.set(frontRotation.x, frontRotation.y, frontRotation.z);
    scene.add(globe);

    const baseCount = coarsePointer.matches ? 720 : 1680;
    const landCount = coarsePointer.matches ? 620 : 1480;
    const assemblyItems = [];
    const russiaOutline = createRussiaOutline(THREE);
    const addCloud = (cloud) => {
      assemblyItems.push(cloud.userData.assembly);
      globe.add(cloud);
    };

    addCloud(createPointCloud(THREE, baseCount, 1.42, () => true, 0x2a2e35, 0.28, coarsePointer.matches ? 0.032 : 0.024, 0.72));
    addCloud(createPointCloud(THREE, landCount, 1.435, landMask, 0x3f4853, 0.68, coarsePointer.matches ? 0.044 : 0.034, 0.5));
    globe.add(russiaOutline.group);

    scene.add(new THREE.AmbientLight(0xffffff, 1.8));

    const heroSection = container.closest(".hero");
    const servicePreviewSection = document.querySelector("#service-preview");
    const casesSection = document.querySelector("#cases");
    const casesTitle = casesSection?.querySelector(".section-top h2, h2");
    const scrollState = { target: 0, current: 0, entry: 0, exit: 0 };
    let entryStart = 0;
    let exitEnd = 0;
    let viewport = 1;
    let heroOpacity = 1;
    let spin = 0;

    const placeGlobe = () => {
      const visibleHeight = 2 * Math.tan((camera.fov * Math.PI / 180) / 2) * camera.position.z;
      const visibleWidth = visibleHeight * camera.aspect;
      const width = window.innerWidth;
      let centerX = 0.766;
      let centerY = 0.651;

      let globeScale = 1.15;

      if (width <= 720) {
        centerX = 0.99;
        centerY = 0.605;
        globeScale = 1.04;
      } else if (width <= 1180) {
        centerX = 0.86;
        centerY = 0.63;
        globeScale = 1.1;
      }

      const entryEase = scrollState.entry;
      const exitEase = scrollState.exit * scrollState.exit;
      const takeoverScale = width <= 720 ? 1.2 : width <= 1180 ? 1.34 : 1.58;
      const takeoverX = width <= 720 ? 0.95 : width <= 1180 ? 0.84 : 0.78;
      const takeoverY = width <= 720 ? 0.58 : width <= 1180 ? 0.56 : 0.55;
      centerX = lerp(centerX, takeoverX, entryEase);
      centerY = lerp(centerY, takeoverY, entryEase) - exitEase * 0.64;
      globeScale = lerp(globeScale, takeoverScale, entryEase);

      globe.scale.setScalar(globeScale);
      globe.position.set((centerX - 0.5) * visibleWidth, -(centerY - 0.5) * visibleHeight, 0);
    };

    const resize = () => {
      const width = Math.max(1, container.clientWidth);
      const height = Math.max(1, container.clientHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();

    };

    let frameId = 0;

    let lastTime = performance.now();
    let assemblyStarted = false;
    let assemblyStart = 0;
    let assemblyComplete = false;
    const assemblyDuration = reducedMotion.matches ? 1 : coarsePointer.matches ? 1500 : 2300;
    const assemblyDelay = reducedMotion.matches ? 0 : coarsePointer.matches ? 300 : 560;

    const startAssembly = () => {
      if (assemblyStarted) return;
      assemblyStarted = true;
      container.classList.add("is-assembling");
      assemblyStart = performance.now();
      if (reducedMotion.matches) {
        assemblyItems.forEach((item) => setAssemblyProgress(item, 1));
        assemblyComplete = true;
        setRussiaOutlineOpacity(russiaOutline, 1);
        container.classList.add("is-assembled");
      }
      requestRender();
    };

    function requestRender() {
      if (!document.hidden && !frameId) frameId = requestAnimationFrame(render);
    }

    const render = (time = performance.now()) => {
      frameId = 0;
      if (document.hidden) return;
      const delta = Math.max(0, Math.min(50, time - lastTime));
      lastTime = time;

      // One time-based response for wheel steps, touch and trackpad input.
      const remaining = scrollState.target - scrollState.current;
      if (remaining !== 0) {
        scrollState.current += Math.abs(remaining) < 0.25
          ? remaining
          : remaining * (1 - Math.exp(-delta / 85));
        updateTransition();
      }
      if (scrollState.exit === 1) return;

      if (assemblyStarted && !assemblyComplete) {
        const elapsed = time - assemblyStart;
        let done = true;
        assemblyItems.forEach((item) => {
          const itemDone = updateAssembly(item, elapsed, assemblyDuration, assemblyDelay);
          if (!itemDone) done = false;
        });
        assemblyComplete = done;
        const outlineProgress = Math.max(0, Math.min(1, (elapsed - assemblyDuration * 0.62) / 760));
        setRussiaOutlineOpacity(russiaOutline, easeOutExpo(outlineProgress));
        if (done) container.classList.add("is-assembled");
      }

      if (!reducedMotion.matches && assemblyStarted) {
        if (scrollState.entry === 0) spin += delta * 0.000085;
        globe.rotation.y = frontRotation.y + angleDelta(0, spin) * (1 - scrollState.entry);
      }

      renderer.render(scene, camera);
      if (scrollState.current !== scrollState.target ||
          (assemblyStarted && !reducedMotion.matches && (!assemblyComplete || scrollState.entry === 0))) {
        requestRender();
      }
    };

    const updateTransition = () => {
      const { current } = scrollState;
      const entry = THREE.MathUtils.smoothstep(current, entryStart, entryStart + viewport * 0.9);
      const exit = exitEnd ? THREE.MathUtils.smoothstep(current, exitEnd - viewport * 0.58, exitEnd) : 0;
      scrollState.entry = entry;
      scrollState.exit = exit;
      const opacity = lerp(heroOpacity, 0.46, THREE.MathUtils.smoothstep(entry, 0, 0.5));
      container.style.opacity = (opacity * (1 - exit)).toFixed(4);
      container.style.setProperty("--globe-blur", (9 * (entry + exit)).toFixed(3) + "px");
      setRussiaOutlineTone(russiaOutline, Math.min(1, entry * 1.08 + exit * 0.24));
      placeGlobe();
    };

    const scrollTarget = () => THREE.MathUtils.clamp(window.scrollY, 0, exitEnd);
    const onScroll = () => {
      const target = scrollTarget();
      if (target === scrollState.target) return;
      scrollState.target = target;
      requestRender();
    };

    const measure = () => {
      viewport = Math.max(1, window.innerHeight);
      heroOpacity = parseFloat(getComputedStyle(container).getPropertyValue("--globe-opacity"));
      exitEnd = 0;
      if (heroSection && servicePreviewSection && casesSection && !reducedMotion.matches) {
        entryStart = Math.max(0, servicePreviewSection.offsetTop - viewport);
        // Ignore the heading's animated reveal when measuring its resting position.
        const title = casesTitle || casesSection;
        let center = title.offsetHeight / 2;
        for (let node = title; node; node = node.offsetParent) center += node.offsetTop;
        exitEnd = Math.max(0, center - viewport * 0.5);
      }
      scrollState.target = scrollTarget();
      scrollState.current = Math.min(scrollState.current, exitEnd);
      updateTransition();
    };

    resize();
    measure();
    scrollState.current = scrollState.target;
    updateTransition();
    render();
    window.__ruixGlobeReady = true;
    window.dispatchEvent(new CustomEvent("ruix:globe-ready"));

    if (window.__ruixPreloaderComplete) {
      startAssembly();
    } else {
      window.addEventListener("ruix:preloader-complete", startAssembly, { once: true });
      window.setTimeout(startAssembly, 2800);
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    const refresh = () => {
      resize();
      measure();
      requestRender();
    };
    window.addEventListener("resize", refresh, { passive: true });
    const layoutObserver = new ResizeObserver(() => {
      measure();
      requestRender();
    });
    [heroSection, servicePreviewSection, casesTitle].forEach((section) => {
      if (section) layoutObserver.observe(section);
    });
    document.addEventListener("visibilitychange", requestRender);
    reducedMotion.addEventListener?.("change", () => {
      lastTime = performance.now();
      if (reducedMotion.matches) {
        assemblyItems.forEach((item) => setAssemblyProgress(item, 1));
        assemblyComplete = true;
        setRussiaOutlineOpacity(russiaOutline, 1);
        container.classList.add("is-assembled");
      }
      refresh();
    });
  }

  function createPointCloud(THREE, count, radius, predicate, color, opacity, size, delaySpread = 0.6) {
    const positions = [];
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    let accepted = 0;
    let i = 0;

    while (accepted < count && i < count * 24) {
      const y = 1 - (i / Math.max(1, count * 1.72 - 1)) * 2;
      const radial = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = i * goldenAngle;
      const x = Math.cos(theta) * radial;
      const z = Math.sin(theta) * radial;
      const lat = Math.asin(y);
      const lon = Math.atan2(z, x);
      i += 1;

      if (!predicate(lat, lon, accepted)) continue;
      const ripple = 1 + Math.sin(lon * 2.7 + lat * 3.4) * 0.012;
      positions.push(x * radius * ripple, y * radius * ripple, z * radius * ripple);
      accepted += 1;
    }

    return createAnimatedPoints(THREE, positions, color, opacity, size, delaySpread);
  }

  function createAnimatedPoints(THREE, positions, color, opacity, size, delaySpread) {
    const targetPositions = new Float32Array(positions);
    const startPositions = new Float32Array(targetPositions.length);
    const delays = new Float32Array(targetPositions.length / 3);
    const visiblePositions = new Float32Array(targetPositions.length);

    for (let i = 0; i < targetPositions.length; i += 3) {
      const pointIndex = i / 3;
      const screenX = (seededNoise(pointIndex * 7.91) - 0.5) * 10.2 - 2.62;
      const screenY = (seededNoise(pointIndex * 5.31) - 0.5) * 6.2 + 0.34;
      const screenZ = (seededNoise(pointIndex * 9.73) - 0.5) * 4.2;
      const breath = 1 + seededNoise(pointIndex * 14.19) * 0.22;

      startPositions[i] = screenX * breath;
      startPositions[i + 1] = screenY * breath;
      startPositions[i + 2] = screenZ;
      visiblePositions[i] = startPositions[i];
      visiblePositions[i + 1] = startPositions[i + 1];
      visiblePositions[i + 2] = startPositions[i + 2];
      delays[pointIndex] = seededNoise(pointIndex * 11.43) * delaySpread;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(visiblePositions, 3));
    const material = new THREE.PointsMaterial({
      color,
      size,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    const points = new THREE.Points(geometry, material);
    points.userData.assembly = { geometry, material, targetOpacity: opacity, targetPositions, startPositions, delays };
    return points;
  }

  function updateAssembly(item, elapsed, duration, delaySpread) {
    const positions = item.geometry.attributes.position.array;
    let done = true;
    let maxProgress = 0;
    for (let i = 0; i < positions.length; i += 3) {
      const pointIndex = i / 3;
      const delay = item.delays[pointIndex] * delaySpread;
      const raw = Math.max(0, Math.min(1, (elapsed - delay) / duration));
      const eased = easeOutExpo(raw);
      maxProgress = Math.max(maxProgress, raw);
      if (raw < 1) done = false;
      positions[i] = item.startPositions[i] + (item.targetPositions[i] - item.startPositions[i]) * eased;
      positions[i + 1] = item.startPositions[i + 1] + (item.targetPositions[i + 1] - item.startPositions[i + 1]) * eased;
      positions[i + 2] = item.startPositions[i + 2] + (item.targetPositions[i + 2] - item.startPositions[i + 2]) * eased;
    }
    item.material.opacity = item.targetOpacity * easeOutExpo(Math.min(1, maxProgress * 1.4));
    item.geometry.attributes.position.needsUpdate = true;
    return done;
  }

  function setAssemblyProgress(item, progress) {
    const positions = item.geometry.attributes.position.array;
    const eased = easeOutExpo(progress);
    for (let i = 0; i < positions.length; i += 3) {
      positions[i] = item.startPositions[i] + (item.targetPositions[i] - item.startPositions[i]) * eased;
      positions[i + 1] = item.startPositions[i + 1] + (item.targetPositions[i + 1] - item.startPositions[i + 1]) * eased;
      positions[i + 2] = item.startPositions[i + 2] + (item.targetPositions[i + 2] - item.startPositions[i + 2]) * eased;
    }
    item.material.opacity = item.targetOpacity * eased;
    item.geometry.attributes.position.needsUpdate = true;
  }

  function easeOutExpo(value) {
    return value >= 1 ? 1 : 1 - Math.pow(2, -10 * value);
  }

  function easeInOutCubic(value) {
    const t = Math.max(0, Math.min(1, value));
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function angleDelta(from, to) {
    return Math.atan2(Math.sin(to - from), Math.cos(to - from));
  }

  function seededNoise(value) {
    return Math.abs(Math.sin(value * 12.9898) * 43758.5453) % 1;
  }

  const RUSSIA_OUTLINE_RINGS = [[[143.648,50.748],[144.654,48.976],[143.174,49.307],[142.559,47.862],[143.533,46.837],[143.505,46.138],[142.748,46.741],[142.092,45.967],[141.907,46.806],[142.018,47.78],[141.904,48.859],[142.136,49.615],[142.18,50.952],[141.594,51.935],[141.683,53.302],[142.607,53.762],[142.21,54.225],[142.655,54.366],[142.915,53.705],[143.261,52.741],[143.235,51.757],[143.648,50.748]],[[22.731,54.328],[20.892,54.313],[19.661,54.426],[19.888,54.866],[21.268,55.19],[22.316,55.015],[22.758,54.857],[22.651,54.583],[22.731,54.328]],[[-175.014,66.584],[-174.34,66.336],[-174.572,67.062],[-171.857,66.913],[-169.9,65.977],[-170.891,65.541],[-172.53,65.438],[-172.555,64.461],[-172.955,64.253],[-173.892,64.283],[-174.654,64.631],[-175.984,64.923],[-176.207,65.357],[-177.223,65.52],[-178.36,65.391],[-178.903,65.74],[-178.686,66.112],[-179.884,65.875],[-179.433,65.404],[-180,64.98],[-180,68.964],[-177.55,68.2],[-174.928,67.206],[-175.014,66.584]],[[180,70.832],[178.903,70.781],[178.725,71.099],[180,71.516],[180,70.832]],[[-178.694,70.893],[-180,70.832],[-180,71.516],[-179.872,71.558],[-179.024,71.556],[-177.578,71.269],[-177.664,71.133],[-178.694,70.893]],[[143.604,73.212],[142.088,73.205],[140.038,73.317],[139.863,73.37],[140.812,73.765],[142.062,73.858],[143.483,73.475],[143.604,73.212]],[[150.732,75.084],[149.576,74.689],[147.977,74.778],[146.119,75.173],[146.358,75.497],[148.222,75.346],[150.732,75.084]],[[145.086,75.563],[144.3,74.82],[140.614,74.848],[138.955,74.611],[136.974,75.262],[137.512,75.949],[138.831,76.137],[141.472,76.093],[145.086,75.563]],[[57.536,70.72],[56.945,70.633],[53.677,70.763],[53.412,71.207],[51.602,71.475],[51.456,72.015],[52.478,72.229],[52.444,72.775],[54.428,73.628],[53.508,73.75],[55.902,74.627],[55.632,75.081],[57.869,75.609],[61.17,76.252],[64.498,76.439],[66.211,76.81],[68.157,76.94],[68.852,76.545],[68.181,76.234],[64.637,75.738],[61.584,75.261],[58.477,74.309],[56.987,73.333],[55.419,72.371],[55.623,71.541],[57.536,70.72]],[[106.97,76.974],[107.24,76.48],[108.154,76.723],[111.077,76.71],[113.332,76.222],[114.134,75.848],[113.885,75.328],[112.779,75.032],[110.151,74.477],[109.4,74.18],[110.64,74.04],[112.119,73.788],[113.02,73.977],[113.53,73.335],[113.969,73.595],[115.568,73.753],[118.776,73.588],[119.02,73.12],[123.201,72.971],[123.258,73.735],[125.38,73.56],[126.976,73.565],[128.591,73.039],[129.052,72.399],[128.46,71.98],[129.716,71.193],[131.289,70.787],[132.254,71.836],[133.858,71.386],[135.562,71.655],[137.498,71.348],[138.234,71.628],[139.87,71.488],[139.148,72.416],[140.468,72.849],[149.5,72.2],[150.351,71.606],[152.969,70.842],[157.007,71.031],[158.998,70.867],[159.83,70.453],[159.709,69.722],[160.941,69.437],[162.279,69.642],[164.052,69.668],[165.94,69.472],[167.836,69.583],[169.578,68.694],[170.817,69.014],[170.008,69.653],[170.453,70.097],[173.644,69.817],[175.724,69.877],[178.6,69.4],[180,68.964],[180,64.98],[179.993,64.974],[178.707,64.535],[177.411,64.608],[178.313,64.076],[178.908,63.252],[179.37,62.983],[179.486,62.569],[179.228,62.304],[177.364,62.522],[174.569,61.769],[173.68,61.653],[172.15,60.95],[170.698,60.336],[170.331,59.882],[168.9,60.574],[166.295,59.789],[165.84,60.16],[164.877,59.732],[163.539,59.869],[163.217,59.211],[162.017,58.243],[162.053,57.839],[163.192,57.615],[163.058,56.159],[162.13,56.122],[161.701,55.286],[162.117,54.855],[160.369,54.344],[160.022,53.203],[158.531,52.959],[158.231,51.943],[156.79,51.011],[156.42,51.7],[155.992,53.159],[155.434,55.381],[155.914,56.768],[156.758,57.365],[156.81,57.832],[158.364,58.056],[160.151,59.315],[161.872,60.343],[163.67,61.141],[164.474,62.551],[163.258,62.466],[162.658,61.642],[160.121,60.544],[159.302,61.774],[156.721,61.434],[154.218,59.758],[155.044,59.145],[152.812,58.884],[151.266,58.781],[151.338,59.504],[149.784,59.656],[148.545,59.164],[145.487,59.336],[142.198,59.04],[138.958,57.088],[135.126,54.73],[136.702,54.604],[137.193,53.977],[138.165,53.755],[138.805,54.255],[139.902,54.19],[141.345,53.09],[141.379,52.239],[140.597,51.24],[140.513,50.046],[140.062,48.447],[138.555,47],[138.22,46.308],[136.862,45.144],[135.515,43.989],[134.869,43.398],[133.537,42.811],[132.906,42.798],[132.278,43.285],[130.936,42.553],[130.78,42.22],[130.64,42.395],[130.634,42.903],[131.145,42.93],[131.289,44.112],[131.025,44.968],[131.883,45.321],[133.097,45.144],[133.77,46.117],[134.112,47.212],[134.501,47.578],[135.026,48.478],[133.374,48.183],[132.507,47.789],[130.987,47.79],[130.582,48.73],[129.398,49.441],[127.657,49.76],[127.287,50.74],[126.939,51.354],[126.564,51.784],[125.946,52.793],[125.068,53.161],[123.571,53.459],[122.246,53.432],[121.003,53.251],[120.177,52.754],[120.726,52.516],[120.738,51.964],[120.182,51.644],[119.279,50.583],[119.288,50.143],[117.879,49.511],[116.679,49.889],[115.486,49.805],[114.962,50.14],[114.362,50.248],[112.898,49.544],[111.581,49.378],[110.662,49.13],[109.402,49.293],[108.475,49.283],[107.868,49.794],[106.889,50.274],[105.887,50.406],[104.622,50.275],[103.677,50.09],[102.256,50.511],[102.065,51.26],[100.889,51.517],[99.982,51.634],[98.861,52.047],[97.826,51.011],[98.232,50.422],[97.26,49.726],[95.814,49.977],[94.816,50.013],[94.148,50.481],[93.104,50.495],[92.235,50.802],[90.714,50.332],[88.806,49.471],[87.751,49.297],[87.36,49.215],[86.829,49.827],[85.541,49.693],[85.116,50.117],[84.416,50.311],[83.935,50.889],[83.383,51.069],[81.946,50.812],[80.568,51.388],[80.036,50.865],[77.801,53.404],[76.525,54.177],[76.891,54.491],[74.385,53.547],[73.426,53.49],[73.509,54.036],[72.224,54.377],[71.18,54.133],[70.865,55.17],[69.068,55.385],[68.169,54.97],[65.667,54.601],[65.179,54.354],[61.437,54.006],[60.978,53.665],[61.7,52.98],[60.74,52.72],[60.927,52.448],[59.968,51.96],[61.588,51.273],[61.337,50.799],[59.933,50.842],[59.642,50.545],[58.363,51.064],[56.778,51.044],[55.717,50.622],[54.533,51.026],[52.329,51.719],[50.767,51.693],[48.702,50.605],[48.578,49.875],[47.549,50.455],[46.752,49.356],[47.044,49.152],[46.466,48.394],[47.315,47.716],[48.057,47.744],[48.695,47.076],[48.593,46.561],[49.101,46.399],[48.645,45.806],[47.676,45.641],[46.682,44.609],[47.591,43.66],[47.493,42.987],[48.584,41.809],[47.987,41.406],[47.816,41.151],[47.373,41.22],[46.686,41.827],[46.405,41.861],[45.776,42.092],[45.47,42.503],[44.538,42.712],[43.931,42.555],[43.756,42.741],[42.394,43.22],[40.922,43.382],[40.077,43.553],[39.955,43.435],[38.68,44.28],[37.539,44.657],[36.675,45.245],[37.403,45.405],[38.233,46.241],[37.674,46.637],[39.148,47.045],[39.121,47.263],[38.224,47.102],[38.255,47.546],[38.771,47.826],[39.738,47.899],[39.896,48.232],[39.675,48.784],[40.081,49.307],[40.069,49.601],[38.595,49.926],[38.011,49.916],[37.393,50.384],[36.626,50.226],[35.356,50.577],[35.378,50.774],[35.022,51.208],[34.225,51.256],[34.142,51.566],[34.392,51.769],[33.753,52.335],[32.716,52.238],[32.412,52.289],[32.159,52.061],[31.786,52.102],[31.54,52.742],[31.305,53.074],[31.498,53.167],[32.305,53.133],[32.694,53.351],[32.406,53.618],[31.731,53.794],[31.791,53.975],[31.384,54.157],[30.758,54.812],[30.972,55.082],[30.874,55.551],[29.896,55.789],[29.372,55.67],[29.23,55.918],[28.177,56.169],[27.855,56.759],[27.77,57.244],[27.288,57.475],[27.717,57.792],[27.42,58.725],[28.132,59.301],[27.981,59.475],[29.118,60.028],[28.07,60.504],[30.211,61.78],[31.14,62.358],[31.516,62.868],[30.036,63.553],[30.445,64.204],[29.544,64.949],[30.218,65.806],[29.055,66.944],[29.977,67.698],[28.446,68.365],[28.592,69.065],[29.4,69.157],[31.101,69.558],[32.133,69.906],[33.775,69.301],[36.514,69.063],[40.292,67.932],[41.06,67.457],[41.126,66.792],[40.016,66.266],[38.383,66],[33.919,66.76],[33.184,66.633],[34.815,65.9],[34.879,65.436],[34.944,64.414],[36.231,64.109],[37.013,63.85],[37.142,64.335],[36.54,64.764],[37.176,65.143],[39.593,64.521],[40.436,64.764],[39.763,65.497],[42.093,66.476],[43.016,66.419],[43.95,66.069],[44.532,66.756],[43.698,67.352],[44.188,67.951],[43.453,68.571],[46.25,68.25],[46.821,67.69],[45.555,67.567],[45.562,67.01],[46.349,66.668],[47.894,66.885],[48.139,67.522],[50.228,67.999],[53.717,68.857],[54.472,68.808],[53.486,68.201],[54.726,68.097],[55.443,68.439],[57.317,68.466],[58.802,68.881],[59.941,68.278],[61.078,68.941],[60.03,69.52],[60.55,69.85],[63.504,69.547],[64.888,69.235],[68.512,68.092],[69.181,68.616],[68.164,69.144],[68.135,69.356],[66.93,69.455],[67.26,69.929],[66.725,70.709],[66.695,71.029],[68.54,71.934],[69.196,72.843],[69.94,73.04],[72.588,72.776],[72.796,72.22],[71.848,71.409],[72.47,71.09],[72.792,70.391],[72.565,69.021],[73.668,68.408],[73.239,67.74],[71.28,66.32],[72.423,66.173],[72.821,66.533],[73.921,66.789],[74.187,67.284],[75.052,67.76],[74.469,68.329],[74.936,68.989],[73.842,69.071],[73.602,69.628],[74.4,70.632],[73.101,71.447],[74.891,72.121],[74.659,72.832],[75.158,72.855],[75.684,72.301],[75.289,71.336],[76.359,71.153],[75.903,71.874],[77.577,72.267],[79.652,72.32],[81.5,71.75],[80.611,72.583],[80.511,73.648],[82.25,73.85],[84.655,73.806],[86.822,73.937],[86.01,74.46],[87.167,75.116],[88.316,75.144],[90.26,75.64],[92.901,75.773],[93.234,76.047],[95.86,76.14],[96.678,75.915],[98.923,76.447],[100.76,76.43],[101.035,76.862],[101.991,77.288],[104.352,77.698],[106.067,77.374],[104.705,77.127],[106.97,76.974]],[[105.075,78.307],[99.438,77.921],[101.265,79.234],[102.086,79.346],[102.838,79.281],[105.372,78.713],[105.075,78.307]],[[51.136,80.547],[49.794,80.415],[48.894,80.34],[48.755,80.175],[47.586,80.01],[46.503,80.247],[47.072,80.559],[44.847,80.59],[46.799,80.772],[48.318,80.784],[48.523,80.515],[49.097,80.754],[50.04,80.919],[51.523,80.7],[51.136,80.547]],[[99.94,78.881],[97.758,78.756],[94.973,79.045],[93.313,79.427],[92.545,80.144],[91.181,80.341],[93.778,81.025],[95.941,81.25],[97.884,80.747],[100.187,79.78],[99.94,78.881]]];

  function createRussiaOutline(THREE) {
    const positions = buildGeoJsonOutlinePositions(RUSSIA_OUTLINE_RINGS, 1.522);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));

    const baseColor = new THREE.Color(0x000000);
    const scrollColor = new THREE.Color(0x3d424a);
    const pointMaterial = new THREE.PointsMaterial({
      color: baseColor,
      size: 0.038,
      map: createCirclePointTexture(THREE),
      transparent: true,
      opacity: 0,
      alphaTest: 0.12,
      depthTest: false,
      depthWrite: false,
    });

    const group = new THREE.Group();
    group.add(new THREE.Points(geometry.clone(), pointMaterial));

    return { group, materials: [pointMaterial], targetOpacity: [0.72], baseColor, scrollColor };
  }

  function setRussiaOutlineTone(outline, progress) {
    const amount = easeInOutCubic(Math.max(0, Math.min(1, progress)));
    outline.materials.forEach((material) => {
      if (!material.color) return;
      material.color.copy(outline.baseColor).lerp(outline.scrollColor, amount);
    });
  }

  function createCirclePointTexture(THREE) {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, 64, 64);
    context.beginPath();
    context.arc(32, 32, 27, 0, Math.PI * 2);
    context.fillStyle = "#ffffff";
    context.fill();
    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    return texture;
  }

  function setRussiaOutlineOpacity(outline, progress) {
    outline.materials.forEach((material, index) => {
      material.opacity = outline.targetOpacity[index] * progress;
    });
  }

  function buildGeoJsonOutlinePositions(rings, radius) {
    const positions = [];
    rings.forEach((ring) => {
      for (let i = 0; i < ring.length - 1; i += 1) {
        const [fromLon, fromLat] = ring[i];
        const [toLon, toLat] = ring[i + 1];
        if (isAntimeridianSeamSegment(fromLon, toLon)) continue;
        const lonDelta = shortestLongitudeDelta(fromLon, toLon);
        const delta = Math.hypot(lonDelta, toLat - fromLat);
        const steps = Math.max(1, Math.ceil(delta / 2.5));
        for (let step = 0; step < steps; step += 1) {
          const a = step / steps;
          const b = (step + 1) / steps;
          positions.push(...semanticRussiaVector(lerpLongitude(fromLon, toLon, a), lerp(fromLat, toLat, a), radius));
          positions.push(...semanticRussiaVector(lerpLongitude(fromLon, toLon, b), lerp(fromLat, toLat, b), radius));
        }
      }
    });
    return positions;
  }

  function isAntimeridianSeamSegment(from, to) {
    const fromAbs = Math.abs(Math.abs(from) - 180);
    const toAbs = Math.abs(Math.abs(to) - 180);
    return fromAbs < 0.001 && toAbs < 0.001;
  }

  function shortestLongitudeDelta(from, to) {
    return ((to - from + 540) % 360) - 180;
  }

  function lerpLongitude(from, to, progress) {
    return from + shortestLongitudeDelta(from, to) * progress;
  }

  function lerp(from, to, progress) {
    return from + (to - from) * progress;
  }

  function semanticRussiaVector(lonDeg, latDeg, radius) {
    const centerLon = 92;
    const normalizedLon = ((lonDeg - centerLon + 540) % 360) - 180;
    const x = Math.max(-0.9, Math.min(0.9, normalizedLon / 108)) * radius * 1.0;
    const y = Math.max(-0.78, Math.min(0.78, (latDeg - 60) / 34)) * radius * 0.56 - radius * 0.02;
    const z = Math.sqrt(Math.max(0, radius * radius - x * x - y * y));
    return [x, y, z];
  }

  function lonLatToVector(lonDeg, latDeg, radius) {
    const lon = lonDeg * Math.PI / 180;
    const lat = latDeg * Math.PI / 180;
    const cosLat = Math.cos(lat);
    return [
      Math.cos(lon) * cosLat * radius,
      Math.sin(lat) * radius,
      Math.sin(lon) * cosLat * radius,
    ];
  }

  function landMask(lat, lon, index) {
    const jitter = seededNoise(index * 17.29) * 0.13 - 0.065;
    const edge = seededNoise(index * 23.41) * 0.11;
    const continentValue = Math.max(
      continent(lon, lat, -1.95, 0.78, 0.64, 0.38, -0.22), // North America
      continent(lon, lat, -2.55, 1.08, 0.26, 0.18, 0.1), // Alaska
      continent(lon, lat, -1.46, 0.35, 0.34, 0.18, -0.58), // Mexico and Central America
      continent(lon, lat, -1.1, -0.42, 0.3, 0.72, 0.14), // South America
      continent(lon, lat, -0.72, 1.2, 0.24, 0.16, -0.12), // Greenland
      continent(lon, lat, 0.22, 0.86, 0.38, 0.22, 0.08), // Europe
      continent(lon, lat, 0.42, 0.08, 0.42, 0.62, -0.06), // Africa
      continent(lon, lat, 1.38, 0.78, 0.9, 0.4, -0.1), // Asia
      continent(lon, lat, 1.22, 0.25, 0.2, 0.25, 0.34), // India
      continent(lon, lat, 1.78, 0.05, 0.34, 0.22, -0.36), // Southeast Asia
      continent(lon, lat, 2.34, -0.44, 0.34, 0.2, 0.05), // Australia
      continent(lon, lat, 0.84, -1.36, 0.28, 0.12, 0), // Antarctica hint
      continent(lon, lat, 0.82, -0.34, 0.11, 0.18, -0.16), // Madagascar
      islandChain(lon, lat, 2.22, 0.0, 0.42, 0.17, index), // Pacific islands
    );

    const coastlineNoise =
      Math.sin(lon * 12.2 + lat * 8.4) * 0.055 +
      Math.cos(lon * 7.6 - lat * 13.1) * 0.04 +
      jitter;

    const polarFade = Math.abs(lat) > 1.38 ? -0.34 : 0;
    return continentValue + coastlineNoise + polarFade > 0.42 + edge;
  }

  function continent(lon, lat, centerLon, centerLat, radiusLon, radiusLat, tilt = 0) {
    const dx = wrapLongitude(lon - centerLon);
    const dy = lat - centerLat;
    const cos = Math.cos(tilt);
    const sin = Math.sin(tilt);
    const x = dx * cos - dy * sin;
    const y = dx * sin + dy * cos;
    const value = 1 - (x * x) / (radiusLon * radiusLon) - (y * y) / (radiusLat * radiusLat);
    return value;
  }

  function islandChain(lon, lat, centerLon, centerLat, radiusLon, radiusLat, index) {
    const chain = continent(lon, lat, centerLon, centerLat, radiusLon, radiusLat, -0.5);
    const dotted = Math.sin(index * 1.73) * 0.18 + Math.cos(lon * 18 + lat * 7) * 0.12;
    return chain + dotted - 0.72;
  }

  function wrapLongitude(value) {
    let wrapped = value;
    while (wrapped < -Math.PI) wrapped += Math.PI * 2;
    while (wrapped > Math.PI) wrapped -= Math.PI * 2;
    return wrapped;
  }
})();
