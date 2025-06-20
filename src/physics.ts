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
    
    // Optimized damping calculation
    const dampingFactor = 1.0 - physicsConfig.damping * deltaTime * 5.0;
    
    // Calculate velocity with damping
    const velX = (this.position.x - this.previous.x) * dampingFactor;
    const velY = (this.position.y - this.previous.y) * dampingFactor;
    const velZ = (this.position.z - this.previous.z) * dampingFactor;
    
    // Velocity limiting to prevent instability
    const velMagnitudeSquared = velX * velX + velY * velY + velZ * velZ;
    const maxVelocitySquared = 0.004; // Squared max velocity for performance
    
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
    if (error < 0.002) continue; // Increased threshold for better performance
    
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
