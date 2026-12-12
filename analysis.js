/* Real measurements only. Input: array of Float32Array channels + sample rate. */
(function (root) {
  "use strict";
  var SLICES = 44;

  function biquad(x, b0, b1, b2, a1, a2) {
    var y = new Float32Array(x.length), x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (var i = 0; i < x.length; i++) {
      var v = x[i], o = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = v; y2 = y1; y1 = o; y[i] = o;
    }
    return y;
  }
  /* ITU-R BS.1770 K-weighting, coefficients valid for any sample rate */
  function kWeight(x, fs) {
    var f0 = 1681.974450955533, G = 3.999843853973347, Q = 0.7071752369554196;
    var K = Math.tan(Math.PI * f0 / fs), Vh = Math.pow(10, G / 20), Vb = Math.pow(Vh, 0.4996667741545416);
    var a0 = 1 + K / Q + K * K;
    var s = biquad(x, (Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0,
      2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0);
    f0 = 38.13547087602444; Q = 0.5003270373238773; K = Math.tan(Math.PI * f0 / fs); a0 = 1 + K / Q + K * K;
    return biquad(s, 1, -2, 1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0);
  }
  function loudness(chs, fs) {
    var w = chs.map(function (c) { return kWeight(c, fs); });
    var block = Math.round(0.4 * fs), hop = Math.round(0.1 * fs), p = [];
    for (var s = 0; s + block <= w[0].length; s += hop) {
      var sum = 0;
      for (var c = 0; c < w.length; c++) {
        var e = 0;
        for (var i = s; i < s + block; i++) e += w[c][i] * w[c][i];
        sum += e / block;
      }
      p.push(sum);
    }
    var L = function (v) { return -0.691 + 10 * Math.log10(v); };
    var mean = function (a) { return a.reduce(function (x, y) { return x + y; }, 0) / a.length; };
    var abs = p.filter(function (v) { return v > 0 && L(v) > -70; });
    if (!abs.length) return -Infinity;
    var gate = L(mean(abs)) - 10;
    return L(mean(abs.filter(function (v) { return L(v) > gate; })));
  }
  function filter(x, fs, type, f) {
    var w = 2 * Math.PI * f / fs, c = Math.cos(w), al = Math.sin(w) / (2 * Math.SQRT1_2), a0 = 1 + al;
    var b0 = type === "low" ? (1 - c) / 2 : (1 + c) / 2;
    var b1 = type === "low" ? 1 - c : -(1 + c);
    return biquad(x, b0 / a0, b1 / a0, b0 / a0, -2 * c / a0, (1 - al) / a0);
  }
  function sliceRms(x, n) {
    var out = [], len = x.length;
    for (var s = 0; s < n; s++) {
      var a = Math.floor(s * len / n), b = Math.max(a + 1, Math.floor((s + 1) * len / n)), e = 0;
      for (var i = a; i < b && i < len; i++) e += x[i] * x[i];
      out.push(Math.sqrt(e / (b - a)));
    }
    return out;
  }
  function normalise(sets) {
    var max = 1e-9;
    sets.forEach(function (s) { s.forEach(function (v) { if (v > max) max = v; }); });
    return sets.map(function (s) { return s.map(function (v) { return Math.pow(v / max, 0.6); }); });
  }

  function analyse(chs, fs) {
    var L = chs[0], R = chs[1] || chs[0], n = L.length;
    var peak = 0, energy = 0, clips = [], lr = 0, ll = 0, rr = 0;
    chs.forEach(function (c) {
      var run = 0;
      for (var i = 0; i < c.length; i++) {
        var a = Math.abs(c[i]);
        if (a > peak) peak = a;
        energy += c[i] * c[i];
        if (a >= 0.999) { run++; if (run === 3) clips.push(i / c.length); } else run = 0;
      }
    });
    for (var i = 0; i < n; i++) { lr += L[i] * R[i]; ll += L[i] * L[i]; rr += R[i] * R[i]; }
    var rms = Math.sqrt(energy / (n * chs.length));
    var bands = [L, R].map(function (c) {
      return {
        low: sliceRms(filter(c, fs, "low", 200), SLICES),
        mid: sliceRms(filter(filter(c, fs, "high", 200), fs, "low", 4000), SLICES),
        high: sliceRms(filter(c, fs, "high", 4000), SLICES)
      };
    });
    var scaled = {};
    ["low", "mid", "high"].forEach(function (k) {
      var s = normalise([bands[0][k], bands[1][k]]);
      scaled[k] = { l: s[0], r: s[1] };
    });
    var mono = new Float32Array(n);
    for (var j = 0; j < n; j++) mono[j] = (L[j] + R[j]) / 2;
    var frames = Math.max(1, Math.ceil(n / fs * 20));
    var env = normalise([sliceRms(filter(mono, fs, "low", 150), frames)])[0];
    var db = function (v) { return v > 0 ? 20 * Math.log10(v) : -Infinity; };
    return {
      slices: SLICES, duration: n / fs, channels: chs.length,
      peakDb: db(peak), rmsDb: db(rms), crestDb: peak > 0 ? db(peak) - db(rms) : 0,
      lufs: loudness(chs, fs),
      correlation: ll && rr ? lr / Math.sqrt(ll * rr) : 1,
      clips: clips, bands: scaled, env: env
    };
  }
  function diagnose(d) {
    if (!isFinite(d.lufs)) return ["No signal detected"];
    var out = [];
    out.push(d.clips.length ? "Fractures: " + d.clips.length + " clipped spot" + (d.clips.length > 1 ? "s" : "") : "No clipped spots found");
    if (d.lufs > -13) out.push("Runs hot: streaming at -14 would turn it down");
    else if (d.lufs < -18) out.push("Quiet pulse: room to raise the level");
    else out.push("Pulse sits near streaming level");
    if (d.channels < 2) out.push("Mono patient");
    else if (d.correlation < 0) out.push("Phase warning: may thin out in mono");
    else if (d.correlation > 0.95) out.push("Narrow chest: nearly mono");
    else out.push("Healthy stereo breathing");
    return out;
  }
  root.AH = { analyse: analyse, diagnose: diagnose };
})(typeof window !== "undefined" ? window : globalThis);
