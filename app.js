(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var cv = $("card"), g = cv.getContext("2d");
  var W = 1080, H = 1350, CX = 540, TOP = 250, BOT = 1010;
  var data = null, buffer = null, ac = null, src = null, startAt = 0, recorder = null, job = 0, clipTimer = 0;
  var MONO = "ui-monospace, Menlo, Consolas, monospace";

  function say(t) { $("status").textContent = t; }
  function spineX(t) { return CX + Math.sin(t * Math.PI * 2.1 + 0.4) * 22; }
  function spineY(t) { return TOP + t * (BOT - TOP); }
  function chest(t) { return 0.42 + 0.58 * Math.sin(Math.PI * (0.12 + t * 0.76)); }

  function rib(x, y, side, len, drop, color, width) {
    var ex = x + side * len, ey = y + drop;
    g.beginPath();
    g.moveTo(x + side * 14, y);
    g.bezierCurveTo(x + side * len * 0.45, y - 34, ex + side * len * 0.12, y - 6, ex, ey);
    g.strokeStyle = color; g.lineWidth = width * 3.4; g.globalAlpha = 0.09; g.stroke();
    g.lineWidth = width; g.globalAlpha = 0.62; g.stroke();
    return [ex, ey];
  }

  function film() {
    var bg = g.createRadialGradient(CX, 600, 60, CX, 640, 820);
    bg.addColorStop(0, "#11303b"); bg.addColorStop(0.65, "#07141b"); bg.addColorStop(1, "#020608");
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.strokeStyle = "#2f6b76"; g.lineWidth = 2; g.strokeRect(26, 26, W - 52, H - 52);
    g.fillStyle = "#2f6b76";
    for (var y = 70; y < H - 60; y += 46) { g.fillRect(8, y, 10, 22); g.fillRect(W - 18, y, 10, 22); }
  }

  function text(s, x, y, size, color, align, font) {
    g.font = (font || "") + " " + size + "px " + (font ? "Georgia, serif" : MONO);
    g.fillStyle = color; g.textAlign = align || "left"; g.fillText(s, x, y);
  }
  function clock(s) { s = Math.round(s); return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2); }
  function num(v, d) { return isFinite(v) ? v.toFixed(d === undefined ? 1 : d) : "none"; }
  function serial() {
    var h = 2166136261, s = data.env.length + "|" + data.rmsDb.toFixed(4) + "|" + data.peakDb.toFixed(4) +
      "|" + data.bands.mid.l.map(function (v) { return v.toFixed(2); }).join("");
    for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return "AH-" + ("0000000" + (h >>> 0).toString(16)).slice(-8).toUpperCase();
  }

  function empty() {
    film();
    g.globalCompositeOperation = "lighter";
    for (var i = 0; i < 24; i++) {
      var t = i / 23;
      [-1, 1].forEach(function (s) { rib(spineX(t), spineY(t), s, 270 * chest(t), 52, "#1c5c66", 2); });
    }
    g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
    text("Awaiting patient", CX, 150, 56, "#e8b95a", "center", "italic");
    text("Choose a track to take the X-ray", CX, 1120, 28, "#7fb8c0", "center");
  }

  function draw(pos) {
    document.body.classList.toggle("empty", !data);
    if (!data) { empty(); return; }
    var playing = pos !== null, n = data.slices;
    var beat = data.env[Math.min(data.env.length - 1, Math.floor((playing ? pos : 0.37) * data.env.length))];
    if (!playing) beat = 0.5;
    film();
    g.globalCompositeOperation = "lighter"; g.lineCap = "round";
    var b = data.bands;
    for (var i = 0; i < n; i++) {
      var t = (i + 0.5) / n, x = spineX(t), y = spineY(t), c = chest(t);
      var near = playing ? Math.max(0, 1 - Math.abs(t - pos) * 14) : 0;
      [[-1, "l"], [1, "r"]].forEach(function (side) {
        var s = side[0], k = side[1], grow = 1 + near * 0.12;
        rib(x, y, s, (50 + 360 * b.low[k][i]) * c * grow, 46 + 26 * b.low[k][i], near > 0.4 ? "#c9fff8" : "#35d8c8", 3);
        rib(x, y + 4, s, (30 + 270 * b.mid[k][i]) * c * grow, 26, "#e8fbff", 1.4);
        var tip = rib(x, y - 3, s, (20 + 330 * b.high[k][i]) * c * grow, 8, "#6b5426", 1);
        g.globalAlpha = 0.9; g.fillStyle = "#e8b95a";
        g.beginPath(); g.arc(tip[0], tip[1], 1.5 + 4 * b.high[k][i], 0, 7); g.fill();
      });
    }
    /* spine */
    for (var v = 0; v < n; v++) {
      var tv = (v + 0.5) / n, vx = spineX(tv), vy = spineY(tv), w = 15 + 9 * chest(tv);
      g.globalAlpha = 0.85; g.fillStyle = playing && tv <= pos ? "#e8b95a" : "#bfeef2";
      g.beginPath();
      g.moveTo(vx - w, vy - 3); g.quadraticCurveTo(vx, vy - 11, vx + w, vy - 3);
      g.lineTo(vx + w * 0.55, vy + 5); g.quadraticCurveTo(vx, vy, vx - w * 0.55, vy + 5);
      g.closePath(); g.fill();
    }
    /* heart: a knot of rings shaped by the low end around this moment */
    var hx = spineX(0.36) - 62, hy = spineY(0.36), R = 40 + 30 * beat;
    var glow = g.createRadialGradient(hx, hy, 0, hx, hy, R * 2.6);
    glow.addColorStop(0, "rgba(255,90,54," + (0.35 + 0.4 * beat) + ")"); glow.addColorStop(1, "rgba(255,90,54,0)");
    g.globalAlpha = 1; g.fillStyle = glow; g.beginPath(); g.arc(hx, hy, R * 2.6, 0, 7); g.fill();
    var from = Math.floor((playing ? pos : 0.3) * data.env.length);
    for (var ring = 0; ring < 4; ring++) {
      g.beginPath();
      for (var a = 0; a <= 90; a++) {
        var e = data.env[(from + (a % 90) + ring * 31) % data.env.length], ang = a / 90 * Math.PI * 2;
        var rad = R * (1 - ring * 0.17) * (0.75 + 0.5 * e);
        var sx = Math.sin(ang), px = hx + rad * sx * sx * sx * 1.15;
        var py = hy - rad * (0.81 * Math.cos(ang) - 0.31 * Math.cos(2 * ang) - 0.12 * Math.cos(3 * ang) - 0.06 * Math.cos(4 * ang));
        a ? g.lineTo(px, py) : g.moveTo(px, py);
      }
      g.strokeStyle = ring % 2 ? "#e8b95a" : "#ff5a36"; g.lineWidth = 2; g.globalAlpha = 0.8; g.stroke();
    }
    g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
    /* fractures */
    var shown = {};
    data.clips.forEach(function (t) {
      var slot = Math.floor(t * n); if (shown[slot]) return; shown[slot] = 1;
      var x = spineX(t), y = spineY(t);
      g.strokeStyle = "#ff5a36"; g.lineWidth = 3; g.beginPath(); g.moveTo(x - 46, y - 8);
      [[-24, 7], [-6, -9], [10, 10], [26, -6], [46, 8]].forEach(function (p) { g.lineTo(x + p[0], y + p[1]); });
      g.stroke();
    });
    if (playing) {
      var ly = spineY(pos);
      var beam = g.createLinearGradient(0, ly - 60, 0, ly);
      beam.addColorStop(0, "rgba(95,242,224,0)"); beam.addColorStop(1, "rgba(95,242,224,0.2)");
      g.fillStyle = beam; g.fillRect(28, ly - 60, W - 56, 60);
      g.fillStyle = "#5ff2e0"; g.fillRect(28, ly, W - 56, 2);
    }
    words();
  }

  function words() {
    var name = $("name").value.trim() || "Unnamed patient", artist = $("artist").value.trim();
    var size = 62; g.font = "italic " + size + "px Georgia, serif";
    while (g.measureText(name).width > 920 && size > 26) { size -= 2; g.font = "italic " + size + "px Georgia, serif"; }
    text("AUDIO HOSPITAL  /  ADMISSION " + serial(), CX, 78, 23, "#7fb8c0", "center");
    text(name, CX, 146, size, "#e8b95a", "center", "italic");
    if (artist) text(artist, CX, 188, 28, "#e8fbff", "center");
    text("L", 56, TOP, 40, "#e8fbff"); text("R", W - 56, TOP, 40, "#e8fbff", "right");
    text("0:00", 56, TOP + 34, 20, "#7fb8c0"); text(clock(data.duration), 56, BOT, 20, "#7fb8c0");
    g.fillStyle = "#2f6b76"; g.fillRect(60, 1092, W - 120, 1);
    var vit = [["LOUDNESS", num(data.lufs), "LUFS"], ["PEAK", num(data.peakDb), "dBFS"],
      ["CREST", num(data.crestDb), "dB"], ["STEREO", data.channels < 2 ? "mono" : num(data.correlation, 2), data.channels < 2 ? "" : "corr"]];
    vit.forEach(function (v, i) {
      var x = 60 + i * 250;
      text(v[0], x, 1128, 20, "#7fb8c0"); text(v[1], x, 1174, 42, "#e8fbff"); text(v[2], x, 1202, 18, "#7fb8c0");
    });
    data.diagnosis.forEach(function (d, i) {
      text("+  " + d, 60, 1244 + i * 31, 24, /Fracture|warning|hot/.test(d) ? "#ff5a36" : "#5ff2e0");
    });
  }

  function wavRate(buf) {
    if (buf.byteLength < 44) return 0;
    var v = new DataView(buf), tag = function (o) { return String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3)); };
    if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return 0;
    for (var o = 12; o + 16 <= v.byteLength; o += 8 + v.getUint32(o + 4, true) + (v.getUint32(o + 4, true) & 1))
      if (tag(o) === "fmt ") return v.getUint32(o + 12, true);
    return 0;
  }

  function stop() {
    clearTimeout(clipTimer);
    if (recorder && recorder.state !== "inactive") recorder.stop();
    if (src) { src.onended = null; try { src.stop(); } catch (e) {} src = null; }
    $("play").classList.remove("on"); $("play").querySelector(".t").textContent = "Play";
    draw(null);
  }

  function admit(file) {
    if (!file) return;
    stop();
    var mine = ++job;
    data = null; buffer = null; ["play", "png", "vid"].forEach(function (i) { $(i).disabled = true; });
    draw(null);
    if (file.size > 150 * 1024 * 1024) { say("That file is over 150 MB. Export a smaller WAV or MP3."); return; }
    say("Admitting " + file.name + "…");
    file.arrayBuffer().then(function (raw) {
      var rate = wavRate(raw);
      if (!(rate >= 8000 && rate <= 192000)) rate = 48000;
      var Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      return new Off(2, 1, rate).decodeAudioData(raw);
    }).then(function (buf) {
      if (mine !== job) return;
      if (buf.duration > 720) { say("Tracks up to 12 minutes only. This one is longer."); return; }
      say("Scanning…");
      var chs = [];
      for (var c = 0; c < Math.min(2, buf.numberOfChannels); c++) chs.push(buf.getChannelData(c).slice());
      var done = function (d) {
        if (mine !== job) return;
        data = d; buffer = buf;
        $("name").value = file.name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").slice(0, 34);
        ["play", "png"].forEach(function (i) { $(i).disabled = false; });
        $("vid").disabled = !(window.MediaRecorder && cv.captureStream);
        draw(null);
        say("Scan complete. " + Math.round(d.duration) + " seconds, " + d.channels + (d.channels > 1 ? " channels." : " channel."));
      };
      var fail = function (m) { if (mine === job) say("Scan failed: " + m); };
      var w = new Worker("worker.js");
      w.onmessage = function (e) { w.terminate(); e.data.ok ? done(e.data.d) : fail(e.data.error); };
      w.onerror = function () { w.terminate(); fail("the scanner could not start. Reload and try again."); };
      w.postMessage({ chs: chs, fs: buf.sampleRate }, chs.map(function (c) { return c.buffer; }));
    }).catch(function () { if (mine === job) say("This browser can't read that file. Try WAV or MP3."); });
  }

  function play(offset, extra) {
    var AC = window.AudioContext || window.webkitAudioContext;
    ac = ac || new AC(); ac.resume();
    src = ac.createBufferSource(); src.buffer = buffer;
    src.connect(ac.destination); if (extra) src.connect(extra);
    src.onended = stop;
    startAt = ac.currentTime - offset; src.start(0, offset);
    $("play").classList.add("on"); $("play").querySelector(".t").textContent = "Stop";
    var last = 0;
    (function frame(mine) {
      if (src !== mine) return;
      var now = performance.now();
      if (now - last >= 33) { last = now; draw(Math.max(0, Math.min(1, (ac.currentTime - startAt) / buffer.duration))); }
      requestAnimationFrame(function () { frame(mine); });
    })(src);
  }

  function save(blob, ext) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = ($("name").value.trim().replace(/[^\p{L}\p{N} ._-]/gu, "") || "admission-card") + "." + ext;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }

  function record() {
    stop();
    var AC = window.AudioContext || window.webkitAudioContext;
    ac = ac || new AC();
    var len = Math.min(15, buffer.duration);
    /* start the clip at the strongest low-end stretch */
    var win = Math.floor(len * 20), sum = 0, best = 0, at = 0;
    for (var i = 0; i < data.env.length; i++) {
      sum += data.env[i]; if (i >= win) sum -= data.env[i - win];
      if (i >= win - 1 && sum > best) { best = sum; at = i - win + 1; }
    }
    var out = ac.createMediaStreamDestination(), stream = cv.captureStream(30);
    stream.addTrack(out.stream.getAudioTracks()[0]);
    var type = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm"]
      .filter(function (t) { return MediaRecorder.isTypeSupported(t); })[0];
    var chunks = [];
    recorder = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 6000000 } : {});
    recorder.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data); };
    recorder.onstop = function () {
      var mime = recorder.mimeType || type || "video/webm", ext = /mp4/.test(mime) ? "mp4" : "webm";
      stream.getTracks().forEach(function (t) { t.stop(); });
      recorder = null; $("vid").disabled = false;
      save(new Blob(chunks, { type: mime }), ext);
      say("Clip saved as ." + ext + (ext === "webm" ? ". Some apps, WhatsApp included, may not play .webm." : "."));
    };
    $("vid").disabled = true;
    say("Recording " + Math.round(len) + " seconds. Keep this screen open.");
    play(at / 20, out); recorder.start(500);
    clipTimer = setTimeout(stop, len * 1000);
  }

  $("file").addEventListener("change", function (e) { admit(e.target.files[0]); e.target.value = ""; });
  ["dragenter", "dragover", "dragleave", "drop"].forEach(function (n) {
    window.addEventListener(n, function (e) {
      e.preventDefault();
      document.body.classList.toggle("over", n === "dragenter" || n === "dragover");
      if (n === "drop" && e.dataTransfer.files.length) admit(e.dataTransfer.files[0]);
    });
  });
  cv.addEventListener("click", function () { if (!data) $("file").click(); });
  $("edit").onclick = function () {
    var open = $("label").hidden;
    $("label").hidden = !open; $("edit").setAttribute("aria-expanded", String(open));
    if (open) $("name").focus();
  };
  $("info").onclick = function () { var d = $("about"); d.showModal ? d.showModal() : d.setAttribute("open", ""); };
  $("about").addEventListener("click", function (e) { if (e.target === this) this.close(); });

  /* install: use the browser's own prompt when it offers one */
  var deferred = null, standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault(); deferred = e; if (!standalone) $("install").hidden = false;
  });
  window.addEventListener("appinstalled", function () { deferred = null; $("install").hidden = true; say("Installed. Open it from your home screen or app list."); });
  $("install").onclick = function () {
    if (!deferred) return;
    deferred.prompt(); deferred.userChoice.then(function () { deferred = null; $("install").hidden = true; });
  };
  $("play").onclick = function () { src ? stop() : play(0); };
  $("png").onclick = function () { stop(); cv.toBlob(function (b) { save(b, "png"); say("Image saved."); }, "image/png"); };
  $("vid").onclick = record;
  $("name").oninput = $("artist").oninput = function () { if (!src) draw(null); };
  draw(null);
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").then(function (reg) {
      setInterval(function () { reg.update().catch(function () {}); }, 3600000);
    }).catch(function () {});
  }
})();
