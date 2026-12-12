importScripts("analysis.js");
onmessage = function (e) {
  try { var d = AH.analyse(e.data.chs, e.data.fs); d.diagnosis = AH.diagnose(d); postMessage({ ok: true, d: d }); }
  catch (err) { postMessage({ ok: false, error: String(err && err.message || err) }); }
};
