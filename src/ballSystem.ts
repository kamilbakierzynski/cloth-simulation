// Ball physics and management system
import { Vector3, Mesh, SphereGeometry, MeshBasicMaterial, Scene } from 'three';
import { clothParams, ballConfig } from './config';
import type { Ball, Particle, Constraint } from './types';

export class BallSystem {
  private balls: Ball[] = [];
  private currentFrame = 0;
  private scene: Scene;

  constructor(scene: Scene) {
    this.scene = scene;
  }

  createBall(position: Vector3, velocity?: Vector3): Ball {
    const ball: Ball = {
      position: position.clone(),
      velocity: velocity ? velocity.clone() : new Vector3(0, 0, 0),
      radius: ballConfig.defaultRadius,
      mesh: new Mesh(
        new SphereGeometry(ballConfig.defaultRadius, 16, 16),
        new MeshBasicMaterial({ color: 0xff4444 })
      ),
      hasHitCloth: false,
      lastCollisionFrame: -1
    };
    
    ball.mesh.position.copy(position);
    this.scene.add(ball.mesh);
    
    // Add new ball to the queue
    this.balls.push(ball);
    
    // Remove oldest balls if we exceed the limit (FIFO queue)
    while (this.balls.length > ballConfig.maxBalls) {
      const oldestBall = this.balls.shift();
      if (oldestBall) {
        this.scene.remove(oldestBall.mesh);
      }
    }
    
    return ball;
  }

  clearAll(): void {
    for (const ball of this.balls) {
      this.scene.remove(ball.mesh);
    }
    this.balls.length = 0;
  }

  update(particles: Particle[][], segmentsX: number, segmentsY: number, constraints: Constraint[], deltaTime: number = 0.016): void {
    this.currentFrame++;
    
    for (const ball of this.balls) {
      this.updateBall(ball, particles, segmentsX, segmentsY, constraints, deltaTime);
    }
  }

  private updateBall(ball: Ball, particles: Particle[][], segmentsX: number, segmentsY: number, constraints: Constraint[], deltaTime: number = 0.016): void {
    // Store previous position for swept collision detection
    const prevPosition = ball.position.clone();
    
    // Apply gravity - scaled for fixed timestep (much stronger than before)
    const gravity = 12.0; // Adjusted for fixed timestep physics
    ball.velocity.y -= gravity * deltaTime;
    
    // Update position with velocity integration
    ball.position.add(ball.velocity.clone().multiplyScalar(deltaTime));
    
    // Ground collision (simple)
    if (ball.position.y < 0.5) {
      ball.position.y = 0.5;
      ball.velocity.y *= -0.8; // Bounce with energy loss
    }
    
    // Advanced collision detection with cloth particles
    this.handleClothCollision(ball, prevPosition, particles, segmentsX, segmentsY, constraints, deltaTime);
    
    // Update mesh position after all collision handling
    ball.mesh.position.copy(ball.position);
  }

  private handleClothCollision(ball: Ball, prevPosition: Vector3, particles: Particle[][], segmentsX: number, segmentsY: number, constraints: Constraint[], deltaTime: number): void {
    let hasCollided = false;
    const ballMovement = ball.position.clone().sub(prevPosition);
    const movementLength = ballMovement.length();
    
    // Skip collision detection if ball has recently collided
    const canCreateHole = !ball.hasHitCloth || (this.currentFrame - ball.lastCollisionFrame) > ballConfig.frameCooldown;
    
    if (movementLength > 0) {
      // Swept sphere collision detection
      let closestCollisionDistance = Infinity;
      let closestCollisionParticle: Particle | null = null;
      let closestCollisionData: any = null;
      
      // Find the closest collision
      for (let y = 0; y < segmentsY && !hasCollided; y++) {
        for (let x = 0; x < segmentsX && !hasCollided; x++) {
          const particle = particles[y][x];
          
          // Calculate collision using swept sphere method
          const particleToStart = prevPosition.clone().sub(particle.position);
          const a = ballMovement.dot(ballMovement);
          const b = 2 * ballMovement.dot(particleToStart);
          const c = particleToStart.dot(particleToStart) - Math.pow(ball.radius + 0.05, 2);
          
          const discriminant = b * b - 4 * a * c;
          
          if (discriminant >= 0 && a !== 0) {
            const t1 = (-b - Math.sqrt(discriminant)) / (2 * a);
            const t2 = (-b + Math.sqrt(discriminant)) / (2 * a);
            
            const t = Math.min(t1, t2);
            if (t >= 0 && t <= 1) {
              const collisionDistance = t * movementLength;
              if (collisionDistance < closestCollisionDistance) {
                closestCollisionDistance = collisionDistance;
                closestCollisionParticle = particle;
                closestCollisionData = {
                  t, x, y, ballMovement: ballMovement.clone(), 
                  prevPosition: prevPosition.clone()
                };
              }
            }
          }
        }
      }
      
      // Process the closest collision
      if (closestCollisionParticle && closestCollisionData) {
        this.processCollision(ball, closestCollisionParticle, closestCollisionData, canCreateHole, constraints, deltaTime);
        hasCollided = true;
      }
      
      // Fallback: Simple distance-based collision
      if (!hasCollided) {
        this.handleFallbackCollision(ball, particles, segmentsX, segmentsY, deltaTime);
      }
    }
  }

