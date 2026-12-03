(function () {
  'use strict';

  const E = window.Engine;
  const $ = (id) => document.getElementById(id);

  const FIELDS = [
    { key: 'warmup', label: 'Warm-up', help: 'seconds, easy pace', step: 30, color: 'warmup' },
    { key: 'work', label: 'Sprint', help: 'seconds, all-out', step: 5, color: 'work' },
    { key: 'rest', label: 'Recovery', help: 'seconds between sprints', step: 10, color: 'rest' },
    { key: 'rounds', label: 'Sprints', help: 'number of rounds', step: 1, color: 'work' },
    { key: 'cooldown', label: 'Cool-down', help: 'seconds, easy pace', step: 30, color: 'cooldown' },
  ];

  const HINTS = {
    warmup: 'Move easily and get loose.',
    work: 'Go all-out!',
    rest: 'Keep moving slowly. Breathe.',
    cooldown: 'Easy pace while your heart rate settles.',
  };

  // ---------- Storage (the app still works if storage is blocked) ----------

  function load(key, fallback) {
    try {
      const v = JSON.parse(localStorage.getItem('oad.' + key));
      return v === null ? fallback : v;
    } catch { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem('oad.' + key, JSON.stringify(value)); } catch { /* ignore */ }
  }

  let selected = load('selected', 'one');
  if (!E.PRESETS.some((p) => p.id === selected)) selected = 'one';
  const overrides = load('overrides', {});
  const options = Object.assign({ sound: true, voice: false, vibrate: true }, load('options', {}));
  let history = load('history', []);
  if (!Array.isArray(history)) history = [];

  const preset = () => E.PRESETS.find((p) => p.id === selected);

  function config() {
    const p = preset();
    const o = overrides[selected] || {};
    const cfg = {};
    FIELDS.forEach((f) => { cfg[f.key] = E.clampField(f.key, o[f.key], p[f.key]); });
    return cfg;
  }

  // ---------- Setup screen ----------

  function renderPresets() {
    $('presets').replaceChildren(...E.PRESETS.map((p) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(p.id === selected));
      b.dataset.id = p.id;
      const name = document.createElement('strong');
      name.textContent = p.name;
      const tag = document.createElement('small');
      tag.textContent = p.tag;
      b.append(name, tag);
      b.addEventListener('click', () => {
        selected = p.id;
        save('selected', selected);
        $('presets').querySelectorAll('button').forEach((x) =>
          x.setAttribute('aria-checked', String(x.dataset.id === selected)));
        refreshConfig();
      });
      return b;
    }));
  }

  function setField(key, value) {
    const next = E.clampField(key, value, config()[key]);
    overrides[selected] = Object.assign({}, overrides[selected], { [key]: next });
    save('overrides', overrides);
    refreshConfig();
  }

  function renderFields() {
    $('fields').replaceChildren(...FIELDS.map((f) => {
      const row = document.createElement('div');
      row.className = 'field';

      const label = document.createElement('label');
      label.className = 'field-label';
      label.htmlFor = 'f-' + f.key;
      label.style.setProperty('--c', `var(--${f.color})`);
      label.textContent = f.label;
      const help = document.createElement('small');
      help.textContent = f.help;
      label.append(help);

      const input = document.createElement('input');
      input.id = 'f-' + f.key;
      input.type = 'number';
      input.inputMode = 'numeric';
      [input.min, input.max] = E.LIMITS[f.key];
      input.addEventListener('change', () => setField(f.key, input.value));

      const button = (text, delta, verb) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = text;
        b.setAttribute('aria-label', `${verb} ${f.label}`);
        b.addEventListener('click', () => setField(f.key, config()[f.key] + delta));
        return b;
      };

      const stepper = document.createElement('div');
      stepper.className = 'stepper';
      stepper.append(button('−', -f.step, 'Decrease'), input, button('+', f.step, 'Increase'));

      row.append(label, stepper);
      return row;
    }));
  }

  function buildTimeline(el, segments, withFill) {
    el.replaceChildren(...segments.map((s) => {
      const span = document.createElement('span');
      span.style.flex = `${s.duration} 1 0`;
      span.style.setProperty('--c', `var(--${s.type})`);
      if (withFill) span.append(document.createElement('i'));
      return span;
    }));
  }

  function refreshConfig() {
    const cfg = config();
    const segments = E.buildSegments(cfg);
    FIELDS.forEach((f) => { $('f-' + f.key).value = cfg[f.key]; });
    $('presetNote').textContent = preset().note;
    $('totalTime').textContent = E.formatTime(E.totalDuration(segments));
    $('workTime').textContent = E.formatTime(cfg.work * cfg.rounds);
    buildTimeline($('timeline'), segments, false);
  }

  function renderHistory() {
    const weekAgo = Date.now() - 7 * 864e5;
    const week = history.filter((h) => h.at >= weekAgo).length;
    $('weekCount').textContent = history.length
      ? `${week} workout${week === 1 ? '' : 's'} in the last 7 days`
      : 'Finished workouts will show up here.';
    $('clearHistory').hidden = !history.length;
    $('history').replaceChildren(...history.slice(0, 5).map((h) => {
      const li = document.createElement('li');
      const a = document.createElement('span');
      a.textContent = new Date(h.at).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      const b = document.createElement('span');
      b.textContent = `${h.name} · ${h.rounds} × ${h.work} s${h.skipped ? ' · skipped parts' : ''}`;
      li.append(a, b);
      return li;
    }));
  }

  // ---------- Cues: beeps, voice, vibration ----------

  let audio = null;

  // Browsers only allow sound after a tap, so this is called from Start/Resume.
  function unlockAudio() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audio) audio = new Ctx();
    if (audio.state !== 'running') audio.resume();
  }

  function beep(freq, length = 0.15, delay = 0) {
    if (!options.sound || !audio) return;
    const t = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'square';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.25, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + length + 0.02);
  }

  function say(text) {
    if (!options.voice || !window.speechSynthesis) return;
    speechSynthesis.cancel();
    speechSynthesis.speak(new SpeechSynthesisUtterance(text));
  }

  function buzz(pattern) {
    if (options.vibrate && navigator.vibrate) navigator.vibrate(pattern);
  }

  function announce(seg) {
    if (seg.type === 'work') {
      beep(1175, 0.2); beep(1175, 0.2, 0.25); beep(1568, 0.45, 0.5);
      buzz([200, 80, 200, 80, 400]);
      say('Sprint! All out!');
    } else {
      beep(587, 0.5);
      buzz(400);
      say(seg.label);
    }
  }

  // ---------- Keep the screen awake while running ----------

  let wakeLock = null;

  async function holdScreen() {
    if (!navigator.wakeLock || wakeLock) return;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (!session || session.paused || session.done) { lock.release(); return; }
      wakeLock = lock;
      lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; });
    } catch { /* not allowed, e.g. low battery */ }
  }

  function releaseScreen() {
    if (wakeLock) wakeLock.release().catch(() => {});
    wakeLock = null;
  }

  // ---------- Running a workout ----------

  let session = null;
  let ticker = null;

  // Elapsed time comes from the clock, not from counting ticks, so it never drifts.
  const now = () => Date.now();
  const elapsedNow = () =>
    session.banked + (session.paused ? 0 : (now() - session.resumedAt) / 1000);

  function startWorkout() {
    const cfg = config();
    const segments = E.buildSegments(cfg);
    unlockAudio();
    session = {
      cfg, name: preset().name, segments,
      total: E.totalDuration(segments),
      banked: 0, resumedAt: now(), paused: false, done: false, skipped: false,
      index: -1, lastCount: null,
    };
    $('setup').hidden = true;
    $('run').hidden = false;
    window.scrollTo(0, 0);
    $('runName').textContent = session.name;
    $('pause').textContent = 'Pause';
    $('skip').disabled = false;
    disarmStop();
    $('run').classList.remove('paused');
    buildTimeline($('runTimeline'), segments, true);
    holdScreen();
    ticker = setInterval(tick, 100);
    tick();
    $('pause').focus();
  }

  function tick() {
    if (!session || session.done) return;
    const elapsed = Math.min(elapsedNow(), session.total);
    const index = E.segmentIndexAt(session.segments, elapsed);
    if (index >= session.segments.length) { finish(); return; }

    const seg = session.segments[index];
    const left = seg.end - elapsed;

    if (index !== session.index) {
      session.index = index;
      session.lastCount = null;
      announce(seg);
      showSegment(seg, index);
    }

    // 3-2-1 countdown before the next segment.
    const count = Math.ceil(left);
    if (!session.paused && count <= 3 && count < seg.duration && count !== session.lastCount) {
      session.lastCount = count;
      beep(880, 0.12);
      buzz(60);
    }

    $('clock').textContent = E.formatTime(left);
    $('ring').style.strokeDashoffset = String(100 * (1 - left / seg.duration));
    paintProgress(elapsed);
  }

  function showSegment(seg, index) {
    const next = session.segments[index + 1];
    $('run').dataset.phase = seg.type;
    $('phase').textContent = seg.label;
    $('hint').textContent = HINTS[seg.type];
    $('roundLabel').textContent =
      seg.type === 'warmup' ? `${session.cfg.rounds} sprint${session.cfg.rounds === 1 ? '' : 's'} ahead`
      : seg.type === 'cooldown' ? 'Sprints done'
      : `Sprint ${seg.round} of ${session.cfg.rounds}`;
    $('next').textContent = next
      ? `Next: ${next.type === 'work' ? 'Sprint' : next.label} · ${E.formatTime(next.duration)}`
      : 'Last stretch';
  }

  function paintProgress(elapsed) {
    $('elapsed').textContent = E.formatTime(Math.floor(elapsed));
    $('remaining').textContent = E.formatTime(session.total - elapsed);
    $('runTimeline').querySelectorAll('i').forEach((fill, i) => {
      const s = session.segments[i];
      const part = Math.min(1, Math.max(0, (elapsed - s.start) / s.duration));
      fill.style.width = (part * 100) + '%';
    });
  }

  function togglePause() {
    if (!session) return;
    if (session.done) { closeRun(); return; }
    unlockAudio();
    if (session.paused) {
      session.paused = false;
      session.resumedAt = now();
      holdScreen();
    } else {
      session.banked = elapsedNow();
      session.paused = true;
      releaseScreen();
      if (window.speechSynthesis) speechSynthesis.cancel();
    }
    $('pause').textContent = session.paused ? 'Resume' : 'Pause';
    $('run').classList.toggle('paused', session.paused);
    tick();
  }

  function skip() {
    if (!session || session.done) return;
    const seg = session.segments[E.segmentIndexAt(session.segments, elapsedNow())];
    if (!seg) return;
    session.skipped = true;
    session.banked = seg.end;
    session.resumedAt = now();
    tick();
  }

  function finish() {
    session.done = true;
    clearInterval(ticker);
    releaseScreen();
    beep(784, 0.2); beep(988, 0.2, 0.22); beep(1319, 0.5, 0.44);
    buzz([300, 100, 300]);
    say('Done. Great work!');

    history.unshift({
      at: now(), name: session.name,
      rounds: session.cfg.rounds, work: session.cfg.work, skipped: session.skipped,
    });
    history = history.slice(0, 100);
    save('history', history);

    $('run').dataset.phase = 'done';
    $('run').classList.remove('paused');
    $('phase').textContent = 'Done';
    $('clock').textContent = '✓';
    $('hint').textContent = 'Great work. Saved to your history.';
    $('roundLabel').textContent = '';
    $('next').textContent = '';
    $('ring').style.strokeDashoffset = '0';
    paintProgress(session.total);
    $('pause').textContent = 'Back to start';
    $('skip').disabled = true;
    disarmStop();
    $('stop').disabled = true;
  }

  function closeRun() {
    clearInterval(ticker);
    session = null;
    releaseScreen();
    if (window.speechSynthesis) speechSynthesis.cancel();
    $('run').hidden = true;
    $('setup').hidden = false;
    renderHistory();
    $('start').focus();
  }

  // "End" needs a second tap, so one sweaty mis-tap doesn't lose the workout.
  let stopTimer = null;

  function disarmStop() {
    clearTimeout(stopTimer);
    stopTimer = null;
    $('stop').textContent = 'End';
    $('stop').disabled = false;
  }

  function requestStop() {
    if (!session || session.done) return;
    if (stopTimer) { disarmStop(); closeRun(); return; }
    $('stop').textContent = 'Sure?';
    stopTimer = setTimeout(disarmStop, 3000);
  }

  // ---------- Wiring ----------

  $('start').addEventListener('click', startWorkout);
  $('pause').addEventListener('click', togglePause);
  $('skip').addEventListener('click', skip);
  $('stop').addEventListener('click', requestStop);

  $('reset').addEventListener('click', () => {
    delete overrides[selected];
    save('overrides', overrides);
    refreshConfig();
  });

  $('clearHistory').addEventListener('click', () => {
    if (!window.confirm('Delete all workout history?')) return;
    history = [];
    save('history', history);
    renderHistory();
  });

  [['optSound', 'sound'], ['optVoice', 'voice'], ['optVibrate', 'vibrate']].forEach(([id, key]) => {
    $(id).checked = options[key];
    $(id).addEventListener('change', () => {
      options[key] = $(id).checked;
      save('options', options);
      if (key === 'sound' && options.sound) { unlockAudio(); beep(880); }
      if (key === 'voice' && options.voice) say('Voice cues on');
    });
  });

  document.addEventListener('keydown', (ev) => {
    if (!session || ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.code === 'Space') {
      ev.preventDefault();
      togglePause();
    } else if (ev.code === 'ArrowRight') skip();
    else if (ev.code === 'Escape') requestStop();
  });
  // A focused button would also "click" on Space release and toggle twice.
  document.addEventListener('keyup', (ev) => {
    if (session && ev.code === 'Space') ev.preventDefault();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && session && !session.paused && !session.done) {
      holdScreen();
      tick();
    }
  });

  window.addEventListener('beforeunload', (ev) => {
    if (session && !session.done) ev.preventDefault();
  });

  renderPresets();
  renderFields();
  refreshConfig();
  renderHistory();
})();
