// Physics classes for cloth simulation
import { Vector3 } from 'three';
import { clothParams, physicsConfig } from './config';
import type { Particle as IParticle, Constraint } from './types';

export class Particle implements IParticle {
  position: Vector3;
  previous: Vector3;
  original: Vector3;
  mass: number = 1;
  pinned: boolean = false;

  constructor(x: number, y: number, z: number) {
    this.position = new Vector3(x, y, z);
    this.previous = this.position.clone();
    this.original = this.position.clone();
  }

  addForce(force: Vector3, _deltaTime: number = 0.016): void {
    if (!this.pinned) {
      // Apply force directly - force should already be scaled for the time step
      this.position.add(force);
      // Reduced momentum transfer for more cloth-like behavior
      this.previous.sub(force.clone().multiplyScalar(0.05));
    }
  }

  integrate(deltaTime: number = 0.016): void {
    if (this.pinned) return;
    
    const temp = this.position.clone();
    
    // Frame-rate independent damping using exponential decay
    const dampingFactor = Math.exp(-physicsConfig.damping * deltaTime);
    
    // Calculate velocity and limit it to prevent tunneling
    const velocity = this.position.clone().sub(this.previous).multiplyScalar(dampingFactor);
    const maxVelocity = physicsConfig.selfCollisionRadius * 0.5; // Limit velocity to half collision radius
    if (velocity.length() > maxVelocity) {
      velocity.normalize().multiplyScalar(maxVelocity);
    }
    
    // Verlet integration with velocity limiting
    this.position.add(velocity);
    
    // Frame-rate independent gravity - gentle for natural cloth motion
    this.position.y -= physicsConfig.gravity * deltaTime * deltaTime * 200; // Reduced from 400x to 200x
    this.previous.copy(temp);
    
    // Ground collision
    if (clothParams.enableGroundCollision && this.position.y < clothParams.groundHeight + 0.001) {
      // Calculate velocity from Verlet integration
      const velocity = this.position.clone().sub(this.previous);
      
      // Position correction - place particle slightly above ground
      this.position.y = clothParams.groundHeight + 0.001;
      
      // Apply bounce to vertical velocity
      velocity.y *= -clothParams.groundBounce;
      
      // Apply friction to horizontal velocities
      velocity.x *= clothParams.groundFriction;
      velocity.z *= clothParams.groundFriction;
      
      // Update previous position based on modified velocity
      this.previous.copy(this.position.clone().sub(velocity));
    }
  }
}

export function satisfyConstraints(constraints: Constraint[]): void {
  for (const constraint of constraints) {
    if (!constraint.active) continue;
    
    const { p1, p2, restDistance } = constraint;
    const diff = p2.position.clone().sub(p1.position);
    const currentDist = diff.length();
    if (currentDist === 0) continue;
    
    // Calculate tension (how much the constraint is stretched)
    constraint.tension = Math.abs(currentDist - restDistance) / restDistance;
    
    // Break constraint if tension is too high
    if (clothParams.enableTensionBreaking) {
      const breakingTension = constraint.reinforced 
        ? clothParams.breakingTension * clothParams.reinforcementStrength 
        : clothParams.breakingTension;
        
      if (constraint.tension > breakingTension) {
        constraint.active = false;
        continue;
      }
    }
    
    // Skip small corrections to improve performance
    const error = Math.abs(currentDist - restDistance);
    if (error < 0.001) continue;
    
    // Apply different stiffness based on constraint type
    let stiffness = physicsConfig.constraintCorrectionFactor;
    if ('type' in constraint) {
      switch (constraint.type) {
        case 'shear':
          stiffness *= physicsConfig.shearStiffness;
          break;
        case 'bending':
          stiffness *= physicsConfig.bendingStiffness;
          break;
        case 'structural':
        default:
          // Use full stiffness for structural constraints
          break;
      }
    }
    
    // Apply constraint correction
    const correction = diff.multiplyScalar(
      stiffness * (1 - restDistance / currentDist)
    );
    if (!p1.pinned) p1.position.add(correction);
    if (!p2.pinned) p2.position.sub(correction);
  }
}

// Spatial hash for efficient collision detection
class SpatialHash {
  private cellSize: number;
  private grid: Map<string, Particle[]> = new Map();

  constructor(cellSize: number) {
    this.cellSize = cellSize;
  }

  clear(): void {
    // Reuse existing arrays instead of creating new ones
    for (const particles of this.grid.values()) {
      particles.length = 0;
    }
  }

  private getKey(x: number, y: number, z: number): string {
    const cellX = Math.floor(x / this.cellSize);
    const cellY = Math.floor(y / this.cellSize);
    const cellZ = Math.floor(z / this.cellSize);
    return `${cellX},${cellY},${cellZ}`;
  }

  insert(particle: Particle): void {
    const key = this.getKey(particle.position.x, particle.position.y, particle.position.z);
    if (!this.grid.has(key)) {
      this.grid.set(key, []);
    }
    this.grid.get(key)!.push(particle);
  }

