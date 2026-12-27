let told = 0;

export function noteRefusalsTold(count: number) {
  told += count;
}

/** Grows with every refusal told, so a flow can see whether one happened while it sent. */
export function countRefusalsTold() {
  return told;
}
