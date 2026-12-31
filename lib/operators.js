/**
 * @file RCMIGA creation, selection, crossover, mutation and repair operators
 * @author Milos Petrasinovic <mpetrasinovic@pr-dc.com>
 * PR-DC, Republic of Serbia
 * info@pr-dc.com
 * @version 1.0.0
 */

'use strict';

/**
 * Provides the default mixed-integer operators and interchangeable alternatives.
 */
class RCMIGA_OPERATORS {

  /**
   * Samples each coordinate uniformly within its bounds.
   * @param {import('..').Context} context - Bounds, operator settings and random generator.
   * @returns {number[]} Initial point.
   */
  static uniform(context) {
    const { lb, ub, random } = context;
    return lb.map((lo, i) => lo + random() * (ub[i] - lo));
  }

  /**
   * Chooses the lower score of two random competitors, breaking ties in favor of the first.
   * @param {number[]} scores - Penalized objective values.
   * @param {import('..').Context} context - Bounds, operator settings and random generator.
   * @returns {number} Selected parent index.
   */
  static tournament(scores, context) {
    const { random } = context;
    const a = Math.floor(random() * scores.length);
    const b = Math.floor(random() * scores.length);
    return scores[a] <= scores[b] ? a : b;
  }

  /**
   * Applies the same signed base-10 Laplace shift to both parents at each coordinate.
   * @param {number[]} x - Candidate to process.
   * @param {number[]} y - Second parent.
   * @param {import('..').Context} context - Bounds, operator settings and random generator.
   * @returns {number[][]} Pair of shifted offspring.
   */
  static laplace(x, y, context) {
    const { random, integers, options } = context;
    for(let i = 0; i < x.length; i++) {
      const b = integers.has(i) ? options.b_integer : options.b_real;
      const magnitude = -b * Math.log10(1 - random());
      const beta = options.a + (random() > 0.5 ? -magnitude : magnitude);
      const shift = beta * Math.abs(x[i] - y[i]);
      x[i] += shift;
      y[i] += shift;
    }
    return [x, y];
  }

  /**
   * Uses the mixed power rule from RCMIGA.m with separate real and integer exponents.
   * @param {number[]} x - Candidate to process.
   * @param {import('..').Context} context - Bounds, operator settings and random generator.
   * @returns {number[]} Mutated point before bounds repair.
   */
  static power(x, context) {
    const { lb, ub, random, integers, options } = context;
    return x.map((v, i) => {
      const p = integers.has(i) ? options.p_integer : options.p_real;
      const s = random() ** p;
      const left = v - lb[i];
      const right = ub[i] - v;
      return left / right < random() ? v - s * right : v + s * left;
    });
  }

  /**
   * Exchanges the portions of two parents after a random cut.
   * @param {number[]} x - Candidate to process.
   * @param {number[]} y - Second parent.
   * @param {import('..').Context} context - Bounds, operator settings and random generator.
   * @returns {number[][]} Pair of recombined offspring.
   */
  static singlePoint(x, y, context) {
    const { random } = context;
    const cut = 1 + Math.floor(random() * (x.length - 1));
    return [x.slice(0, cut).concat(y.slice(cut)), y.slice(0, cut).concat(x.slice(cut))];
  }

  /**
   * Resamples one coordinate to restore variation when parents share a bound.
   * @param {number[]} x - Candidate to process.
   * @param {import('..').Context} context - Bounds, operator settings and random generator.
   * @returns {number[]} Modified parent.
   */
  static reset(x, context) {
    const i = Math.floor(context.random() * x.length);
    x[i] = context.lb[i] + context.random() * (context.ub[i] - context.lb[i]);
    return x;
  }

  /**
   * Rounds fractional integer coordinates with equal probability and clips all coordinates.
   * @param {number[]} x - Candidate to process.
   * @param {import('..').Context} context - Bounds, operator settings and random generator.
   * @returns {number[]} Feasible point with respect to bounds and integrality.
   */
  static repair(x, context) {
    const { lb, ub, integers, random } = context;
    if(!Array.isArray(x) || x.length !== lb.length) throw new TypeError('Invalid candidate length');
    return lb.map((lo, i) => {
      let v = x[i];
      if(!Number.isFinite(v)) throw new TypeError('Invalid candidate coordinate ' + i);
      if(integers.has(i) && !Number.isInteger(v)) {
        v = Math.floor(v) + Math.floor(2 * random());
      }
      return Math.max(lo, Math.min(ub[i], v));
    });
  }
}

module.exports.RCMIGA_OPERATORS = RCMIGA_OPERATORS;
