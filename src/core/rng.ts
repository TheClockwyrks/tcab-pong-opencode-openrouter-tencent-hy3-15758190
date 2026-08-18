// Small, seedable pseudo-random generator (mulberry32) so scenarios replay
// identically given the same seed and the same sequence of calls.
export class Rng {
  private state: number;

  constructor(seed: number) {
    // Force to a 32-bit unsigned integer.
    this.state = seed >>> 0;
  }

  // Returns a float in [0, 1).
  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // Float in [-range, range).
  signed(range: number): number {
    return (this.next() * 2 - 1) * range;
  }
}
