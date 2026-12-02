// ---------- Helpers ----------
const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, "0");
const toInt = (el, min = 0) => Math.max(min, parseInt(el.value, 10) || 0);

function formatTimer(ms) {
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function formatStopwatch(ms) {
  const cs = Math.floor(ms / 10) % 100;
  const s = Math.floor(ms / 1000) % 60;
  const m = Math.floor(ms / 60000) % 60;
  const h = Math.floor(ms / 3600000);
  const base = `${pad(m)}:${pad(s)}.${pad(cs)}`;
  return h > 0 ? `${h}:${base}` : base;
}

// Short beep pattern using the Web Audio API (no sound file needed).
function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.4, 0.8].forEach((t) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.3, ctx.currentTime + t);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + t);
      osc.stop(ctx.currentTime + t + 0.3);
    });
  } catch {
    /* sound not available */
  }
}

// Progress ring: returns a function that sets how full the ring is (0 to 1).
const CIRCUMFERENCE = 2 * Math.PI * 90;
function setupRing(ringEl) {
  const circle = ringEl.querySelector(".ring-progress");
  circle.style.strokeDasharray = CIRCUMFERENCE;
  return (fraction) => {
    circle.style.strokeDashoffset = CIRCUMFERENCE * (1 - fraction);
  };
}

// A countdown that keeps accurate time even when the tab is in the background.
class Countdown {
  constructor(onTick, onFinish) {
    this.onTick = onTick;
    this.onFinish = onFinish;
    this.duration = 0;
    this.remaining = 0;
    this.endAt = 0;
    this.running = false;
    this.interval = null;
  }
  set(ms) {
    this.stop();
    this.duration = ms;
    this.remaining = ms;
    this.onTick(ms);
  }
  start() {
    if (this.running || this.remaining <= 0) return;
    this.endAt = Date.now() + this.remaining;
    this.running = true;
    this.tick();
    this.interval = setInterval(() => this.tick(), 200);
  }
  tick() {
    const left = Math.max(0, this.endAt - Date.now());
    this.onTick(left);
    if (left === 0) {
      this.stop();
      this.remaining = 0;
      this.onFinish();
    }
  }
  pause() {
    if (!this.running) return;
    this.remaining = Math.max(0, this.endAt - Date.now());
    this.stop();
  }
  stop() {
    clearInterval(this.interval);
    this.running = false;
  }
  fraction(ms) {
    return this.duration ? ms / this.duration : 1;
  }
}

// ---------- Notifications ----------
const notifyBtn = $("notify-toggle");
const notifySupported = "Notification" in window;
let notifyOn =
  notifySupported &&
  Notification.permission === "granted" &&
  localStorage.getItem("notify") === "on";

function renderNotifyBtn(message) {
  notifyBtn.classList.toggle("on", notifyOn);
  notifyBtn.textContent = message || `🔔 Notifications: ${notifyOn ? "On" : "Off"}`;
}

notifyBtn.addEventListener("click", async () => {
  if (notifyOn) {
    notifyOn = false;
    localStorage.setItem("notify", "off");
    renderNotifyBtn();
    return;
  }
  const permission = await Notification.requestPermission();
  if (permission === "granted") {
    notifyOn = true;
    localStorage.setItem("notify", "on");
    renderNotifyBtn();
  } else {
    renderNotifyBtn("🔕 Notifications are blocked in your browser settings");
  }
});

if (!notifySupported) {
  notifyBtn.disabled = true;
  renderNotifyBtn("🔕 This browser doesn't support notifications");
} else {
  renderNotifyBtn();
}

function notify(title, body) {
  if (!notifyOn || Notification.permission !== "granted") return;
  try {
    new Notification(title, { body });
  } catch {
    /* some browsers block notifications from local files */
  }
}

// Alert the user that a countdown has finished.
function alertDone(title, body) {
  document.title = `⏰ ${title}`;
  beep();
  notify(title, body);
}

// ---------- Tabs ----------
let mode = "timer";

