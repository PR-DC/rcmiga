# rcmiga

Minimize a nonlinear objective over bounded real and integer variables in Node.js.
Use scalar or batched callbacks, enforce nonlinear inequalities, and run expensive
evaluations in a persistent pool of worker threads. Zero runtime dependencies.
Includes TypeScript declarations, CommonJS and ESM imports. Requires Node.js 20+.

Based on PRDC_RCMIGA and the GNU Octave RCMIGA implementation.

## Start here

```sh
npm install rcmiga
```

From a checkout of this package, run `npm test` and `npm run examples`.

```js
import rcmiga from 'rcmiga';
// CommonJS: const rcmiga = require('rcmiga');

const ga = rcmiga({
  lb: [-5, 0],
  ub: [5, 10],
  IntCon: [1],
  fitnessfcn: ([x, n]) => (x - 1.5) ** 2 + (n - 4) ** 2,
  nonlconfcn: ([x, n]) => [x * x + n - 7]
}, { Seed: 42, FitnessLimit: 1e-10 });

const result = await ga.run();
if (!result.feasible) throw new Error('No feasible design in final population');
console.log(result.x, result.fval, result.reason);
```

The minimum is 0 at `[1.5, 4]`. **Each constraint must be ≤ 0**.
Use `FitnessLimit: -Infinity` if 0 is not a useful stopping target, especially
when minimizing negative objectives. A genetic algorithm cannot certify a global
minimum. Compare multiple seeds and recheck feasibility for important decisions.

## Reproducible examples

Run `npm run examples`. Each example checks its result with strict assertions.
The table shows one seeded run on Node 24.14.0.

| Problem | Known minimum | Observed objective | Acceptance |
| --- | ---: | ---: | ---: |
| 3D sphere | 0 | 2.78e-12 | ≤ 1e-8 |
| PRDC mixed sphere, three integer variables | 5 | 5.000000945 | ≤ 5.001 |
| Rosenbrock valley | 0 | 4.71e-10 | ≤ 0.001 |

[Benchmarks](examples/benchmarks.js) shows continuous and mixed problems.
In the PRDC sphere each coordinate would ideally be 5, but must be ≤ 4.
The optimum is therefore five squared unit errors. The original power mutation
can get stuck at a bound. In this example a population of 100 with seed 42
stalled near 20 with power mutation at 250 generations. Reset mutation restores
exploration by resampling one coordinate.

## Problem and result

`rcmiga(problem, options)` and `new RCMIGA(problem, options)` create a reusable
optimizer. Each `await ga.run(data, setup)` starts fresh. Concurrent runs need
separate instances. Callbacks can be synchronous or async. Keep evaluations
deterministic because elites reuse their objective and constraint values.

| Problem field | Contract |
| --- | --- |
| `lb`, `ub` | Same-length finite arrays. Aliases are `lowerBounds`, `upperBounds`. Equal endpoints fix a variable. |
| `nvars` | Optional dimension, inferred from bounds. |
| `IntCon` | Zero-based integer indices, default `[]`. Fractional endpoints are rounded inward. |
| `fitnessfcn(x, data)` | Return a finite number to minimize. Each candidate is an array. |
| `nonlconfcn(x, data)` | Optional scalar or fixed-length numeric array. Nonfinite constraints incur one normalized violation each. |

`run` resolves to `ga.solution`. Its `x` is the best candidate in the final
population. `fval` is the original objective, `violation` is the sum of normalized
violations, and `feasible` is a boolean. Also returns `generations`, `evaluations`
(candidate count excluding cached elites), `elapsed` in seconds, `reason` and
numeric `StoppingCriteria`. With no elites a previous generation may be better.

`ga.state` holds history in `Best` (penalized), `Feasible`, `x`, and `Time`
(seconds per generation excluding hooks). Current arrays are `Population`,
`RawFitness`, `ConVal`, `ConSumVal` and `FunVal` (selection scores). Each row
represents one candidate. `Generation` starts at 1, history at index 0.

## Options

| Option | Default | Behavior |
| --- | --- | --- |
| `PopulationSize` | 100 | At least two candidates |
| `EliteCount` | 10% floored, minimum 1 | Set to 0 to disable. Must be below population size. |
| `CrossoverFraction` | 0.9 | Fraction of non-elites, rounded down to an even count. Remaining slots are mutants. |
| `a`, `b_real`, `b_integer` | 0, 0.15, 0.35 | Laplace location and scales |
| `p_real`, `p_integer` | 10, 4 | Power mutation exponents |
| `Seed` | unset | Integer for repeatable operator draws. Otherwise uses Math.random. |
| `Display` | `'off'` | Also `'iter'` or `'final'` |
| `OutputFcn(state)`, `PlotFcn(state)` | unset | Awaited after each generation. Treat state as read-only. Return false from OutputFcn to stop. |
| `UseVectorized` | false | Call both functions on candidate rows, returning one result per row. |
| `UseParallel` | false | Evaluate both functions in workers. Override independently with `UseParallelFitness` and `UseParallelConstraints`. |
| `NumWorkers` | available parallelism capped at 8 | Positive worker count, capped by population size |
| `BatchSize` | automatic | Approximately four batches per worker. Last batch may be smaller. |
| `WorkerModule` | unset | File path to a CommonJS worker model. Prefer `require.resolve(...)`. |

