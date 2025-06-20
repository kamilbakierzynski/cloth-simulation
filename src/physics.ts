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
    
    // Simplified Verlet integration for better performance
    const tempX = this.position.x;
    const tempY = this.position.y;
    const tempZ = this.position.z;
    
    // Optimized damping calculation - balanced for natural motion
    const dampingFactor = 1.0 - physicsConfig.damping * deltaTime * 6.0; // Balanced damping multiplier
    
    // Calculate velocity with damping
    const velX = (this.position.x - this.previous.x) * dampingFactor;
    const velY = (this.position.y - this.previous.y) * dampingFactor;
    const velZ = (this.position.z - this.previous.z) * dampingFactor;
    
    // Velocity limiting to prevent instability - increased for natural motion
    const velMagnitudeSquared = velX * velX + velY * velY + velZ * velZ;
    const maxVelocitySquared = 0.012; // Increased max velocity for more natural falling motion
    
    if (velMagnitudeSquared > maxVelocitySquared) {
      const scale = Math.sqrt(maxVelocitySquared / velMagnitudeSquared);
      this.position.x = this.previous.x + velX * scale;
      this.position.y = this.previous.y + velY * scale;
      this.position.z = this.previous.z + velZ * scale;
    } else {
      // Apply velocity
      this.position.x += velX;
      this.position.y += velY;
      this.position.z += velZ;
    }
    
    // Apply gravity directly
    this.position.y -= physicsConfig.gravity * deltaTime * deltaTime * 200;
    
    // Update previous position
    this.previous.x = tempX;
    this.previous.y = tempY;
    this.previous.z = tempZ;
    
    // Optimized ground collision
    if (clothParams.enableGroundCollision && this.position.y < clothParams.groundHeight + 0.001) {
      const velY = this.position.y - this.previous.y;
      this.position.y = clothParams.groundHeight + 0.001;
      
      // Apply bounce and friction
      const newVelY = -velY * clothParams.groundBounce;
      const velX = (this.position.x - this.previous.x) * clothParams.groundFriction;
      const velZ = (this.position.z - this.previous.z) * clothParams.groundFriction;
      
      this.previous.x = this.position.x - velX;
      this.previous.y = this.position.y - newVelY;
      this.previous.z = this.position.z - velZ;
    }
  }
}

