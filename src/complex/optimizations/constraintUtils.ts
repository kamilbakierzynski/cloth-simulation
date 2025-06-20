export function createConstraintHash(x1: number, y1: number, x2: number, y2: number): string {
  if (x1 > x2 || (x1 === x2 && y1 > y2)) {
    [x1, y1, x2, y2] = [x2, y2, x1, y1];
  }

  return `${x1},${y1}-${x2},${y2}`;
}