  getNearbyParticles(particle: Particle): Particle[] {
    const nearby: Particle[] = [];
    const pos = particle.position;
    
    // Check surrounding cells
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const key = this.getKey(
            pos.x + dx * this.cellSize,
            pos.y + dy * this.cellSize,
            pos.z + dz * this.cellSize
          );
          const cellParticles = this.grid.get(key);
          if (cellParticles) {
            nearby.push(...cellParticles);
          }
        }
      }
    }
    return nearby;
  }
}

// Global spatial hash instance for reuse across frames
let globalSpatialHash: SpatialHash | null = null;
let collisionFrameCounter = 0;

export function handleSelfCollisions(particles: Particle[][], segmentsX: number, segmentsY: number): void {
  if (!physicsConfig.selfCollisionEnabled) return;
  
  // Only run collision detection every N frames for massive performance boost
  collisionFrameCounter++;
  if (collisionFrameCounter % physicsConfig.selfCollisionInterval !== 0) return;
  
  const collisionRadius = physicsConfig.selfCollisionRadius;
  const collisionStiffness = physicsConfig.selfCollisionStiffness;
  
  // Create or reuse spatial hash for efficient collision detection
  if (!globalSpatialHash) {
    globalSpatialHash = new SpatialHash(collisionRadius * 3); // Larger cell size for fewer cells
  } else {
    globalSpatialHash.clear();
  }
  
  // Pre-allocate arrays to avoid garbage collection
  const particlePositions = new Map<Particle, {x: number, y: number}>();
  
  // Only process every 2nd particle for additional performance boost
  for (let y = 0; y < segmentsY; y += 2) {
    for (let x = 0; x < segmentsX; x += 2) {
      const particle = particles[y][x];
      globalSpatialHash.insert(particle);
      particlePositions.set(particle, {x, y});
    }
  }
  
  // Process collisions with heavy optimizations
  for (let y = 0; y < segmentsY; y += 2) {
    for (let x = 0; x < segmentsX; x += 2) {
      const p1 = particles[y][x];
      const nearbyParticles = globalSpatialHash.getNearbyParticles(p1);
      
      // Limit the number of collision checks per particle
      let collisionChecks = 0;
      const maxChecks = 8; // Limit checks per particle
      
      for (const p2 of nearbyParticles) {
        if (++collisionChecks > maxChecks) break;
        if (p1 === p2) continue;
        
        // Get grid position from cache
        const p2Pos = particlePositions.get(p2);
        if (!p2Pos) continue;
        
        // Skip immediate neighbors (connected by constraints) - major optimization
        if (Math.abs(y - p2Pos.y) <= 2 && Math.abs(x - p2Pos.x) <= 2) continue;
        
        // Skip if we've already processed this pair (order independent check)
        if (y > p2Pos.y || (y === p2Pos.y && x >= p2Pos.x)) continue;
        
        // Current position collision using squared distance (no sqrt)
        const diff = p2.position.clone().sub(p1.position);
        const distanceSquared = diff.lengthSq();
        const radiusSquared = collisionRadius * collisionRadius;
        
        // If particles are too close, push them apart
        if (distanceSquared < radiusSquared && distanceSquared > 0.001) { // Avoid near-zero distances
          const invDistance = 1.0 / Math.sqrt(distanceSquared);
          const overlap = collisionRadius - (1.0 / invDistance);
          const correctionMagnitude = overlap * collisionStiffness * 0.5;
          
          const correction = diff.multiplyScalar(correctionMagnitude * invDistance);
          
          // Apply correction to both particles (unless pinned)
          if (!p1.pinned) p1.position.sub(correction);
          if (!p2.pinned) p2.position.add(correction);
        }
      }
    }
  }
}



export function enforceGroundCollisions(particles: Particle[][], segmentsX: number, segmentsY: number): void {
  if (!clothParams.enableGroundCollision) return;
  
  const groundMargin = 0.001; // Small margin to prevent particles from getting stuck at exact ground level
  const effectiveGroundHeight = clothParams.groundHeight + groundMargin;
  
  for (let y = 0; y < segmentsY; y++) {
    for (let x = 0; x < segmentsX; x++) {
      const particle = particles[y][x];
      
      if (particle.position.y < effectiveGroundHeight) {
        // Calculate velocity from previous position
        const velocity = particle.position.clone().sub(particle.previous);
        
        // Position correction - place particle slightly above ground
        particle.position.y = effectiveGroundHeight;
        
        // Apply bounce to vertical velocity component
        velocity.y = Math.abs(velocity.y) * clothParams.groundBounce;
        
        // Apply friction to horizontal velocity components
        velocity.x *= clothParams.groundFriction;
        velocity.z *= clothParams.groundFriction;
        
        // Update previous position to maintain corrected velocity
        particle.previous.copy(particle.position.clone().sub(velocity));
      }
    }
  }
}