  private processCollision(ball: Ball, particle: Particle, collisionData: any, canCreateHole: boolean, constraints: Constraint[], deltaTime: number): void {
    const { t, x, y, ballMovement, prevPosition } = collisionData;
    
    // Calculate exact collision point and normal
    const collisionPoint = prevPosition.clone().add(ballMovement.clone().multiplyScalar(t));
    const collisionNormal = collisionPoint.clone().sub(particle.position).normalize();
    
    // Calculate impact force
    const impactForce = ball.velocity.length();
    
    if (!particle.pinned) {
      // Apply strong impulse to move the cloth - adjusted for fixed timestep
      const impulseStrength = clothParams.ballImpactStrength * 90.0; // Scaled up for fixed timestep
      const impulse = ball.velocity.clone().multiplyScalar(impulseStrength * deltaTime);
      particle.addForce(impulse, deltaTime);
      
      // Apply force to surrounding particles for more realistic cloth deformation
      this.applyRadialForce(collisionPoint, ball.velocity, constraints, deltaTime);
      
      // Enhanced constraint breaking
      if (canCreateHole && impactForce > clothParams.ballBreakThreshold) {
        ball.hasHitCloth = true;
        ball.lastCollisionFrame = this.currentFrame;
        this.breakConstraints(collisionPoint, constraints, deltaTime);
        
        // Ball continues through with minimal slowdown
        ball.velocity.multiplyScalar(0.9); // Minimal resistance when breaking through
        return;
      }
    }
    
    // Only reflect if we didn't break through the cloth
    // Move ball to the collision point smoothly instead of teleporting
    ball.position.copy(collisionPoint);
    
    // Push ball away from particle by separation distance along collision normal
    const separation = ball.radius + 0.05;
    ball.position.add(collisionNormal.multiplyScalar(separation));
    
    // Reflect ball velocity
    const velocityDotNormal = ball.velocity.dot(collisionNormal);
    ball.velocity.sub(collisionNormal.clone().multiplyScalar(2 * velocityDotNormal));
    ball.velocity.multiplyScalar(0.7); // Energy loss only when bouncing off
    
    // Visual feedback
    if (clothParams.enableBallColorChange) {
      (ball.mesh.material as MeshBasicMaterial).color.setHex(0xff4444);
      setTimeout(() => {
        (ball.mesh.material as MeshBasicMaterial).color.setHex(0x4488ff);
      }, 150);
    }
  }

