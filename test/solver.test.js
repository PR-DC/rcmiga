/**
 * @file RCMIGA operator, constraint and convergence tests
 * @author Milos Petrasinovic <mpetrasinovic@pr-dc.com>
 * PR-DC, Republic of Serbia
 * info@pr-dc.com
 * @version 1.0.0
 */

'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const ga = require('..');
const problem = { lb: [-3], ub: [3], fitnessfcn: ([x]) => x * x + 1 };
const options = { PopulationSize: 11, MaxGenerations: 5, Seed: 1 };

test('reference base-10 Laplace shifts and mixed power exponents', () => {
  const ctx = ga({ ...problem, lb: [0, 0], ub: [10, 10], IntCon: [1] }).context;
  const draws = [0.9, 0, 0.9, 1, 0.5, 0.9, 0.5, 0.1];
  ctx.random = () => draws.shift();
  const [a, b] = ga.operators.laplace([1, 1], [3, 3], ctx);
  for(const [actual, expected] of [[a[0], 1.3], [a[1], 0.3], [b[0], 3.3], [b[1], 2.3]])
    assert.ok(Math.abs(actual - expected) < 1e-12);
  assert.deepEqual(ga.operators.power([2, 8], ctx), [2 - 8 / 1024, 8 + 8 / 16]);
});

test('sphere converges with default operators across seeds', async () => {
  for(const Seed of [1, 2, 3, 4]) {
    const optimizer = ga({ lb: [-10, -10], ub: [10, 10], fitnessfcn: ([x, y]) => x*x + y*y }, { Seed });
    const result = await optimizer.run();
    assert.ok(result.fval < 1e-6);
    assert.ok(optimizer.state.Best.every((v, i, a) => !i || v <= a[i-1]));
  }
});

test('bounded mixed solution matches exhaustive enumeration', async () => {
  const p = {
    lowerBounds: [-4, 0], upperBounds: [3, 8], IntCon: [0, 1],
    fitnessfcn: ([x, y]) => (x + 2) ** 2 + (y - 6) ** 2,
    nonlconfcn: ([x, y]) => [x*x + y - 6, y - 5]
  };
  let optimum = Infinity;
  for(let i = -4; i <= 3; i++) for(let j = 0; j <= 8; j++) {
    if(p.nonlconfcn([i, j]).every(v => v <= 0)) optimum = Math.min(optimum, p.fitnessfcn([i, j]));
  }
  const result = await ga(p, { Seed: 12, FitnessLimit: optimum }).run();
  assert.equal(result.fval, optimum);
  assert.ok(result.feasible);
});

test('operators receive copies, even crossover count, unique tied elites and cached evaluations', async () => {
  let calls = 0;
  const optimizer = ga({ ...problem, fitnessfcn: () => { calls++; return 1; } }, {
    ...options, PopulationSize: 7, EliteCount: 2, CrossoverFraction: 1,
    CreationFcn: (_, i) => [i - 3], SelectionFcn: () => 0,
    CrossoverFcn: (x, y) => { x[0] = 100; return [x, y]; }, MutationFcn: () => [2]
  });
  const result = await optimizer.run();
  assert.equal(calls, 27);
  assert.equal(calls, result.evaluations);
  assert.deepEqual(optimizer.state.Population.flat(), [-3, -2, 3, -3, 3, -3, 2]);
  assert.deepEqual(optimizer.state.ReproductionCount, { elite: 2, children: 4, mutants: 1 });
});

test('fixed and fractional bounds, negative integers and no elites', async () => {
  const optimizer = ga({
    lb: [-4.7, 2], ub: [-1.2, 2], IntCon: [0],
    fitnessfcn: async ([x, y]) => {
      assert.ok(Number.isInteger(x) && x >= -4 && x <= -2);
      assert.equal(y, 2);
      return 5;
    }
  }, { ...options, EliteCount: 0, CrossoverFcn: ga.operators.singlePoint });
  assert.equal((await optimizer.run()).evaluations, 55);
});

