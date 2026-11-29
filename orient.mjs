// orient.mjs — orientation and inversion helpers for the two-phase solver (original code, MIT, see LICENSE).
//
// The house two-phase search is tied to one orientation of the cube: its phase-1 subgroup is
// <U, D, R2, F2, L2, B2>, so the length of the first solution it finds for a given scramble depends
// heavily on how the cube happens to sit. This module re-sits the cube in every one of the 24
// orientations of the cube rotation group, and also inverts it, so main.ts can run the same search
// on 48 different-looking copies of the same cube and keep the shortest solution found, mapped back.
//
// A rotation is a 3x3 signed permutation matrix with determinant +1, acting on facelet coordinates:
// axes are x -> R, y -> U, z -> F. A facelet is identified by its cubie position and its outward
// normal; both rotate by the matrix. After rotating the facelet string, the centre stickers have
// moved, so the colours are renamed (each colour takes the name of the face its centre moved to).
// The renamed string is the same physical cube, conjugated by the rotation, and Cube.fromFacelets
// accepts it. A move made in the rotated frame maps back to the original frame by applying the
// inverse rotation (the transpose) to the move's face normal; the power is unchanged, because a
// proper rotation preserves the sense of a turn.
//
// The inverse cube's solution is the original cube's solution read backwards with each move
// inverted, so a solution found for the inverse maps back through invertMoveSeq.

// Face order in the facelet string: U, R, F, D, L, B. Outward normals in (x, y, z).
const NORMALS = [
  [0, 1, 0], // U
  [1, 0, 0], // R
  [0, 0, 1], // F
  [0, -1, 0], // D
  [-1, 0, 0], // L
  [0, 0, -1], // B
];
const FACE_NAMES = 'URFDLB';

// The 54 facelets with (position, normal). Row/column follow the net in cube.mjs's header: each face
// is seen from outside, U up for R, F, L and B, F at the bottom of U's picture and at the top of D's.
const FACELETS = [];
for (let f = 0; f < 6; f++) {
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      let pos;
      if (f === 0) pos = [c - 1, 1, r - 1]; // U: row 0 is the B edge, col 0 the L edge
      else if (f === 3) pos = [c - 1, -1, 1 - r]; // D: row 0 is the F edge
      else if (f === 2) pos = [c - 1, 1 - r, 1]; // F
      else if (f === 5) pos = [1 - c, 1 - r, -1]; // B: col 0 is the R edge
      else if (f === 1) pos = [1, 1 - r, 1 - c]; // R: col 0 is the F edge
      else pos = [-1, 1 - r, c - 1]; // L: col 0 is the B edge
      FACELETS.push({ pos, n: NORMALS[f] });
    }
  }
}
const faceletKey = (p, n) => p.join(',') + '|' + n.join(',');
const FACELET_INDEX = new Map(FACELETS.map((fl, i) => [faceletKey(fl.pos, fl.n), i]));

const rotVec = (M, v) => [
  M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2],
  M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2],
  M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2],
];
const mulMat = (A, B) =>
  A.map((row, i) => [0, 1, 2].map((j) => A[i][0] * B[0][j] + A[i][1] * B[1][j] + A[i][2] * B[2][j]));

/** The 24 rotations of the cube, generated from quarter turns about the x and y axes. */
export const ROTATIONS = (() => {
  const RX = [
    [1, 0, 0],
    [0, 0, -1],
    [0, 1, 0],
  ]; // +90 degrees (right-hand rule) about +x
  const RY = [
    [0, 0, 1],
    [0, 1, 0],
    [-1, 0, 0],
  ]; // +90 degrees about +y
  const ID = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  const seen = new Map([[JSON.stringify(ID), ID]]);
  const queue = [ID];
  while (queue.length) {
    const M = queue.shift();
    for (const G of [RX, RY]) {
      const N = mulMat(G, M);
      const k = JSON.stringify(N);
      if (!seen.has(k)) {
        seen.set(k, N);
        queue.push(N);
      }
    }
  }
  return [...seen.values()];
})();

