/**
 * @file RCMIGA Node.js package entry point
 * @author Milos Petrasinovic <mpetrasinovic@pr-dc.com>
 * PR-DC, Republic of Serbia
 * info@pr-dc.com
 * @version 1.0.0
 */

'use strict';

const { RCMIGA } = require('./lib/rcmiga');
const { RCMIGA_OPERATORS } = require('./lib/operators');

module.exports = RCMIGA.create;
module.exports.rcmiga = RCMIGA.create;
module.exports.RCMIGA = RCMIGA;
module.exports.operators = {
  uniform: RCMIGA_OPERATORS.uniform,
  tournament: RCMIGA_OPERATORS.tournament,
  laplace: RCMIGA_OPERATORS.laplace,
  power: RCMIGA_OPERATORS.power,
  singlePoint: RCMIGA_OPERATORS.singlePoint,
  reset: RCMIGA_OPERATORS.reset,
  repair: RCMIGA_OPERATORS.repair
};
