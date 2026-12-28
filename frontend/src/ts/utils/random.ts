import seedrandom from "seedrandom";

let rng = seedrandom(Date.now().toString());

export function setSeed(seed: string): void {
  rng = seedrandom(seed);
}

export function get(): number {
  return rng();
}