document.querySelectorAll(".tab").forEach((tab, index) => {
  tab.addEventListener("click", () => {
    mode = tab.dataset.mode;
    // Slide the highlight under the chosen tab.
    document.querySelector(".tabs").style.setProperty("--i", index);
    document.querySelectorAll(".tab").forEach((t) => {
      t.classList.toggle("active", t === tab);
      t.setAttribute("aria-selected", t === tab);
    });
    ["timer", "pomodoro", "stopwatch"].forEach((id) => {
      $(id).hidden = mode !== id;
    });
  });
});

// Show the running countdown in the browser tab title.
function updateTitle() {
  if (timer.running) document.title = `${formatTimer(timer.remainingNow())} · Timer`;
  else if (pomoCd.running) document.title = `${formatTimer(pomoCd.remainingNow())} · ${PHASES[pomo.phase].label}`;
  else if (!document.title.startsWith("⏰")) document.title = "Timer";
}
Countdown.prototype.remainingNow = function () {
  return this.running ? Math.max(0, this.endAt - Date.now()) : this.remaining;
};

// ---------- Countdown timer ----------
const timerRingEl = document.querySelector("#timer .ring");
const timerRing = setupRing(timerRingEl);

const timer = new Countdown(
  (ms) => {
    $("timer-display").textContent = formatTimer(ms);
    timerRing(timer.fraction(ms));
    updateTitle();
  },
  () => {
    timerRingEl.classList.add("finished");
    $("timer-start").textContent = "Start";
    $("timer-inputs").classList.remove("disabled");
    alertDone("Time's up!", "Your timer has finished.");
  }
);

function readTimerInputs() {
  const h = toInt($("in-h"));
  const m = toInt($("in-m"));
  const s = toInt($("in-s"));
  return ((h * 60 + m) * 60 + s) * 1000;
}

function startTimer() {
  if (timer.remaining <= 0) timer.set(readTimerInputs());
  if (timer.remaining <= 0) return;
  timerRingEl.classList.remove("finished");
  document.title = "Timer";
  timer.start();
  $("timer-inputs").classList.add("disabled");
  $("timer-start").textContent = "Pause";
}

function pauseTimer() {
  timer.pause();
  $("timer-start").textContent = "Resume";
  updateTitle();
}

function resetTimer() {
  timerRingEl.classList.remove("finished");
  document.title = "Timer";
  timer.set(readTimerInputs());
  $("timer-start").textContent = "Start";
  $("timer-inputs").classList.remove("disabled");
}

$("timer-start").addEventListener("click", () =>
  timer.running ? pauseTimer() : startTimer()
);
$("timer-reset").addEventListener("click", resetTimer);

["in-h", "in-m", "in-s"].forEach((id) =>
  $(id).addEventListener("input", () => {
    if (!timer.running) resetTimer();
  })
);

document.querySelectorAll(".presets button").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (timer.running) return;
    $("in-h").value = 0;
    $("in-m").value = btn.dataset.min;
    $("in-s").value = 0;
    resetTimer();
  });
});

// ---------- Pomodoro ----------
const PHASES = {
  focus: { label: "Focus", input: "pomo-focus" },
  short: { label: "Short break", input: "pomo-short" },
  long: { label: "Long break", input: "pomo-long" },
};
const SESSIONS_PER_CYCLE = 4;

const pomo = { phase: "focus", completed: 0 };
const pomoRingEl = document.querySelector("#pomodoro .ring");
const pomoRing = setupRing(pomoRingEl);

const pomoCd = new Countdown(
  (ms) => {
    $("pomo-display").textContent = formatTimer(ms);
    pomoRing(pomoCd.fraction(ms));
    updateTitle();
  },
  () => {
    const wasFocus = pomo.phase === "focus";
    alertDone(
      `${PHASES[pomo.phase].label} finished`,
      wasFocus ? "Nice work! Time for a break." : "Break's over. Back to focus."
    );
    nextPhase();
  }
);

const phaseLength = () => toInt($(PHASES[pomo.phase].input), 1) * 60 * 1000;

