/**
 * @file RCMIGA public types and callback definitions
 * @author Milos Petrasinovic <mpetrasinovic@pr-dc.com>
 * PR-DC, Republic of Serbia
 * info@pr-dc.com
 * @version 1.0.0
 */

/**
 * Creates a minimizer for individual objective evaluations.
 * @param problem - Bounds, objective and optional inequality constraints.
 * @param options - Genetic operators and evaluation limits.
 * @returns Optimizer ready to run.
 */
declare function rcmiga<D = unknown>(
  problem: rcmiga.Problem<D>, options?: rcmiga.Options<D> & { UseVectorized?: false }
): rcmiga.RCMIGA<D>;

/**
 * Creates a minimizer for batch evaluation.
 * @param problem - Callbacks accepting rows of candidates.
 * @param options - Settings with vectorized evaluation enabled.
 * @returns Optimizer ready to run.
 */
declare function rcmiga<D = unknown>(
  problem: rcmiga.VectorProblem<D>, options: rcmiga.Options<D> & { UseVectorized: true }
): rcmiga.RCMIGA<D>;

declare namespace rcmiga {
  type Point = number[];
  type MaybePromise<T> = T | Promise<T>;
  type Bounds = ({ lb: Point; ub: Point } | { lowerBounds: Point; upperBounds: Point }) & {
    nvars?: number;

    /**
     * Zero-based indices of integer coordinates.
     */
    IntCon?: number[];
    constrained?: boolean;
  };
  type Problem<D = unknown> = Bounds & {
    fitnessfcn(x: Point, data: D): MaybePromise<number>;
    nonlconfcn?(x: Point, data: D): MaybePromise<number | number[]>;
  };
  type VectorProblem<D = unknown> = Bounds & {
    fitnessfcn(rows: Point[], data: D): MaybePromise<number[]>;
    nonlconfcn?(rows: Point[], data: D): MaybePromise<(number | number[])[]>;
  };
  interface Context<D = unknown> {
    lb: readonly number[];
    ub: readonly number[];
    integers: ReadonlySet<number>;
    generation: number;
    data: D;
    random(): number;
    options: Readonly<Options<D>>;
  }
  interface Options<D = unknown> {

    /**
     * Candidates per generation. Defaults to 100.
     */
    PopulationSize?: number;

    /**
     * Unchanged candidates per generation. Defaults to 10% rounded down, at least one.
     */
    EliteCount?: number;

    /**
     * Fraction of non-elites generated in pairs. Defaults to 0.9.
     */
    CrossoverFraction?: number;

    /**
     * Generation limit including initialization. Defaults to 300.
     */
    MaxGenerations?: number;

    /**
     * Number of generations used for stall and tolerance checks. Defaults to 300.
     */
    MaxStallGenerations?: number;

    /**
     * Stops at or below this feasible objective. Defaults to 0. Use -Infinity to disable.
     */
    FitnessLimit?: number;

    /**
     * Absolute objective change allowed over the stall window. Defaults to 1e-9.
     */
    FunctionTolerance?: number;

    /**
     * Total time limit in seconds, checked after each generation. Defaults to 43200.
     */
    MaxTime?: number;

    /**
     * Time limit in seconds without improvement. Defaults to 30.
     */
    MaxStallTime?: number;

    /**
     * Laplace shift location. Defaults to 0.
     */
    a?: number;

    /**
     * Laplace scale for real variables. Defaults to 0.15.
     */
    b_real?: number;

    /**
     * Laplace scale for integer variables. Defaults to 0.35.
     */
    b_integer?: number;

    /**
     * Power mutation exponent for real variables. Defaults to 10.
     */
    p_real?: number;

    /**
     * Power mutation exponent for integer variables. Defaults to 4.
     */
    p_integer?: number;

    /**
     * Integer seed for operator draws. Does not seed user callbacks.
     */
    Seed?: number;

    /**
     * Print progress, only the final result or nothing (default).
     */
    Display?: 'off' | 'iter' | 'final';

    /**
     * Supply batches of candidate rows to the evaluation callbacks.
     */
    UseVectorized?: boolean;

    /**
     * Run objective and constraint callbacks in worker threads. Defaults to false.
     */
    UseParallel?: boolean;

    /**
     * Override UseParallel for the objective.
     */
    UseParallelFitness?: boolean;

    /**
     * Override UseParallel for the inequality constraints.
     */
    UseParallelConstraints?: boolean;

    /**
     * Number of threads. Defaults to available parallelism capped at eight.
     */
    NumWorkers?: number;

    /**
     * Candidates per thread request. Defaults to roughly four batches per worker.
     */
    BatchSize?: number;

    /**
     * Path to a CommonJS model or worker factory loaded once per thread.
     */
    WorkerModule?: string;

    /**
     * Request cancellation at the end of the current generation.
     */
    signal?: { readonly aborted: boolean };

    /**
     * Create an initial point for the given zero-based population index.
     */
    CreationFcn?(ctx: Context<D>, index: number): Point;

    /**
     * Return a parent index using the penalized scores. Lower is better.
     */
    SelectionFcn?(scores: readonly number[], ctx: Context<D>): number;

