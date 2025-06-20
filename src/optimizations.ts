// Object pooling and optimization utilities for cloth simulation
import { Vector3 } from 'three';

// Object pools to reduce garbage collection
export class ObjectPool<T> {
  private pool: T[] = [];
  private createFn: () => T;
  private resetFn?: (obj: T) => void;

  constructor(createFn: () => T, resetFn?: (obj: T) => void, initialSize: number = 10) {
    this.createFn = createFn;
    this.resetFn = resetFn;
    
    // Pre-populate pool
    for (let i = 0; i < initialSize; i++) {
      this.pool.push(createFn());
    }
  }

  get(): T {
    if (this.pool.length > 0) {
      return this.pool.pop()!;
    }
    return this.createFn();
  }

  release(obj: T): void {
    if (this.resetFn) {
      this.resetFn(obj);
    }
    this.pool.push(obj);
  }

  clear(): void {
    this.pool.length = 0;
  }
}

// Vector3 pool for reducing allocations
export const vector3Pool = new ObjectPool<Vector3>(
  () => new Vector3(),
  (v) => v.set(0, 0, 0),
  50 // Pre-allocate 50 vectors
);

// Spatial hash grid for fast collision detection
export class SpatialHashGrid {
  private cellSize: number;
  private grid: Map<string, Set<any>> = new Map();
  private objectToCells: Map<any, Set<string>> = new Map();
  
  constructor(cellSize: number = 0.1) {
    this.cellSize = cellSize;
  }

  private getHash(x: number, y: number, z: number): string {
    const cellX = Math.floor(x / this.cellSize);
    const cellY = Math.floor(y / this.cellSize);
    const cellZ = Math.floor(z / this.cellSize);
    return `${cellX},${cellY},${cellZ}`;
  }

  insert(object: any, position: Vector3): void {
    const hash = this.getHash(position.x, position.y, position.z);
    
    if (!this.grid.has(hash)) {
      this.grid.set(hash, new Set());
    }
    
    this.grid.get(hash)!.add(object);
    
    if (!this.objectToCells.has(object)) {
      this.objectToCells.set(object, new Set());
    }
    this.objectToCells.get(object)!.add(hash);
  }

  remove(object: any): void {
    const cells = this.objectToCells.get(object);
    if (cells) {
      for (const cell of cells) {
        const cellObjects = this.grid.get(cell);
        if (cellObjects) {
          cellObjects.delete(object);
          if (cellObjects.size === 0) {
            this.grid.delete(cell);
          }
        }
      }
      this.objectToCells.delete(object);
    }
  }

  update(object: any, position: Vector3): void {
    this.remove(object);
    this.insert(object, position);
  }

  queryRegion(position: Vector3, radius: number = 0): Set<any> {
    const results = new Set<any>();
    const cellRadius = Math.ceil(radius / this.cellSize);
    
    const centerX = Math.floor(position.x / this.cellSize);
    const centerY = Math.floor(position.y / this.cellSize);
    const centerZ = Math.floor(position.z / this.cellSize);
    
    for (let x = centerX - cellRadius; x <= centerX + cellRadius; x++) {
      for (let y = centerY - cellRadius; y <= centerY + cellRadius; y++) {
        for (let z = centerZ - cellRadius; z <= centerZ + cellRadius; z++) {
          const hash = `${x},${y},${z}`;
          const cell = this.grid.get(hash);
          if (cell) {
            for (const obj of cell) {
              results.add(obj);
            }
          }
        }
      }
    }
    
    return results;
  }

  clear(): void {
    this.grid.clear();
    this.objectToCells.clear();
  }
}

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

// Cache for frequently computed values
export class ComputationCache {
  private cache: Map<string, any> = new Map();
  private maxSize: number;
  private accessOrder: string[] = [];

  constructor(maxSize: number = 1000) {
    this.maxSize = maxSize;
  }

  get(key: string): any {
    if (this.cache.has(key)) {
      // Move to end (most recently used)
      const index = this.accessOrder.indexOf(key);
      if (index > -1) {
        this.accessOrder.splice(index, 1);
      }
      this.accessOrder.push(key);
      
      return this.cache.get(key);
    }
    return undefined;
  }

  set(key: string, value: any): void {
    if (this.cache.has(key)) {
      // Update existing
      this.cache.set(key, value);
      this.get(key); // Update access order
    } else {
      // Add new
      if (this.cache.size >= this.maxSize) {
        // Remove least recently used
        const lru = this.accessOrder.shift();
        if (lru) {
          this.cache.delete(lru);
        }
      }
      
      this.cache.set(key, value);
      this.accessOrder.push(key);
    }
  }

  clear(): void {
    this.cache.clear();
    this.accessOrder.length = 0;
  }

  has(key: string): boolean {
    return this.cache.has(key);
  }
}

// Optimized constraint hash for fast lookups
export function createConstraintHash(x1: number, y1: number, x2: number, y2: number): string {
  // Ensure consistent ordering for bidirectional constraints
  if (x1 > x2 || (x1 === x2 && y1 > y2)) {
    [x1, y1, x2, y2] = [x2, y2, x1, y1];
  }
  return `${x1},${y1}-${x2},${y2}`;
}

// Performance monitoring
export class PerformanceMonitor {
  private timings: Map<string, number[]> = new Map();
  private frameCount: number = 0;

  startTiming(label: string): void {
    if (!this.timings.has(label)) {
      this.timings.set(label, []);
    }
    (performance as any)[`${label}_start`] = performance.now();
  }

  endTiming(label: string): void {
    const start = (performance as any)[`${label}_start`];
    if (start !== undefined) {
      const duration = performance.now() - start;
      const timings = this.timings.get(label)!;
      timings.push(duration);
      
      // Keep only last 60 frames
      if (timings.length > 60) {
        timings.shift();
      }
      
      delete (performance as any)[`${label}_start`];
    }
  }

  getAverageTime(label: string): number {
    const timings = this.timings.get(label);
    if (!timings || timings.length === 0) return 0;
    
    const sum = timings.reduce((a, b) => a + b, 0);
    return sum / timings.length;
  }

  logStats(): void {
    this.frameCount++;
    if (this.frameCount % 60 === 0) { // Log every 60 frames
      console.log('Performance Stats:');
      for (const [label, timings] of this.timings) {
        if (timings.length > 0) {
          const avg = this.getAverageTime(label);
          console.log(`  ${label}: ${avg.toFixed(2)}ms avg`);
        }
      }
    }
  }

  clear(): void {
    this.timings.clear();
    this.frameCount = 0;
  }
}

// Global performance monitor instance
export const perfMonitor = new PerformanceMonitor();
