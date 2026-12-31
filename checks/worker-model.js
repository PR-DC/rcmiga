/**
 * @file RCMIGA worker factory test model
 * @author Milos Petrasinovic <mpetrasinovic@pr-dc.com>
 * PR-DC, Republic of Serbia
 * info@pr-dc.com
 * @version 1.0.0
 */

'use strict';

/**
 * Creates the same constrained objective on the main thread and each worker.
 */
class RCMIGA_TEST_MODEL {

  /**
   * Captures the target once when the worker loads its model.
   * @param {Object} data - Parameters transferred to each thread.
   * @param {number} data.target - Desired first coordinate.
   * @returns {Object} Objective and inequality callbacks.
   */
  static create(data) {
    return {
      fitnessfcn: ([x, y]) => (x - data.target) ** 2 + y ** 2,
      nonlconfcn: ([x, y]) => [x + y - 2, -y]
    };
  }
}

module.exports = RCMIGA_TEST_MODEL.create;
