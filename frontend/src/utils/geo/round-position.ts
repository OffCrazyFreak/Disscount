/** About 100 m, the precision the owner allowed a position to leave the device with (#870). */
export function roundPosition(degrees: number) {
  return Math.round(degrees * 1000) / 1000;
}