### Stopping rules in priority order

| Code | Option | Default | Trigger |
| ---: | --- | ---: | --- |
| 1 | MaxGenerations | 300 | Includes initial population |
| 2 | MaxTime | 43200 | Elapsed seconds |
| 3 | FitnessLimit | 0 | Feasible objective reaches or beats target |
| 4 | FunctionTolerance | 1e-9 | Absolute objective change across MaxStallGenerations is within tolerance, both endpoints feasible |
| 5 | MaxStallGenerations | 300 | Consecutive generations without improvement |
| 6 | MaxStallTime | 30 | Seconds without improvement |
| 7 | UserStop | — | `ga.stop()`, `signal: controller.signal` aborted or OutputFcn returns false |

Checks occur after each completed generation. Cancellation and time limits
allow in-flight work to finish. Stall counters reset while infeasible and on
first becoming feasible, following Octave. For long simulations adjust both
time limits. Use `Infinity` to disable either time limit.

## Parallel evaluation

For a standalone objective, enable `UseParallel` and pass structured-cloneable data.

```js
const ga = rcmiga({
  lb: [-10], ub: [10],
  fitnessfcn: ([x], { target }) => (x - target) ** 2
}, { UseParallel: true, NumWorkers: 4, Seed: 10 });
const result = await ga.run({ target: 2.5 });
```

The pool persists for one run. Workers take batches as they finish and the
coordinator restores candidate order. Serial execution is usually faster for
cheap arithmetic. Vectorized callbacks receive only new candidates, in worker
batches when parallel. Avoid dependence on batch size or completion order.

**Use WorkerModule for imports, closures, native addons or transpiled code.**
Export an object or an async or synchronous factory `data => ({ fitnessfcn,
nonlconfcn })`. The main problem declares which callbacks to evaluate. Workers
use matching exports. A factory can own expensive state such as a solver.
Confirm that native addons support Node worker threads.

Without a module, workers compile trusted callback source with `new Function`.
Parent closures and bound functions cannot be transferred. The optional
JSL-style `run(data, function() { ... })` setup runs once per worker. Use a
synchronous zero-argument block with no return. Data keys become local
identifiers, and relative requires resolve from the working directory.
Never accept callback or setup source from untrusted input.

## Custom operators

Pass synchronous functions directly. `ctx` exposes `lb`, `ub`, `integers` (Set),
`generation`, `options`, `data` and seeded `random()`. Treat the context and
scores as read-only. Crossover and mutation receive copies of parents.

| Option | Default in `rcmiga.operators` | Return |
| --- | --- | --- |
| `CreationFcn(ctx, index)` | uniform | One initial candidate |
| `SelectionFcn(scores, ctx)` | tournament | One zero-based parent index |
| `CrossoverFcn(a, b, ctx)` | laplace | Two candidates |
| `MutationFcn(x, ctx)` | power | One candidate |

```js
const { uniform, singlePoint, reset, power } = rcmiga.operators;
const ga = rcmiga(problem, {
  Seed: 123,
  CreationFcn: (ctx, i) => i === 0 ? previousSolution.x : uniform(ctx),
  CrossoverFcn: singlePoint,
  MutationFcn: (x, ctx) => ctx.random() < 0.2 ? reset(x, ctx) : power(x, ctx)
});
```

### Reference behavior and differences

The defaults follow Octave's binary tournament, paired base-10 Laplace shift,
mixed power mutation and clipping. Integer repair chooses floor or ceiling with
equal probability for fractional values. This corrects truncation bias for
negative integers. Exact integers stay unchanged.

For each constraint the scale starts at the L2 norm of positive finite
violations, using 1 for zero. After a feasible generation the scale can
decrease. With no feasible candidate, selection minimizes normalized violation
alone. Otherwise an infeasible score is `max(raw, floor) + violation`. The floor
is the worst retained elite objective (initially the corresponding raw rank),
bounded below by the best feasible objective. This also handles zero elites.
Raw elite values are cached separately to avoid compounding penalties.

The Node API uses candidate rows, independent parallel flags and opt-in logging
and workers. Use PlotFcn to connect a chart. The package contains no GUI.

## Source organization

Start with `run()` in [RCMIGA](lib/rcmiga.js) to follow a generation
from population creation through evaluation, ranking and termination.
`index.js` exposes the factory, constructor and operators to npm consumers.

| Module | Responsibility |
| --- | --- |
| [RCMIGA_CONFIG](lib/config.js) | Input validation, defaults and seeded random draws |
| [RCMIGA_OPERATORS](lib/operators.js) | Creation, parent selection, crossover, mutation and repair |
| [RCMIGA_CONSTRAINTS](lib/constraints.js) | Constraint scales, penalties and ranking |
| [RCMIGA_POOL](lib/pool.js) | Local evaluation, thread lifecycle and batch ordering |
| [RCMIGA_WORKER](lib/worker.js) | Per-thread model setup and batch handling |

## Verification

- `npm test` runs Node's built-in tests, including brute-force comparison,
  operator formulas, stopping codes, worker failures and serial parity.
- `npm run coverage` reports line, branch and function coverage.
- `npm run examples` verifies the three known optima above.
- `npm pack` runs tests and examples before creating the archive.

The package is marked UNLICENSED pending an explicit distribution license.
