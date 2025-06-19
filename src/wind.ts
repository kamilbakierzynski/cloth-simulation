// Wind simulation system
import { Vector3 } from 'three';
import { clothParams } from './config';
import type { WindPhase, Particle } from './types';

export class WindSimulation {
  private windTime = 0;
  private windPhase: WindPhase = 'calm';
  private windPhaseTimer = 0;
  private currentWindMultiplier = 0;

  reset(): void {
    this.windTime = 0;
    this.windPhase = 'calm';
    this.windPhaseTimer = 0;
    this.currentWindMultiplier = 0;
  }

  update(deltaTime: number = 0.016): void {
    this.windTime += deltaTime;
    this.windPhaseTimer += deltaTime;
    
    // Wind phase management for realistic wind patterns
    switch (this.windPhase) {
      case 'calm':
        // Frame-rate independent decay (0.01 per frame at 60fps = 0.6 per second)
        const decayRate = 0.6; // per second
        this.currentWindMultiplier = Math.max(0, this.currentWindMultiplier - decayRate * deltaTime);
        if (this.windPhaseTimer > 1.0 + Math.random() * 2.0) {
          if (clothParams.windGusts && Math.random() < 0.7) {
            this.windPhase = 'building';
          } else {
            this.windPhase = 'gentle';
          }
          this.windPhaseTimer = 0;
        }
        break;
        
      case 'gentle':
        const gentleBase = 0.2 + 0.1 * Math.sin(this.windTime * 2);
        const gentleNoise = 0.05 * (Math.random() - 0.5);
        this.currentWindMultiplier = gentleBase + gentleNoise;
        if (this.windPhaseTimer > 3.0 + Math.random() * 4.0) {
          this.windPhase = Math.random() < 0.5 ? 'calm' : 'building';
          this.windPhaseTimer = 0;
        }
        break;
        
      case 'building':
        const buildProgress = Math.min(this.windPhaseTimer / 0.5, 1.0);
        this.currentWindMultiplier = 0.2 + buildProgress * 0.6;
        if (this.windPhaseTimer > 0.5) {
          this.windPhase = 'gust';
          this.windPhaseTimer = 0;
        }
        break;
        
      case 'gust':
        const gustBase = 0.8 + 0.3 * Math.sin(this.windTime * 8);
        const turbulence = 0.2 * (Math.random() - 0.5);
        this.currentWindMultiplier = Math.max(0.5, gustBase + turbulence);
        if (this.windPhaseTimer > 0.3 + Math.random() * 0.7) {
          this.windPhase = 'dying';
          this.windPhaseTimer = 0;
        }
        break;
        
      case 'dying':
        const dieProgress = Math.min(this.windPhaseTimer / 1.0, 1.0);
        this.currentWindMultiplier = 0.8 * (1 - dieProgress);
        if (this.windPhaseTimer > 1.0) {
          this.windPhase = 'calm';
          this.windPhaseTimer = 0;
        }
        break;
    }
    
    // Apply variability if enabled
    if (clothParams.windVariability > 0) {
      const variabilityNoise = clothParams.windVariability * 0.1 * (Math.random() - 0.5);
      this.currentWindMultiplier += variabilityNoise;
    }
    
    // Clamp wind multiplier to reasonable bounds
    this.currentWindMultiplier = Math.max(0, Math.min(this.currentWindMultiplier, 1.5));
  }

  applyForce(particle: Particle, deltaTime: number = 0.016): void {
    if (particle.pinned) return;
    
    // Base wind direction (normalized)
    const windDirection = new Vector3(
      clothParams.windDirectionX,
      0, // Wind primarily horizontal
      clothParams.windDirectionZ
    ).normalize();
    
    // Calculate wind force with spatial variation
    const spatialVariation = 1.0 + 0.3 * Math.sin(particle.position.x * 3 + this.windTime) * 
                             Math.cos(particle.position.z * 2 + this.windTime * 0.7);
    
    // Calculate frame-rate independent wind force
    // Base wind strength scaled by delta time for frame-rate independence
    const baseWindStrength = clothParams.windStrength * this.currentWindMultiplier * spatialVariation;
    const frameIndependentForce = baseWindStrength * deltaTime * 0.1; // 0.1 is the scaling factor
    
    const windForce = windDirection
      .clone()
      .multiplyScalar(frameIndependentForce);
    
    // Add upward component during gusts - also frame-rate independent
    if (this.currentWindMultiplier > 0.6) {
      windForce.y += clothParams.windStrength * this.currentWindMultiplier * deltaTime * 0.05;
    }
    
    // Apply the wind force (no additional delta time scaling needed)
    particle.addForce(windForce, deltaTime);
  }
}
