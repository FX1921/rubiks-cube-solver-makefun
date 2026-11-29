# Rubik's Cube solver — make.fun rubiks-cube-solver-01 entry (v2)

A solver for scrambled 3x3x3 cubes, scored on solution length in the half-turn metric
(200 points for solving, plus up to 800 scaled by (par / moves)^2, par = scramble length − 2).

## How it works

The search engine is Herbert Kociemba's two-phase algorithm as implemented by cubejs
(`cube.mjs`, `twophase.mjs`, vendored from the competition kit's house baseline; MIT, see
`LICENSE` and `NOTICE`). The baseline runs it once and takes the first solution of at most
22 moves.

This entry runs the same search on **48 re-sittings of each cube** — all 24 orientations of
the cube rotation group, each also inverted — and keeps the shortest solution found
(`orient.mjs`, original to this entry):

- Two-phase's phase-1 subgroup `<U, D, R2, F2, L2, B2>` is fixed in space, so rotating the
  cube changes which phase-1/phase-2 split a short solution can use, and inverting it
  searches the solution from the other end. `orient.mjs` rotates the facelet string by 3D
  geometry (position + outward normal per facelet), renames colours so centres sit in
  place, and maps solutions back through the inverse rotation; inverted views map back by
  reading the solution backwards with each move inverted.
- Every candidate is verified against the original cube before it can become the answer,
  then shortened by a simplifier that merges same-face neighbours and merges across a
  single opposite-face turn (opposite faces commute).

v2 adds a **deepening second pass** per cube (`main.ts`): after the 48-view pass, it
re-runs the views with `maxLength` set to one less than the incumbent solution and a
larger per-view node budget (3M), so the search only accepts strictly shorter solutions
and every phase-2 attempt is pruned to lengths that would improve the answer. A sweep
stops at the first improvement and the target tightens again, until a full sweep finds
nothing shorter or a fixed per-cube node cap (40M) is spent. On the practice set this
shortens two cubes the first pass leaves above their scramble length (20 → 19 and
18 → 17). Exhaustive tightened sweeps at 3M nodes/view over all 48 orientations — and
over the 48 mirrored orientations — find nothing shorter for the remaining cubes, so
their lengths are what this algorithm family reaches.

## Determinism and limits

The harness runs the entry twice and compares output bytes, and allows 60 s / 512 MB /
1 CPU for a set of 10 cubes. The solver counts search nodes, never the clock: each variant
gets a fixed budget, variants run in a fixed order, and pass 2 is bounded by a fixed
per-cube node cap. A cube solved in 14 moves (the best any par allows full length points
for) is not searched further. Measured on the kit's practice set: **715,552 points** vs
the baseline's **564,967** and this entry's first version's **703,035**, ~42 s wall,
~109 MB peak RSS, and two full runs verified byte-identical.

## Layout

- `main.ts` — the entry point and the search strategy (this entry's main authored code)
- `orient.mjs` — rotation / inversion / simplification helpers (original)
- `cube.mjs`, `twophase.mjs` — vendored from the kit's baseline (cubejs-derived, MIT)
- `LICENSE`, `NOTICE` — licence of the entry and attribution for the vendored code

## Local run

```
MAKEFUN_INPUT_DIR=<kit>/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
MAKEFUN_OUTPUT_DIR=out MAKEFUN_REFERENCE_DIR=<kit>/practice/reference \
  MAKEFUN_SCORES_DIR=scores node <kit>/program/scorer/score.ts
```
