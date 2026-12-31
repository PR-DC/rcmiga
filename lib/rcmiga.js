/**
 * @file Real-coded mixed-integer genetic algorithm
 * @author Milos Petrasinovic <mpetrasinovic@pr-dc.com>
 * PR-DC, Republic of Serbia
 * info@pr-dc.com
 * @version 1.0.0
 */

'use strict';

const { setImmediate: yieldTurn } = require('node:timers/promises');
const { RCMIGA_CONFIG } = require('./config');
const { RCMIGA_OPERATORS } = require('./operators');
const { RCMIGA_CONSTRAINTS } = require('./constraints');
const { RCMIGA_POOL } = require('./pool');

/**
 * Minimizes a bounded objective with optional integer variables and nonlinear constraints.
 */
class RCMIGA {

  /**
   * Creates an optimizer without starting the first generation.
   * @param {import('..').Problem|import('..').VectorProblem} problem - Bounds and evaluation callbacks.
   * @param {import('..').Options} [options={}] - Genetic operators and run limits.
   * @returns {RCMIGA} Configured optimizer.
   */
  static create(problem, options = {}) {
    return new RCMIGA(problem, options);
  }

  /**
   * Validates the problem and prepares the operator settings shared by all runs.
   * @param {import('..').Problem|import('..').VectorProblem} problem - Minimization problem.
   * @param {import('..').Options} [options={}] - Overrides for the default settings.
   */
  constructor(problem, options = {}) {
    this.problem = { ...problem };
    this.context = RCMIGA_CONFIG.configure(problem, options);
    this.opts = this.context.options;
    this.state = null;
    this.solution = null;
    this.running = false;
    this.stopped = false;
  }

  /**
   * Starts a fresh population and releases all worker threads on completion or failure.
   * @param {Object} [data={}] - Model data passed to the objective and constraints.
   * @param {Function} [setup] - Optional initialization block executed once per worker.
   * @returns {Promise<import('..').Solution>} Best candidate of the final generation.
   * @throws {Error} If another run is active on this instance.
   */
  async run(data = {}, setup) {
    if(this.running) {
      throw new Error('This optimizer is already running');
    }

    const pool = new RCMIGA_POOL(this.problem, this.opts, data, setup);
    this.stopped = false;
    this.running = true;
    this.solution = null;
    try {
      this.initState(data);
      let order = [];
      let stop = 0;
      while(!stop) {
        const start = performance.now();
        const elite = order.slice(0, this.opts.EliteCount);
        this.run_context.generation = ++this.state.Generation;
        this.state.Population = this.state.Generation === 1 ?
          this.initPopulation() : this.reproduce(elite);

        await this.evaluatePopulation(pool, elite);
        order = RCMIGA_CONSTRAINTS.rank(this.state, this.opts.EliteCount);
        this.updateState(order[0], start);
        await this.outputGeneration(order[0]);
        stop = this.stoppingCriteria();
      }
      this.solution = this.getSolution(order[0], stop);
      if(this.opts.Display !== 'off') {
        console.log(this.solution);
      }
      return this.solution;
    } finally {
      this.running = false;
      await pool.close();
    }
  }

  /**
   * Requests termination after the current generation has been evaluated.
   * @returns {void}
   */
  stop() {
    this.stopped = true;
  }

  /**
   * Resets the random sequence, timers, reproduction counts and generation history.
   * @param {Object} data - Problem data available to custom operators.
   * @returns {void}
   */
  initState(data) {
    this.run_context = {
      ...this.context,
      random: RCMIGA_CONFIG.generator(this.opts.Seed),
      generation: 1,
      data
    };
    this.start_time = performance.now();
    const elite = this.opts.EliteCount;
    const remaining = this.opts.PopulationSize - elite;
    const children = 2 * Math.floor(remaining * this.opts.CrossoverFraction / 2);
    this.state = {
      Generation: 0,
      Evaluations: 0,
      StallGenerations: 0,
      Scales: [],
      Best: [],
      Feasible: [],
      Time: [],
      x: [],
      ReproductionCount: { elite, children, mutants: remaining - children }
    };
  }

  /**
   * Creates and repairs each candidate before the first objective evaluation.
   * @returns {number[][]} Population with one candidate per row.
   */
  initPopulation() {
    const population = [];
    for(let i = 0; i < this.opts.PopulationSize; i++) {
      const point = this.opts.CreationFcn(this.run_context, i);
      population.push(RCMIGA_OPERATORS.repair(point, this.run_context));
    }
    return population;
  }

  /**
   * Selects a parent by penalized fitness and protects the original from in-place edits.
   * @returns {number[]} Copy of the selected parent.
   */
  selectParent() {
    const index = this.opts.SelectionFcn(this.state.FunVal, this.run_context);
    if(!Number.isInteger(index) || index < 0 || index >= this.opts.PopulationSize) {
      throw new RangeError('SelectionFcn must return a valid population index');
    }
    return this.state.Population[index].slice();
  }

