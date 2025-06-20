// Spatial hash grid for fast collision detection
import { Vector3 } from 'three';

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
