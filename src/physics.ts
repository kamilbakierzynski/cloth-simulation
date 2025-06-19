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

  addForce(force: Vector3, deltaTime: number = 0.016): void {
    if (!this.pinned) {
      // Scale force for gentle, natural responsiveness
      const scaledForce = force.clone().multiplyScalar(deltaTime * 100); // Reduced from 150 to 100
      this.position.add(scaledForce);
      // Add momentum to previous position for more realistic physics
      this.previous.sub(scaledForce.clone().multiplyScalar(0.1));
    }
  }

  integrate(deltaTime: number = 0.016): void {
    if (this.pinned) return;
    
    const temp = this.position.clone();
    
    // Frame-rate independent damping using exponential decay
    const dampingFactor = Math.exp(-physicsConfig.damping * deltaTime);
    
    // Verlet integration with frame-rate independent damping
    this.position.add(
      this.position.clone().sub(this.previous).multiplyScalar(dampingFactor)
    );
    
    // Frame-rate independent gravity - gentle for natural cloth motion
    this.position.y -= physicsConfig.gravity * deltaTime * deltaTime * 200; // Reduced from 400x to 200x
    this.previous.copy(temp);
    
    // Ground collision
    if (clothParams.enableGroundCollision && this.position.y < clothParams.groundHeight) {
      // Calculate velocity from Verlet integration
      const velocity = this.position.clone().sub(this.previous);
      
      // Position correction - place particle on ground
      this.position.y = clothParams.groundHeight;
      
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
    
    // Apply constraint correction
    const correction = diff.multiplyScalar(
      physicsConfig.constraintCorrectionFactor * (1 - restDistance / currentDist)
    );
    if (!p1.pinned) p1.position.add(correction);
    if (!p2.pinned) p2.position.sub(correction);
  }
}
