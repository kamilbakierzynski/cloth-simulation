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
    
    // Apply gravity - scaled for fixed timestep
    const gravity = 12.0;
    ball.velocity.y -= gravity * deltaTime;
    
    // Update position with velocity integration
    ball.position.add(ball.velocity.clone().multiplyScalar(deltaTime));
    
    // Ground collision with better handling
    const groundLevel = Math.max(0.5, clothParams.groundHeight + ball.radius);
    if (ball.position.y < groundLevel) {
      ball.position.y = groundLevel;
      ball.velocity.y = Math.abs(ball.velocity.y) * 0.7; // Bounce with energy loss, ensure upward velocity
      ball.velocity.x *= 0.9; // Apply some friction
      ball.velocity.z *= 0.9;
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
    const { t, ballMovement, prevPosition } = collisionData;
    
    // Calculate exact collision point and normal
    const collisionPoint = prevPosition.clone().add(ballMovement.clone().multiplyScalar(t));
    const collisionNormal = collisionPoint.clone().sub(particle.position).normalize();
    
    // Calculate impact force and penetration capability
    const impactForce = ball.velocity.length();
    const penetrationThreshold = clothParams.ballBreakThreshold * 0.3; // Lower threshold for penetration
    
    // Determine if ball should penetrate based on velocity and impact
    let shouldPenetrate = false;
    if (canCreateHole && impactForce > penetrationThreshold) {
      // More predictable penetration logic
      const baseChance = Math.min(0.8, (impactForce - penetrationThreshold) / clothParams.ballBreakThreshold);
      
      // Check for high tension constraints to make breaking easier
      const nearbyHighTensionConstraints = this.findHighTensionConstraints(collisionPoint, constraints);
      const tensionBonus = nearbyHighTensionConstraints.length > 0 ? 0.3 : 0;
      
      // Ensure high-speed impacts always penetrate
      const speedBonus = impactForce > clothParams.ballBreakThreshold * 0.8 ? 0.5 : 0;
      
      const finalPenetrationChance = Math.min(1.0, baseChance + tensionBonus + speedBonus);
      
      // Lower threshold for more reliable hole creation
      if (finalPenetrationChance > 0.2 || impactForce > clothParams.ballBreakThreshold * 0.6) {
        shouldPenetrate = true;
        ball.hasHitCloth = true;
        ball.lastCollisionFrame = this.currentFrame;
        this.breakConstraints(collisionPoint, constraints, deltaTime);
      }
    }
    
    if (!particle.pinned) {
      // Apply impulse to move the cloth
      const impulseStrength = shouldPenetrate ? 
        clothParams.ballImpactStrength * 60.0 : // Higher force when penetrating
        clothParams.ballImpactStrength * 40.0;  // Moderate force for normal collision
      
      const impulse = ball.velocity.clone().multiplyScalar(impulseStrength * deltaTime);
      particle.addForce(impulse, deltaTime);
      
      // Apply force to surrounding particles
      this.applyRadialForce(collisionPoint, ball.velocity, constraints, deltaTime);
    }
    
    if (shouldPenetrate) {
      // Ball penetrates through with some slowdown
      const penetrationResistance = 0.85; // 15% velocity loss when penetrating
      ball.velocity.multiplyScalar(penetrationResistance);
      
      // Slightly adjust trajectory for realism
      const trajectoryDeviation = collisionNormal.clone().multiplyScalar(0.1);
      ball.velocity.add(trajectoryDeviation);
      return;
    }
    
    // Ball doesn't penetrate - either bounce or get stopped
    if (impactForce > penetrationThreshold * 0.5) {
      // Partial penetration - ball slows down significantly but continues in same direction
      ball.velocity.multiplyScalar(0.3);
      
      // Push ball slightly away to prevent multiple collisions
      ball.position.add(collisionNormal.multiplyScalar(ball.radius * 0.1));
    } else {
      // Low velocity - traditional bounce
      ball.position.copy(collisionPoint);
      
      // Push ball away from particle
      const separation = ball.radius + 0.05;
      ball.position.add(collisionNormal.multiplyScalar(separation));
      
      // Reflect ball velocity
      const velocityDotNormal = ball.velocity.dot(collisionNormal);
      ball.velocity.sub(collisionNormal.clone().multiplyScalar(2 * velocityDotNormal));
      ball.velocity.multiplyScalar(0.6); // Energy loss when bouncing
    }
    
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
          const impactForce = ball.velocity.length();
          
          // Check if ball should penetrate
          if (ball.hasHitCloth || impactForce > clothParams.ballBreakThreshold * 0.5) {
            // Penetrating behavior - push through with resistance
            ball.position.add(collisionNormal.clone().multiplyScalar(separation * 0.5));
            
            if (!particle.pinned) {
              // Apply penetration force
              const penetrationForce = clothParams.ballImpactStrength * 25.0;
              const pushForce = ball.velocity.clone().multiplyScalar(penetrationForce * deltaTime);
              particle.addForce(pushForce, deltaTime);
              
              // Displacement force
              const displacementForce = collisionNormal.clone().multiplyScalar(-1.5 * deltaTime);
              particle.addForce(displacementForce, deltaTime);
            }
            
            // Moderate velocity reduction for penetration
            ball.velocity.multiplyScalar(0.88);
          } else {
            // Normal collision behavior - more separation
            ball.position.add(collisionNormal.clone().multiplyScalar(separation * 0.8));
            
            if (!particle.pinned) {
              // Normal collision force
              const pushForceStrength = clothParams.ballImpactStrength * 35.0;
              const pushForce = ball.velocity.clone().multiplyScalar(pushForceStrength * deltaTime);
              particle.addForce(pushForce, deltaTime);
              
              // Gentler displacement force
              const displacementForce = collisionNormal.clone().multiplyScalar(-2.0 * deltaTime);
              particle.addForce(displacementForce, deltaTime);
            }
            
            // More velocity reduction for bouncing
            ball.velocity.multiplyScalar(0.75);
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
    const baseBreakRadius = clothParams.holeCreationRadius;
    const brokenConstraints = [];
    
    // Multi-pass breaking for different constraint types to ensure complete holes
    const breakPasses = [
      { radius: baseBreakRadius * 2.0, threshold: 0.0, types: ['structural'] }, // Largest radius for structural
      { radius: baseBreakRadius * 1.8, threshold: 0.1, types: ['shear'] },     // Medium radius for shear
      { radius: baseBreakRadius * 1.5, threshold: 0.2, types: ['bending'] }    // Smaller radius for bending
    ];
    
    for (const pass of breakPasses) {
      for (const constraint of constraints) {
        if (!constraint.active) continue;
        
        // Skip if constraint type doesn't match this pass
        if (pass.types.length > 0 && !pass.types.includes(constraint.type || 'structural')) {
          continue;
        }
        
        const constraintCenter = constraint.p1.position.clone().add(constraint.p2.position).multiplyScalar(0.5);
        const distanceToImpact = constraintCenter.distanceTo(collisionPoint);
        
        if (distanceToImpact < pass.radius) {
          const distanceFactor = 1 - (distanceToImpact / pass.radius);
          
          // Use pass-specific threshold, with extra consideration for reinforcement
          const adjustedThreshold = constraint.reinforced ? pass.threshold + 0.1 : pass.threshold;
          
          if (distanceFactor > adjustedThreshold) {
            constraint.active = false;
            brokenConstraints.push(constraint);
          }
        }
      }
    }
    
    // Additional pass to ensure no isolated constraint islands remain
    // This helps prevent small holes by breaking constraints that are surrounded by broken ones
    for (const constraint of constraints) {
      if (!constraint.active) continue;
      
      const constraintCenter = constraint.p1.position.clone().add(constraint.p2.position).multiplyScalar(0.5);
      const distanceToImpact = constraintCenter.distanceTo(collisionPoint);
      
      if (distanceToImpact < baseBreakRadius * 1.2) {
        // Count nearby broken constraints
        let nearbyBrokenCount = 0;
        const checkRadius = 0.1; // Small radius to check immediate neighbors
        
        for (const brokenConstraint of brokenConstraints) {
          const brokenCenter = brokenConstraint.p1.position.clone().add(brokenConstraint.p2.position).multiplyScalar(0.5);
          if (constraintCenter.distanceTo(brokenCenter) < checkRadius) {
            nearbyBrokenCount++;
          }
        }
        
        // If many nearby constraints are broken, break this one too
        if (nearbyBrokenCount >= 2) {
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

  private findHighTensionConstraints(collisionPoint: Vector3, constraints: Constraint[]): Constraint[] {
    const checkRadius = clothParams.holeCreationRadius;
    const highTensionConstraints: Constraint[] = [];
    
    for (const constraint of constraints) {
      if (!constraint.active) continue;
      
      const constraintCenter = constraint.p1.position.clone().add(constraint.p2.position).multiplyScalar(0.5);
      const distanceToImpact = constraintCenter.distanceTo(collisionPoint);
      
      if (distanceToImpact < checkRadius) {
        // Check if constraint is under high tension
        const tensionThreshold = constraint.reinforced 
          ? clothParams.breakingTension * clothParams.reinforcementStrength * 0.5  // 50% of breaking tension
          : clothParams.breakingTension * 0.5; // 50% of breaking tension for regular constraints
        
        if (constraint.tension > tensionThreshold) {
          highTensionConstraints.push(constraint);
        }
      }
    }
    
    return highTensionConstraints;
  }

  getBalls(): Ball[] {
    return this.balls;
  }
}