export function satisfyConstraints(constraints: Constraint[]): void {
  const constraintLength = constraints.length;
  
  for (let i = 0; i < constraintLength; i++) {
    const constraint = constraints[i];
    if (!constraint.active) continue;
    
    const { p1, p2, restDistance } = constraint;
    const dx = p2.position.x - p1.position.x;
    const dy = p2.position.y - p1.position.y;
    const dz = p2.position.z - p1.position.z;
    
    // Use squared distance to avoid sqrt where possible
    const distanceSquared = dx * dx + dy * dy + dz * dz;
    if (distanceSquared < 0.000001) continue; // Avoid division by zero
    
    const distance = Math.sqrt(distanceSquared);
    
    // Calculate tension (how much the constraint is stretched)
    constraint.tension = Math.abs(distance - restDistance) / restDistance;
    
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
    const error = Math.abs(distance - restDistance);
    if (error < 0.001) continue; // Reduced threshold for more responsive constraints
    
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
          stiffness *= physicsConfig.structuralStiffness;
          break;
        default:
          // Use full stiffness for unknown constraint types
          break;
      }
    }
    
    // Apply constraint correction using optimized math
    const correctionFactor = stiffness * (1 - restDistance / distance);
    const correctionX = dx * correctionFactor;
    const correctionY = dy * correctionFactor;
    const correctionZ = dz * correctionFactor;
    
    if (!p1.pinned) {
      p1.position.x += correctionX;
      p1.position.y += correctionY;
      p1.position.z += correctionZ;
    }
    if (!p2.pinned) {
      p2.position.x -= correctionX;
      p2.position.y -= correctionY;
      p2.position.z -= correctionZ;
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

// Spatial grid for efficient collision detection
interface SpatialCell {
  particles: { particle: Particle; gridX: number; gridY: number }[];
}

let spatialGrid: Map<string, SpatialCell> = new Map();
let gridCellSize = 0.1; // Will be set based on collision distance

export function enforceSelfCollisions(particles: Particle[][], segmentsX: number, segmentsY: number): void {
  if (!physicsConfig.enableSelfCollision) return;
  
  const collisionDistance = physicsConfig.selfCollisionDistance;
  const collisionDistanceSquared = collisionDistance * collisionDistance;
  const stiffness = physicsConfig.selfCollisionStiffness;
  const skipDistance = physicsConfig.selfCollisionSkipDistance;
  
  // Update grid cell size to be larger than collision distance for efficiency
  gridCellSize = collisionDistance * 2;
  
  // Clear and rebuild spatial grid
  spatialGrid.clear();
  
  // Add all particles to spatial grid
  for (let y = 0; y < segmentsY; y++) {
    for (let x = 0; x < segmentsX; x++) {
      const particle = particles[y][x];
      const cellX = Math.floor(particle.position.x / gridCellSize);
      const cellY = Math.floor(particle.position.y / gridCellSize);
      const cellZ = Math.floor(particle.position.z / gridCellSize);
      const cellKey = `${cellX},${cellY},${cellZ}`;
      
      if (!spatialGrid.has(cellKey)) {
        spatialGrid.set(cellKey, { particles: [] });
      }
      
      spatialGrid.get(cellKey)!.particles.push({ particle, gridX: x, gridY: y });
    }
  }
  
  // Check collisions only within and between neighboring cells
  for (const [cellKey, cell] of spatialGrid) {
    const [cellX, cellY, cellZ] = cellKey.split(',').map(Number);
    
    // Check collisions within the same cell
    for (let i = 0; i < cell.particles.length; i++) {
      const p1Data = cell.particles[i];
      const particle1 = p1Data.particle;
      
      for (let j = i + 1; j < cell.particles.length; j++) {
        const p2Data = cell.particles[j];
        const particle2 = p2Data.particle;
        
        // Skip nearby particles in the cloth grid
        const gridDistance = Math.abs(p2Data.gridX - p1Data.gridX) + Math.abs(p2Data.gridY - p1Data.gridY);
        if (gridDistance <= skipDistance) continue;
        
        checkAndResolveCollision(particle1, particle2, collisionDistanceSquared, collisionDistance, stiffness);
      }
    }
    
    // Check collisions with neighboring cells (only check positive directions to avoid duplicates)
    const neighborOffsets = [
      [1, 0, 0], [0, 1, 0], [0, 0, 1],
      [1, 1, 0], [1, -1, 0], [1, 0, 1],
      [0, 1, 1], [1, 1, 1], [1, -1, 1]
    ];
    
    for (const [dx, dy, dz] of neighborOffsets) {
      const neighborKey = `${cellX + dx},${cellY + dy},${cellZ + dz}`;
      const neighborCell = spatialGrid.get(neighborKey);
      
      if (!neighborCell) continue;
      
      for (const p1Data of cell.particles) {
        const particle1 = p1Data.particle;
        
        for (const p2Data of neighborCell.particles) {
          const particle2 = p2Data.particle;
          
          // Skip nearby particles in the cloth grid
          const gridDistance = Math.abs(p2Data.gridX - p1Data.gridX) + Math.abs(p2Data.gridY - p1Data.gridY);
          if (gridDistance <= skipDistance) continue;
          
          checkAndResolveCollision(particle1, particle2, collisionDistanceSquared, collisionDistance, stiffness);
        }
      }
    }
  }
}

function checkAndResolveCollision(
  particle1: Particle, 
  particle2: Particle, 
  collisionDistanceSquared: number, 
  collisionDistance: number, 
  stiffness: number
): void {
  // Calculate distance between particles
  const dx = particle2.position.x - particle1.position.x;
  const dy = particle2.position.y - particle1.position.y;
  const dz = particle2.position.z - particle1.position.z;
  const distanceSquared = dx * dx + dy * dy + dz * dz;
  
  // If particles are too close, push them apart
  if (distanceSquared < collisionDistanceSquared && distanceSquared > 0.000001) {
    const distance = Math.sqrt(distanceSquared);
    const pushDistance = (collisionDistance - distance) * 0.5 * stiffness;
    
    // Normalize direction vector
    const invDistance = 1.0 / distance;
    const dirX = dx * invDistance;
    const dirY = dy * invDistance;
    const dirZ = dz * invDistance;
    
    // Apply correction - push particles apart equally
    if (!particle1.pinned) {
      particle1.position.x -= dirX * pushDistance;
      particle1.position.y -= dirY * pushDistance;
      particle1.position.z -= dirZ * pushDistance;
    }
    if (!particle2.pinned) {
      particle2.position.x += dirX * pushDistance;
      particle2.position.y += dirY * pushDistance;
      particle2.position.z += dirZ * pushDistance;
    }
    
    // Apply friction between particles if enabled
    if (physicsConfig.enableParticleFriction) {
      // Calculate relative velocity
      const vel1 = new Vector3(
        particle1.position.x - particle1.previous.x,
        particle1.position.y - particle1.previous.y,
        particle1.position.z - particle1.previous.z
      );
      const vel2 = new Vector3(
        particle2.position.x - particle2.previous.x,
        particle2.position.y - particle2.previous.y,
        particle2.position.z - particle2.previous.z
      );
      
      // Relative velocity
      const relativeVel = vel1.clone().sub(vel2);
      
      // Collision normal
      const normal = new Vector3(dirX, dirY, dirZ);
      
      // Tangential component of relative velocity (perpendicular to normal)
      const normalVelComponent = relativeVel.dot(normal);
      const tangentialVel = relativeVel.clone().sub(normal.clone().multiplyScalar(normalVelComponent));
      
      // Apply friction force if there's tangential movement
      const tangentialSpeed = tangentialVel.length();
      if (tangentialSpeed > 0.001) { // Threshold to avoid micro-movements
        const frictionMagnitude = physicsConfig.particleFriction * Math.abs(normalVelComponent) * 0.5;
        const frictionForce = tangentialVel.clone().normalize().multiplyScalar(-frictionMagnitude);
        
        // Apply friction forces to both particles (opposite directions)
        if (!particle1.pinned) {
          particle1.previous.x -= frictionForce.x;
          particle1.previous.y -= frictionForce.y;
          particle1.previous.z -= frictionForce.z;
        }
        if (!particle2.pinned) {
          particle2.previous.x += frictionForce.x;
          particle2.previous.y += frictionForce.y;
          particle2.previous.z += frictionForce.z;
        }
      }
    }
  }
}
