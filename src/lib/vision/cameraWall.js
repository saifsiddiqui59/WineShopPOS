// Grid size for the camera wall: 1, 2x2, 3x3, then 4 columns.
export function wallColumns(count) {
  if (count <= 1) return 1;
  if (count <= 4) return 2;
  if (count <= 9) return 3;
  return 4;
}
