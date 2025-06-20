// Fast lookup table for cloth particles by position
export class ParticleLookup {
  private particleGrid: (any | null)[][] = [];
  private segmentsX: number;
  private segmentsY: number;

  constructor(segmentsX: number, segmentsY: number) {
    this.segmentsX = segmentsX;
    this.segmentsY = segmentsY;
    this.rebuild();
  }

  rebuild(): void {
    this.particleGrid = Array(this.segmentsY).fill(null).map(() => 
      Array(this.segmentsX).fill(null)
    );
  }

  setParticle(x: number, y: number, particle: any): void {
    if (x >= 0 && x < this.segmentsX && y >= 0 && y < this.segmentsY) {
      this.particleGrid[y][x] = particle;
    }
  }

  getParticle(x: number, y: number): any | null {
    if (x >= 0 && x < this.segmentsX && y >= 0 && y < this.segmentsY) {
      return this.particleGrid[y][x];
    }
    return null;
  }

  getNeighbors(x: number, y: number, radius: number = 1): any[] {
    const neighbors: any[] = [];
    
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx === 0 && dy === 0) continue;
        
        const nx = x + dx;
        const ny = y + dy;
        const particle = this.getParticle(nx, ny);
        
        if (particle) {
          neighbors.push(particle);
        }
      }
    }
    
    return neighbors;
  }
}