  /**
   * Copies elites, generates pairs of children and fills the remaining slots by mutation.
   * @param {number[]} elite - Indices of retained candidates in the previous population.
   * @returns {number[][]} Next population in evaluation order.
   */
  reproduce(elite) {
    const population = elite.map(i => this.state.Population[i].slice());
    const context = this.run_context;
    const children = this.state.ReproductionCount.children;
    while(population.length < elite.length + children) {
      const pair = this.opts.CrossoverFcn(this.selectParent(), this.selectParent(), context);
      if(!Array.isArray(pair) || pair.length !== 2) {
        throw new TypeError('CrossoverFcn must return two candidates');
      }
      for(const child of pair) {
        population.push(RCMIGA_OPERATORS.repair(child, context));
      }
    }

    while(population.length < this.opts.PopulationSize) {
      const mutant = this.opts.MutationFcn(this.selectParent(), context);
      population.push(RCMIGA_OPERATORS.repair(mutant, context));
    }
    return population;
  }

  /**
   * Evaluates new candidates and reuses unpenalized values for retained elites.
   * @param {RCMIGA_POOL} pool - Evaluator for the current run.
   * @param {number[]} elite - Previous indices in the new elite order.
   * @returns {Promise<void>}
   */
  async evaluatePopulation(pool, elite) {
    const state = this.state;
    const candidates = state.Population.slice(elite.length);
    const { fitnessfcn, nonlconfcn } = await pool.run(candidates);
    state.Evaluations += candidates.length;
    state.RawFitness = elite.map(i => state.RawFitness[i]).concat(Array.from(fitnessfcn));
    state.ConVal = elite.map(i => state.ConVal[i]);
    for(let i = 0; i < candidates.length; i++) {
      const values = nonlconfcn ? nonlconfcn[i] : [];
      state.ConVal.push(Array.isArray(values) ? [...values] : [values]);
    }
  }

  /**
   * Records the best point and counts consecutive feasible generations without improvement.
   * @param {number} index - Index of the best candidate.
   * @param {number} start - Generation start time in milliseconds.
   * @returns {void}
   */
  updateState(index, start) {
    const state = this.state;
    const feasible = state.ConSumVal[index] === 0;
    const best = state.FunVal[index];
    if(!feasible || !state.Feasible.at(-1) || best < state.Best.at(-1)) {
      state.StallGenerations = 0;
      state.lastImprovement = performance.now();
    } else {
      state.StallGenerations++;
    }
    state.Time.push((performance.now() - start) / 1000);
    state.Best.push(best);
    state.Feasible.push(feasible);
    state.x.push(state.Population[index].slice());
    this.updateTimers();
  }

  /**
   * Updates run and stall durations in seconds.
   * @returns {void}
   */
  updateTimers() {
    const now = performance.now();
    this.state.Elapsed = (now - this.start_time) / 1000;
    this.state.StallTime = (now - this.state.lastImprovement) / 1000;
  }

  /**
   * Reports progress and lets cancellation callbacks run before checking limits.
   * @param {number} index - Index of the best candidate.
   * @returns {Promise<void>}
   */
  async outputGeneration(index) {
    const state = this.state;
    if(this.opts.Display === 'iter') {
      console.log(state.Generation, 'fitness', state.RawFitness[index],
        'violation', state.ConSumVal[index]);
    }
    if(await this.opts.OutputFcn?.(state) === false) {
      this.stop();
    }
    await this.opts.PlotFcn?.(state);
    await yieldTurn();
    this.updateTimers();
  }

  /**
   * Checks limits in priority order after a complete generation.
   * @returns {number} Zero to continue or the stopping criterion from 1 to 7.
   */
  stoppingCriteria() {
    const state = this.state;
    const options = this.opts;
    const previous = state.Generation - options.MaxStallGenerations - 1;
    const feasible = state.Feasible.at(-1);
    const best = state.Best.at(-1);

    if(state.Generation >= options.MaxGenerations) return 1;
    if(state.Elapsed >= options.MaxTime) return 2;
    if(feasible && best <= options.FitnessLimit) return 3;
    if(previous >= 0 && state.Feasible[previous] && feasible &&
        Math.abs(state.Best[previous] - best) <= options.FunctionTolerance) {
      return 4;
    }
    if(state.StallGenerations >= options.MaxStallGenerations) return 5;
    if(state.StallTime >= options.MaxStallTime) return 6;
    if(this.stopped || options.signal?.aborted) return 7;
    return 0;
  }

  /**
   * Builds an independent result using the original objective without penalties.
   * @param {number} index - Index of the final winner.
   * @param {number} code - Stopping criterion.
   * @returns {import('..').Solution} Optimization result.
   */
  getSolution(index, code) {
    const reasons = ['', 'MaxGenerations', 'MaxTime', 'FitnessLimit',
      'FunctionTolerance', 'MaxStallGenerations', 'MaxStallTime', 'UserStop'];
    const state = this.state;
    return {
      x: state.x.at(-1).slice(),
      fval: state.RawFitness[index],
      feasible: state.Feasible.at(-1),
      violation: state.ConSumVal[index],
      generations: state.Generation,
      evaluations: state.Evaluations,
      StoppingCriteria: code,
      reason: reasons[code],
      elapsed: state.Elapsed
    };
  }
}

module.exports.RCMIGA = RCMIGA;
