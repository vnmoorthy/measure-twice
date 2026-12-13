(() => {
  const qs = new URLSearchParams(location.search);
  const PRINT = qs.has("print");
  const STILL = qs.has("still");
  const stage = document.getElementById("stage");
  const slides = [...document.querySelectorAll(".slide")];
  const N = slides.length;
  const progress = document.getElementById("progress");
  const countEl = document.getElementById("count");
  const notesEl = document.getElementById("notes");
  const hint = document.getElementById("hint");
  let cur = -1;

  // ---------- print mode: every slide, final state, posters instead of video ----------
  if (PRINT) {
    document.body.classList.add("print");
    document.querySelectorAll("video").forEach((v) => {
      const img = document.createElement("img");
      img.src = v.getAttribute("poster");
      img.alt = v.getAttribute("aria-label") || "";
      img.style.cssText = "display:block;width:100%;height:100%;object-fit:cover";
      v.replaceWith(img);
    });
    slides.forEach((s, i) => {
      s.classList.add("active");
      const pc = document.createElement("div");
      pc.className = "pchrome";
      if (i > 0 && i < N - 1) pc.innerHTML = `<div class="brand">${document.querySelector("#chrome .brand").innerHTML}</div><div><b>${String(i + 1).padStart(2, "0")}</b> / ${String(N).padStart(2, "0")}</div>`;
      s.appendChild(pc);
    });
    return;
  }
  if (STILL) document.body.classList.add("still");

  // ---------- 1920x1080 scaled to fit ----------
  function fit() {
    const s = Math.min(innerWidth / 1920, innerHeight / 1080);
    stage.style.transform = `translate(${(innerWidth - 1920 * s) / 2}px, ${(innerHeight - 1080 * s) / 2}px) scale(${s})`;
  }
  addEventListener("resize", fit);
  fit();

  // ---------- count-ups ----------
  const ease = (t) => 1 - Math.pow(1 - t, 4);
  function fmt(v, el) {
    const kind = el.dataset.fmt || "int";
    if (kind === "pct") return Math.round(v * 100) + "%";
    if (kind === "int") return String(Math.round(v));
    return String(v);
  }
  function countUp(el) {
    const to = parseFloat(el.dataset.count);
    const delay = parseInt(el.dataset.delay || "0", 10);
    const dur = parseInt(el.dataset.dur || "1400", 10);
    el.textContent = fmt(0, el);
    if (STILL) { el.textContent = fmt(to, el); return; }
    const t0 = performance.now() + delay;
    const step = (now) => {
      if (!el.closest(".slide").classList.contains("active")) return;
      const t = Math.min(1, Math.max(0, (now - t0) / dur));
      el.textContent = fmt(to * ease(t), el);
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ---------- word splitting for headline reveals ----------
  document.querySelectorAll(".split-words").forEach((el) => {
    let wi = 0;
    const walk = (node) => {
      [...node.childNodes].forEach((c) => {
        if (c.nodeType === 3) {
          const frag = document.createDocumentFragment();
          c.textContent.split(/(\s+)/).forEach((part) => {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
            const s = document.createElement("span");
            s.className = "w"; s.style.setProperty("--wi", wi++); s.textContent = part;
            frag.appendChild(s);
          });
          c.replaceWith(frag);
        } else if (c.nodeType === 1 && !c.classList.contains("w")) walk(c);
      });
    };
    walk(el);
  });

  // ---------- navigation ----------
  function go(n, opts = {}) {
    n = Math.max(0, Math.min(N - 1, n));
    if (n === cur) return;
    const dir = n > cur ? 1 : -1;
    const prev = slides[cur];
    const next = slides[n];
    if (prev) {
      prev.classList.remove("active", "from-back");
      prev.classList.add("leaving");
      prev.classList.toggle("back", dir < 0);
      prev.querySelectorAll("video").forEach((v) => v.pause());
      setTimeout(() => prev.classList.remove("leaving", "back"), 900);
    }
    next.classList.remove("leaving", "back");
    next.classList.toggle("from-back", dir < 0 && cur !== -1);
    void next.offsetWidth; // restart CSS animations
    next.classList.add("active");
    requestAnimationFrame(() => next.classList.remove("from-back"));
    next.querySelectorAll("video").forEach((v) => {
      try { v.currentTime = 0; } catch (e) {}
      const p = v.play(); if (p && p.catch) p.catch(() => {});
    });
    next.querySelectorAll("[data-count]").forEach(countUp);
    cur = n;
    progress.style.width = ((n + 1) / N) * 100 + "%";
    countEl.innerHTML = `<b>${String(n + 1).padStart(2, "0")}</b> / ${String(N).padStart(2, "0")}`;
    stage.classList.toggle("hide-chrome", n === 0 || n === N - 1);
    notesEl.textContent = next.dataset.notes || "";
    if (!opts.fromHash) history.replaceState(null, "", location.pathname + location.search + "#" + (n + 1));
  }
  const fromHash = () => {
    const m = /^#(\d+)/.exec(location.hash);
    return m ? parseInt(m[1], 10) - 1 : 0;
  };
  addEventListener("hashchange", () => go(fromHash(), { fromHash: true }));

  function toggleFS() {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  }
  addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(k)) { e.preventDefault(); go(cur + 1); }
    else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(k)) { e.preventDefault(); go(cur - 1); }
    else if (k === "Home") go(0);
    else if (k === "End") go(N - 1);
    else if (k === "f" || k === "F") toggleFS();
    else if (k === "n" || k === "N") notesEl.classList.toggle("show");
    else if (/^[0-9]$/.test(k)) go(k === "0" ? 9 : parseInt(k, 10) - 1);
  });
  document.getElementById("viewport").addEventListener("click", (e) => {
    if (e.target.closest("a")) return;
    go(e.clientX > innerWidth * 0.33 ? cur + 1 : cur - 1);
  });
  let tx = null;
  addEventListener("touchstart", (e) => { tx = e.touches[0].clientX; }, { passive: true });
  addEventListener("touchend", (e) => {
    if (tx === null) return;
    const dx = e.changedTouches[0].clientX - tx;
    if (Math.abs(dx) > 50) go(cur + (dx < 0 ? 1 : -1));
    tx = null;
  });

  go(fromHash(), { fromHash: true });
  if (!STILL) {
    hint.classList.add("show");
    setTimeout(() => hint.classList.remove("show"), 3500);
  }
})();
