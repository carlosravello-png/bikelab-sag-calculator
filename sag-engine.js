/* BikeLab SAG Calculator, motor 2.0.0. (c) 2026 Carlos Eduardo Ravello Joo, ORCID 0009-0007-5631-7436.
   PolyForm Noncommercial 1.0.0. DOI 10.5281/zenodo.24484750. Método: https://doi.org/10.5281/zenodo.25808689
   Paso 1: presión inicial, leída de la tabla del fabricante o de una regla general.
   Paso 2: corrección con el SAG que mide el usuario. Con dos mediciones separadas, aprende cómo responde esa suspensión. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.MotorSAG = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // Respuesta de la presión al SAG: P proporcional a SAG^(-k). NO hay una k medida: en las tablas de Ibis cambia con
  // el peso (0,39 a 1,27 en amortiguadores). Se arranca bajo a propósito: quedarse corto se corrige en el paso
  // siguiente; pasarse hace oscilar. zona: margen de la presión inicial, en tanto por uno (bomba, tabla y persona).
  const TIPOS = new Map([
    ['horquilla', { k: 0.60, techo: 120, suelo: 20, max: 300, zona: 0.10 }],
    ['amortiguador', { k: 0.50, techo: 275, suelo: 40, max: 350, zona: 0.10 }]]);   // max: el límite más alto de cualquier fabricante en datos.json
  const ZONA_REGLA = 0.20;             // la regla «psi = libras» falla más: ±19 % contra 25 tablas
  const K_MIN = 0.25, K_MAX = 3.0;     // lo que se acepta como respuesta aprendida
  const RUIDO_SAG = 4;                 // puntos de SAG: por debajo, dos mediciones apenas enseñan nada
  const TOLERANCIA = 1.5;              // puntos de SAG
  const PASO_MAX = 0.20;               // ninguna corrección mueve más del 20 %
  const LB = 2.2046226;
  const numero = x => typeof x === 'number' && isFinite(x);
  const no = motivo => ({ ok: false, motivo });
  const buscar = (datos, id) => datos && Array.isArray(datos.tablas) && datos.tablas.find(x => x.id === id);
  // La presión no es un número exacto: dos bombas no marcan igual. Se da una zona, sin pasar del máximo.
  const zonaDe = (psi, z, limite) => [Math.round(psi * (1 - z)), Math.min(limite || Infinity, Math.round(psi * (1 + z)))];
  const cercaDelMax = (psi, limite) => limite && psi >= limite * 0.9 ? ['estás cerca del máximo (' + limite + ' psi): las bombas pueden marcar de menos, compruébalo con otra'] : [];
  const techoDe = t => Math.floor(Math.max(...t.filas.map(f => f[3])));

  // Interpola entre los puntos de la tabla. Antes del primero y después del último, el valor queda plano.
  function enTabla(t, kg) {
    if (!numero(kg)) return null;
    const f = t.filas, a = t.anclas;
    if (kg < f[0][0] || kg > f[f.length - 1][1]) return null;
    let psi;
    if (kg <= a[0][0]) psi = a[0][1];
    else if (kg >= a[a.length - 1][0]) psi = a[a.length - 1][1];
    else {
      let i = 0;
      while (kg > a[i + 1][0]) i++;
      psi = a[i][1] + (a[i + 1][1] - a[i][1]) * (kg - a[i][0]) / (a[i + 1][0] - a[i][0]);
    }
    let banda = null;
    for (const r of f) if (r[3] > r[2] && kg >= r[0] && kg <= r[1] && psi >= r[2] - 0.5 && psi <= r[3] + 0.5) { banda = [r[2], r[3]]; break; }
    return { psi, banda };
  }

  function presionInicial(datos, o) {
    const { id, kg, ebike } = o;
    if (!numero(kg) || kg <= 0) return no('peso no válido');
    if (id) {
      const t = buscar(datos, id);
      if (!t) return no('modelo sin tabla');
      const r = enTabla(t, kg);
      if (!r) return no('peso fuera de la tabla (' + t.filas[0][0] + ' a ' + t.filas[t.filas.length - 1][1] + ' kg)');
      let psi = r.psi, banda = r.banda;
      const avisos = [];
      if (ebike) {
        if (t.ebike > 0) { psi += t.ebike; banda = banda && [banda[0] + t.ebike, banda[1] + t.ebike]; }
        else avisos.push(t.ebike === 0 ? 'esta tabla ya vale para e-bike: no se suma nada' : 'el fabricante no da ajuste para e-bike en esta tabla');
      }
      if (t.nota) avisos.push(t.nota);
      if (t.limite && banda) banda = banda.map(x => Math.min(x, t.limite));
      if (t.limite && Math.round(psi) > t.limite) {
        avisos.push('la tabla pide ' + Math.round(psi) + ' psi, pero el máximo del fabricante es ' + t.limite + ': no lo pases');
        psi = t.limite; banda = null;
      }
      psi = Math.round(psi);
      return { ok: true, nivel: 'A', psi, zona: zonaDe(psi, TIPOS.get(t.tipo).zona, t.limite), banda, limite: t.limite, sag: t.sag, fuente: t.fuente, anios: t.anios, avisos: [...avisos, ...cercaDelMax(psi, t.limite)] };
    }
    if (o.tipo === 'amortiguador') {
      const psi = Math.round(kg * LB);
      if (psi > TIPOS.get('amortiguador').techo) return no('demasiado peso para la regla general: usa la tabla de tu cuadro');
      if (psi < TIPOS.get('amortiguador').suelo) return no('muy poco peso para la regla general: usa la tabla de tu cuadro');
      return { ok: true, nivel: 'B', psi, zona: zonaDe(psi, ZONA_REGLA), banda: null, limite: null, sag: [25, 30],
        fuente: 'https://support.rockshox.com/hc/en-us/articles/4412440335643', anios: [],
        avisos: ['es solo un arranque: según el cuadro puede quedar muy lejos', 'mide el SAG y corrige antes de rodar', 'no pases del máximo impreso en tu amortiguador'] };
    }
    return no('sin fuente: no damos número');
  }

  /* o: { id (si hay tabla) o tipo, historial: [{psi, sag}...] en orden, objetivo: [min, max], recorrido (mm, opcional) }
     sag en % del recorrido del propio componente. Si hay id, el límite sale de la tabla: quien llama no puede olvidarlo. */
  function corregir(datos, o) {
    const { id, objetivo, recorrido } = o;
    const t = id ? buscar(datos, id) : null;
    if (id && !t) return no('modelo sin tabla');
    const g = TIPOS.get(t ? t.tipo : o.tipo);
    if (!g) return no('tipo no válido');
    if (!Array.isArray(o.historial) || !o.historial.length) return no('falta la medición');
    const historial = o.historial.slice(-4);   // lo más antiguo ya no cuenta
    const vale = h => h && numero(h.psi) && numero(h.sag) && h.psi > 0 && h.sag > 0 && h.sag < 100;
    const u = historial[historial.length - 1], v = historial[historial.length - 2];
    if (!vale(u) || (historial.length > 1 && !vale(v))) return no('medición no válida');
    if (recorrido !== undefined && (!numero(recorrido) || recorrido < 25 || recorrido > 250)) return no('recorrido no válido: va en milímetros, entre 25 y 250');
    if (!Array.isArray(objetivo) || !numero(objetivo[0]) || !numero(objetivo[1]) || objetivo[0] < 5 || objetivo[1] > 50 || objetivo[1] < objetivo[0])
      return no('SAG objetivo no válido (entre 5 y 50 %)');

    const limite = t && t.limite, tope = limite || (t ? techoDe(t) : g.techo);
    const suelo = t ? Math.max(5, Math.round(t.filas[0][2] * 0.7)) : g.suelo;
    const avisos = [];
    if (limite && u.psi > limite) return { ok: true, listo: false, peligro: true, psi: limite, cambio: limite - u.psi, metodo: 'límite', avisos: ['estás por encima del máximo del fabricante (' + limite + ' psi): baja ya'] };
    // Fuera de lo que existe: casi seguro otra unidad (bar, kPa) o un error al teclear. No se da número.
    if (u.psi > g.max || u.psi < suelo / 2) return no('presión fuera de lo que existe (' + Math.round(suelo / 2) + ' a ' + g.max + ' psi): revisa el número y la unidad; si de verdad es tan alta, bájala');
    if (u.psi > tope) avisos.push('estás por encima de lo más alto que tenemos con fuente (' + tope + ' psi): comprueba el máximo impreso');
    if (u.psi < suelo) avisos.push('presión muy baja (menos de ' + suelo + ' psi): revisa la medida');

    // La regla no lee mejor que 1 mm: la tolerancia nunca es menor que eso.
    const tol = Math.max(TOLERANCIA, recorrido ? 100 / recorrido : 0);
    const meta = Math.sqrt(objetivo[0] * objetivo[1]);
    const bajo = Math.min(objetivo[0], meta - tol), alto = Math.max(objetivo[1], meta + tol);
    if (u.sag >= bajo && u.sag <= alto) return { ok: true, listo: true, psi: u.psi, cambio: 0, metodo: 'en rango', avisos };

    // Si en las últimas mediciones la corrección cambió de sentido dos veces, y las dos últimas caen cerca
    // y a lados opuestos del objetivo, lo que se ve es el error de la regla: vale el punto medio entre ambas.
    const h4 = historial.filter(vale), pasos = h4.slice(1).map((h, i) => Math.sign(h.psi - h4[i].psi)).filter(Boolean);
    const giros = pasos.slice(1).filter((s, i) => s !== pasos[i]).length;
    const cerca = h => h.sag > bajo - 3 && h.sag < alto + 3;
    if (giros >= 2 && cerca(u) && cerca(v) && (u.sag - meta) * (v.sag - meta) < 0 && (u.psi - v.psi) * (u.sag - v.sag) < 0) {
      const psi = Math.round(Math.sqrt(u.psi * v.psi));   // si el punto medio no se puede poner tal cual, no es error de la regla: sigue la corrección normal
      if (psi <= tope && psi >= suelo && Math.abs(psi - u.psi) <= u.psi * PASO_MAX && (psi - u.psi) * (v.psi - u.psi) >= 0)
        return { ok: true, listo: true, psi, cambio: psi - u.psi, metodo: 'error de la regla', avisos: [...avisos, 'sube y baja sin parar: es el error de la medida. Quédate con el valor intermedio'] };
    }

    let k = g.k, metodo = 'valor general';
    if (v && Math.abs(u.psi - v.psi) >= 1) {
      // Más presión y no menos SAG (o al revés): una de las dos medidas está mal y no se sabe cuál. No se toca la bomba:
      // se repite la medida y se AÑADE al historial; al ir a la misma presión que la última, ya no pasa por aquí.
      if ((u.psi - v.psi) * (u.sag - v.sag) >= 0) return { ...no('cambiaste la presión y el SAG no respondió como debía: repite la medida sin tocar la bomba'), repetir: true };
      const kk = -Math.log(u.psi / v.psi) / Math.log(u.sag / v.sag), d2 = (u.sag - v.sag) ** 2, w = d2 / (d2 + RUIDO_SAG ** 2);
      k = Math.exp(w * Math.log(Math.min(K_MAX, Math.max(K_MIN, kk))) + (1 - w) * Math.log(g.k));
      if (w >= 0.5) metodo = 'aprendido de tus dos últimas mediciones';
    }
    const factor = Math.min(1 + PASO_MAX, Math.max(1 - PASO_MAX, Math.pow(u.sag / meta, k)));
    let psi = Math.round(u.psi * factor);
    if (u.sag > meta && psi <= u.psi) psi = Math.floor(u.psi) + 1;          // el redondeo nunca deja la presión quieta ni la mueve al revés
    else if (u.sag < meta && psi >= u.psi) psi = Math.ceil(u.psi) - 1;
    if (psi > u.psi && psi > tope) {
      const cual = limite ? 'el máximo del fabricante' : 'lo más alto que tenemos con fuente';
      if (u.psi >= tope) return no('ya estás en ' + cual + ' (' + tope + ' psi): no subas más y consulta en un taller');
      psi = tope; avisos.push('tope: ' + cual + ' (' + tope + ' psi)');
    }
    if (psi < u.psi && psi < suelo) {
      if (u.psi <= suelo) return no('presión demasiado baja (' + suelo + ' psi es el mínimo prudente): revisa la medida o la suspensión');
      psi = suelo; avisos.push('mínimo prudente: ' + suelo + ' psi');
    }
    if (psi > u.psi && psi < tope) avisos.push(...cercaDelMax(psi, limite));
    return { ok: true, listo: false, psi, cambio: psi - u.psi, k, metodo, avisos };
  }

  const sagEnPorcentaje = (mm, recorrido) =>
    numero(mm) && numero(recorrido) && recorrido > 0 && mm >= 0 && mm < recorrido ? mm / recorrido * 100 : null;
  return { presionInicial, corregir, enTabla, techoDe, sagEnPorcentaje, TIPOS };
});
