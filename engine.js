// Pure timer logic, shared by the app (browser) and the tests (Node).
(function (root) {
  'use strict';

  const PRESETS = [
    {
      id: 'one', name: 'One and Done', tag: '3 × 20 s',
      note: 'The “one-minute workout”: three all-out 20 s sprints inside 10 minutes.',
      warmup: 120, work: 20, rest: 120, rounds: 3, cooldown: 180,
    },
    {
      id: 'rehit', name: 'REHIT', tag: '2 × 20 s',
      note: 'Reduced-exertion HIIT: two all-out sprints with easy movement around them.',
      warmup: 120, work: 20, rest: 180, rounds: 2, cooldown: 180,
    },
    {
      id: 'sit', name: 'Classic SIT', tag: '4 × 30 s',
      note: 'Wingate-style sprint intervals with long recoveries. Very demanding.',
      warmup: 300, work: 30, rest: 240, rounds: 4, cooldown: 180,
    },
    {
      id: 'tabata', name: 'Tabata', tag: '8 × 20/10',
      note: 'Eight rounds of 20 s hard and 10 s rest.',
      warmup: 300, work: 20, rest: 10, rounds: 8, cooldown: 180,
    },
    {
      id: 'custom', name: 'Custom', tag: 'Your own',
      note: 'Set every interval yourself.',
      warmup: 120, work: 20, rest: 100, rounds: 3, cooldown: 120,
    },
  ];

  const LIMITS = {
    warmup: [0, 1800],
    work: [5, 600],
    rest: [0, 900],
    rounds: [1, 30],
    cooldown: [0, 1800],
  };

  function clampField(key, value, fallback) {
    const [min, max] = LIMITS[key];
    const n = Math.round(Number(value));
    if (value === '' || value === null || !Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  // Turn a config into a flat list of segments with start/end times in seconds.
  // Zero-length segments are dropped; there is no recovery after the last sprint.
  function buildSegments(cfg) {
    const list = [];
    let t = 0;
    const add = (type, label, duration, round) => {
      if (duration <= 0) return;
      list.push({ type, label, duration, round, start: t, end: t + duration });
      t += duration;
    };
    add('warmup', 'Warm-up', cfg.warmup, 0);
    for (let r = 1; r <= cfg.rounds; r++) {
      add('work', 'SPRINT', cfg.work, r);
      if (r < cfg.rounds) add('rest', 'Recover', cfg.rest, r);
    }
    add('cooldown', 'Cool-down', cfg.cooldown, cfg.rounds);
    return list;
  }

  function totalDuration(segments) {
    return segments.length ? segments[segments.length - 1].end : 0;
  }

  // Index of the segment containing `elapsed`; segments.length once finished.
  function segmentIndexAt(segments, elapsed) {
    const i = segments.findIndex((s) => elapsed < s.end);
    return i === -1 ? segments.length : i;
  }

  function formatTime(seconds) {
    const s = Math.max(0, Math.ceil(seconds - 1e-6));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  const api = { PRESETS, LIMITS, clampField, buildSegments, totalDuration, segmentIndexAt, formatTime };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Engine = api;
})(typeof window !== 'undefined' ? window : globalThis);
