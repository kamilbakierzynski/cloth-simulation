import { Vector3 } from 'three';
import { clothParams, physicsConfig, windConfig } from '../config';
import type { Particle as IParticle } from '../types';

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
      const momentumScale = 0.05;
      this.previous.x -= force.x * momentumScale;
      this.previous.y -= force.y * momentumScale;
      this.previous.z -= force.z * momentumScale;
    }
  }

  integrate(deltaTime: number = 0.016): void {
    if (this.pinned) return;

    const tempX = this.position.x;
    const tempY = this.position.y;
    const tempZ = this.position.z;

    const dampingFactor = 1.0 - physicsConfig.damping * deltaTime * 6.0;

    const velX = (this.position.x - this.previous.x) * dampingFactor;
    const velY = (this.position.y - this.previous.y) * dampingFactor;
    const velZ = (this.position.z - this.previous.z) * dampingFactor;

    const velMagnitudeSquared = velX * velX + velY * velY + velZ * velZ;
    const maxVelocitySquared = 0.012;

    if (velMagnitudeSquared > maxVelocitySquared) {
      const scale = Math.sqrt(maxVelocitySquared / velMagnitudeSquared);
      this.position.x = this.previous.x + velX * scale;
      this.position.y = this.previous.y + velY * scale;
      this.position.z = this.previous.z + velZ * scale;
    } else {
      this.position.x += velX;
      this.position.y += velY;
      this.position.z += velZ;
    }

    this.position.y -= physicsConfig.gravity * deltaTime * deltaTime * 200;

    if (windConfig.enabled && windConfig.strength > 0.01) {
      const time = Date.now() * 0.001;

      const turbulenceX =
        Math.sin(time * windConfig.frequency + this.position.x * 5) * windConfig.turbulence;
      const turbulenceY =
        Math.cos(time * windConfig.frequency * 0.7 + this.position.y * 4) *
        windConfig.turbulence *
        0.5;
      const turbulenceZ =
        Math.sin(time * windConfig.frequency * 1.3 + this.position.z * 6) * windConfig.turbulence;

      const windForceX =
        (windConfig.directionX + turbulenceX) * windConfig.strength * deltaTime * deltaTime * 15;
      const windForceY =
        (windConfig.directionY + turbulenceY) * windConfig.strength * deltaTime * deltaTime * 15;
      const windForceZ =
        (windConfig.directionZ + turbulenceZ) * windConfig.strength * deltaTime * deltaTime * 15;

      this.position.x += windForceX;
      this.position.y += windForceY;
      this.position.z += windForceZ;
    }
    this.previous.x = tempX;
    this.previous.y = tempY;
    this.previous.z = tempZ;

    if (clothParams.enableGroundCollision && this.position.y < clothParams.groundHeight + 0.001) {
      const oldVelY = this.position.y - this.previous.y;
      this.position.y = clothParams.groundHeight + 0.001;
      const newVelY = -oldVelY * clothParams.groundBounce;

      let newVelX = this.position.x - this.previous.x;
      let newVelZ = this.position.z - this.previous.z;

      const horizontalSpeedSquared = newVelX * newVelX + newVelZ * newVelZ;
      const staticFrictionThreshold = 0.0001;

      if (horizontalSpeedSquared < staticFrictionThreshold) {
        newVelX = 0;
        newVelZ = 0;
      } else {
        newVelX *= clothParams.groundFriction;
        newVelZ *= clothParams.groundFriction;
      }

      this.previous.x = this.position.x - newVelX;
      this.previous.y = this.position.y - newVelY;
      this.previous.z = this.position.z - newVelZ;
    }
  }
}
