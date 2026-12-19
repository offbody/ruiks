export function initAiEffects(root, motion) {
  const slides = [...root.querySelectorAll(".ai-grid")];
  const titles = root.querySelectorAll("#effects-title span");
  const progress = root.querySelector(".effects-progress span");
  const counters = slides.map(slide => [...slide.querySelectorAll("strong")].map(node => {
    const label = node.textContent;
    node.setAttribute("aria-label", label);
    return { node, label };
  }));
  let index = 0;
  let inView = false;
  let frame;

  // The bar itself is the clock: pausing it also delays the next scenario.
  const timer = progress.animate(
    [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }],
    { duration: 8000, fill: "both" },
  );
  timer.pause();

  function renderCount() {
    const fraction = Math.min(1, timer.currentTime / 1400);
    const eased = motion.matches ? 1 : 1 - (1 - fraction) ** 3;
    for (const { node, label } of counters[index]) {
      const value = label.replace(/\d+/, n => Math.round(Number(n) * eased));
      if (node.textContent !== value) node.textContent = value;
    }
    if (eased < 1) frame = requestAnimationFrame(renderCount);
  }

  function updatePlayback() {
    cancelAnimationFrame(frame);
    if (!inView || document.hidden) {
      timer.pause();
      return;
    }
    timer.play();
    renderCount();
  }

  function setHidden(hidden) {
    slides[index].setAttribute("aria-hidden", hidden);
    titles[index].setAttribute("aria-hidden", hidden);
  }

  timer.onfinish = () => {
    setHidden(true);
    index = (index + 1) % slides.length;
    setHidden(false);
    timer.currentTime = 0;
    updatePlayback();
  };

  function updateMotion() {
    timer.effect.updateTiming({ easing: motion.matches ? "steps(8)" : "linear" });
    updatePlayback();
  }

  updateMotion();
  motion.addEventListener("change", updateMotion);
  document.addEventListener("visibilitychange", updatePlayback);
  const observer = new IntersectionObserver(([entry]) => {
    inView = entry.intersectionRatio >= .35;
    updatePlayback();
  }, { threshold: .35 });
  observer.observe(root.querySelector(".effects-slides"));
}
