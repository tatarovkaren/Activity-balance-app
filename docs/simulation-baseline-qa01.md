# QA-01 — Simulation Lab: baseline 0.69.8
Decision: 2026-12-10, issue #153. Source baseline: 6ca8ae35394ba3a607eb89761cd360ee68774649. No production changes.

## Reproduction
`npm ci`, `npm run lint`, `npm run typecheck`, `npm test -- src/core/simulation-baseline.test.ts`.
The fixture uses seed 20261210 and 182 days (2026-06-01 through 2026-11-29); three goals × three patterns, 26 weekly checkpoints each. Truth (intake, expenditure, weight) is separate from observed diary data. All records are fictitious. No network or real accounts. No recommendations applied automatically; intake is prescribed independently of computed plans.

## Prior exploratory run
These numbers came from executing the extracted core functions after technical TypeScript-to-JavaScript adaptation, not a completed Vitest/CI run. Expenditure truth is the mean of the last 28 days. The 7700 kcal/kg assumption is shared with the application and does not constitute clinical validation.
| Case | End weight kg | True expenditure | Estimated expenditure | Last plan kcal | Reliability |
|---|---:|---:|---:|---:|---|
| A1 | 109.8 | 2705 | 2709 | 2110 | high |
| A2 | 113.2 | 2737 | 2603 | 2010 | high |
| A3 | 125.1 | 2847 | 2374 | 1930 | low |
| B1 | 63.5 | 2382 | 2390 | 2560 | high |
| B2 | 66.9 | 2413 | 2257 | 2450 | high |
| B3 | 60.5 | 2353 | 1908 | 2090 | low |
| C1 | 65.2 | 2053 | 2056 | 2060 | high |
| C2 | 68.6 | 2083 | 1951 | 1970 | high |
| C3 | 69.1 | 2086 | 1517 | 1720 | low |

## Baseline test intent
- Nine long-running cases exercise adaptiveTDEE, dayPlan, scoreDay, weeklyAdvice; conservation and macro consistency checks; reproducibility; alternative 6500/9500 energy-density assumptions.
- Four explicit characterization tests document defects, not desired behavior. On each fix replace the matching characterization with positive safety assertions; do not silently delete it.
- CI status to be recorded after run. Browser, cloud, and FatSecret tests remain outside this stage.
- Next stage DATA-02 requires owner authorization before implementation. Full 24-case matrix belongs to later QA-01 final stage. No version bump, production merge or deployment authorized.
