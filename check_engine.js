// check_engine.js: runs the calculator's own engine against golden_vectors.json.
// sag-engine.js and sag-data.js are byte-for-byte copies of the files served by bikelabstudio.com.
// Run:  node check_engine.js      (Node.js 18+, no dependencies)
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const M = require('./sag-engine.js');
global.window = {}; require('./sag-data.js');
const D = window.SAG_DATA, G = JSON.parse(fs.readFileSync(path.join(__dirname, 'golden_vectors.json'), 'utf8'));
let ok = 0, n = 0;
const check = (c, msg) => { n++; if (c) ok++; console.log((c ? 'OK   ' : 'FAIL ') + msg); };
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname, f))).digest('hex');

// 1. The files are the ones the vectors were made with.
check(sha('sag-engine.js') === G.engine_sha256, 'sag-engine.js matches its recorded SHA-256');
check(sha('sag-data.js') === G.data_sha256, 'sag-data.js matches its recorded SHA-256');

// 2. Starting pressure.
let bad = 0;
for (const [id, kg, e, good, psi] of G.initial) {
  const r = M.presionInicial(D, id ? { id, kg, ebike: !!e } : { tipo: 'amortiguador', kg });
  if (r.ok !== !!good || (r.ok && r.psi !== psi)) bad++;
}
check(bad === 0, `starting pressure: ${G.initial.length - bad} of ${G.initial.length} vectors`);

// 3. Correction with measured sag.
bad = 0;
const TYPE = ['horquilla', 'amortiguador'], TARGET = [[15, 20], [25, 30]];
for (const [t, travel, h, good, done, rep, psi] of G.correct) {
  const r = M.corregir(D, { tipo: TYPE[t], objetivo: TARGET[t], recorrido: travel, historial: h.map(([p, s]) => ({ psi: p, sag: s })) });
  if (r.ok !== !!good || !!r.listo !== !!done || !!r.repetir !== !!rep || (r.ok && r.psi !== psi)) bad++;
}
check(bad === 0, `correction: ${G.correct.length - bad} of ${G.correct.length} vectors`);

// 4. Rules that must always hold, over every table.
let over = 0, down = 0, step = 0, cells = 0;
for (const t of D.tablas) {
  const target = t.sag || TARGET[TYPE.indexOf(t.tipo)], mid = Math.sqrt(target[0] * target[1]);
  const top = t.limite || M.techoDe(t);
  for (let kg = t.filas[0][0]; kg <= t.filas[t.filas.length - 1][1]; kg += 7) {
    const a = M.presionInicial(D, { id: t.id, kg });
    if (t.limite && a.psi > t.limite) over++;
    for (const f of [0.6, 0.8, 1.3, 1.7]) {
      const r = M.corregir(D, { id: t.id, objetivo: target, historial: [{ psi: a.psi, sag: mid * f }] }); cells++;
      if (!r.ok || r.listo) continue;
      if (t.limite && r.psi > t.limite) over++;
      if ((f > 1 && r.psi < a.psi) || (f < 1 && r.psi > a.psi)) down++;
      if (Math.abs(r.psi - a.psi) > a.psi * 0.2 + 1 && r.psi <= top) step++;
    }
  }
}
check(over === 0, `never above the manufacturer's maximum (${cells} cases)`);
check(down === 0, 'too much sag never lowers the pressure; too little never raises it');
check(step === 0, 'no single correction moves the pressure more than 20 %');

console.log(`${ok}/${n} checks passed`);
process.exit(ok === n ? 0 : 1);