    /**
     * Recombine two parent copies and return two offspring.
     */
    CrossoverFcn?(a: Point, b: Point, ctx: Context<D>): [Point, Point];

    /**
     * Mutate a copy of a selected parent and return one point.
     */
    MutationFcn?(x: Point, ctx: Context<D>): Point;

    /**
     * Observe a completed generation. Return false to request a stop.
     */
    OutputFcn?(state: Readonly<State>): MaybePromise<void | boolean>;

    /**
     * Update a plot after the output callback completes.
     */
    PlotFcn?(state: Readonly<State>): MaybePromise<void>;
  }
  interface State {
    Generation: number;
    Evaluations: number;
    Time: number[];
    Elapsed: number;
    StallTime: number;
    StallGenerations: number;

    /**
     * Best penalized score of each generation.
     */
    Best: number[];
    Feasible: boolean[];
    x: Point[];
    Population: Point[];

    /**
     * Objective values before penalties in current population order.
     */
    RawFitness: number[];

    /**
     * Scores used for ranking and selection.
     */
    FunVal: number[];

    /**
     * Raw inequality residuals for each candidate. Nonpositive values satisfy a constraint.
     */
    ConVal: number[][];

    /**
     * Sum of normalized violations for each candidate.
     */
    ConSumVal: number[];
    Scales: number[];
    ReproductionCount: { elite: number; children: number; mutants: number };
  }
  interface Solution {
    x: Point;

    /**
     * Original objective at the returned point, excluding penalties.
     */
    fval: number;
    feasible: boolean;

    /**
     * Sum of normalized violations. Zero indicates feasibility.
     */
    violation: number;
    generations: number;
    evaluations: number;
    elapsed: number;
    StoppingCriteria: 1 | 2 | 3 | 4 | 5 | 6 | 7;
    reason: 'MaxGenerations' | 'MaxTime' | 'FitnessLimit' | 'FunctionTolerance'
      | 'MaxStallGenerations' | 'MaxStallTime' | 'UserStop';
  }
  class RCMIGA<D = unknown> {

    /**
     * function Object() { [native code] }
     */
    constructor(problem: Problem<D>, options?: Options<D> & { UseVectorized?: false });

    /**
     * function Object() { [native code] }
     */
    constructor(problem: VectorProblem<D>, options: Options<D> & { UseVectorized: true });
    readonly state: State | null;
    readonly solution: Solution | null;
    readonly opts: Readonly<Options<D>>;

    /**
     * Evaluates a new population until a stopping criterion is reached.
     * @param data - Model parameters supplied to callbacks.
     * @param setup - Optional trusted worker initialization block.
     * @returns Best candidate of the final generation.
     */
    run(data?: D, setup?: () => void): Promise<Solution>;

    /**
     * Requests termination after the current generation.
     * @returns No value.
     */
    stop(): void;
  }
  namespace operators {

    /**
     * Samples each coordinate uniformly within its bounds.
     * @param ctx - Bounds, operator settings and random generator.
     * @returns Initial point.
     */
    function uniform<D>(ctx: Context<D>): Point;

    /**
     * Chooses the lower score of two random competitors, breaking ties in favor of the first.
     * @param scores - Penalized objective values.
     * @param ctx - Bounds, operator settings and random generator.
     * @returns Selected parent index.
     */
    function tournament<D>(scores: readonly number[], ctx: Context<D>): number;

    /**
     * Applies the same signed base-10 Laplace shift to both parents at each coordinate.
     * @param a - First parent.
     * @param b - Second parent.
     * @param ctx - Bounds, operator settings and random generator.
     * @returns Pair of shifted offspring.
     */
    function laplace<D>(a: Point, b: Point, ctx: Context<D>): [Point, Point];

    /**
     * Exchanges the portions of two parents after a random cut.
     * @param a - First parent.
     * @param b - Second parent.
     * @param ctx - Bounds, operator settings and random generator.
     * @returns Pair of recombined offspring.
     */
    function singlePoint<D>(a: Point, b: Point, ctx: Context<D>): [Point, Point];

    /**
     * Uses the mixed power rule from RCMIGA.m with separate real and integer exponents.
     * @param x - Candidate to process.
     * @param ctx - Bounds, operator settings and random generator.
     * @returns Mutated point before bounds repair.
     */
    function power<D>(x: Point, ctx: Context<D>): Point;

    /**
     * Resamples one coordinate to restore variation when parents share a bound.
     * @param x - Candidate to process.
     * @param ctx - Bounds, operator settings and random generator.
     * @returns Modified parent.
     */
    function reset<D>(x: Point, ctx: Context<D>): Point;

    /**
     * Rounds fractional integer coordinates with equal probability and clips all coordinates.
     * @param x - Candidate to process.
     * @param ctx - Bounds, operator settings and random generator.
     * @returns Feasible point with respect to bounds and integrality.
     */
    function repair<D>(x: Point, ctx: Context<D>): Point;
  }
  const rcmiga: typeof create;
}
import create = rcmiga;
export = rcmiga;
