/**
 * @file RCMIGA worker and vectorized evaluation tests
 * @author Milos Petrasinovic <mpetrasinovic@pr-dc.com>
 * PR-DC, Republic of Serbia
 * info@pr-dc.com
 * @version 1.0.0
 */

'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const ga = require('..');
const p = {
  lb: [-4, -4], ub: [4, 4], IntCon: [1],
  async fitnessfcn([x, y], data) { return (x - data.target) ** 2 + y*y; },
  nonlconfcn: ([x, y]) => [x + y - 2, -y]
};
const opts = { Seed: 42, PopulationSize: 17, EliteCount: 2, MaxGenerations: 8, NumWorkers: 3, BatchSize: 4 };

test('uneven batches preserve all candidates, constraints, trajectories and elites', async () => {
  const serial = ga(p, opts);
  const data = { target: 1.5 };
  await serial.run(data);
  for(const mode of [{ UseParallel: true }, { UseParallelConstraints: true }, { UseParallelFitness: true }]) {
    const parallel = ga(p, { ...opts, ...mode });
    await parallel.run(data);
    for(const key of ['Population', 'RawFitness', 'FunVal', 'ConVal', 'x', 'Best', 'Evaluations'])
      assert.deepEqual(parallel.state[key], serial.state[key]);
  }
});

test('vectorized serial and parallel batches agree', async () => {
  const vector = {
    ...p, fitnessfcn: rows => rows.map(([x, y]) => x*x + y*y),
    nonlconfcn: rows => rows.map(([x]) => x)
  };
  const run = UseParallel => ga(vector, { ...opts, UseParallel, UseVectorized: true }).run();
  assert.deepEqual((await run(true)).x, (await run(false)).x);
  await assert.rejects(ga({ ...vector, fitnessfcn: () => [] }, { UseVectorized: true }).run(), /one result/);
});

test('JSL-style setup is worker-local, uses real threads and persists across generations', async () => {
  const optimizer = ga({ ...p, fitnessfcn: x => model(x) }, { ...opts, UseParallelFitness: true });
  await optimizer.run({ offset: 10 }, function() {
    const { threadId } = require('node:worker_threads');
    if(threadId === 0) throw new Error('main thread');
    let count = 0;
    const model = () => offset + ++count;
  });
  assert.ok(Math.max(...optimizer.state.RawFitness) > 10 + opts.PopulationSize);
});

test('worker failures reject and clean up instead of hanging', async () => {
  for(const [fitnessfcn, pattern] of [
    [() => { throw new Error('objective failed'); }, /objective failed/],
    [() => process.exit(2), /exited/]
  ]) await assert.rejects(ga({ ...p, fitnessfcn }, { ...opts, UseParallel: true }).run(), pattern);
});

test('worker factory receives cloned model data and matches serial scoring', async () => {
  const data = { target: 1.5 };
  const problem = { ...p, ...require('../checks/worker-model')(data) };
  const options = { ...opts, MutationFcn: ga.operators.reset };
  const serial = ga(problem, options);
  const threaded = ga(problem, {
    ...options, UseParallel: true, WorkerModule: require.resolve('../checks/worker-model')
  });
  await Promise.all([serial.run(data), threaded.run(data)]);
  assert.deepEqual(serial.state.Best, threaded.state.Best);
  assert.deepEqual(serial.state.ConVal, threaded.state.ConVal);
});
