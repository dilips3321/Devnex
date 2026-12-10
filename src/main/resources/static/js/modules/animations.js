/* DEVNEX — GSAP motion helpers (respects reduced motion) */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  const { qsa, prefersReducedMotion } = NS.dom;

  function gsapReady() {
    return Boolean(window.gsap) && !prefersReducedMotion();
  }

  function stagger(selector, options) {
    if (!gsapReady()) return;
    const nodes = qsa(selector);
    if (!nodes.length) return;
    const opts = options || {};
    window.gsap.from(nodes, {
      opacity: 0,
      y: opts.y == null ? 14 : opts.y,
      duration: opts.duration || 0.55,
      stagger: opts.stagger || 0.055,
      delay: opts.delay || 0.04,
      ease: "power3.out",
      clearProps: "transform,opacity",
    });
  }

  function pageIn() {
    if (!gsapReady()) return;
    const header = document.querySelector(".page-header");
    if (header) {
      window.gsap.from(header, { opacity: 0, y: 10, duration: 0.5, ease: "power3.out", clearProps: "all" });
    }
    stagger("[data-anim='card']", { y: 18, stagger: 0.05, delay: 0.08 });
  }

  function revealOnScroll(selector) {
    if (!gsapReady() || !("IntersectionObserver" in window)) return;
    const nodes = qsa(selector || "[data-reveal]");
    if (!nodes.length) return;
    window.gsap.set(nodes, { opacity: 0, y: 24 });
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          window.gsap.to(entry.target, {
            opacity: 1,
            y: 0,
            duration: 0.7,
            ease: "power3.out",
            clearProps: "transform,opacity",
          });
          observer.unobserve(entry.target);
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
    );
    nodes.forEach((node) => observer.observe(node));
  }

  function count(node, value, options) {
    if (!node) return;
    const target = Number(value) || 0;
    if (!gsapReady() || document.hidden) {
      node.textContent = NS.format.number(target) + (options && options.suffix ? options.suffix : "");
      return;
    }
    const suffix = options && options.suffix ? options.suffix : "";
    const finalText = NS.format.number(target) + suffix;
    const state = { value: 0 };
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (node.__devnexCountTween) {
        node.__devnexCountTween.kill();
        node.__devnexCountTween = null;
      }
      node.textContent = finalText;
    };
    const duration = options && options.duration ? options.duration : 0.9;

    if (node.__devnexCountTween) {
      node.__devnexCountTween.kill();
      node.__devnexCountTween = null;
    }
    node.__devnexCountTween = window.gsap.to(state, {
      value: target,
      duration,
      ease: "power2.out",
      onUpdate: () => {
        if (finished) return;
        node.textContent = NS.format.number(Math.round(state.value)) + suffix;
      },
      onComplete: finish,
    });

    // requestAnimationFrame can be throttled in background tabs. Guarantee the
    // final value even if GSAP never receives another tick.
    setTimeout(finish, duration * 1000 + 180);
  }

  function sidebarIn(node) {
    if (!node || !gsapReady()) return;
    window.gsap.from(node, { x: -18, opacity: 0, duration: 0.45, ease: "power3.out", clearProps: "all" });
  }

  function scrollNav() {
    const nav = document.querySelector(".landing-nav");
    if (!nav) return;
    const update = () => {
      nav.classList.toggle("is-scrolled", window.scrollY > 8);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
  }

  NS.anim = { stagger, pageIn, revealOnScroll, count, sidebarIn, scrollNav, gsapReady };
})();
