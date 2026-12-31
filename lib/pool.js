/**
 * @file RCMIGA serial and parallel population evaluation
 * @author Milos Petrasinovic <mpetrasinovic@pr-dc.com>
 * PR-DC, Republic of Serbia
 * info@pr-dc.com
 * @version 1.0.0
 */

'use strict';

const { Worker } = require('node:worker_threads');
const path = require('node:path');

/**
 * Coordinates local evaluations and a persistent set of worker threads for one run.
 */
class RCMIGA_POOL {

  /**
   * Separates callbacks according to their independent parallel settings.
   * @param {Object} problem - Objective and optional constraints.
   * @param {Object} options - Resolved optimizer settings.
   * @param {Object} data - Shared model parameters.
   * @param {Function} [setup] - Worker initialization block.
   */
  constructor(problem, options, data, setup) {
    this.options = options;
    this.data = data;
    this.setup = setup;
    this.local = {};
    this.sources = {};
    this.workers = [];
    const callbacks = {
      fitnessfcn: options.UseParallelFitness,
      nonlconfcn: options.UseParallelConstraints
    };
    for(const [key, parallel] of Object.entries(callbacks)) {
      if(!problem[key]) continue;
      if(parallel) {
        this.sources[key] = problem[key].toString();
      } else {
        this.local[key] = problem[key];
      }
    }
    this.keys = Object.keys(this.sources);
  }

  /**
   * Evaluates copies of the input points so a callback cannot modify the population.
   * @param {number[][]} rows - Candidates in batch order.
   * @param {Object} functions - Callbacks assigned to the current thread.
   * @param {Object} data - Model parameters.
   * @param {boolean} vectorized - Pass the full batch in a single call.
   * @returns {Promise<Object>} One array of results per callback.
   */
  static async evaluate(rows, functions, data, vectorized) {
    const results = {};
    for(const [key, fn] of Object.entries(functions)) {
      if(vectorized) {
        results[key] = await fn(rows.map(x => x.slice()), data);
        if(!Array.isArray(results[key]) || results[key].length !== rows.length) {
          throw new TypeError(key + ' must return one result per candidate');
        }
      } else {
        results[key] = [];
        for(const row of rows) {
          results[key].push(await fn(row.slice(), data));
        }
      }
    }
    return results;
  }

  /**
   * Creates the worker pool on the first parallel evaluation.
   * @param {number} count - Number of candidates in the initial population.
   * @returns {void}
   */
  initWorkers(count) {
    const options = this.options;
    const config = {
      data: this.data,
      sources: this.sources,
      keys: this.keys,
      setup: this.setup?.toString(),
      vectorized: options.UseVectorized,
      workerModule: options.WorkerModule && path.resolve(options.WorkerModule),
      base: path.resolve('rcmiga-entry.js')
    };
    for(let i = 0; i < Math.min(options.NumWorkers, count); i++) {
      this.workers.push(new RCMIGA_THREAD(config));
    }
  }

  /**
   * Assigns consecutive batches to available workers and restores candidate order.
   * @param {number[][]} rows - New candidates, excluding cached elites.
   * @returns {Promise<Object>} Local and parallel results in population order.
   */
  async run(rows) {
    const output = await RCMIGA_POOL.evaluate(rows, this.local,
      this.data, this.options.UseVectorized);
    if(!this.keys.length) return output;
    if(!this.workers.length) this.initWorkers(rows.length);

    for(const key of this.keys) {
      output[key] = new Array(rows.length);
    }
    const size = this.options.BatchSize ?? Math.ceil(rows.length / (this.workers.length * 4));
    let next = 0;
    await Promise.all(this.workers.map(async worker => {
      while(next < rows.length) {
        const offset = next;
        next += size;
        const batch = await worker.send(rows.slice(offset, next));
        for(const key of this.keys) {
          batch[key].forEach((value, index) => {
            output[key][offset + index] = value;
          });
        }
      }
    }));
    return output;
  }

  /**
   * Terminates every thread, including those still evaluating after a peer failed.
   * @returns {Promise<void>}
   */
  async close() {
    await Promise.all(this.workers.map(thread => thread.worker.terminate()));
  }
}

/**
 * Tracks the single request in flight on a worker and propagates thread failures.
 */
class RCMIGA_THREAD {

  /**
   * Starts one worker and listens for results and unexpected exits.
   * @param {Object} config - Cloneable worker initialization data.
   */
  constructor(config) {
    this.worker = new Worker(require.resolve('./worker'), { workerData: config });
    this.pending = null;
    this.failure = null;
    this.worker.on('error', error => this.fail(error));
    this.worker.on('exit', code => this.fail(new Error('Worker exited with code ' + code)));
    this.worker.on('message', ({ results, error }) => {
      if(error) {
        this.pending.reject(error);
      } else {
        this.pending.resolve(results);
      }
      this.pending = null;
    });
  }

  /**
   * Rejects current and future requests when the thread is unavailable.
   * @param {Error} error - Worker failure.
   * @returns {void}
   */
  fail(error) {
    this.failure = error;
    this.pending?.reject(error);
  }

  /**
   * Submits the next batch after the previous request has completed.
   * @param {number[][]} rows - Candidates assigned to this thread.
   * @returns {Promise<Object>} Batch evaluation results.
   */
  send(rows) {
    return new Promise((resolve, reject) => {
      if(this.failure) return reject(this.failure);
      this.pending = { resolve, reject };
      this.worker.postMessage(rows);
    });
  }
}

module.exports.RCMIGA_POOL = RCMIGA_POOL;
