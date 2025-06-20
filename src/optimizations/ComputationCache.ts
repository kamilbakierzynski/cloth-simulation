// Cache for frequently computed values with LRU eviction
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
