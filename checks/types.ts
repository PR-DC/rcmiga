/**
 * @file RCMIGA TypeScript consumer checks
 * @author Milos Petrasinovic <mpetrasinovic@pr-dc.com>
 * PR-DC, Republic of Serbia
 * info@pr-dc.com
 * @version 1.0.0
 */

import ga = require('..');

const problem: ga.Problem<{ target: number }> = {
  lb: [-1], ub: [1], fitnessfcn: ([x], data) => (x - data.target) ** 2
};
const solver = ga(problem, { MutationFcn: ga.operators.reset, OutputFcn: s => s.Generation < 4 });
const solution: Promise<ga.Solution> = solver.run({ target: 0 });
const vector = ga({ lb: [0], ub: [1], fitnessfcn: rows => rows.map(row => row[0]) },
  { UseVectorized: true });
new ga.RCMIGA(problem);
ga.rcmiga(problem);
// @ts-expect-error fitness must be numeric
ga({ lb: [0], ub: [1], fitnessfcn: () => 'wrong' });
