(() => {
  // shared motion setup from main.js (GSAP, or end-state fallbacks without it)
  const M = window.__motion || {};
  const G = M.G || null;
  const ST = M.ST || null;
  const reduceMotion = M.reduceMotion ?? window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const onIntro = M.onIntro || ((fn) => fn());

  /* ------------------------------------------------------------------
     Island: current section + section menu
     ------------------------------------------------------------------ */
  const secLinks = [...document.querySelectorAll(".island__link")];
  const sections = secLinks.map((a) => document.querySelector(a.getAttribute("href"))).filter(Boolean);
  const secCount = document.querySelector(".island__count");
  const secName = document.querySelector("[data-sec-name]");
  const pad = (n) => String(n).padStart(2, "0");
  const total = pad(sections.length);

  const setActive = (i) => {
    secLinks.forEach((a, n) => (n === i ? a.setAttribute("aria-current", "location") : a.removeAttribute("aria-current")));
    if (!secCount || !secName) return;
    const label = i < 0 ? "Intro" : secLinks[i].lastChild.textContent.trim();
    const count = i < 0 ? `${total} sections` : `${pad(i + 1)} / ${total}`;
    if (!G || secName.textContent === label) {
      secCount.textContent = count;
      secName.textContent = label;
      return;
    }
    // the section name rolls over to the new one
    G.to([secCount, secName], {
      yPercent: -60,
      opacity: 0,
      duration: 0.18,
      ease: "power2.in",
      overwrite: true,
      onComplete: () => {
        secCount.textContent = count;
        secName.textContent = label;
        G.fromTo([secCount, secName], { yPercent: 60, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.45, stagger: 0.03, ease: "expo.out" });
      },
    });
  };

  if (sections.length) {
    let current = null;
    const spy = () => {
      const line = window.innerHeight * 0.35;
      let idx = -1;
      sections.forEach((s, i) => {
        if (s.getBoundingClientRect().top <= line) idx = i;
      });
      if (idx !== current) {
        current = idx;
        setActive(idx);
      }
    };
    window.addEventListener("scroll", spy, { passive: true });
    window.addEventListener("resize", spy);
    spy();
  }

  const secWrap = document.querySelector(".island__sec");
  const toggle = document.querySelector(".island__toggle");
  const menu = document.getElementById("island-menu");
  if (secWrap && toggle && menu) {
    const menuLinks = menu.querySelectorAll(".island__link");
    const isOpen = () => toggle.getAttribute("aria-expanded") === "true";
    const setOpen = (open, returnFocus) => {
      if (open === isOpen()) return;
      toggle.setAttribute("aria-expanded", String(open));
      menu.classList.toggle("is-open", open);
      if (open) {
        const cur = menu.querySelector("[aria-current]");
        menu.scrollTop = cur ? cur.offsetTop - menu.clientHeight / 2 : 0;
        if (G) {
          G.set(menu, { visibility: "visible" });
          G.fromTo(menu, { opacity: 0, y: 14, scale: 0.96 }, { opacity: 1, y: 0, scale: 1, duration: 0.6, ease: "expo.out", overwrite: true });
          G.fromTo(menuLinks, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.5, stagger: 0.025, delay: 0.05, ease: "expo.out", overwrite: true });
        }
      } else {
        if (G) {
          G.to(menu, {
            opacity: 0, y: 8, scale: 0.98, duration: 0.25, ease: "power2.in", overwrite: true,
            onComplete: () => G.set(menu, { visibility: "hidden" }),
          });
        }
        if (returnFocus) toggle.focus();
      }
    };
    toggle.addEventListener("click", () => setOpen(!isOpen()));
    // picking a section closes the menu (main.js scrolls and moves focus)
    menu.addEventListener("click", (e) => e.target.closest("a") && setOpen(false));
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && isOpen()) setOpen(false, true);
    });
    document.addEventListener("click", (e) => {
      if (isOpen() && !secWrap.contains(e.target)) setOpen(false);
    });
    secWrap.addEventListener("focusout", (e) => {
      if (isOpen() && e.relatedTarget && !secWrap.contains(e.relatedTarget)) setOpen(false);
    });
  }

  /* ------------------------------------------------------------------
     Reading progress + hero media reveal and parallax
     ------------------------------------------------------------------ */
  const bar = document.querySelector(".progress");
  const media = document.querySelector(".cs-media");
  const mediaInner = media && media.querySelector(".cs-media__inner");

  // reading progress measures the page live on every scroll, so it stays right
  // when accordions change the page height (no ScrollTrigger refresh needed)
  if (bar) {
    const toBar = G ? G.quickTo(bar, "scaleX", { duration: 0.3, ease: "power3" }) : (v) => (bar.style.transform = `scaleX(${v})`);
    const setBar = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      toBar(max > 0 ? Math.min(1, window.scrollY / max) : 0);
    };
    window.addEventListener("scroll", setBar, { passive: true });
    window.addEventListener("resize", setBar);
    setBar();
  }

  if (ST) {
    if (media) {
      // the frame opens out from a rounded inset once the intro has played
      G.set(media, { clipPath: "inset(12% 6% 0% 6% round 28px)" });
      onIntro(() => {
        G.to(media, {
          clipPath: "inset(0% 0% 0% 0% round 0px)",
          duration: 1.6,
          ease: "expo.out",
          scrollTrigger: { trigger: media, start: "top 85%", once: true },
        });
      });
    }
    if (mediaInner && !reduceMotion) {
      G.fromTo(
        mediaInner,
        { yPercent: 6, scale: 1.06 },
        { yPercent: -6, scale: 1.06, ease: "none", scrollTrigger: { trigger: media, start: "top bottom", end: "bottom top", scrub: true } }
      );
    }
  }

  /* ------------------------------------------------------------------
     Accordion (one open at a time)
     ------------------------------------------------------------------ */
  const openPanel = (item) => {
    const panel = item.querySelector(".acc__panel");
    const content = item.querySelector(".acc__content");
    const h = panel.offsetHeight; // 0, or mid-fold if it was still closing
    item.classList.add("is-open");
    item.querySelector(".acc__btn").setAttribute("aria-expanded", "true");
    if (!G) return;
    G.fromTo(panel, { height: h }, { height: "auto", duration: 0.8, ease: "expo.out", overwrite: true, clearProps: "height" });
    if (content) G.fromTo(content, { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.8, delay: 0.12, ease: "expo.out", overwrite: true });
  };
  const closePanel = (item) => {
    if (!item.classList.contains("is-open")) return;
    const panel = item.querySelector(".acc__panel");
    const content = item.querySelector(".acc__content");
    const h = panel.offsetHeight;
    item.classList.remove("is-open");
    item.querySelector(".acc__btn").setAttribute("aria-expanded", "false");
    if (!G) return;
    // stays visible while it folds away, then drops out of the Tab order again
    G.set(panel, { visibility: "visible" });
    G.fromTo(panel, { height: h }, { height: 0, duration: 0.6, ease: "expo.inOut", overwrite: true, clearProps: "height,visibility" });
    if (content) G.to(content, { opacity: 0, y: -8, duration: 0.3, ease: "power2.in", overwrite: true });
  };

  // While a panel above folds shut, the clicked row would slide up the page.
  // Each frame, scroll by exactly how far the row moved *in the document*:
  // that cancels the layout shift only, so the visitor's own scrolling is
  // never held back or undone.
  const PIN_TIME = 0.7; // a little longer than the closing fold
  const pinInView = (el) => {
    if (!G) return;
    const root = document.documentElement;
    const docTop = () => el.getBoundingClientRect().top + window.scrollY;
    let last = docTop();
    const keep = () => {
      const now = docTop();
      const d = now - last;
      if (Math.abs(d) > 0.5) window.scrollTo(0, window.scrollY + d);
      last = docTop();
    };
    root.style.overflowAnchor = "none"; // the browser's own scroll anchoring would double the correction
    G.ticker.add(keep);
    G.delayedCall(PIN_TIME, () => {
      keep();
      G.ticker.remove(keep);
      // re-enable anchoring only after the browser has laid out the final correction
      setTimeout(() => (root.style.overflowAnchor = ""), 250);
    });
  };

  document.querySelectorAll("[data-acc]").forEach((acc, a) => {
    const items = [...acc.querySelectorAll(".acc__item")];
    items.forEach((item, n) => {
      const btn = item.querySelector(".acc__btn");
      const panel = item.querySelector(".acc__panel");
      // connect each button to the panel it opens
      btn.id = `acc-${a}-${n}`;
      panel.id = `acc-${a}-${n}-panel`;
      panel.setAttribute("role", "region");
      panel.setAttribute("aria-labelledby", btn.id);
      btn.setAttribute("aria-controls", panel.id);
      btn.addEventListener("click", () => {
        const open = !item.classList.contains("is-open");
        pinInView(btn);
        items.forEach((it) => it !== item && closePanel(it));
        open ? openPanel(item) : closePanel(item);
      });
    });
  });

  /* ------------------------------------------------------------------
     Tabs with sliding pill
     ------------------------------------------------------------------ */
  document.querySelectorAll("[data-tabs]").forEach((tabs, t) => {
    const btns = [...tabs.querySelectorAll(".tabs__btn")];
    const panels = [...tabs.querySelectorAll(".tabs__panel")];
    const pill = tabs.querySelector(".tabs__pill");
    let active = -1;
    // connect tabs and panels for screen readers
    btns.forEach((b, n) => {
      b.id = `tab-${t}-${n}`;
      b.type = "button";
      if (!panels[n]) return;
      panels[n].id = `tab-${t}-${n}-panel`;
      panels[n].setAttribute("aria-labelledby", b.id);
      b.setAttribute("aria-controls", panels[n].id);
    });

    const clampNum = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    const placePill = (b, animate) => {
      const to = { x: b.offsetLeft, y: b.offsetTop - btns[0].offsetTop, width: b.offsetWidth, height: b.offsetHeight };
      // on phones the list scrolls sideways: bring the chosen tab into view
      const list = b.parentElement;
      if (list.scrollWidth > list.clientWidth + 1) {
        const left = clampNum(b.offsetLeft - (list.clientWidth - b.offsetWidth) / 2, 0, list.scrollWidth - list.clientWidth);
        list.scrollTo({ left, behavior: animate ? "smooth" : "auto" });
      }
      if (!G) return (pill.style.width = `${to.width}px`), (pill.style.height = `${to.height}px`), (pill.style.transform = `translate(${to.x}px, ${to.y}px)`);
      animate ? G.to(pill, { ...to, duration: 0.65, ease: "expo.out", overwrite: true }) : G.set(pill, to);
    };

    const select = (i, focus, animate = true) => {
      btns.forEach((b, n) => {
        b.setAttribute("aria-selected", n === i ? "true" : "false");
        b.tabIndex = n === i ? 0 : -1;
      });
      const prev = active;
      active = i;
      panels.forEach((p, n) => p.classList.toggle("is-active", n === i));
      if (G && animate && prev !== i && prev >= 0) {
        G.to(panels[prev], { autoAlpha: 0, y: -10, duration: 0.3, ease: "power2.in", overwrite: true });
        G.fromTo(panels[i], { autoAlpha: 0, y: 18 }, { autoAlpha: 1, y: 0, duration: 0.8, delay: 0.15, ease: "expo.out", overwrite: true });
      }
      placePill(btns[i], animate && prev >= 0);
      if (focus) btns[i].focus();
    };

    btns.forEach((b, i) => {
      b.addEventListener("click", () => select(i));
      b.addEventListener("keydown", (e) => {
        if (e.key === "ArrowRight") select((i + 1) % btns.length, true);
        if (e.key === "ArrowLeft") select((i - 1 + btns.length) % btns.length, true);
        if (e.key === "Home") (e.preventDefault(), select(0, true));
        if (e.key === "End") (e.preventDefault(), select(btns.length - 1, true));
      });
    });
    select(Math.max(0, btns.findIndex((b) => b.getAttribute("aria-selected") === "true")), false, false);
    const replace = () => placePill(btns[active], false);
    window.addEventListener("resize", replace);
    document.fonts && document.fonts.ready.then(replace);
  });

  /* ------------------------------------------------------------------
     Count-up stats
     ------------------------------------------------------------------ */
  document.querySelectorAll("[data-to]").forEach((el) => {
    const to = parseFloat(el.dataset.to);
    if (!ST || reduceMotion) return (el.textContent = to);
    el.textContent = "0";
    const o = { v: 0 };
    G.to(o, {
      v: to,
      duration: 1.8,
      ease: "expo.out",
      onUpdate: () => (el.textContent = Math.round(o.v)),
      scrollTrigger: { trigger: el, start: "top 88%", once: true },
    });
  });

  /* ------------------------------------------------------------------
     Lightbox for screenshots
     ------------------------------------------------------------------ */
  const lb = document.createElement("div");
  lb.className = "lightbox";
  lb.setAttribute("role", "dialog");
  lb.setAttribute("aria-modal", "true");
  lb.setAttribute("aria-label", "Enlarged screenshot");
  lb.innerHTML = `<button class="lightbox__close" type="button">Close ✕</button><figure><img alt="" /><p></p></figure>`;
  document.body.appendChild(lb);
  const lbImg = lb.querySelector("img");
  const lbCap = lb.querySelector("p");
  const lbClose = lb.querySelector(".lightbox__close");
  let lastFocus = null;

  const close = () => {
    if (!lb.classList.contains("is-open")) return;
    lb.classList.remove("is-open");
    window.__lockScroll && window.__lockScroll(false);
    if (G) {
      G.to(lbImg, { opacity: 0, y: 16, scale: 0.97, duration: 0.3, ease: "power2.in", overwrite: true });
      G.to(lb, { opacity: 0, duration: 0.4, delay: 0.05, ease: "power2.in", overwrite: true, onComplete: () => G.set(lb, { visibility: "hidden" }) });
    }
    lastFocus && lastFocus.focus();
  };
  lbClose.addEventListener("click", (e) => (e.stopPropagation(), close()));
  lb.addEventListener("click", (e) => e.target.closest("img") || close());
  document.addEventListener("keydown", (e) => {
    if (!lb.classList.contains("is-open")) return;
    if (e.key === "Escape") close();
    // the close button is the only control, so Tab stays on it while the viewer is open
    if (e.key === "Tab") (e.preventDefault(), lbClose.focus());
  });

  document.querySelectorAll(".shot img").forEach((img) => {
    const shot = img.closest(".shot");
    shot.setAttribute("data-cursor", "Zoom");
    shot.tabIndex = 0;
    shot.setAttribute("role", "button");
    shot.setAttribute("aria-label", `Enlarge: ${img.alt}`);
    const open = () => {
      lastFocus = shot;
      lbImg.src = img.currentSrc || img.src;
      lbImg.alt = img.alt;
      const cap = shot.parentElement.querySelector(".cap-line");
      lbCap.textContent = cap ? cap.textContent : img.alt;
      lb.classList.add("is-open");
      if (G) {
        // visible straight away so the Close button can take focus
        G.set(lb, { visibility: "visible" });
        G.fromTo(lb, { opacity: 0 }, { opacity: 1, duration: 0.45, ease: "power2.out", overwrite: true });
        G.fromTo(lbImg, { opacity: 0, y: 40, scale: 0.94 }, { opacity: 1, y: 0, scale: 1, duration: 1, delay: 0.05, ease: "expo.out", overwrite: true });
        G.fromTo(lbCap, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.7, delay: 0.25, ease: "expo.out", overwrite: true });
      }
      window.__lockScroll && window.__lockScroll(true);
      // drop the screenshot's "Zoom" bubble so a plain pointer shows over the image
      const cur = document.querySelector(".cursor");
      cur && cur.classList.remove("is-view", "is-link");
      lbClose.focus();
    };
    shot.addEventListener("click", open);
    shot.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), open()));
  });
})();
