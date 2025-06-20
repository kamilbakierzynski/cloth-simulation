import { BufferGeometry, LineBasicMaterial, LineSegments, Scene, BufferAttribute, Color, Vector3 } from 'three';
import { Particle, satisfyConstraints } from './physics';
import { WindSimulation } from './wind';
import { BallSystem } from './ballSystem';
import { GroundPlane } from './ground';
import { clothParams, physicsConfig } from './config';
import type { Constraint, Ball } from './types';

export class ClothSimulation {
  private particles: Particle[][] = [];
  private constraints: Constraint[] = [];
  private clothGeometry: BufferGeometry;
  private clothMaterial: LineBasicMaterial;
  private clothMesh: LineSegments;
  private scene: Scene;
  private windSimulation: WindSimulation;
  private ballSystem: BallSystem;
  private groundPlane: GroundPlane;

  constructor(scene: Scene) {
    this.scene = scene;
    this.windSimulation = new WindSimulation();
    this.ballSystem = new BallSystem(scene);
    this.groundPlane = new GroundPlane(scene);
    
    this.clothGeometry = new BufferGeometry();
    this.clothMaterial = new LineBasicMaterial({ vertexColors: true });
    this.clothMesh = new LineSegments(this.clothGeometry, this.clothMaterial);
    
    this.createCloth();
  }

  private createCloth(): void {
    const { width, height, segmentsX, segmentsY } = clothParams;
    const restDistanceX = width / (segmentsX - 1);
    const restDistanceY = height / (segmentsY - 1);

    this.particles = [];
    for (let y = 0; y < segmentsY; y++) {
      this.particles[y] = [];
      for (let x = 0; x < segmentsX; x++) {
        this.particles[y][x] = new Particle(
          (x / (segmentsX - 1) - 0.5) * width,
          3.0,
          (y / (segmentsY - 1) - 0.5) * height
        );
      }
    }

    for (let x = 0; x < segmentsX; x++) {
      this.particles[0][x].pinned = true;
    }

    this.constraints = [];
    for (let y = 0; y < segmentsY; y++) {
      for (let x = 0; x < segmentsX; x++) {
        if (x < segmentsX - 1) {
          const isTopEdge = y === 0;
          this.constraints.push({ 
            p1: this.particles[y][x], 
            p2: this.particles[y][x + 1], 
            restDistance: restDistanceX, 
            active: true,
            tension: 0,
            reinforced: isTopEdge
          });
        }
        if (y < segmentsY - 1) {
          const isFromTopRow = y === 0;
          this.constraints.push({ 
            p1: this.particles[y][x], 
            p2: this.particles[y + 1][x], 
            restDistance: restDistanceY, 
            active: true,
            tension: 0,
            reinforced: isFromTopRow
          });
        }
      }
    }

    this.scene.add(this.clothMesh);
    this.groundPlane.create();
  }

  update(deltaTime: number = 0.016): void {
    this.windSimulation.update(deltaTime);
    
    this.groundPlane.update();
    
    for (let y = 0; y < clothParams.segmentsY; y++) {
      for (let x = 0; x < clothParams.segmentsX; x++) {
        if (clothParams.enableWind) {
          this.windSimulation.applyForce(this.particles[y][x], deltaTime);
        }
        this.particles[y][x].integrate(deltaTime);
      }
    }
    
    for (let i = 0; i < physicsConfig.constraintIterations; i++) {
      satisfyConstraints(this.constraints);
    }
    
    this.ballSystem.update(this.particles, clothParams.segmentsX, clothParams.segmentsY, this.constraints, deltaTime);
    
    this.updateGeometry();
  }

  private updateGeometry(): void {
    const linePositions: number[] = [];
    const lineColors: number[] = [];
    
    for (const constraint of this.constraints) {
      if (!constraint.active) continue;
      
      const color = this.getTensionColor(constraint.tension, constraint.reinforced);
      
      linePositions.push(
        constraint.p1.position.x, constraint.p1.position.y, constraint.p1.position.z,
        constraint.p2.position.x, constraint.p2.position.y, constraint.p2.position.z
      );
      
      lineColors.push(
        color.r, color.g, color.b,
        color.r, color.g, color.b
      );
    }
    
    this.clothGeometry.setAttribute('position', new BufferAttribute(new Float32Array(linePositions), 3));
    this.clothGeometry.setAttribute('color', new BufferAttribute(new Float32Array(lineColors), 3));
    this.clothGeometry.setIndex(null);
  }

  private getTensionColor(tension: number, isReinforced: boolean): Color {
    if (!clothParams.showTensionColors) {
      return isReinforced ? new Color(0.9, 0.9, 1.0) : new Color(0.8, 0.8, 0.8);
    }
    
    const breakingTension = isReinforced 
      ? clothParams.breakingTension * clothParams.reinforcementStrength 
      : clothParams.breakingTension;
    
    const tensionPercentage = tension / breakingTension;
    
    let color: Color;
    if (tensionPercentage < 0.1) {
      color = new Color(0, 1, 0);
    } else if (tensionPercentage < 0.3) {
      color = new Color(1, 1, 0);
    } else {
      color = new Color(1, 0, 0);
    }
    
    if (isReinforced) {
      color.multiplyScalar(1.2);
      color.r = Math.min(color.r, 1);
      color.g = Math.min(color.g, 1);
      color.b = Math.min(color.b, 1);
    }
    
    return color;
  }

  cutAtPosition(screenX: number, screenY: number, camera: any): void {
    const cutDistance = 0.01;
    
    for (const constraint of this.constraints) {
      if (!constraint.active) continue;
      
      const p1Screen = constraint.p1.position.clone().project(camera);
      const p2Screen = constraint.p2.position.clone().project(camera);
      
      const mousePoint = { x: screenX, y: screenY };
      const line1 = { x: p1Screen.x, y: p1Screen.y };
      const line2 = { x: p2Screen.x, y: p2Screen.y };
      
      const lineDir = { x: line2.x - line1.x, y: line2.y - line1.y };
      const lineLength = Math.sqrt(lineDir.x * lineDir.x + lineDir.y * lineDir.y);
      
      if (lineLength === 0) continue;
      
      const mouseToLine1 = { x: mousePoint.x - line1.x, y: mousePoint.y - line1.y };
      const t = Math.max(0, Math.min(1, (mouseToLine1.x * lineDir.x + mouseToLine1.y * lineDir.y) / (lineLength * lineLength)));
      const closestPoint = { x: line1.x + lineDir.x * t, y: line1.y + lineDir.y * t };
      const distance = Math.sqrt(Math.pow(mousePoint.x - closestPoint.x, 2) + Math.pow(mousePoint.y - closestPoint.y, 2));
      
      if (distance < cutDistance) {
        constraint.active = false;
      }
    }
  }

  createBallAtPosition(position: Vector3, velocity?: Vector3): Ball {
    return this.ballSystem.createBall(position, velocity);
  }

  clearBalls(): void {
    this.ballSystem.clearAll();
  }

  resetWind(): void {
    this.windSimulation.reset();
  }

  recreate(): void {
    this.scene.remove(this.clothMesh);
    this.createCloth();
  }

  getMesh(): LineSegments {
    return this.clothMesh;
  }

  getParticles(): Particle[][] {
    return this.particles;
  }

  getConstraints(): Constraint[] {
    return this.constraints;
  }
}
