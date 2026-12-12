/* Real measurements only. Streaming: one pass, no large temporary arrays (phone friendly).
   Input: array of Float32Array channels + sample rate. */
(function (root) {
  "use strict";
  var SLICES = 44;

  function Bq(b0, b1, b2, a1, a2) {
    this.b0 = b0; this.b1 = b1; this.b2 = b2; this.a1 = a1; this.a2 = a2;
    this.x1 = 0; this.x2 = 0; this.y1 = 0; this.y2 = 0;
  }
  Bq.prototype.step = function (v) {
    var o = this.b0 * v + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = v; this.y2 = this.y1; this.y1 = o;
    return o;
  };
  /* ITU-R BS.1770 K-weighting: shelf then high-pass, valid for any sample rate */
  function kStages(fs) {
    var f0 = 1681.974450955533, G = 3.999843853973347, Q = 0.7071752369554196;
    var K = Math.tan(Math.PI * f0 / fs), Vh = Math.pow(10, G / 20), Vb = Math.pow(Vh, 0.4996667741545416);
    var a0 = 1 + K / Q + K * K;
    var s1 = new Bq((Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0,
      2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0);
    f0 = 38.13547087602444; Q = 0.5003270373238773; K = Math.tan(Math.PI * f0 / fs); a0 = 1 + K / Q + K * K;
    return [s1, new Bq(1, -2, 1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0)];
  }
  function rbj(type, f, fs) {
    var w = 2 * Math.PI * f / fs, c = Math.cos(w), al = Math.sin(w) / (2 * Math.SQRT1_2), a0 = 1 + al;
    var b0 = type === "low" ? (1 - c) / 2 : (1 + c) / 2;
    var b1 = type === "low" ? 1 - c : -(1 + c);
    return new Bq(b0 / a0, b1 / a0, b0 / a0, -2 * c / a0, (1 - al) / a0);
  }
  function zeros(n) { var a = new Float64Array(n); return a; }
  function normalise(sets) {
    var max = 1e-9;
    sets.forEach(function (s) { for (var i = 0; i < s.length; i++) if (s[i] > max) max = s[i]; });
    return sets.map(function (s) { var o = []; for (var i = 0; i < s.length; i++) o.push(Math.pow(s[i] / max, 0.6)); return o; });
  }
  function rmsOf(sumsq, cnt) {
    var o = [];
    for (var i = 0; i < sumsq.length; i++) o.push(cnt[i] ? Math.sqrt(sumsq[i] / cnt[i]) : 0);
    return o;
  }

  function analyse(chs, fs) {
    var nch = chs.length, n = chs[0].length, L = chs[0], R = chs[1] || chs[0];
    var frames = Math.max(1, Math.ceil(n / fs * 20));
    var sub = Math.max(1, Math.round(0.1 * fs)), nsub = Math.floor(n / sub);
    var subE = zeros(nsub + 1);
    var bandSq = [], k = [], clipRun = [0, 0];
    for (var c = 0; c < 2; c++) {
      bandSq.push({ low: zeros(SLICES), mid: zeros(SLICES), high: zeros(SLICES) });
      k.push({
        kw: kStages(fs), lo: rbj("low", 200, fs), midHp: rbj("high", 200, fs), midLp: rbj("low", 4000, fs), hi: rbj("high", 4000, fs)
      });
    }
    var sliceCnt = zeros(SLICES), envSq = zeros(frames), envCnt = zeros(frames), envLp = rbj("low", 150, fs);
    var peak = 0, energy = 0, lr = 0, ll = 0, rr = 0, clips = [];

    for (var i = 0; i < n; i++) {
      var sl = (i * SLICES / n) | 0, fr = (i * frames / n) | 0, sb = (i / sub) | 0;
      sliceCnt[sl]++;
      for (var ch = 0; ch < 2; ch++) {
        var x = ch ? R[i] : L[i], kk = k[ch], a = x < 0 ? -x : x;
        if (ch < nch) {
          if (a > peak) peak = a;
          energy += x * x;
          if (a >= 0.999) { if (++clipRun[ch] === 3) clips.push(i / n); } else clipRun[ch] = 0;
          if (sb < nsub) { var w = kk.kw[1].step(kk.kw[0].step(x)); subE[sb] += w * w; }
        }
        var lo = kk.lo.step(x), md = kk.midLp.step(kk.midHp.step(x)), hi = kk.hi.step(x), bq = bandSq[ch];
        bq.low[sl] += lo * lo; bq.mid[sl] += md * md; bq.high[sl] += hi * hi;
      }
      lr += L[i] * R[i]; ll += L[i] * L[i]; rr += R[i] * R[i];
      var m = envLp.step((L[i] + R[i]) / 2);
      envSq[fr] += m * m; envCnt[fr]++;
    }

    /* integrated loudness: 400 ms blocks, 100 ms hop, absolute -70 and relative -10 gates */
    var LU = function (v) { return -0.691 + 10 * Math.log10(v); }, p = [];
    for (var j = 0; j + 4 <= nsub; j++) p.push((subE[j] + subE[j + 1] + subE[j + 2] + subE[j + 3]) / (4 * sub));
    var abs = p.filter(function (v) { return v > 0 && LU(v) > -70; }), lufs = -Infinity;
    if (abs.length) {
      var mean = function (a2) { var s = 0; for (var q = 0; q < a2.length; q++) s += a2[q]; return s / a2.length; };
      var gate = LU(mean(abs)) - 10, kept = abs.filter(function (v) { return LU(v) > gate; });
      lufs = LU(mean(kept));
    }

    var scaled = {};
    ["low", "mid", "high"].forEach(function (name) {
      var s = normalise([rmsOf(bandSq[0][name], sliceCnt), rmsOf(bandSq[1][name], sliceCnt)]);
      scaled[name] = { l: s[0], r: s[1] };
    });
    var env = normalise([rmsOf(envSq, envCnt)])[0];
    var db = function (v) { return v > 0 ? 20 * Math.log10(v) : -Infinity; };
    var rms = Math.sqrt(energy / (n * nch));
    return {
      slices: SLICES, duration: n / fs, channels: nch,
      peakDb: db(peak), rmsDb: db(rms), crestDb: peak > 0 ? db(peak) - db(rms) : 0,
      lufs: lufs, correlation: ll && rr ? lr / Math.sqrt(ll * rr) : 1,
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