/** The facelet string of `s` rotated by M, with colours renamed so the centres sit in their places. */
export function rotateFacelets(s, M) {
  const moved = new Array(54);
  for (let i = 0; i < 54; i++) {
    const { pos, n } = FACELETS[i];
    moved[FACELET_INDEX.get(faceletKey(rotVec(M, pos), rotVec(M, n)))] = s[i];
  }
  // rename[old colour] = the face whose centre that colour's centre moved to.
  const rename = {};
  for (let f = 0; f < 6; f++) rename[moved[9 * f + 4]] = FACE_NAMES[f];
  let out = '';
  for (let i = 0; i < 54; i++) out += rename[moved[i]];
  return out;
}

/** Maps move number m, made in the frame rotated by M, back to a move number in the original frame. */
export function unrotateMove(m, M) {
  const face = (m / 3) | 0;
  const power = m % 3;
  const n = NORMALS[face];
  // The original outward normal is M^-1 n = M^T n.
  const orig = [
    M[0][0] * n[0] + M[1][0] * n[1] + M[2][0] * n[2],
    M[0][1] * n[0] + M[1][1] * n[1] + M[2][1] * n[2],
    M[0][2] * n[0] + M[1][2] * n[1] + M[2][2] * n[2],
  ];
  const of = NORMALS.findIndex((v) => v[0] === orig[0] && v[1] === orig[1] && v[2] === orig[2]);
  return of * 3 + power;
}

/** The inverse of a cubie cube (an object with cp/co/ep/eo arrays, as cube.mjs's Cube carries). */
export function invertCube(c) {
  const inv = { cp: new Array(8), co: new Array(8), ep: new Array(12), eo: new Array(12) };
  for (let i = 0; i < 8; i++) {
    inv.cp[c.cp[i]] = i;
    inv.co[c.cp[i]] = (3 - c.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    inv.ep[c.ep[i]] = i;
    inv.eo[c.ep[i]] = (2 - c.eo[i]) % 2;
  }
  return inv;
}

/** The move sequence that undoes `moves`: reversed, each move inverted (quarter <-> counter-quarter). */
export const invertMoveSeq = (moves) => moves.slice().reverse().map((m) => ((m / 3) | 0) * 3 + [2, 1, 0][m % 3]);

const QUARTERS = [1, 2, 3]; // move power index -> quarter turns (clockwise, seen from outside the face)

/**
 * Shortens a move sequence without changing the cube it makes: merges neighbouring turns of the
 * same face, and merges two turns of one face separated by a single turn of the opposite face
 * (opposite faces commute). Applied to a solution it can only keep or reduce its length.
 */
export function simplify(moves) {
  const mergeAdjacent = (list) => {
    const st = [];
    for (const [face, q] of list) {
      const t = st[st.length - 1];
      if (t && t[0] === face) {
        const sum = (t[1] + q) % 4;
        if (sum === 0) st.pop();
        else t[1] = sum;
      } else st.push([face, q]);
    }
    return st;
  };
  let list = mergeAdjacent(moves.map((m) => [(m / 3) | 0, QUARTERS[m % 3]]));
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i + 2 <= list.length - 1; i++) {
      const [f0, q0] = list[i];
      const [f1] = list[i + 1];
      const [f2, q2] = list[i + 2];
      if (f0 === f2 && Math.abs(f0 - f1) === 3) {
        // f1 is the opposite face: it commutes with f0/f2, so the two f0 turns merge.
        const sum = (q0 + q2) % 4;
        const mid = list[i + 1];
        const rest = [...list.slice(0, i), ...(sum === 0 ? [] : [[f0, sum]]), mid, ...list.slice(i + 3)];
        list = mergeAdjacent(rest);
        changed = true;
        break;
      }
    }
  }
  return list.map(([face, q]) => face * 3 + [0, 0, 1, 2][q]);
}