  private handleFallbackCollision(ball: Ball, particles: Particle[][], segmentsX: number, segmentsY: number, deltaTime: number): void {
    for (let y = 0; y < segmentsY; y++) {
      for (let x = 0; x < segmentsX; x++) {
        const particle = particles[y][x];
        const currentDistance = ball.position.distanceTo(particle.position);
        
        if (currentDistance < ball.radius + 0.03) {
          const collisionNormal = ball.position.clone().sub(particle.position).normalize();
          const separation = ball.radius + 0.03 - currentDistance;
          
          // Move ball slightly to prevent overlap
          ball.position.add(collisionNormal.clone().multiplyScalar(separation * 0.3));
          
          if (!particle.pinned) {
            // Apply stronger force to cloth particle to push it away - adjusted for fixed timestep
            const pushForceStrength = clothParams.ballImpactStrength * 48.0; // Scaled up for fixed timestep
            const pushForce = ball.velocity.clone().multiplyScalar(pushForceStrength * deltaTime);
            particle.addForce(pushForce, deltaTime);
            
            // Additional displacement force based on collision normal - adjusted for fixed timestep
            const displacementForce = collisionNormal.clone().multiplyScalar(-3.0 * deltaTime); // Scaled up
            particle.addForce(displacementForce, deltaTime);
          }
          
          // Minimal ball velocity change - cloth should move, not ball
          if (ball.hasHitCloth) {
            ball.velocity.multiplyScalar(0.95); // Very minimal resistance when passing through hole
          } else {
            ball.velocity.multiplyScalar(0.85); // Some resistance for initial contact
          }
          
          if (clothParams.enableBallColorChange) {
            (ball.mesh.material as MeshBasicMaterial).color.setHex(0xff4444);
            setTimeout(() => {
              (ball.mesh.material as MeshBasicMaterial).color.setHex(0x4488ff);
            }, 150);
          }
          
          return;
        }
      }
    }
  }

  private breakConstraints(collisionPoint: Vector3, constraints: Constraint[], deltaTime: number): void {
    const breakRadius = clothParams.holeCreationRadius;
    const brokenConstraints = [];
    
    for (const constraint of constraints) {
      if (!constraint.active) continue;
      
      const constraintCenter = constraint.p1.position.clone().add(constraint.p2.position).multiplyScalar(0.5);
      const distanceToImpact = constraintCenter.distanceTo(collisionPoint);
      
      if (distanceToImpact < breakRadius) {
        const breakThreshold = constraint.reinforced 
          ? clothParams.ballBreakThreshold * 1.3  // Moderate resistance for reinforced
          : clothParams.ballBreakThreshold; // Normal resistance for regular constraints
        
        const breakChance = Math.max(0, 1 - (distanceToImpact / breakRadius));
        if (breakChance > breakThreshold) {
          constraint.active = false;
          brokenConstraints.push(constraint);
        }
      }
    }
    
    // Apply displacement to particles connected to broken constraints
    for (const constraint of brokenConstraints) {
      if (!constraint.p1.pinned) {
        const randomForce1 = new Vector3(
          (Math.random() - 0.5) * 7.2 * deltaTime, // Scaled up for fixed timestep
          (Math.random() - 0.5) * 7.2 * deltaTime,
          (Math.random() - 0.5) * 7.2 * deltaTime
        );
        constraint.p1.addForce(randomForce1, deltaTime);
      }
      
      if (!constraint.p2.pinned) {
        const randomForce2 = new Vector3(
          (Math.random() - 0.5) * 7.2 * deltaTime, // Scaled up for fixed timestep
          (Math.random() - 0.5) * 7.2 * deltaTime,
          (Math.random() - 0.5) * 7.2 * deltaTime
        );
        constraint.p2.addForce(randomForce2, deltaTime);
      }
    }
  }

  private applyRadialForce(collisionPoint: Vector3, ballVelocity: Vector3, constraints: Constraint[], deltaTime: number): void {
    const forceRadius = 0.12; // Radius to apply force to surrounding particles
    const maxForce = clothParams.ballImpactStrength * 48.0; // Scaled up for fixed timestep
    
    // Find particles connected through constraints and apply force
    for (const constraint of constraints) {
      if (!constraint.active) continue;
      
      const p1Distance = constraint.p1.position.distanceTo(collisionPoint);
      const p2Distance = constraint.p2.position.distanceTo(collisionPoint);
      
      // Apply force to particle 1 if within radius
      if (p1Distance < forceRadius && !constraint.p1.pinned) {
        const falloff = 1 - (p1Distance / forceRadius);
        const force = ballVelocity.clone().multiplyScalar(maxForce * falloff * deltaTime);
        constraint.p1.addForce(force, deltaTime);
      }
      
      // Apply force to particle 2 if within radius
      if (p2Distance < forceRadius && !constraint.p2.pinned) {
        const falloff = 1 - (p2Distance / forceRadius);
        const force = ballVelocity.clone().multiplyScalar(maxForce * falloff * deltaTime);
        constraint.p2.addForce(force, deltaTime);
      }
    }
  }

  getBalls(): Ball[] {
    return this.balls;
  }
}
