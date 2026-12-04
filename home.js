// The product page: an episode that plays and can be clipped, a transcript to search, and scroll effects.
// Plain canvas 2D, no libraries, nothing loaded from anywhere else.
(() => {
  "use strict";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const $ = (id) => document.getElementById(id);
  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

  // The demo episode from the screenshots: one line every 15 seconds.
  const LINES = [
    "Welcome to Midnight Whispers. I'm Clara Cross. Turn the lights down for this one.",
    "In the winter of 1931, a lighthouse on a tiny island off the coast of Maine went dark.",
    "The keeper was a man named Elias Ward. He'd kept that light burning for nineteen years without missing a night.",
    "When the supply boat finally reached the island, the door was bolted from the inside.",
    "The table was set for two. The stove was still warm. And Elias was gone.",
    "His logbook was open on the desk. The last entry was written in a steady hand.",
    "It said: Storm passing. Someone knocking at the lower door. I will go and see who it is.",
    "There was no other boat. No footprints in the snow. Nobody else lived on that island.",
    "The light was relit, and new keepers came and went. Most of them didn't stay long.",
    "Several of them reported the same thing. A knock at the lower door, always around midnight.",
    "One keeper in the fifties wrote that he finally opened it. There was nobody there, only the smell of pipe smoke.",
  ];
  const TITLES = [
    "Turn the lights down", "The night the light went dark", "Nineteen years, never a missed night",
    "Bolted from the inside", "A table set for two", "The logbook on the desk", "The keeper's last log entry",
    "No footprints in the snow", "Keepers who didn't stay", "A knock around midnight", "A knock at midnight",
  ];
  const STEP = 15, LENGTH = LINES.length * STEP;

  function fitCanvas(canvas) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    return dpr;
  }

  // MARK: hero, an episode playing

  function hero() {
    const canvas = $("wave"), save = $("save");
    if (!canvas || !save) return;
    const ctx = canvas.getContext("2d");
    const BAR = 0.25;                       // seconds per bar
    const levels = new Float32Array(Math.ceil(LENGTH / BAR) + 1);
    // Speech-like: words in bursts, short pauses between sentences.
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < levels.length; i++) {
      const t = i * BAR, inLine = t % STEP;
      const pause = inLine > STEP - 1.2 ? 0.18 : 1;
      const word = 0.55 + 0.45 * Math.abs(Math.sin(t * 2.3 + Math.sin(t * 0.7) * 2));
      levels[i] = clamp((0.25 + 0.75 * rnd()) * word * pause, 0.06, 1);
    }

    let t = 90.5, last = 0, running = false, idle = 0;
    const clips = [];                       // { a, b, born }
    let lineShown = -1, toastTimer = 0;

    function lineAt(s) { return clamp(Math.floor(s / STEP), 0, LINES.length - 1); }

    function draw(now) {
      const dpr = fitCanvas(canvas), W = canvas.width, H = canvas.height;
      ctx.clearRect(0, 0, W, H);
      const windowSec = W / dpr < 600 ? 34 : 56;
      const head = W * 0.62, pxPerSec = W / windowSec;
      const gap = Math.max(1.5 * dpr, (BAR * pxPerSec) * 0.35), bw = Math.max(1, BAR * pxPerSec - gap);
      const mid = H / 2;
      // Clip bands
      for (const c of clips) {
        const x0 = head + (c.a - t) * pxPerSec, x1 = head + (c.b - t) * pxPerSec;
        if (x1 < 0 || x0 > W) continue;
        const grow = clamp((now - c.born) / 450, 0, 1);
        const xe = x1 - (x1 - x0) * grow;
        ctx.fillStyle = "rgba(245,163,15,0.10)";
        roundRect(xe, 8 * dpr, x1 - xe, H - 16 * dpr, 10 * dpr); ctx.fill();
        ctx.fillStyle = "rgba(245,163,15,0.9)";
        roundRect(xe, H - 8 * dpr, x1 - xe, 3 * dpr, 2 * dpr); ctx.fill();
      }
      // Bars
      const first = Math.max(0, Math.floor((t - head / pxPerSec) / BAR)), lastBar = Math.min(levels.length - 1, Math.ceil((t + (W - head) / pxPerSec) / BAR));
      for (let i = first; i <= lastBar; i++) {
        const s = i * BAR, x = head + (s - t) * pxPerSec;
        const h = Math.max(3 * dpr, levels[i] * (H * 0.36));
        const inClip = clips.some((c) => s >= c.a && s < c.b && now - c.born > ((c.b - s) / (c.b - c.a)) * 450);
        if (inClip) ctx.fillStyle = "#f5a30f";
        else if (s <= t) ctx.fillStyle = "rgba(245,244,242,0.78)";
        else ctx.fillStyle = "rgba(245,244,242,0.18)";
        roundRect(x, mid - h, bw, h * 2, Math.min(bw / 2, 3 * dpr)); ctx.fill();
      }
      // Playhead
      ctx.fillStyle = "#f5f4f2";
      roundRect(head - 1 * dpr, 14 * dpr, 2 * dpr, H - 28 * dpr, dpr); ctx.fill();
      ctx.beginPath(); ctx.arc(head, 14 * dpr, 5 * dpr, 0, Math.PI * 2); ctx.fill();
      // Fade the edges
      ctx.globalCompositeOperation = "destination-out";
      const m = ctx.createLinearGradient(0, 0, W, 0);
      m.addColorStop(0, "rgba(0,0,0,1)"); m.addColorStop(0.1, "rgba(0,0,0,0)");
      m.addColorStop(0.9, "rgba(0,0,0,0)"); m.addColorStop(1, "rgba(0,0,0,1)");
      ctx.fillStyle = m; ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = "source-over";
    }

    function roundRect(x, y, w, h, r) {
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
    }

    function updateText() {
      $("clock").textContent = mmss(t);
      const i = lineAt(t);
      if (i === lineShown) return;
      lineShown = i;
      const cap = $("caption");
      if (reduce) { cap.textContent = LINES[i]; return; }
      cap.classList.add("fade");
      setTimeout(() => { cap.textContent = LINES[i]; cap.classList.remove("fade"); }, 300);
    }

    function clip(auto) {
      // The last 30 seconds, with the start moved to the beginning of a sentence, like the app's trim.
      const b = t, a = Math.max(0, Math.ceil((b - 30) / STEP) * STEP);
      if (clips.some((c) => c.b > a + 1)) return flash();       // that moment's already saved
      clips.push({ a, b, born: performance.now() });
      $("toast-range").textContent = `${mmss(a)}–${mmss(b)}`;
      $("toast-title").textContent = TITLES[lineAt(b - 1)];
      const toast = $("toast");
      toast.classList.add("on");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toast.classList.remove("on"), 3200);
      if (auto) { save.classList.add("press"); setTimeout(() => save.classList.remove("press"), 180); }
      if (!running) draw(performance.now() + 1000);
    }
    function flash() { save.classList.add("press"); setTimeout(() => save.classList.remove("press"), 180); }

    save.addEventListener("click", () => { idle = 0; clip(false); });

    function frame(now) {
      if (!running) return;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      t += dt;
      idle += dt;
      if (t >= LENGTH) { t = 0; clips.length = 0; }
      // Nobody's pressing it: press it now and then, so people see what it does.
      if (idle > 9) { idle = 0; clip(true); }
      draw(now);
      updateText();
      requestAnimationFrame(frame);
    }

    if (reduce) {
      draw(performance.now()); updateText();
      save.addEventListener("click", () => draw(performance.now() + 1000));
      addEventListener("resize", () => draw(performance.now() + 1000));
      return;
    }
    new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
      else if (!e.isIntersecting) running = false;
    }).observe(canvas);
    idle = 6;     // first automatic press a few seconds in
    updateText();
  }

  // MARK: transcript reader

  function reader() {
    const list = $("lines"), find = $("find"), found = $("found");
    if (!list) return;
    let now = 3, timer = 0, visible = false;
    const items = LINES.map((text, i) => {
      const li = document.createElement("li");
      li.tabIndex = 0;
      li.dataset.text = text;
      const t = document.createElement("span"); t.className = "t"; t.textContent = mmss(i * STEP);
      const p = document.createElement("span"); p.className = "x"; p.textContent = text;
      li.append(t, p);
      const go = () => { now = i; show(true); restart(); };
      li.addEventListener("click", go);
      li.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
      list.append(li);
      return li;
    });
    function show(scroll) {
      items.forEach((li, i) => { li.classList.toggle("now", i === now); li.classList.toggle("past", i < now); });
      if (scroll && !find.value) {
        const li = items[now];
        list.scrollTop = li.offsetTop - list.clientHeight / 2 + li.clientHeight / 2;
      }
    }
    function restart() {
      clearInterval(timer);
      if (reduce || !visible) return;
      timer = setInterval(() => { if (find.value) return; now = (now + 1) % items.length; show(true); }, 3800);
    }
    find.addEventListener("input", () => {
      const q = find.value.trim().toLowerCase();
      let n = 0;
      items.forEach((li) => {
        const text = li.dataset.text, x = li.querySelector(".x");
        if (!q) { x.textContent = text; li.classList.remove("miss"); return; }
        const lower = text.toLowerCase();
        if (!lower.includes(q)) { x.textContent = text; li.classList.add("miss"); return; }
        li.classList.remove("miss");
        x.textContent = "";
        let at = 0, k;
        while ((k = lower.indexOf(q, at)) !== -1) {
          x.append(text.slice(at, k));
          const m = document.createElement("mark"); m.textContent = text.slice(k, k + q.length); x.append(m);
          at = k + q.length; n++;
        }
        x.append(text.slice(at));
      });
      found.textContent = q ? `${n} found` : "";
      const firstHit = items.find((li) => q && !li.classList.contains("miss"));
      if (firstHit) list.scrollTop = firstHit.offsetTop - 12;
    });
    show(false);
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(([e]) => { visible = e.isIntersecting; restart(); }, { threshold: 0.3 }).observe(list);
    }
  }

  // MARK: export, Markdown or rendered

  function exportToggle() {
    const buttons = document.querySelectorAll(".seg [data-view]");
    const views = document.querySelectorAll(".note-card [data-view]");
    buttons.forEach((b) => b.addEventListener("click", () => {
      buttons.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      views.forEach((v) => v.classList.toggle("on", v.dataset.view === b.dataset.view));
    }));
  }

  // MARK: scroll effects

  function story() {
    const box = document.querySelector(".story");
    if (!box) return;
    const steps = box.querySelectorAll(".step"), shots = box.querySelectorAll(".phone img"), bars = box.querySelectorAll(".progress i");
    let current = 0;
    function update() {
      const r = box.getBoundingClientRect();
      const p = clamp(-r.top / Math.max(1, r.height - innerHeight), 0, 0.999);
      const i = Math.floor(p * steps.length);
      if (i === current) return;
      current = i;
      steps.forEach((s, k) => s.classList.toggle("on", k === i));
      shots.forEach((s, k) => s.classList.toggle("on", k === i));
      bars.forEach((s, k) => s.classList.toggle("on", k <= i));
    }
    addEventListener("scroll", update, { passive: true });
    update();
  }

  function statement() {
    const p = $("statement");
    if (!p) return;
    const words = p.textContent.split(/\s+/);
    p.textContent = "";
    const spans = words.map((w, i) => {
      const s = document.createElement("span");
      s.className = "w" + (i >= words.length - 9 ? " dim" : "");
      s.textContent = w;
      p.append(s, " ");
      return s;
    });
    function update() {
      const r = p.getBoundingClientRect();
      const t = clamp((innerHeight * 0.85 - r.top) / (r.height + innerHeight * 0.4), 0, 1);
      const lit = reduce ? spans.length : Math.round(t * spans.length * 1.15);
      spans.forEach((s, i) => s.classList.toggle("lit", i < lit));
    }
    addEventListener("scroll", update, { passive: true });
    update();
  }

  function reveals() {
    const els = document.querySelectorAll(".reveal");
    if (reduce || !("IntersectionObserver" in window)) { els.forEach((e) => e.classList.add("in")); return; }
    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
    }), { rootMargin: "0px 0px -8% 0px" });
    els.forEach((e) => io.observe(e));
  }

  hero();
  reader();
  exportToggle();
  story();
  statement();
  reveals();
})();
