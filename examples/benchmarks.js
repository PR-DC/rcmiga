/**
 * @file RCMIGA reproducible optimization examples
 * @author Milos Petrasinovic <mpetrasinovic@pr-dc.com>
 * PR-DC, Republic of Serbia
 * info@pr-dc.com
 * @version 1.0.0
 */

'use strict';

const assert = require('node:assert/strict');
const rcmiga = require('..');

/**
 * Checks seeded optimization results against analytical minima.
 */
class RCMIGA_BENCHMARKS {

  /**
   * Runs one problem and verifies feasibility, objective accuracy and the reported value.
   * @param {string} name - Name printed with the result.
   * @param {import('..').Problem} problem - Test problem with a synchronous objective.
   * @param {number} optimum - Known global minimum.
   * @param {number} tolerance - Maximum absolute objective error.
   * @param {import('..').Options} [options={}] - Problem-specific optimizer settings.
   * @returns {Promise<void>}
   */
  static async benchmark(name, problem, optimum, tolerance, options = {}) {
    const ga = rcmiga(problem, { Seed: 42, MaxGenerations: 250, FitnessLimit: optimum, ...options });
    const result = await ga.run();
    console.log(name, { initial: ga.state.Best[0], final: result.fval, optimum, x: result.x });
    assert.ok(result.feasible);
    assert.ok(Math.abs(result.fval - optimum) <= tolerance);
    assert.equal(result.fval, problem.fitnessfcn(result.x));
  }

  /**
   * Checks the sphere, mixed constrained sphere and Rosenbrock valley.
   * @returns {Promise<void>}
   */
  static async main() {
    await this.benchmark('Sphere', {
      lb: [-10, -10, -10], ub: [10, 10, 10],
      fitnessfcn: x => x.reduce((sum, v) => sum + v * v, 0)
    }, 0, 1e-8);

    // Each coordinate is closest to 5 at the feasible upper limit 4.
    await this.benchmark('PRDC constrained sphere', {
      lb: [-10, 1, 1, 1, -10], ub: [12, 15, 20, 25, 12], IntCon: [1, 2, 3],
      fitnessfcn: x => x.reduce((sum, v) => sum + (v - 5) ** 2, 0),
      nonlconfcn: x => x.map(v => v - 4)
    }, 5, 0.001, { CrossoverFraction: 0.5, MutationFcn: rcmiga.operators.reset });

    await this.benchmark('Rosenbrock', {
      lb: [-2, -1], ub: [2, 3],
      fitnessfcn: ([x, y]) => 100 * (y - x * x) ** 2 + (1 - x) ** 2
    }, 0, 0.001, { MaxGenerations: 500, CrossoverFraction: 0.4 });
  }
}

RCMIGA_BENCHMARKS.main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