test('Octave normalization freezes while infeasible and counts nonfinite constraints', async () => {
  const optimizer = ga({ ...problem, nonlconfcn: () => [NaN, Infinity, -2, 3] },
    { ...options, PopulationSize: 4, FitnessLimit: Infinity });
  const result = await optimizer.run();
  assert.deepEqual(optimizer.state.Scales, [1, 1, 1, 6]);
  assert.equal(result.violation, 2.5);
  assert.equal(result.feasible, false);
  assert.equal(result.generations, 5);
  assert.equal(result.fval, problem.fitnessfcn(result.x));
});

test('feasible point outranks better raw infeasible score even with zero elites', async () => {
  for(const EliteCount of [0, 1]) {
    const result = await ga({ ...problem, nonlconfcn: ([x]) => 1 - x },
      { ...options, EliteCount, MaxGenerations: 1, CreationFcn: (_, i) => [i ? 0 : 3] }).run();
    assert.deepEqual(result.x, [3]);
    assert.equal(result.fval, 10);
  }
});

test('stall resets on feasibility transition, constraints normalize again', async () => {
  const optimizer = ga({ ...problem, nonlconfcn: ([v]) => v }, {
    ...options, CreationFcn: () => [2], MutationFcn: () => [-1],
    CrossoverFraction: 0, MaxStallGenerations: 2
  });
  const result = await optimizer.run();
  assert.deepEqual(optimizer.state.Feasible, [false, true, true, true]);
  assert.equal(result.StoppingCriteria, 4);
  assert.deepEqual(optimizer.state.Scales, [1]);
});

for(const [code, config] of [
  [1, {}], [2, { MaxTime: 0 }], [3, { FitnessLimit: 1 }],
  [4, { MaxStallGenerations: 2 }], [6, { MaxStallTime: 0 }],
  [7, { OutputFcn: state => state.Generation < 2 }]
]) test('stop code ' + code, async () => {
  const result = await ga(problem, { ...options, CreationFcn: () => [0], ...config }).run();
  assert.equal(result.StoppingCriteria, code);
});

test('stall without tolerance when no elites and fitness gets worse', async () => {
  const result = await ga(problem, { ...options, EliteCount: 0, CrossoverFraction: 0,
    MaxStallGenerations: 1, CreationFcn: () => [0], MutationFcn: () => [1] }).run();
  assert.equal(result.StoppingCriteria, 5);
});

test('reject overlapping runs, cancel, and restart deterministically', async () => {
  const optimizer = ga(problem, { ...options, PlotFcn: () => optimizer.stop() });
  const pending = optimizer.run();
  await assert.rejects(optimizer.run(), /already running/);
  const result = await pending;
  assert.equal(result.reason, 'UserStop');
  assert.deepEqual((await optimizer.run()).x, result.x);
});

test('abort signal is observed between generations', async () => {
  const controller = new AbortController();
  const result = await ga(problem, { ...options, signal: controller.signal,
    OutputFcn: () => controller.abort() }).run();
  assert.equal(result.StoppingCriteria, 7);
});

test('invalid inputs and operator results fail explicitly', async () => {
  for(const opt of [{ EliteCount: 100 }, { NumWorkers: 0 }, { CrossoverFraction: NaN },
    { UseParallel: 'false' }, { MaxTime: -1 }, { MaxGenerations: 1.2 }, { MutationFcn: 'power' }])
    assert.throws(() => ga(problem, opt), TypeError);
  assert.throws(() => ga({ ...problem, IntCon: [1] }), /IntCon/);
  assert.throws(() => ga({ ...problem, lb: [0.1], ub: [0.2], IntCon: [0] }), /bounds/);
  await assert.rejects(ga({ ...problem, fitnessfcn: () => NaN }).run(), /finite/);
  await assert.rejects(ga({ ...problem, nonlconfcn: () => ['bad'] }).run(), /numeric/);
  await assert.rejects(ga(problem, { SelectionFcn: () => -1 }).run(), /SelectionFcn/);
  await assert.rejects(ga(problem, { CrossoverFcn: () => [] }).run(), /CrossoverFcn/);
  await assert.rejects(ga(problem, { CreationFcn: () => [] }).run(), /length/);
});
