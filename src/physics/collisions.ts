import { clothParams, physicsConfig } from '../config';
import type { Particle } from './particle';

// Spatial grid for efficient collision detection
interface SpatialCell {
  particles: { particle: Particle; gridX: number; gridY: number }[];
}

let spatialGrid: Map<string, SpatialCell> = new Map();
let gridCellSize = 0.1; // Will be set based on collision distance

// Pre-allocated objects for friction calculations to avoid GC pressure
const frictionVel1 = { x: 0, y: 0, z: 0 };
const frictionVel2 = { x: 0, y: 0, z: 0 };
const frictionRelVel = { x: 0, y: 0, z: 0 };
const frictionTangential = { x: 0, y: 0, z: 0 };
const frictionForce = { x: 0, y: 0, z: 0 };

// Reusable temp variables for velocity calculations
let tempVelX = 0, tempVelY = 0, tempVelZ = 0;

// Cache commonly used friction values to avoid repeated property access
let cachedParticleFriction = 0;
let cachedGroundFriction = 0;
let cachedGroundBounce = 0;

// Temporal optimization for particle friction
let frictionUpdateCounter = 0;

export function enforceGroundCollisions(particles: Particle[][], segmentsX: number, segmentsY: number): void {
  if (!clothParams.enableGroundCollision) return;
  
  // Update cached ground friction values for better performance
  cachedGroundFriction = clothParams.groundFriction;
  cachedGroundBounce = clothParams.groundBounce;
  
  const groundMargin = 0.001; // Small margin to prevent particles from getting stuck at exact ground level
  const effectiveGroundHeight = clothParams.groundHeight + groundMargin;
  
  for (let y = 0; y < segmentsY; y++) {
    for (let x = 0; x < segmentsX; x++) {
      const particle = particles[y][x];
      
      if (particle.position.y < effectiveGroundHeight) {
        // Calculate velocity components directly without Vector3 allocation
        tempVelX = particle.position.x - particle.previous.x;
        tempVelY = particle.position.y - particle.previous.y;
        tempVelZ = particle.position.z - particle.previous.z;
        
        // Position correction - place particle slightly above ground
        particle.position.y = effectiveGroundHeight;
        
        // Apply bounce to vertical velocity component
        tempVelY = Math.abs(tempVelY) * cachedGroundBounce;
        
        // Apply aggressive friction to horizontal velocity components
        // For very low speeds, apply static friction (complete stop)
        const horizontalSpeedSquared = tempVelX * tempVelX + tempVelZ * tempVelZ;
        const staticFrictionThreshold = 0.0001; // Threshold for static friction
        
        if (horizontalSpeedSquared < staticFrictionThreshold) {
          // Apply static friction - stop the particle completely
          tempVelX = 0;
          tempVelZ = 0;
        } else {
          // Apply kinetic friction
          tempVelX *= cachedGroundFriction;
          tempVelZ *= cachedGroundFriction;
        }
        
        // Update previous position to maintain corrected velocity
        particle.previous.x = particle.position.x - tempVelX;
        particle.previous.y = particle.position.y - tempVelY;
        particle.previous.z = particle.position.z - tempVelZ;
      }
    }
  }
}

export function enforceSelfCollisions(particles: Particle[][], segmentsX: number, segmentsY: number): void {
  if (!physicsConfig.enableSelfCollision) return;
  
  // Reduce frequency of self-collision checks for performance
  frictionUpdateCounter++;
  if (frictionUpdateCounter % 2 !== 0) return; // Run every other frame
  
  // Update cached friction values for better performance
  cachedParticleFriction = physicsConfig.particleFriction;
  
  const collisionDistance = physicsConfig.selfCollisionDistance;
  const collisionDistanceSquared = collisionDistance * collisionDistance;
  const stiffness = physicsConfig.selfCollisionStiffness;
  const skipDistance = physicsConfig.selfCollisionSkipDistance;
  
  // Update grid cell size to be larger than collision distance for efficiency
  gridCellSize = collisionDistance * 3; // Increased for fewer cells
  
  // Clear and rebuild spatial grid with pooled objects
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
  
  // If particles are too close, push them apart gently to minimize constraint tension
  if (distanceSquared < collisionDistanceSquared && distanceSquared > 0.000001) {
    const distance = Math.sqrt(distanceSquared);
    // Reduced push force to minimize constraint breaking
    const pushDistance = (collisionDistance - distance) * 0.3 * stiffness; // Reduced from 0.5 to 0.3
    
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
      // Calculate relative velocity using pre-allocated objects
      frictionVel1.x = particle1.position.x - particle1.previous.x;
      frictionVel1.y = particle1.position.y - particle1.previous.y;
      frictionVel1.z = particle1.position.z - particle1.previous.z;
      
      frictionVel2.x = particle2.position.x - particle2.previous.x;
      frictionVel2.y = particle2.position.y - particle2.previous.y;
      frictionVel2.z = particle2.position.z - particle2.previous.z;
      
      // Relative velocity
      frictionRelVel.x = frictionVel1.x - frictionVel2.x;
      frictionRelVel.y = frictionVel1.y - frictionVel2.y;
      frictionRelVel.z = frictionVel1.z - frictionVel2.z;
      
      // Normal velocity component (dot product with collision normal)
      const normalVelComponent = frictionRelVel.x * dirX + frictionRelVel.y * dirY + frictionRelVel.z * dirZ;
      
      // Tangential component of relative velocity (perpendicular to normal)
      frictionTangential.x = frictionRelVel.x - dirX * normalVelComponent;
      frictionTangential.y = frictionRelVel.y - dirY * normalVelComponent;
      frictionTangential.z = frictionRelVel.z - dirZ * normalVelComponent;
      
      // Apply friction force if there's tangential movement
      const tangentialSpeedSquared = frictionTangential.x * frictionTangential.x + 
                                   frictionTangential.y * frictionTangential.y + 
                                   frictionTangential.z * frictionTangential.z;
      
      // Use squared threshold for performance (avoid sqrt until necessary)
      if (tangentialSpeedSquared > 0.0000001) { // Lower threshold for better friction
        // Only compute sqrt when we know we need it
        const tangentialSpeed = Math.sqrt(tangentialSpeedSquared);
        
        // Improved friction magnitude calculation
        const frictionMagnitude = cachedParticleFriction * Math.abs(normalVelComponent) * 1.0; // Restored full strength
        if (frictionMagnitude > 0.00001) { // Lower threshold for more responsive friction
          const frictionScale = -frictionMagnitude / tangentialSpeed;
          
          frictionForce.x = frictionTangential.x * frictionScale;
          frictionForce.y = frictionTangential.y * frictionScale;
          frictionForce.z = frictionTangential.z * frictionScale;
          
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
}
