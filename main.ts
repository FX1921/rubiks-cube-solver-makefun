// rubiks-entry v2: a Rubik's Cube solver for make.fun's rubiks-cube-solver-01 (program/v1).
//
// Strategy: the house two-phase search (twophase.mjs, vendored from the kit's baseline, MIT — see
// NOTICE) is run not once but on 48 re-sittings of each cube: all 24 orientations of the cube
// rotation group, each also inverted (orient.mjs, original to this entry). Two-phase's phase-1
// subgroup <U, D, R2, F2, L2, B2> is fixed in space, so which split of a short solution the search
// can reach — and the order it enumerates candidates in — changes completely with the cube's
// orientation and direction; the shortest solution found over all 48 views, mapped back to the
// original frame and simplified, is the answer.
//
// v2 adds a second, deepening pass per cube. Pass 1 is the v1 strategy (800k nodes per view,
// maxLength 22). Pass 2 then attacks the incumbent directly: it re-runs the 48 views with
// maxLength set to (incumbent length - 1) and a larger per-view budget, so every phase-2 attempt
// is pruned to totals that would actually improve the answer, and stops a view sweep at the first
// improvement; it repeats with the tightened target until a full sweep finds nothing shorter or
// the cube's pass-2 node cap is spent. On the kit's practice set this finds strictly shorter
// solutions for cubes v1 leaves above their scramble length (e.g. 20 -> 19 and 18 -> 17).
//
// Determinism (the harness runs the entry twice and compares bytes): every search is bounded by a
// fixed node budget — the solver counts search nodes, never the clock — variants are tried in a
// fixed order, pass 2 is bounded by a fixed per-cube node cap, and nothing here reads the time,
// randomness, or the environment beyond the two directory variables. The same input therefore
// always produces the same output.
//
// Budget: pass 1 is at most 48 x 800k = 38.4M nodes per cube; pass 2 at most 40M more. See
// README.md for the measured practice score, wall time and peak memory, inside the set's
// 60 s / 512 MB limits.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { initTables, solve } from './twophase.mjs';
import { ROTATIONS, rotateFacelets, unrotateMove, invertCube, invertMoveSeq, simplify } from './orient.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** Pass 1: search nodes granted to each of the 48 orientation/inversion variants of a cube. */
const NODES_PER_VARIANT = 800_000;
/** Pass 2: search nodes granted to each variant of one deepening sweep. */
const NODES_PER_VARIANT_DEEP = 3_000_000;
/** Pass 2: total node cap per cube across all deepening sweeps. */
const NODES_DEEP_TOTAL = 40_000_000;
/** A solution this short earns the maximum length points on any instance (par >= 14); stop there. */
const PERFECT = 14;

initTables();

/** One view of a cube: its facelet string rotated by M, optionally inverted, as a Cube. */
function viewCube(facelets: string, M: number[][], inverted: boolean): Cube {
  const view = Cube.fromFacelets(rotateFacelets(facelets, M));
  if (view === null) throw new Error('a rotation named no cube');
  return inverted ? new Cube(invertCube(view)) : view;
}

/** Map a solution found on a rotated/inverted view back to the original frame and simplify it. */
function mapBack(moves: number[], M: number[][], inverted: boolean): number[] {
  let back = moves.map((m) => unrotateMove(m, M));
  if (inverted) back = invertMoveSeq(back);
  return simplify(back);
}

for (const id of readdirSync(I).sort()) {
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const cube = Cube.fromFacelets(facelets);
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);

  // The baseline's own answer first: a guaranteed solution of at most 22 moves.
  let found = solve(cube, { maxLength: 22, first: true }).moves ?? solve(cube, { maxLength: 25, first: true }).moves;
  if (found === null) throw new Error(`${id}: no solution found`);
  let best: number[] = found;

  // Pass 1: every re-sitting of the cube, keeping the shortest solution that really solves it.
  outer: for (const M of ROTATIONS) {
    for (const inverted of [false, true]) {
      if (best.length <= PERFECT) break outer;
      const view = viewCube(facelets, M, inverted);
      const { moves } = solve(view, { maxLength: 22, nodes: NODES_PER_VARIANT });
      if (moves === null) continue;
      const back = mapBack(moves, M, inverted);
      if (back.length >= best.length) continue;
      // Trust nothing: only keep a candidate verified to solve the original cube.
      if (cube.clone().apply(back).isSolved()) best = back;
    }
  }

  // Pass 2: deepening sweeps. Each sweep asks every view for a solution of at most
  // (best - 1) moves; the first view that answers shortens the incumbent and the next
  // sweep tightens the target again. A sweep that finds nothing ends the pass, as does
  // the per-cube node cap.
  let deepSpent = 0;
  while (best.length > PERFECT && deepSpent < NODES_DEEP_TOTAL) {
    const target = best.length - 1;
    let improved = false;
    sweep: for (const M of ROTATIONS) {
      for (const inverted of [false, true]) {
        if (deepSpent >= NODES_DEEP_TOTAL) break sweep;
        const view = viewCube(facelets, M, inverted);
        const budget = Math.min(NODES_PER_VARIANT_DEEP, NODES_DEEP_TOTAL - deepSpent);
        const res = solve(view, { maxLength: target, nodes: budget });
        deepSpent += res.nodes;
        if (res.moves === null) continue;
        const back = mapBack(res.moves, M, inverted);
        if (back.length >= best.length) continue;
        if (cube.clone().apply(back).isSolved()) {
          best = back;
          improved = true;
          break sweep;
        }
      }
    }
    if (!improved) break;
  }

  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), best.map(moveName).join(' ') + '\n');
}
