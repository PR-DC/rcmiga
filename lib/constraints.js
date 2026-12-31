/**
 * @file RCMIGA constraint normalization and fitness penalties
 * @author Milos Petrasinovic <mpetrasinovic@pr-dc.com>
 * PR-DC, Republic of Serbia
 * info@pr-dc.com
 * @version 1.0.0
 */

'use strict';

/**
 * Ranks candidates using raw objective values and normalized inequality violations.
 */
class RCMIGA_CONSTRAINTS {

  /**
   * Validates evaluation results and ranks the population from lowest score to highest.
   * @param {import('..').State} state - Current population and evaluation history.
   * @param {number} elite_count - Number of elite candidates.
   * @returns {number[]} Candidate indices in selection order.
   */
  static rank(state, elite_count) {
    const { RawFitness: raw, ConVal: rows, Generation } = state;
    if(!raw.every(Number.isFinite)) throw new TypeError('fitnessfcn must return finite numbers');
    const width = rows[0].length;
    if(rows.some(row => row.length !== width || row.some(v => typeof v !== 'number')) ||
        (Generation > 1 && state.Scales.length !== width)) {
      throw new TypeError('nonlconfcn must return a fixed number of numeric constraints');
    }

    this.normalize(state);
    this.updatePenalty(state, elite_count);
    return raw.map((_, i) => i).sort((a, b) =>
      state.FunVal[a] - state.FunVal[b] || state.ConSumVal[a] - state.ConSumVal[b]);
  }

  /**
   * Updates each L2 scale only after a feasible generation or on initialization.
   * Nonfinite residuals contribute one unit of violation regardless of scale.
   * @param {import('..').State} state - Raw residuals and previous scales.
   * @returns {void}
   */
  static normalize(state) {
    const { ConVal: rows, Feasible, Generation } = state;
    const width = rows[0].length;
    if(Generation === 1 || Feasible.at(-1)) {
      const norms = Array(width).fill(0);
      for(const row of rows) {
        for(let j = 0; j < width; j++) {
          if(row[j] > 0 && Number.isFinite(row[j])) norms[j] = Math.hypot(norms[j], row[j]);
        }
      }
      state.Scales = norms.map((norm, j) => Math.min(state.Scales[j] ?? Infinity, norm || 1));
    }
    const violations = rows.map(row => row.reduce((sum, v, j) =>
      sum + (Number.isFinite(v) ? Math.max(0, v) / state.Scales[j] : 1), 0));
    state.ConSumVal = violations;
  }

  /**
   * Uses violations alone when no feasible point exists. Otherwise penalizes
   * infeasible candidates relative to the elite and best feasible objectives.
   * @param {import('..').State} state - Raw objectives and normalized violations.
   * @param {number} elite_count - Number of candidates retained by elitism.
   * @returns {void}
   */
  static updatePenalty(state, elite_count) {
    const { RawFitness: raw, ConSumVal: violations, Generation } = state;
    if(!violations.includes(0)) {
      state.FunVal = violations.slice();
    } else if(!violations.some(Boolean)) {
      state.FunVal = raw.slice();
    } else {
      // The first generation has no carried elites. Anchor the penalty at
      // least at the best feasible objective, even if all raw elites violate.
      let best = Infinity;
      for(let i = 0; i < raw.length; i++) {
        if(!violations[i]) {
          best = Math.min(best, raw[i]);
        }
      }
      let floor = best;
      if(elite_count && Generation === 1) {
        floor = Math.max(best, raw.slice().sort((a, b) => a - b)[elite_count - 1]);
      } else {
        for(let i = 0; i < elite_count; i++) {
          floor = Math.max(floor, raw[i]);
        }
      }
      state.FunVal = raw.map((f, i) => violations[i] ? Math.max(f, floor) + violations[i] : f);
    }
  }
}

module.exports.RCMIGA_CONSTRAINTS = RCMIGA_CONSTRAINTS;
