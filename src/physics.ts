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
      this.position.add(force);
      this.previous.sub(force.clone().multiplyScalar(0.1));
    }
  }

  integrate(deltaTime: number = 0.016): void {
    if (this.pinned) return;
    
    const temp = this.position.clone();
    
    const dampingFactor = Math.exp(-physicsConfig.damping * deltaTime);
    
    this.position.add(
      this.position.clone().sub(this.previous).multiplyScalar(dampingFactor)
    );
    
    this.position.y -= physicsConfig.gravity * deltaTime * deltaTime * 200;
    this.previous.copy(temp);
    
    if (clothParams.enableGroundCollision && this.position.y < clothParams.groundHeight) {
      const velocity = this.position.clone().sub(this.previous);
      
      this.position.y = clothParams.groundHeight;
      
      velocity.y *= -clothParams.groundBounce;
      
      velocity.x *= clothParams.groundFriction;
      velocity.z *= clothParams.groundFriction;
      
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
    
    constraint.tension = Math.abs(currentDist - restDistance) / restDistance;
    
    if (clothParams.enableTensionBreaking) {
      const breakingTension = constraint.reinforced 
        ? clothParams.breakingTension * clothParams.reinforcementStrength 
        : clothParams.breakingTension;
        
      if (constraint.tension > breakingTension) {
        constraint.active = false;
        continue;
      }
    }
    
    const correction = diff.multiplyScalar(
      physicsConfig.constraintCorrectionFactor * (1 - restDistance / currentDist)
    );
    if (!p1.pinned) p1.position.add(correction);
    if (!p2.pinned) p2.position.sub(correction);
  }
}
