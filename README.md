# BikeLab SAG Calculator

Designed and maintained by **Carlos Eduardo Ravello Joo** · ORCID [0009-0007-5631-7436](https://orcid.org/0009-0007-5631-7436) · BikeLab Studio, Trujillo, Peru

[![verify](https://github.com/carlosravello-png/bikelab-sag-calculator/actions/workflows/verify.yml/badge.svg)](https://github.com/carlosravello-png/bikelab-sag-calculator/actions/workflows/verify.yml)
[![License: PolyForm Noncommercial 1.0.0](https://img.shields.io/badge/license-PolyForm%20Noncommercial%201.0.0-c8922a)](LICENSE.md)
[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.24484750.svg)](https://doi.org/10.5281/zenodo.24484750)

Air pressure for MTB forks and rear shocks. It starts from the manufacturer's table for the
rider's weight and corrects the pressure with the sag the rider measures. This repository holds
the engine and the tables, copied byte for byte from the live calculator, with their test
vectors and two verifiers. GitHub Actions runs both verifiers on every change.

**Full calculator:** [ES](https://www.bikelabstudio.com/articles/sag-calculator-es.html) · [EN](https://www.bikelabstudio.com/articles/sag-calculator-en.html) · [PT](https://www.bikelabstudio.com/articles/sag-calculator-pt.html)
**Demo of this code:** https://carlosravello-png.github.io/bikelab-sag-calculator/
**Method:** *Setting sag with the square root*, technical note, DOI [10.5281/zenodo.25808689](https://doi.org/10.5281/zenodo.25808689)
**Data:** BikeLab SAG dataset, version 2, DOI [10.5281/zenodo.25808690](https://doi.org/10.5281/zenodo.25808690)

## The rule

> new psi = current psi × √(measured sag ÷ target sag)

Example: 180 psi, 35 % measured, 30 % target: 180 × √(35 ÷ 30) = 194 psi.

![Change of pressure each rule asks for, as a percentage of the change in the manufacturer's table, for eight rear-shock tables](docs/sag-reglas-tablas-en.svg)

Eight Ibis tables give rear-shock pressure at two or three sag values. In the six that were not
used to choose the rule, the mean error is 2.7 psi with the square root and 13.7 psi with direct
proportion. For forks there is only one table of this kind, and it favours direct proportion.

## What the engine does

| Step | What the code does |
|---|---|
| Starting pressure | Manufacturer table for the model, year and weight, linear between its points. Outside the table's weight range it gives no number |
| Rear shock without a table | As many psi as pounds of rider weight, marked as a rough start |
| Zone shown to the rider | ±10 % around the table value, ±20 % without a table |
| First correction | psi × (sag ÷ target)^k, with k = 0.50 for rear shocks and 0.60 for forks. The target is the geometric mean of the target range |
| Second correction onwards | Learns k from the last two readings, weighted by how far apart they are |
| Limits | No step above 20 %. Never above the maximum the manufacturer states |
| Contradictory readings | If pressure went up and sag did not go down, it asks to measure again |

Tables: **315**, with their source. 286 for forks (RockShox, SR Suntour, Fox, Manitou, Formula,
MRP, DVO, Öhlins, Cane Creek, Marzocchi) and 29 for rear shocks (Marin, Ibis, Cannondale, Norco
and Forbidden frames).

## Reproduce

```
python verify_sag.py       # independent verifier, standard library only
node check_engine.js       # the real engine, Node.js 18+
```

Each prints `N/N checks passed` and exits with code 0 (6/6 and 7/7).

| File | What it is |
|---|---|
| `sag-engine.js` | The engine, byte for byte as served by the website |
| `sag-data.js` | The 315 tables, byte for byte as served by the website |
| `golden_vectors.json` | 3,158 starting pressures and 8,000 corrections produced by the engine, with the SHA-256 of both files |
| `verify_sag.py` | Verifier written from the rules above, not from the JavaScript |
| `check_engine.js` | Runs the engine against the vectors and checks the limits over every table |
| `index.html` | Demo of the same engine |

```js
const M = require('./sag-engine.js');
global.window = {}; require('./sag-data.js');
M.presionInicial(window.SAG_DATA, { id: 'fox-36-float-2026', kg: 80 }).psi;            // 86
M.corregir(window.SAG_DATA, { tipo: 'amortiguador', objetivo: [30, 30],
  historial: [{ psi: 180, sag: 35 }] }).psi;                                           // 194
```

Function names and messages are in Spanish: `presionInicial` is starting pressure, `corregir` is
correct, `horquilla` is fork, `amortiguador` is rear shock.

## Known limits

- The correction rule was checked against tables from one frame brand and in simulation.
- Manufacturer tables are starting points. The sag measured on the bike has the last word.
- Not every model or year is included.
- It is for air springs, not for coil springs.

## Version 2.0.0

Revised method: the starting pressure now comes from the manufacturer's table, with its source,
and is corrected with measured sag. Version 1.1.0 remains archived: DOI
[10.5281/zenodo.24549863](https://doi.org/10.5281/zenodo.24549863).

## License and citation

Engine, vectors and verifiers: [PolyForm Noncommercial 1.0.0](LICENSE.md), free for any noncommercial use,
including research, teaching and personal use; commercial use needs written permission from
the author. Versions up to 1.0.0 were released under CC BY 4.0 and keep that licence.
Tables: the values belong to each manufacturer and are cited with their source; the compilation
is CC BY 4.0. Figure in `docs/`: CC BY 4.0.
Licence and attribution terms: https://carlosravello.com/licencia-en.html. Cite with the metadata in
[`CITATION.cff`](CITATION.cff); each release is archived on Zenodo with its own DOI.

> Ravello Joo, C. E. (2026). *BikeLab SAG Calculator* (Version 2.0.0) [Software]. https://doi.org/10.5281/zenodo.24484750
