(() => {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  const body = document.body;
  const lerp = (a, b, n) => a + (b - a) * n;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const has = (x) => !!x && (x.length === undefined || x.length > 0);
  // sessionStorage can throw in some private-browsing modes
  const store = {
    get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { sessionStorage.setItem(k, v); } catch {} },
  };

  body.classList.add("is-loading");
  // hide the native pointer only now that the custom cursor is running
  if (finePointer) document.documentElement.classList.add("has-cursor");

  // tell screen-reader users which links open a new tab
  document.querySelectorAll('a[target="_blank"]').forEach((a) => {
    const s = document.createElement("span");
    s.className = "sr-only";
    s.textContent = " (opens in a new tab)";
    a.appendChild(s);
  });

  /* ------------------------------------------------------------------
     Motion: GSAP + ScrollTrigger + ScrollToPlugin drive every animation.
     If GSAP fails to load, A.* jumps straight to each end state so the
     site still works, just without motion.
     ------------------------------------------------------------------ */
  const G = window.gsap || null;
  const ST = (G && window.ScrollTrigger) || null;
  if (G) {
    G.registerPlugin(...[window.ScrollTrigger, window.ScrollToPlugin].filter(Boolean));
    G.defaults({ ease: "expo.out", duration: 0.7 });
    // reduced motion: every tween finishes (practically) at once
    if (reduceMotion) G.globalTimeline.timeScale(1000);
  }

  const applyEnd = (targets, v) => {
    if (!targets) return;
    const list =
      typeof targets === "string" ? [...document.querySelectorAll(targets)]
      : targets instanceof Element ? [targets]
      : [...targets];
    list.forEach((el) => {
      const s = el.style;
      const t = [];
      if (v.xPercent != null || v.yPercent != null) t.push(`translate(${v.xPercent || 0}%, ${v.yPercent || 0}%)`);
      if (v.x != null || v.y != null) t.push(`translate(${v.x || 0}px, ${v.y || 0}px)`);
      if (v.scale != null) t.push(`scale(${v.scale})`);
      if (v.scaleX != null) t.push(`scaleX(${v.scaleX})`);
      if (v.rotation != null) t.push(`rotate(${v.rotation}deg)`);
      if (t.length) s.transform = t.join(" ");
      if (v.width != null) s.width = typeof v.width === "number" ? `${v.width}px` : v.width;
      if (v.height != null) s.height = typeof v.height === "number" ? `${v.height}px` : v.height;
      const alpha = v.autoAlpha != null ? v.autoAlpha : v.opacity;
      if (alpha != null) s.opacity = alpha;
      if (v.autoAlpha != null) s.visibility = v.autoAlpha > 0 ? "visible" : "hidden";
      if (v.visibility) s.visibility = v.visibility;
      if (v.clipPath) s.clipPath = v.clipPath;
      if (v.clearProps) v.clearProps.split(",").forEach((p) => (s[p.trim()] = ""));
    });
    if (v.onComplete) v.onComplete();
  };
  const A = {
    to: (t, v) => (G ? G.to(t, v) : applyEnd(t, v)),
    set: (t, v) => (G ? G.set(t, v) : applyEnd(t, v)),
    fromTo: (t, a, b) => (G ? G.fromTo(t, a, b) : applyEnd(t, b)),
  };
  const onTick = (fn) => {
    if (G) return G.ticker.add(fn);
    const loop = () => (fn(), requestAnimationFrame(loop));
    requestAnimationFrame(loop);
  };
  // case.js hooks into the same motion setup; its scroll effects start with the page intro
  const readyQueue = [];
  let introStarted = false;
  const onIntro = (fn) => (introStarted ? fn() : readyQueue.push(fn));
  window.__motion = { G, ST, A, reduceMotion, onIntro };

  /* ------------------------------------------------------------------
     Scrolling: native wheel/trackpad scrolling (no smooth-scroll library).
     Clicked in-page links glide to their target with GSAP's ScrollTo;
     arriving from another page jumps straight there.
     ------------------------------------------------------------------ */
  const scrollToEl = (target, smooth = true) => {
    const top = target.id === "top" ? 0 : target.getBoundingClientRect().top + window.scrollY - 24;
    if (smooth && G && window.ScrollToPlugin) {
      const dist = Math.abs(top - window.scrollY);
      G.to(window, {
        scrollTo: { y: top, autoKill: true },
        duration: clamp(0.55 + dist / 5000, 0.6, 1.3),
        ease: "power3.inOut",
        overwrite: true,
      });
    } else window.scrollTo({ top, behavior: smooth && !reduceMotion ? "smooth" : "auto" });
  };
  // overlays (image viewer, lightbox) freeze the page behind them
  window.__lockScroll = (on) => document.documentElement.classList.toggle("no-scroll", on);

  document.querySelectorAll('a[href^="#"]').forEach((a) => {
    a.addEventListener("click", (e) => {
      const id = a.getAttribute("href");
      if (id.length < 2) return e.preventDefault();
      const target = document.querySelector(id);
      if (!target) return;
      e.preventDefault();
      scrollToEl(target);
      // keep the address bar shareable, and move keyboard focus with the scroll
      if (id !== "#top") history.replaceState(null, "", id);
      if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
      target.focus({ preventScroll: true });
    });
  });

  /* ------------------------------------------------------------------
     Bottom navigation island: highlight where you are
     ------------------------------------------------------------------ */
  const island = document.querySelector(".island");
  if (island) {
    const pill = island.querySelector(".island__pill");
    const spyItems = [...island.querySelectorAll("[data-spy]")]
      .map((el) => ({ el, target: document.querySelector(el.dataset.spy) }))
      .filter((s) => s.target);
    let activeEl = null;
    let placed = false;

    const placePill = () => {
      if (!activeEl) return A.to(pill, { opacity: 0, duration: 0.3 });
      const to = { x: activeEl.offsetLeft, width: activeEl.offsetWidth, opacity: 1 };
      // the first placement jumps into position, later ones glide
      if (!placed) (A.set(pill, to), (placed = true));
      else A.to(pill, { ...to, duration: 0.65, ease: "expo.out", overwrite: true });
    };
    const setCurrent = (el) => {
      if (el === activeEl) return;
      spyItems.forEach((s) => (s.el === el ? s.el.setAttribute("aria-current", "location") : s.el.removeAttribute("aria-current")));
      activeEl = el;
      placePill();
    };

    const spyIsland = () => {
      const line = window.innerHeight * 0.45;
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      let cur = spyItems.length ? spyItems[0].el : null;
      spyItems.forEach((s) => {
        if (s.target.getBoundingClientRect().top <= line) cur = s.el;
      });
      if (atBottom && spyItems.length) cur = spyItems[spyItems.length - 1].el;
      setCurrent(cur);
    };
    window.addEventListener("scroll", spyIsland, { passive: true });
    window.addEventListener("resize", () => {
      if (activeEl) A.set(pill, { x: activeEl.offsetLeft, width: activeEl.offsetWidth });
      spyIsland();
    });
    if (document.fonts) document.fonts.ready.then(() => activeEl && A.set(pill, { x: activeEl.offsetLeft, width: activeEl.offsetWidth }));
    spyIsland();
  }

  // Arriving with a hash from another page (e.g. index.html#work)
  const scrollToHash = () => {
    if (!location.hash) return;
    const target = document.querySelector(location.hash);
    if (target) scrollToEl(target, false);
  };

  /* ------------------------------------------------------------------
     Page transitions: a curtain wipes up before leaving the page
     ------------------------------------------------------------------ */
  const curtain = document.querySelector(".curtain");
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[href]");
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || a.target === "_blank") return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || !/\.html$|\/$/.test(url.pathname)) return;
    if (url.pathname === location.pathname) return;
    e.preventDefault();
    if (!G || !curtain || reduceMotion) return (location.href = url.href);
    G.fromTo(
      curtain,
      { clipPath: "inset(100% 0% 0% 0%)" },
      { clipPath: "inset(0% 0% 0% 0%)", duration: 0.6, ease: "expo.inOut", onComplete: () => (location.href = url.href) }
    );
  });
  // coming back through the browser cache: lift the curtain again
  window.addEventListener("pageshow", (e) => e.persisted && curtain && A.set(curtain, { clipPath: "inset(100% 0% 0% 0%)" }));

  /* ------------------------------------------------------------------
     Intro: starting states are set here (behind the loader), so the
     page is fully visible if scripts don't run
     ------------------------------------------------------------------ */
  const loader = document.querySelector(".loader");
  const loaderInner = loader && loader.querySelector(".loader__inner");
  const countEl = document.querySelector("[data-count]");
  const heroLines = document.querySelectorAll(".hero__title .line > span, .cs-title .line > span");
  const heroFades = document.querySelectorAll("[data-hero-fade]");
  const navItems = document.querySelectorAll(".nav > *");
  const heroCanvas = document.querySelector(".hero__canvas");
  const reveals = G ? G.utils.toArray("[data-reveal]") : [];

  if (G) {
    if (has(heroLines)) G.set(heroLines, { yPercent: 115, rotation: 5, transformOrigin: "0% 100%" });
    if (has(heroFades)) G.set(heroFades, { opacity: 0, y: 18 });
    if (has(navItems)) G.set(navItems, { opacity: 0, y: -12 });
    if (island) G.set(island, { y: 120, opacity: 0 });
    if (heroCanvas) G.set(heroCanvas, { opacity: 0 });
    if (ST && reveals.length) G.set(reveals, { opacity: 0, y: 48 });
  }

  const startScrollMotion = () => {
    introStarted = true;
    // scroll reveals: whatever enters the viewport together rises in together
    if (ST && reveals.length) {
      ST.batch(reveals, {
        start: "top 92%",
        once: true,
        onEnter: (batch) => G.to(batch, { opacity: 1, y: 0, duration: 1.1, stagger: 0.09, ease: "expo.out", overwrite: true }),
      });
    }
    readyQueue.splice(0).forEach((fn) => fn());
    if (ST && document.fonts) document.fonts.ready.then(() => ST.refresh());
  };

  const finishLoading = () => {
    body.classList.remove("is-loading");
    scrollToHash();
    store.set("visited", "1");
    if (!G) {
      body.classList.add("is-loaded");
      return startScrollMotion();
    }
    if (loader) loader.style.pointerEvents = "none";
    const tl = G.timeline({ onComplete: () => body.classList.add("is-loaded") });
    if (loader) tl.fromTo(loader, { clipPath: "inset(0% 0% 0% 0%)" }, { clipPath: "inset(0% 0% 100% 0%)", duration: 1.15, ease: "expo.inOut" }, 0);
    if (loaderInner) tl.to(loaderInner, { yPercent: -60, opacity: 0, duration: 0.8, ease: "power3.in" }, 0);
    if (has(heroLines)) tl.to(heroLines, { yPercent: 0, rotation: 0, duration: 1.5, stagger: 0.09, ease: "expo.out" }, 0.5);
    if (heroCanvas) tl.to(heroCanvas, { opacity: 1, duration: 2.2, ease: "power2.out" }, 0.6);
    if (has(heroFades)) tl.to(heroFades, { opacity: 1, y: 0, duration: 1.3, stagger: 0.1, ease: "expo.out" }, 0.85);
    if (has(navItems)) tl.to(navItems, { opacity: 1, y: 0, duration: 1.1, stagger: 0.06, ease: "expo.out" }, 0.9);
    if (island) tl.to(island, { y: 0, opacity: 1, duration: 1.2, ease: "expo.out" }, 1.0);
    tl.add(startScrollMotion, 0.55);
  };

  // Preloader: count to 100 on the first visit, a quick wipe afterwards
  if (reduceMotion || !countEl || store.get("visited")) {
    if (countEl) countEl.parentElement.style.visibility = "hidden";
    setTimeout(finishLoading, reduceMotion ? 0 : countEl ? 120 : 380);
  } else if (G) {
    const o = { v: 0 };
    G.to(o, {
      v: 100,
      duration: 1.1,
      ease: "power3.inOut",
      onUpdate: () => (countEl.textContent = Math.round(o.v)),
      onComplete: () => setTimeout(finishLoading, 150),
    });
  } else {
    countEl.textContent = "100";
    finishLoading();
  }

  /* ------------------------------------------------------------------
     Local clock (Belgium)
     ------------------------------------------------------------------ */
  const clockEls = document.querySelectorAll("[data-clock]");
  const fmt = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Brussels",
  });
  const updateClock = () => clockEls.forEach((el) => (el.textContent = fmt.format(new Date())));
  updateClock();
  setInterval(updateClock, 15000);

  /* ------------------------------------------------------------------
     About: words light up as the paragraph scrolls through
     ------------------------------------------------------------------ */
  const scrub = document.querySelector("[data-scrub]");
  if (scrub) {
    const text = scrub.textContent.trim().replace(/\s+/g, " ");
    scrub.innerHTML = text
      .split(" ")
      .map((w) => `<span class="w">${w}</span>`)
      .join(" ");
    const words = scrub.querySelectorAll(".w");
    if (ST && !reduceMotion) {
      onIntro(() => {
        G.set(words, { opacity: 0.22 });
        G.to(words, {
          opacity: 1,
          duration: 1,
          stagger: 0.35,
          ease: "none",
          scrollTrigger: { trigger: scrub, start: "top 85%", end: "bottom 60%", scrub: 0.8 },
        });
      });
    }
  }

  /* ------------------------------------------------------------------
     Testimonials (auto-rotating, word-by-word reveal)
     ------------------------------------------------------------------ */
  const quotes = [...document.querySelectorAll(".quote")];
  if (quotes.length) {
    // wrap each word in a span, keeping inline <em> intact
    quotes.forEach((q) => {
      const walk = (node) => {
        [...node.childNodes].forEach((n) => {
          if (n.nodeType === 3) {
            const frag = document.createDocumentFragment();
            n.textContent.split(/(\s+)/).forEach((part) => {
              if (!part) return;
              if (/^\s+$/.test(part)) return frag.appendChild(document.createTextNode(part));
              const s = document.createElement("span");
              s.className = "qw";
              s.textContent = part;
              frag.appendChild(s);
            });
            n.replaceWith(frag);
          } else walk(n);
        });
      };
      walk(q.querySelector("blockquote"));
    });

    const section = document.querySelector(".quotes");
    const indexEl = document.querySelector("[data-q-index]");
    const bar = document.querySelector(".quotes__progress i");
    const stage = document.querySelector(".quotes__stage");
    const toggle = document.querySelector("[data-q-toggle]");
    const DURATION = 6.5;
    let current = 0;
    let barTween = null;
    // auto-advance only when nobody is reading, hovering, focusing or has paused it
    const state = { paused: reduceMotion, hover: false, focus: false, offscreen: true };
    const playing = () => !state.paused && !state.hover && !state.focus && !state.offscreen;
    const wordsOf = (q) => q.querySelectorAll(".qw");

    const sync = () => {
      if (barTween) playing() ? barTween.play() : barTween.pause();
      // announce changes only when the visitor is driving them
      stage.setAttribute("aria-live", playing() ? "off" : "polite");
      if (toggle) {
        toggle.setAttribute("aria-pressed", String(state.paused));
        toggle.setAttribute("aria-label", state.paused ? "Play testimonials" : "Pause testimonials");
      }
    };

    const reveal = (q) => {
      quotes.forEach((x) => x.classList.toggle("is-active", x === q));
      if (G) {
        G.fromTo(
          wordsOf(q),
          { opacity: 0, yPercent: 60, filter: "blur(6px)" },
          { opacity: 1, yPercent: 0, filter: "blur(0px)", duration: 0.95, stagger: 0.016, ease: "expo.out", overwrite: true }
        );
      }
    };

    const show = (n, first) => {
      const prevQ = quotes[current];
      current = (n + quotes.length) % quotes.length;
      const nextQ = quotes[current];
      indexEl.textContent = String(current + 1).padStart(2, "0");
      if (first) nextQ.classList.add("is-active");
      else if (G && prevQ !== nextQ) {
        // the current quote dissolves first, then the next one writes itself in
        G.to(wordsOf(prevQ), {
          opacity: 0,
          yPercent: -40,
          filter: "blur(4px)",
          duration: 0.35,
          stagger: 0.004,
          ease: "power2.in",
          overwrite: true,
          onComplete: () => quotes[current] === nextQ && reveal(nextQ),
        });
      } else reveal(nextQ);

      if (barTween) barTween.kill();
      barTween = null;
      if (G && !reduceMotion) {
        barTween = G.fromTo(bar, { scaleX: 0 }, { scaleX: 1, duration: DURATION, ease: "none", onComplete: () => show(current + 1) });
      }
      sync();
    };
    show(0, true);
    if ((reduceMotion || !G) && toggle) toggle.hidden = true; // nothing auto-advances, so nothing to pause

    document.querySelector("[data-q-prev]")?.addEventListener("click", () => show(current - 1));
    document.querySelector("[data-q-next]")?.addEventListener("click", () => show(current + 1));
    toggle?.addEventListener("click", () => {
      state.paused = !state.paused;
      sync();
    });
    stage.addEventListener("mouseenter", () => ((state.hover = true), sync()));
    stage.addEventListener("mouseleave", () => ((state.hover = false), sync()));
    section.addEventListener("focusin", () => ((state.focus = true), sync()));
    section.addEventListener("focusout", (e) => {
      if (!section.contains(e.relatedTarget)) (state.focus = false), sync();
    });
    new IntersectionObserver(([en]) => ((state.offscreen = !en.isIntersecting), sync()), {
      threshold: 0.25,
    }).observe(section);
  }

  /* ------------------------------------------------------------------
     Copy email
     ------------------------------------------------------------------ */
  document.querySelectorAll("[data-copy]").forEach((btn) => {
    btn.setAttribute("aria-live", "polite"); // "Copied ✓" gets announced
    btn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(btn.dataset.copy);
        btn.textContent = "Copied ✓";
      } catch {
        btn.textContent = "Press Ctrl+C";
      }
      btn.classList.add("is-done");
      setTimeout(() => {
        btn.textContent = "Copy";
        btn.classList.remove("is-done");
      }, 2000);
    });
  });

  // "Get in touch": mailto only works when the visitor has an email app set
  // up, so the button also copies the address and says so. The mail app
  // still opens where there is one.
  document.querySelectorAll('.cta[href^="mailto:"]').forEach((cta) => {
    const inner = cta.querySelector(".cta__inner");
    const original = inner.innerHTML;
    const address = cta.getAttribute("href").slice(7);
    let timer = null;
    cta.addEventListener("click", () => {
      if (!navigator.clipboard) return;
      navigator.clipboard.writeText(address).then(() => {
        inner.innerHTML = "Email<br />copied ✓";
        A.fromTo(inner, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.5, ease: "expo.out" });
        clearTimeout(timer);
        timer = setTimeout(() => {
          inner.innerHTML = original;
          A.fromTo(inner, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.5, ease: "expo.out" });
        }, 2600);
      }, () => {});
    });
    // screen readers hear the change too
    inner.setAttribute("aria-live", "polite");
  });

  /* ------------------------------------------------------------------
     Marquee (velocity-reactive, driven from the main ticker)
     ------------------------------------------------------------------ */
  const track = document.querySelector("[data-marquee]");
  let marqueeX = 0;
  let marqueeHalf = 0;
  let setTrackX = null;
  let setTrackSkew = null;
  if (track) {
    // copies are decorative: hide them from screen readers
    const items = [...track.children];
    const addSet = () =>
      items.forEach((n) => {
        const c = n.cloneNode(true);
        c.setAttribute("aria-hidden", "true");
        if (c.tagName === "IMG") c.alt = "";
        track.appendChild(c);
      });
    // one loop unit must be at least screen-wide; the unit is then doubled for a seamless wrap
    const setW = track.scrollWidth;
    const reps = Math.max(1, Math.ceil(Math.max(innerWidth, 1920) / Math.max(setW, 1)));
    for (let r = 1; r < reps; r++) addSet();
    for (let r = 0; r < reps; r++) addSet();
    const measure = () => (marqueeHalf = track.scrollWidth / 2);
    measure();
    window.addEventListener("resize", measure);
    document.fonts && document.fonts.ready.then(measure);
    if (G) {
      setTrackX = G.quickSetter(track, "x", "px");
      setTrackSkew = G.quickSetter(track, "skewX", "deg");
    }
  }

  /* ------------------------------------------------------------------
     Cursor (tracks the pointer exactly)
     ------------------------------------------------------------------ */
  const cursor = document.querySelector(".cursor");
  const mouse = { x: innerWidth / 2, y: innerHeight / 2 };
  let moveCursor = () => {};
  if (finePointer) {
    if (G) {
      // sticks to the pointer with no lag
      G.set(cursor, { x: mouse.x, y: mouse.y });
      const sx = G.quickSetter(cursor, "x", "px");
      const sy = G.quickSetter(cursor, "y", "px");
      moveCursor = (x, y) => (sx(x), sy(y));
    } else moveCursor = (x, y) => (cursor.style.transform = `translate3d(${x}px, ${y}px, 0)`);
  }
  window.addEventListener("mousemove", (e) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    moveCursor(mouse.x, mouse.y);
  });

  const cursorLabel = cursor.querySelector(".cursor__label");
  if (finePointer) {
    document.addEventListener("mouseover", (e) => {
      const t = e.target;
      const labelled = t.closest("[data-cursor]");
      if (labelled) cursorLabel.textContent = labelled.dataset.cursor || "View";
      cursor.classList.toggle("is-view", !!labelled);
      cursor.classList.toggle("is-hidden", !!t.closest("[data-cursor-hide]"));
      // project rows keep the small dot: their floating preview card already shows what you're on
      cursor.classList.toggle(
        "is-link",
        !t.closest("[data-cursor], [data-cursor-dot]") && !!t.closest("a, button")
      );
    });
    document.addEventListener("mouseleave", () => cursor.classList.add("is-hidden"));
    document.addEventListener("mouseenter", () => cursor.classList.remove("is-hidden"));
  }

  /* ------------------------------------------------------------------
     Magnetic elements
     ------------------------------------------------------------------ */
  if (finePointer && !reduceMotion && G) {
    document.querySelectorAll("[data-magnetic]").forEach((el) => {
      const strength = el.classList.contains("cta") ? 0.4 : 0.3;
      const qx = G.quickTo(el, "x", { duration: 0.8, ease: "power3" });
      const qy = G.quickTo(el, "y", { duration: 0.8, ease: "power3" });
      el.addEventListener("mousemove", (e) => {
        const r = el.getBoundingClientRect();
        qx((e.clientX - (r.left + r.width / 2)) * strength);
        qy((e.clientY - (r.top + r.height / 2)) * strength);
      });
      el.addEventListener("mouseleave", () => (qx(0), qy(0)));
    });
  }

  /* ------------------------------------------------------------------
     Work hover preview: a card that follows the pointer and tilts with it
     ------------------------------------------------------------------ */
  const preview = document.querySelector(".preview");
  const strip = document.querySelector(".preview__strip");
  const rows = document.querySelectorAll(".row");
  const hasPreview = !!(preview && strip);
  let previewOn = false;
  let previewIndex = -1;
  let tiltPreview = null;
  let lastPointerMove = 0;

  const covers = hasPreview ? [...strip.children] : [];

  // Show cover `index`. When the card is already visible, the old cover scrolls
  // out and the new one scrolls in (down the list = upwards, up the list =
  // downwards). Only those two ever move, so no other project flashes past.
  const swapCover = (index, animate) => {
    const next = covers[index];
    const prev = covers[previewIndex];
    if (!next) return;
    G.killTweensOf(covers);
    covers.forEach((c) => c !== next && c !== prev && G.set(c, { autoAlpha: 0, yPercent: 0, zIndex: 0 }));
    if (!animate || !prev || prev === next) {
      if (prev && prev !== next) G.set(prev, { autoAlpha: 0, yPercent: 0, zIndex: 0 });
      G.set(next, { autoAlpha: 1, yPercent: 0, zIndex: 2 });
      return;
    }
    const dir = index > previewIndex ? 1 : -1;
    const from = G.getProperty(next, "autoAlpha") > 0 ? G.getProperty(next, "yPercent") : 100 * dir;
    G.set(prev, { zIndex: 1 });
    G.fromTo(next, { autoAlpha: 1, yPercent: from, zIndex: 2 }, { yPercent: 0, duration: 0.8, ease: "expo.out" });
    G.to(prev, {
      yPercent: -100 * dir,
      duration: 0.8,
      ease: "expo.out",
      onComplete: () => G.set(prev, { autoAlpha: 0, yPercent: 0, zIndex: 0 }),
    });
  };

  const showPreview = (on, index) => {
    if (!G || !hasPreview) return;
    if (on && index !== previewIndex) {
      // first appearance shows the right cover at once, later switches scroll
      // (also scroll when the card is still shrinking away from the last row)
      swapCover(index, previewOn || G.getProperty(preview, "scale") > 0.2);
      previewIndex = index;
    }
    if (on === previewOn) return;
    previewOn = on;
    G.to(preview, on
      ? { scale: 1, duration: 0.65, ease: "expo.out", overwrite: "auto" }
      : { scale: 0, duration: 0.4, ease: "power3.in", overwrite: "auto" });
  };

  if (!hasPreview) {
    // no work list on this page
  } else if (finePointer && G) {
    G.set(preview, { visibility: "visible", xPercent: -50, yPercent: -50, x: mouse.x, y: mouse.y, scale: 0 });
    // load every cover up front so a switch never scrolls in an empty card
    strip.querySelectorAll("img").forEach((img) => (img.loading = "eager"));
    const px = G.quickTo(preview, "x", { duration: 0.75, ease: "power3" });
    const py = G.quickTo(preview, "y", { duration: 0.75, ease: "power3" });
    tiltPreview = G.quickTo(preview, "rotation", { duration: 0.9, ease: "power3" });
    let lastX = mouse.x;
    window.addEventListener("mousemove", (e) => {
      px(e.clientX);
      py(e.clientY);
      tiltPreview(clamp((e.clientX - lastX) * 0.7, -12, 12));
      lastX = e.clientX;
      lastPointerMove = performance.now();
    });
    rows.forEach((row) => {
      const link = row.querySelector(".row__link");
      link.addEventListener("mouseenter", () => showPreview(true, +row.dataset.index));
      link.addEventListener("mouseleave", () => showPreview(false));
    });
  } else if (!finePointer) {
    // Touch: show covers inline under each project
    const covers = strip.querySelectorAll(".cover");
    rows.forEach((row) => {
      const thumb = document.createElement("span");
      thumb.className = "row__thumb";
      thumb.appendChild(covers[+row.dataset.index].cloneNode(true));
      row.querySelector(".row__link").appendChild(thumb);
    });
  }

  /* ------------------------------------------------------------------
     Project categories (tabs with a sliding pill)
     ------------------------------------------------------------------ */
  const catBtns = [...document.querySelectorAll(".cats__btn")];
  const catPill = document.querySelector(".cats__pill");
  if (catBtns.length) {
    const panels = catBtns.map((b) => document.getElementById(b.getAttribute("aria-controls")));
    const place = (b, animate) => {
      const to = { x: b.offsetLeft, y: b.offsetTop - catBtns[0].offsetTop, width: b.offsetWidth, height: b.offsetHeight };
      animate ? A.to(catPill, { ...to, duration: 0.7, ease: "expo.out", overwrite: true }) : A.set(catPill, to);
    };
    const selectCat = (i, focus) => {
      catBtns.forEach((b, n) => {
        b.setAttribute("aria-selected", String(n === i));
        b.tabIndex = n === i ? 0 : -1;
      });
      panels.forEach((p, n) => {
        p.hidden = n !== i;
        p.classList.toggle("is-active", n === i);
      });
      place(catBtns[i], true);
      showPreview(false); // drop any hover preview from the previous list
      if (G) {
        const items = panels[i].querySelectorAll(".row, .grow");
        G.fromTo(items, { opacity: 0, y: 28 }, { opacity: 1, y: 0, duration: 0.9, stagger: 0.06, ease: "expo.out", overwrite: true });
      }
      if (ST) ST.refresh();
      if (focus) catBtns[i].focus();
    };
    catBtns.forEach((b, i) => {
      b.addEventListener("click", () => selectCat(i));
      b.addEventListener("keydown", (e) => {
        const last = catBtns.length - 1;
        const to = { ArrowRight: i === last ? 0 : i + 1, ArrowLeft: i === 0 ? last : i - 1, Home: 0, End: last }[e.key];
        if (to === undefined) return;
        e.preventDefault();
        selectCat(to, true);
      });
    });
    const current = () => Math.max(0, catBtns.findIndex((b) => b.getAttribute("aria-selected") === "true"));
    place(catBtns[current()]);
    window.addEventListener("resize", () => place(catBtns[current()]));
    document.fonts && document.fonts.ready.then(() => place(catBtns[current()]));
  }

  /* ------------------------------------------------------------------
     Image viewer: graphic pieces and full-page website screenshots
     ------------------------------------------------------------------ */
  const viewTriggers = document.querySelectorAll("[data-view]");
  if (viewTriggers.length) {
    const v = document.createElement("div");
    v.className = "viewer";
    v.setAttribute("role", "dialog");
    v.setAttribute("aria-modal", "true");
    v.setAttribute("aria-label", "Project image");
    v.innerHTML = `<div class="viewer__bar"><span class="viewer__cap"></span><div class="viewer__actions"><button type="button" class="viewer__btn viewer__close">Close ✕</button></div></div><div class="viewer__body"><img alt="" /></div>`;
    document.body.appendChild(v);
    const vImg = v.querySelector("img");
    const vCap = v.querySelector(".viewer__cap");
    const vBar = v.querySelector(".viewer__bar");
    const vClose = v.querySelector(".viewer__close");
    const vBody = v.querySelector(".viewer__body");
    let opener = null;

    const closeViewer = () => {
      v.classList.remove("is-open");
      window.__lockScroll(false);
      if (G) {
        G.to(vImg, { opacity: 0, y: 16, scale: 0.97, duration: 0.3, ease: "power2.in", overwrite: true });
        G.to(v, { opacity: 0, duration: 0.4, delay: 0.05, ease: "power2.in", overwrite: true, onComplete: () => G.set(v, { visibility: "hidden" }) });
      }
      opener && opener.focus();
    };
    const openViewer = (el) => {
      opener = el;
      const inner = el.querySelector("img");
      vImg.src = el.dataset.view;
      vImg.alt = inner ? inner.alt : el.dataset.viewCap || "";
      vCap.textContent = el.dataset.viewCap || "";
      v.classList.toggle("viewer--tall", el.hasAttribute("data-view-tall"));
      vBody.scrollTop = 0;
      v.classList.add("is-open");
      if (G) {
        // visible straight away so the Close button can take focus
        G.set(v, { visibility: "visible" });
        G.fromTo(v, { opacity: 0 }, { opacity: 1, duration: 0.45, ease: "power2.out", overwrite: true });
        G.fromTo(vBar, { opacity: 0, y: -12 }, { opacity: 1, y: 0, duration: 0.7, delay: 0.1, ease: "expo.out", overwrite: true });
        G.fromTo(vImg, { opacity: 0, y: 40, scale: 0.95 }, { opacity: 1, y: 0, scale: 1, duration: 1, delay: 0.05, ease: "expo.out", overwrite: true });
      }
      window.__lockScroll(true);
      // drop the trigger's "View" bubble so a plain pointer shows over the image
      cursor.classList.remove("is-view", "is-link");
      vClose.focus();
    };
    viewTriggers.forEach((el) => el.addEventListener("click", () => openViewer(el)));
    vClose.addEventListener("click", closeViewer);
    v.addEventListener("click", (e) => {
      if (e.target === v || e.target === vBody) closeViewer();
    });
    document.addEventListener("keydown", (e) => {
      if (!v.classList.contains("is-open")) return;
      if (e.key === "Escape") return closeViewer();
      if (e.key !== "Tab") return;
      // Close is the viewer's only control: keep focus on it
      e.preventDefault();
      vClose.focus();
    });
  }

  /* ------------------------------------------------------------------
     Hero pixel field (WebGL)
     Smoke-like noise drawn as a grid of square pixels: brighter pixels
     grow bigger. The pointer lights up the pixels it passes over and
     leaves a trail that fades out.
     Pass 1 renders the smoke once per cell into a small texture,
     pass 2 draws every cell as a rounded square at full resolution.
     ------------------------------------------------------------------ */
  const canvas = document.querySelector(".hero__canvas");
  const hero = document.querySelector(".hero");
  const gl = canvas && canvas.getContext("webgl", { antialias: false, premultipliedAlpha: false });
  let field = null;

  if (gl) {
    const CELL = 12; // pixel size in CSS px

    const vert = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;
    const noise = `
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), u.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), u.x), u.y);
      }
      float fbm(vec2 p){
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 5; i++){ v += a * n(p); p = p * 2.03 + 11.7; a *= 0.5; }
        return v;
      }`;
    // pass 1: one fragment per cell -> smoke brightness (0..1) in the red channel
    const fragSmoke = `
      precision highp float;
      uniform vec2 g; uniform float t; uniform vec2 m;
      ${noise}
      void main(){
        vec2 uv = gl_FragCoord.xy / g;
        float asp = g.x / g.y;
        vec2 p = uv; p.x *= asp;
        vec2 mm = m; mm.x *= asp;
        float pull = exp(-distance(p, mm) * 2.2);
        vec2 q = vec2(fbm(p * 1.4 + t * 0.04), fbm(p * 1.4 + vec2(5.2, 1.3) - t * 0.035));
        vec2 w = vec2(fbm(p * 1.8 + q * 2.2 + vec2(1.7, 9.2) + t * 0.06),
                      fbm(p * 1.8 + q * 2.2 + vec2(8.3, 2.8) - t * 0.05));
        float f = fbm(p * 1.6 + w * 1.8 + (mm - p) * 0.6 * pull);
        float v = smoothstep(0.38, 0.74, f) * 0.3 + smoothstep(0.56, 0.86, f) * 0.35 + smoothstep(0.78, 0.98, f) * 0.25;
        v += 0.1 * pull;
        // keep the glow on the upper-right, let the type breathe
        float mask = smoothstep(-0.15, 1.05, uv.x * 0.8 + uv.y * 0.65);
        gl_FragColor = vec4(v * mask, 0.0, 0.0, 1.0);
      }`;
    // pass 2: full resolution, each cell becomes a rounded square sized by its brightness
    const fragPixels = `
      precision highp float;
      uniform vec2 r; uniform float c; uniform vec2 g; uniform float t;
      uniform sampler2D smoke; uniform sampler2D trail;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        vec2 px = vec2(gl_FragCoord.x, r.y - gl_FragCoord.y); // top-left origin
        vec2 cell = floor(px / c);
        vec2 local = px - cell * c - c * 0.5;
        float s = texture2D(smoke, vec2((cell.x + 0.5) / g.x, 1.0 - (cell.y + 0.5) / g.y)).r;
        float tr = texture2D(trail, (cell + 0.5) / g).r;
        tr *= 0.7 + 0.6 * h(cell + floor(t * 12.0)); // digital shimmer in the trail
        float lv = clamp(s + tr, 0.0, 1.0);
        lv = floor(lv * 7.0 + 0.5) / 7.0; // stepped brightness
        float hs = c * mix(0.14, 0.42, lv); // brighter pixels are bigger
        float rad = c * 0.07;
        vec2 d = abs(local) - vec2(hs - rad);
        float box = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - rad;
        float a = 1.0 - smoothstep(-0.6, 0.6, box);
        vec3 col = mix(vec3(0.039), vec3(mix(0.09, 0.9, lv)), a);
        gl_FragColor = vec4(col, 1.0);
      }`;

    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.warn(gl.getShaderInfoLog(s));
        return null;
      }
      return s;
    };
    const link = (fragSrc) => {
      const vs = compile(gl.VERTEX_SHADER, vert);
      const fs = compile(gl.FRAGMENT_SHADER, fragSrc);
      if (!vs || !fs) return null;
      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
      const u = (name) => gl.getUniformLocation(prog, name);
      return { prog, loc: gl.getAttribLocation(prog, "p"), u };
    };
    const pSmoke = link(fragSmoke);
    const pPix = link(fragPixels);

    if (pSmoke && pPix) {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

      const makeTex = () => {
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return tex;
      };
      const smokeTex = makeTex();
      const trailTex = makeTex();
      const fb = gl.createFramebuffer();

      field = {
        cols: 0, rows: 0, cellPx: CELL,
        energy: null, bytes: null,
        m: { x: 0.75, y: 0.7 },
        ptr: { x: 0, y: 0, active: false, lastX: null, lastY: null },
        visible: true,
        start: performance.now(),
      };

      const resize = () => {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(canvas.clientWidth * dpr);
        canvas.height = Math.round(canvas.clientHeight * dpr);
        field.cellPx = CELL * dpr;
        field.cols = Math.ceil(canvas.width / field.cellPx);
        field.rows = Math.ceil(canvas.height / field.cellPx);
        field.energy = new Float32Array(field.cols * field.rows);
        field.bytes = new Uint8Array(field.cols * field.rows);
        gl.bindTexture(gl.TEXTURE_2D, smokeTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, field.cols, field.rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, smokeTex, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.bindTexture(gl.TEXTURE_2D, trailTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, field.cols, field.rows, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, field.bytes);
      };
      resize();
      window.addEventListener("resize", resize);
      new IntersectionObserver(([en]) => (field.visible = en.isIntersecting)).observe(hero);

      // pointer: mouse hover, and touch while the finger is down
      const ptr = field.ptr;
      window.addEventListener("pointermove", (e) => {
        ptr.x = e.clientX;
        ptr.y = e.clientY;
        ptr.active = true;
      }, { passive: true });
      window.addEventListener("pointerdown", (e) => {
        ptr.x = e.clientX;
        ptr.y = e.clientY;
        ptr.active = true;
      }, { passive: true });
      const release = (e) => e.pointerType !== "mouse" && (ptr.active = false);
      window.addEventListener("pointerup", release);
      window.addEventListener("pointercancel", release);
      document.addEventListener("mouseleave", () => (ptr.active = false));

      // light up the cells around (x, y), in cell units
      const deposit = (x, y, amt) => {
        const { cols, rows, energy } = field;
        const R = 2.6, R2 = R * R;
        const x0 = Math.max(0, Math.floor(x - R)), x1 = Math.min(cols - 1, Math.ceil(x + R));
        const y0 = Math.max(0, Math.floor(y - R)), y1 = Math.min(rows - 1, Math.ceil(y + R));
        for (let j = y0; j <= y1; j++) {
          for (let i = x0; i <= x1; i++) {
            const dx = i + 0.5 - x, dy = j + 0.5 - y, d2 = dx * dx + dy * dy;
            if (d2 > R2) continue;
            const k = j * cols + i;
            energy[k] = Math.min(1, energy[k] + amt * Math.exp(-d2 / (R2 * 0.3)));
          }
        }
      };

      const draw = (p, uniforms) => {
        gl.useProgram(p.prog);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.enableVertexAttribArray(p.loc);
        gl.vertexAttribPointer(p.loc, 2, gl.FLOAT, false, 0, 0);
        uniforms();
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };

      field.render = (time) => {
        const { cols, rows, energy, bytes } = field;
        const rect = canvas.getBoundingClientRect();
        const inside = ptr.active && ptr.x >= rect.left && ptr.x <= rect.right && ptr.y >= rect.top && ptr.y <= rect.bottom;

        // trail: fade everything, then add light along the pointer's path
        for (let k = 0; k < energy.length; k++) energy[k] *= 0.93;
        if (inside) {
          const x = (ptr.x - rect.left) / CELL, y = (ptr.y - rect.top) / CELL;
          if (ptr.lastX === null) (ptr.lastX = x), (ptr.lastY = y);
          const dist = Math.hypot(x - ptr.lastX, y - ptr.lastY);
          const steps = Math.min(48, Math.ceil(dist / 0.6));
          for (let s = 1; s <= steps; s++) deposit(lerp(ptr.lastX, x, s / steps), lerp(ptr.lastY, y, s / steps), 0.28);
          deposit(x, y, 0.06); // a soft glow under a resting pointer
          ptr.lastX = x;
          ptr.lastY = y;
          field.m.x = lerp(field.m.x, (ptr.x - rect.left) / rect.width, 0.04);
          field.m.y = lerp(field.m.y, 1 - (ptr.y - rect.top) / rect.height, 0.04);
        } else ptr.lastX = null;
        for (let k = 0; k < energy.length; k++) bytes[k] = energy[k] * 255;
        gl.bindTexture(gl.TEXTURE_2D, trailTex);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.LUMINANCE, gl.UNSIGNED_BYTE, bytes);

        const t = reduceMotion ? 8.0 : (time - field.start) / 1000;

        // pass 1: smoke per cell
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.viewport(0, 0, cols, rows);
        draw(pSmoke, () => {
          gl.uniform2f(pSmoke.u("g"), cols, rows);
          gl.uniform1f(pSmoke.u("t"), t);
          gl.uniform2f(pSmoke.u("m"), field.m.x, field.m.y);
        });

        // pass 2: pixels
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, smokeTex);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, trailTex);
        gl.activeTexture(gl.TEXTURE0);
        draw(pPix, () => {
          gl.uniform2f(pPix.u("r"), canvas.width, canvas.height);
          gl.uniform1f(pPix.u("c"), field.cellPx);
          gl.uniform2f(pPix.u("g"), cols, rows);
          gl.uniform1f(pPix.u("t"), t);
          gl.uniform1i(pPix.u("smoke"), 0);
          gl.uniform1i(pPix.u("trail"), 1);
        });
      };
    }
  }


  /* ------------------------------------------------------------------
     Main ticker (GSAP's ticker, or a plain rAF loop without GSAP)
     ------------------------------------------------------------------ */
  const nav = document.querySelector(".nav");
  let lastScroll = window.scrollY;
  let velocity = 0;
  let navHidden = false;

  const tick = () => {
    const now = performance.now();
    const sy = window.scrollY;
    // frame-rate independent smoothing (1 = a 60fps frame)
    const dr = G ? G.ticker.deltaRatio(60) : 1;

    // Content moved under a still pointer: re-check which project (if any) is under it
    if (hasPreview && finePointer && sy !== lastScroll && now - lastPointerMove > 50) {
      const el = document.elementFromPoint(mouse.x, mouse.y);
      const row = el && el.closest(".row");
      row ? showPreview(true, +row.dataset.index) : showPreview(false);
    }
    // nav: slides away while scrolling down, returns on scroll up
    if (nav && Math.abs(sy - lastScroll) > 2) {
      const hide = sy > lastScroll && sy > 200;
      if (hide !== navHidden) {
        navHidden = hide;
        A.to(nav, { yPercent: hide ? -110 : 0, duration: hide ? 0.6 : 0.8, ease: hide ? "power3.inOut" : "expo.out", overwrite: true });
      }
    }
    velocity = lerp(velocity, sy - lastScroll, Math.min(1, 0.1 * dr));
    lastScroll = sy;

    // the preview card leans back to upright when the pointer stops
    if (tiltPreview && now - lastPointerMove > 80) tiltPreview(0);

    // marquee: constant drift, sped up and skewed by scroll velocity
    if (track && marqueeHalf && !reduceMotion) {
      marqueeX -= (0.6 + Math.abs(velocity) * 0.35) * dr;
      if (marqueeX <= -marqueeHalf) marqueeX += marqueeHalf;
      const skew = clamp(velocity * -0.25, -8, 8);
      if (setTrackX) {
        setTrackX(marqueeX);
        setTrackSkew(skew);
      } else track.style.transform = `translate3d(${marqueeX}px,0,0) skewX(${skew.toFixed(2)}deg)`;
    }

    // hero pixel field
    if (field && field.render && field.visible) field.render(now);
  };
  onTick(tick);
})();
