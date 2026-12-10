/* Shavrock listening helper: hears the band through the microphone and describes the sound
   five times a second as 12 "note colour" values (which notes/chords are ringing) plus loudness.
   Used by the Teach page (to learn a song) and by the control screen in Auto mode (to recognise it). */
window.ShavListen = (() => {
  const RATE = 5;                    // frames per second
  let ctx = null, stream = null, an = null, timer = null, freq = null, wave = null, onFrame = null;

  // source 'mic' (default) or 'tab': the sound playing in this browser tab (desktop Chrome: tick "Share tab audio")
  async function start(cb, source) {
    onFrame = cb;
    if (timer) return true;
    if (source === 'tab') {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, preferCurrentTab: true, selfBrowserSurface: 'include', systemAudio: 'include' });
      stream.getVideoTracks().forEach((t) => t.stop());
      if (!stream.getAudioTracks().length) { stream.getTracks().forEach((t) => t.stop()); throw new Error('no-tab-audio'); }
    } else {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    }
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') await ctx.resume();
    an = ctx.createAnalyser(); an.fftSize = 8192; an.smoothingTimeConstant = 0.5;
    ctx.createMediaStreamSource(stream).connect(an);
    freq = new Float32Array(an.frequencyBinCount); wave = new Float32Array(an.fftSize);
    timer = setInterval(tick, 1000 / RATE);
    return true;
  }

  function stop() {
    clearInterval(timer); timer = null;
    try { stream && stream.getTracks().forEach((t) => t.stop()); } catch (e) {}
    try { ctx && ctx.close(); } catch (e) {}
    ctx = stream = an = null;
  }

  function tick() {
    an.getFloatFrequencyData(freq); an.getFloatTimeDomainData(wave);
    const chroma = new Array(12).fill(0), hz = ctx.sampleRate / an.fftSize;
    for (let i = Math.ceil(60 / hz); i < freq.length && i * hz < 4200; i++) {
      const m = Math.pow(10, freq[i] / 20);
      const pc = ((Math.round(12 * Math.log2(i * hz / 440) + 69) % 12) + 12) % 12;
      chroma[pc] += m * m;
    }
    const mx = Math.max(...chroma) || 1;
    let rms = 0; for (let i = 0; i < wave.length; i++) rms += wave[i] * wave[i];
    const db = 10 * Math.log10(rms / wave.length + 1e-12);
    const frame = chroma.map((c) => Math.min(9, Math.round(9 * Math.sqrt(c / mx))));
    frame.push(Math.max(0, Math.min(9, Math.round((db + 60) / 6.5))));   // loudness 0..9
    onFrame && onFrame(frame, Date.now());
  }

  const encode = (frames) => frames.map((f) => f.join('')).join('');
  const decode = (s) => { const out = []; for (let i = 0; i + 13 <= (s || '').length; i += 13) out.push(s.slice(i, i + 13).split('').map(Number)); return out; };

  // How alike two stretches of sound are (0..1), ignoring near-silence
  function sim(a, b) {
    let tot = 0, n = 0;
    for (let i = 0; i < a.length; i++) {
      const x = a[i], y = b[i]; if (!y) break;
      if (x[12] < 2 && y[12] < 2) continue;
      let d = 0, nx = 0, ny = 0;
      for (let k = 0; k < 12; k++) { d += x[k] * y[k]; nx += x[k] * x[k]; ny += y[k] * y[k]; }
      tot += nx && ny ? d / Math.sqrt(nx * ny) : 0; n++;
    }
    return n >= a.length * 0.6 ? tot / n : 0;
  }
  // Find where the last few seconds heard fit best in a learned recording, searching frames [from, to)
  function locate(recent, tmpl, from, to) {
    let best = -1, bestScore = 0;
    for (let k = Math.max(0, from); k <= Math.min(tmpl.length - recent.length, to); k++) {
      const s = sim(recent, tmpl.slice(k, k + recent.length));
      if (s > bestScore) { bestScore = s; best = k; }
    }
    return { at: best, score: bestScore };   // `at` = frame where the heard stretch starts
  }

  return { RATE, start, stop, encode, decode, sim, locate, get on() { return !!timer; } };
})();
