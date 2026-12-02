/** Programs reading 2D arrays of values with loops or recursion: matrices no more specific view draws. */

/** Trapping rain water on a height map: helpers read rows and columns around each inner (row, col). */
export const RAIN = `function walls(row, col, heightMap) {
  let left = 0;
  let right = 0;
  for (let i = 0; i < col; i++) left = Math.max(left, heightMap[row][i]);
  for (let i = heightMap[0].length - 1; i > col; i--) right = Math.max(right, heightMap[row][i]);
  return Math.min(left, right);
}

function trap(heightMap) {
  let total = 0;
  for (let row = 1; row < heightMap.length - 1; row++) {
    for (let col = 1; col < heightMap[0].length - 1; col++) {
      const wall = walls(row, col, heightMap);
      if (wall > heightMap[row][col]) total += wall - heightMap[row][col];
    }
  }
  return total;
}

const heightMap = [
  [1, 4, 3, 1, 3, 2],
  [3, 2, 1, 3, 2, 4],
  [2, 3, 3, 2, 3, 1],
];
console.log(trap(heightMap));`;

/** Search a sorted matrix from the top-right corner. */
export const SEARCH_2D = `function search(matrix, target) {
  let r = 0;
  let c = matrix[0].length - 1;
  while (r < matrix.length && c >= 0) {
    if (matrix[r][c] === target) return true;
    if (matrix[r][c] > target) c--;
    else r++;
  }
  return false;
}
console.log(search([[1, 4, 7, 11], [2, 5, 8, 12], [3, 6, 9, 16], [10, 13, 14, 17]], 5));`;

/** Transpose in place: cells swapped across the diagonal. */
export const TRANSPOSE = `function transpose(m) {
  for (let i = 0; i < m.length; i++) {
    for (let j = i + 1; j < m.length; j++) {
      const t = m[i][j];
      m[i][j] = m[j][i];
      m[j][i] = t;
    }
  }
  return m;
}
console.log(transpose([[1, 2, 3], [4, 5, 6], [7, 8, 9]]));`;

/** Sum of each row of a board of strings, read by a recursive helper. */
export const STRING_BOARD = `const board = [['a', 'b', 'c'], ['d', 'e', 'f']];
function walk(r, c) {
  if (r === board.length) return '';
  if (c === board[0].length) return walk(r + 1, 0);
  return board[r][c] + walk(r, c + 1);
}
console.log(walk(0, 0));`;

/** Merging intervals: a list of [start, end] pairs stays an array. */
export const INTERVALS = `function merge(intervals) {
  const out = [intervals[0]];
  for (let i = 1; i < intervals.length; i++) {
    const last = out[out.length - 1];
    if (intervals[i][0] <= last[1]) last[1] = Math.max(last[1], intervals[i][1]);
    else out.push(intervals[i]);
  }
  return out;
}
console.log(merge([[1, 3], [2, 6], [8, 10], [15, 18]]));`;