function renderPomo() {
  const onBreak = pomo.phase !== "focus";
  $("pomo-phase").textContent = PHASES[pomo.phase].label;
  $("pomo-phase").classList.toggle("on-break", onBreak);
  pomoRingEl.classList.toggle("on-break", onBreak);

  // Dots show progress through the current cycle of 4 focus sessions.
  let filled = pomo.completed % SESSIONS_PER_CYCLE;
  if (pomo.phase === "long") filled = SESSIONS_PER_CYCLE;
  $("pomo-sessions").innerHTML = Array.from(
    { length: SESSIONS_PER_CYCLE },
    (_, i) => `<span class="${i < filled ? "filled" : ""}"></span>`
  ).join("");
}

function loadPhase() {
  pomoCd.set(phaseLength());
  $("pomo-start").textContent = "Start";
  $("pomo-inputs").classList.remove("disabled");
  renderPomo();
}

function nextPhase() {
  if (pomo.phase === "focus") {
    pomo.completed += 1;
    pomo.phase = pomo.completed % SESSIONS_PER_CYCLE === 0 ? "long" : "short";
  } else {
    pomo.phase = "focus";
  }
  loadPhase();
}

function togglePomo() {
  if (pomoCd.running) {
    pomoCd.pause();
    $("pomo-start").textContent = "Resume";
    updateTitle();
  } else {
    document.title = "Timer";
    pomoCd.start();
    $("pomo-start").textContent = "Pause";
    $("pomo-inputs").classList.add("disabled");
  }
}

function resetPomo() {
  pomo.phase = "focus";
  pomo.completed = 0;
  document.title = "Timer";
  loadPhase();
}

$("pomo-start").addEventListener("click", togglePomo);
$("pomo-skip").addEventListener("click", nextPhase);
$("pomo-reset").addEventListener("click", resetPomo);

["pomo-focus", "pomo-short", "pomo-long"].forEach((id) =>
  $(id).addEventListener("input", () => {
    // Only update the clock if the current phase hasn't been started yet.
    if (!pomoCd.running && pomoCd.remaining === pomoCd.duration) loadPhase();
  })
);

// ---------- Stopwatch ----------
const sw = {
  elapsed: 0, // ms accumulated before the current run
  startedAt: 0,
  running: false,
  frame: null,
  lastLap: 0,
  lapCount: 0,
};

const swNow = () => sw.elapsed + (sw.running ? Date.now() - sw.startedAt : 0);

function tickStopwatch() {
  $("sw-display").textContent = formatStopwatch(swNow());
  sw.frame = requestAnimationFrame(tickStopwatch);
}

function toggleStopwatch() {
  if (sw.running) {
    sw.elapsed = swNow();
    sw.running = false;
    cancelAnimationFrame(sw.frame);
    $("sw-display").textContent = formatStopwatch(sw.elapsed);
    $("sw-start").textContent = "Resume";
    $("sw-lap").disabled = true;
  } else {
    sw.startedAt = Date.now();
    sw.running = true;
    $("sw-start").textContent = "Stop";
    $("sw-lap").disabled = false;
    tickStopwatch();
  }
}

function lapStopwatch() {
  const now = swNow();
  sw.lapCount += 1;
  const li = document.createElement("li");
  li.innerHTML = `<span>Lap ${sw.lapCount}</span><span>${formatStopwatch(now - sw.lastLap)}</span>`;
  $("laps").prepend(li);
  sw.lastLap = now;
}

function resetStopwatch() {
  cancelAnimationFrame(sw.frame);
  Object.assign(sw, { elapsed: 0, running: false, lastLap: 0, lapCount: 0 });
  $("sw-display").textContent = formatStopwatch(0);
  $("sw-start").textContent = "Start";
  $("sw-lap").disabled = true;
  $("laps").innerHTML = "";
}

$("sw-start").addEventListener("click", toggleStopwatch);
$("sw-lap").addEventListener("click", lapStopwatch);
$("sw-reset").addEventListener("click", resetStopwatch);

// ---------- Keyboard shortcuts ----------
document.addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT") return;
  if (e.code === "Space") {
    e.preventDefault();
    if (mode === "timer") timer.running ? pauseTimer() : startTimer();
    else if (mode === "pomodoro") togglePomo();
    else toggleStopwatch();
  } else if (e.key === "r" || e.key === "R") {
    if (mode === "timer") resetTimer();
    else if (mode === "pomodoro") resetPomo();
    else resetStopwatch();
  }
});

// ---------- Init ----------
resetTimer();
resetPomo();
