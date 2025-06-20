import { Vector3 } from 'three';
import { clothParams, physicsConfig, windConfig } from './config';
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
      // Optimized momentum transfer without Vector3 allocation
      const momentumScale = 0.05;
      this.previous.x -= force.x * momentumScale;
      this.previous.y -= force.y * momentumScale;
      this.previous.z -= force.z * momentumScale;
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
    
    // Apply wind forces if enabled
    if (windConfig.enabled && windConfig.strength > 0.01) {
      const time = Date.now() * 0.001; // Current time in seconds
      
      // Calculate wind force with turbulence - optimized
      const turbulenceX = Math.sin(time * windConfig.frequency + this.position.x * 5) * windConfig.turbulence;
      const turbulenceY = Math.cos(time * windConfig.frequency * 0.7 + this.position.y * 4) * windConfig.turbulence * 0.5;
      const turbulenceZ = Math.sin(time * windConfig.frequency * 1.3 + this.position.z * 6) * windConfig.turbulence;
      
      // Combine base wind direction with turbulence
      const windForceX = (windConfig.directionX + turbulenceX) * windConfig.strength * deltaTime * deltaTime * 15;
      const windForceY = (windConfig.directionY + turbulenceY) * windConfig.strength * deltaTime * deltaTime * 15;
      const windForceZ = (windConfig.directionZ + turbulenceZ) * windConfig.strength * deltaTime * deltaTime * 15;
      
      // Apply wind force
      this.position.x += windForceX;
      this.position.y += windForceY;
      this.position.z += windForceZ;
    }
    
    // Update previous position
    this.previous.x = tempX;
    this.previous.y = tempY;
    this.previous.z = tempZ;
    
    // Optimized ground collision with efficient friction calculation
    if (clothParams.enableGroundCollision && this.position.y < clothParams.groundHeight + 0.001) {
      // Cache the old velocity Y component for bounce calculation
      const oldVelY = this.position.y - this.previous.y;
      this.position.y = clothParams.groundHeight + 0.001;
      
      // Apply bounce and friction directly without intermediate calculations
      const newVelY = -oldVelY * clothParams.groundBounce;
      let newVelX = (this.position.x - this.previous.x);
      let newVelZ = (this.position.z - this.previous.z);
      
      // Apply aggressive friction with static friction threshold
      const horizontalSpeedSquared = newVelX * newVelX + newVelZ * newVelZ;
      const staticFrictionThreshold = 0.0001;
      
      if (horizontalSpeedSquared < staticFrictionThreshold) {
        // Static friction - stop completely
        newVelX = 0;
        newVelZ = 0;
      } else {
        // Kinetic friction
        newVelX *= clothParams.groundFriction;
        newVelZ *= clothParams.groundFriction;
      }
      
      this.previous.x = this.position.x - newVelX;
      this.previous.y = this.position.y - newVelY;
      this.previous.z = this.position.z - newVelZ;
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
    
    // Early exit optimization - skip small corrections
    const restDistanceSquared = restDistance * restDistance;
    const errorSquared = Math.abs(distanceSquared - restDistanceSquared);
    if (errorSquared < 0.000001) continue; // Skip tiny corrections
    
    const distance = Math.sqrt(distanceSquared);
    
    // Calculate tension (how much the constraint is stretched) - optimized with smoothing
    const currentTension = Math.abs(distance - restDistance) / restDistance;
    
    // Apply temporal smoothing to prevent tension spikes during collisions
    if (constraint.tension === undefined) constraint.tension = currentTension;
    constraint.tension = constraint.tension * 0.85 + currentTension * 0.15; // Smooth with 85% previous, 15% current
    
    // Break constraint if tension is too high
    if (clothParams.enableTensionBreaking) {
      // Use a higher multiplier to account for collision-induced tension spikes
      const collisionSafetyMultiplier = 1.5;
      const breakingTension = (constraint.reinforced 
        ? clothParams.breakingTension * clothParams.reinforcementStrength 
        : clothParams.breakingTension) * collisionSafetyMultiplier;
        
      if (constraint.tension > breakingTension) {
        constraint.active = false;
        continue;
      }
    }
    
    // Apply different stiffness based on constraint type - cached multipliers
    let stiffnessMultiplier = 1.0;
    if ('type' in constraint) {
      switch (constraint.type) {
        case 'shear':
          stiffnessMultiplier = physicsConfig.shearStiffness;
          break;
        case 'bending':
          stiffnessMultiplier = physicsConfig.bendingStiffness;
          break;
        case 'structural':
          stiffnessMultiplier = physicsConfig.structuralStiffness;
          break;
      }
    }
    
    // Apply constraint correction using optimized math with gentler corrections
    const baseCorrection = physicsConfig.constraintCorrectionFactor * stiffnessMultiplier * (1 - restDistance / distance);
    
    // Reduce correction factor when constraints are under high tension to prevent spikes
    const tensionDamping = constraint.tension > 0.5 ? 0.7 : 1.0;
    const correctionFactor = baseCorrection * tensionDamping;
    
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
