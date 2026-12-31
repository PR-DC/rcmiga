/**
 * @file RCMIGA worker thread initialization and batch evaluation
 * @author Milos Petrasinovic <mpetrasinovic@pr-dc.com>
 * PR-DC, Republic of Serbia
 * info@pr-dc.com
 * @version 1.0.0
 */

'use strict';

const { workerData, parentPort } = require('node:worker_threads');
const { createRequire } = require('node:module');
const { RCMIGA_POOL } = require('./pool');
const { data, sources, setup, base, workerModule, keys, vectorized } = workerData;

/**
 * Loads the model once per thread and handles successive population batches.
 */
class RCMIGA_WORKER {

  /**
   * Builds the model from a module or reconstructs trusted callbacks in the setup scope.
   * @returns {Promise<Object>} Worker-local evaluation functions.
   */
  static async initialize() {
    if(workerModule) {
      const factory = require(workerModule);
      const functions = typeof factory === 'function' ? await factory(data) : factory;
      return Object.fromEntries(keys.map(key => [key, functions[key]]));
    }
    // Trusted code only. JSL setup declares worker-local variables in the same
    // scope as the reconstructed callbacks. No parent closures cross threads.
    if(setup && (!/^(?:function\s*\w*\s*\(\s*\)|\(\s*\)\s*=>)\s*\{/.test(setup) ||
        Object.keys(data).some(key => !/^[a-zA-Z_$][\w$]*$/.test(key))))
      throw new TypeError('Worker setup requires a no-argument block and identifier keys');
    const body = setup ? setup.slice(setup.indexOf('{') + 1, setup.lastIndexOf('}')) : '';
    const callbacks = keys.map(key => {
      let source = sources[key];
      if(/^(?:async\s+)?[\w$]+\s*\(/.test(source) && !/^(?:async\s+)?function\b/.test(source)
          && !/^async\s*\([^)]*\)\s*=>/.test(source))
        source = source.replace(/^(async\s+)?/, '$1function ');
      return key + ': (' + source + ')';
    }).join(',');
    const compile = new Function('require', 'data',
      '"use strict";\n' + (setup ? 'const {' + Object.keys(data).join(',') + '} = data;\n' : '') +
      body + '\nreturn {' + callbacks + '};');
    return compile(createRequire(base), data);
  }

  /**
   * Registers the batch handler after model initialization completes.
   * @returns {Promise<void>}
   */
  static async listen() {
    const functions = await this.initialize();
    parentPort.on('message', async rows => {
      try {
        parentPort.postMessage({ results: await RCMIGA_POOL.evaluate(rows, functions, data, vectorized) });
      } catch (error) {
        parentPort.postMessage({ error: new Error(String(error), { cause: error instanceof Error ? error : undefined }) });
      }
    });
  }
}

RCMIGA_WORKER.listen().catch(error => {
  throw error;
});
