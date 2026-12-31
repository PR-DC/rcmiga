/**
 * @file RCMIGA input validation and default settings
 * @author Milos Petrasinovic <mpetrasinovic@pr-dc.com>
 * PR-DC, Republic of Serbia
 * info@pr-dc.com
 * @version 1.0.0
 */

'use strict';

const { availableParallelism } = require('node:os');
const { RCMIGA_OPERATORS } = require('./operators');

/**
 * Validates problem dimensions, operator settings and stopping limits.
 */
class RCMIGA_CONFIG {

  /**
   * Rejects an invalid setting with its public option name.
   * @param {boolean} condition - Requirement for the setting.
   * @param {string} name - Problem field or option.
   * @returns {void}
   */
  static check(condition, name) {
    if(!condition) {
      throw new TypeError('Invalid ' + name);
    }
  }

  /**
   * Builds a validated context without changing the caller's bounds or options.
   * @param {Object} problem - Objective, constraints and variable definitions.
   * @param {Object} opts - User overrides for the default options.
   * @returns {Object} Bounds, integer index set and resolved options.
   */
  static configure(problem, opts) {
    const bounds = this.getBounds(problem);
    const options = this.getOptions(opts);
    this.validateOptions(problem, options);
    return { ...bounds, options };
  }

  /**
   * Rounds integer limits inward and rejects empty intervals.
   * @param {Object} problem - Bounds and zero-based integer indices.
   * @returns {Object} Normalized bounds and integer indices.
   */
  static getBounds(problem) {
    const lb = problem.lb ?? problem.lowerBounds;
    const ub = problem.ub ?? problem.upperBounds;
    const n = problem.nvars ?? lb?.length;
    this.check(Number.isSafeInteger(n) && n > 0, 'nvars');
    for(const bounds of [lb, ub]) {
      this.check(Array.isArray(bounds) && bounds.length === n, 'bounds');
    }

    const integers = new Set(problem.IntCon ?? []);
    for(const i of integers) {
      this.check(Number.isInteger(i) && i >= 0 && i < n, 'IntCon');
    }

    const lower = [...lb];
    const upper = [...ub];
    for(let i = 0; i < n; i++) {
      this.check(Number.isFinite(lb[i]) && Number.isFinite(ub[i]) && Number.isFinite(ub[i] - lb[i]), 'bounds');
      if(integers.has(i)) {
        lower[i] = Math.ceil(lb[i]);
        upper[i] = Math.floor(ub[i]);
        this.check(Number.isSafeInteger(lower[i]) && Number.isSafeInteger(upper[i]), 'integer bounds');
      }
      this.check(lower[i] <= upper[i], 'bounds at index ' + i);
    }
    return { lb: lower, ub: upper, integers };
  }

  /**
   * Resolves population, reproduction, evaluation and stopping defaults.
   * @param {Object} opts - User options.
   * @returns {Object} Complete optimizer settings.
   */
  static getOptions(opts) {
    const size = opts.PopulationSize ?? 100;
    return {
      PopulationSize: size,
      EliteCount: Math.max(1, Math.floor(size / 10)),
      CrossoverFraction: 0.9,
      MaxGenerations: 300,
      MaxStallGenerations: 300,
      FitnessLimit: 0,
      FunctionTolerance: 1e-9,
      MaxTime: 43200,
      MaxStallTime: 30,
      a: 0,
      b_real: 0.15,
      b_integer: 0.35,
      p_real: 10,
      p_integer: 4,
      UseVectorized: false,
      UseParallel: false,
      UseParallelFitness: opts.UseParallel ?? false,
      UseParallelConstraints: opts.UseParallel ?? false,
      NumWorkers: Math.min(8, availableParallelism()),
      Display: 'off',
      CreationFcn: RCMIGA_OPERATORS.uniform,
      SelectionFcn: RCMIGA_OPERATORS.tournament,
      CrossoverFcn: RCMIGA_OPERATORS.laplace,
      MutationFcn: RCMIGA_OPERATORS.power,
      ...opts
    };
  }

  /**
   * Checks numeric ranges and the callbacks required by this problem.
   * @param {Object} problem - User-defined evaluation functions.
   * @param {Object} options - Resolved options.
   * @returns {void}
   */
  static validateOptions(problem, options) {
    const size = options.PopulationSize;
    for(const key of ['PopulationSize', 'MaxGenerations', 'MaxStallGenerations', 'NumWorkers', 'BatchSize']) {
      if(key === 'BatchSize' && options[key] === undefined) continue;
      this.check(Number.isSafeInteger(options[key]) && options[key] > 0, key);
    }
    this.check(size >= 2, 'PopulationSize');
    const { EliteCount, CrossoverFraction, Seed } = options;
    this.check(Number.isInteger(EliteCount) && EliteCount >= 0 && EliteCount < size, 'EliteCount');
    this.check(Number.isFinite(CrossoverFraction) && CrossoverFraction >= 0 && CrossoverFraction <= 1, 'CrossoverFraction');
    this.check(Seed === undefined || Number.isSafeInteger(Seed), 'Seed');
    this.check(['off', 'iter', 'final'].includes(options.Display), 'Display');

    for(const key of ['UseParallel', 'UseParallelFitness', 'UseParallelConstraints', 'UseVectorized']) {
      this.check(typeof options[key] === 'boolean', key);
    }
    for(const key of ['CreationFcn', 'SelectionFcn', 'MutationFcn', 'CrossoverFcn', 'OutputFcn', 'PlotFcn']) {
      if(['OutputFcn', 'PlotFcn'].includes(key) && options[key] === undefined) continue;
      this.check(typeof options[key] === 'function', key);
    }
    for(const key of ['MaxTime', 'MaxStallTime', 'FunctionTolerance']) {
      this.check(typeof options[key] === 'number' && options[key] >= 0, key);
    }
    this.check(typeof options.FitnessLimit === 'number' && !Number.isNaN(options.FitnessLimit), 'FitnessLimit');
    this.check(Number.isFinite(options.a), 'a');
    for(const key of ['p_real', 'p_integer', 'b_real', 'b_integer']) {
      this.check(Number.isFinite(options[key]) && options[key] >= 0, key);
    }

    this.check(typeof problem.fitnessfcn === 'function', 'fitnessfcn');
    if(problem.nonlconfcn != null || problem.constrained) {
      this.check(typeof problem.nonlconfcn === 'function', 'nonlconfcn');
    }
  }

  /**
   * Creates a run-local Mulberry32 generator or uses the platform source when unseeded.
   * @param {number} [seed] - Initial integer seed.
   * @returns {Function} Generator producing values in the interval [0, 1).
   */
  static generator(seed) {
    if(seed === undefined) return Math.random;
    return () => {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
}

module.exports.RCMIGA_CONFIG = RCMIGA_CONFIG;
