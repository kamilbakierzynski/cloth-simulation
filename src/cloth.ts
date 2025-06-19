// Main cloth simulation logic
import { BufferGeometry, MeshBasicMaterial, Mesh, Scene, BufferAttribute, Color, Vector3 } from 'three';
import { Particle, satisfyConstraints } from './physics';
import { WindSimulation } from './wind';
import { BallSystem } from './ballSystem';
import { GroundPlane } from './ground';
import { clothParams, physicsConfig } from './config';
import type { Constraint, Ball } from './types';

export class ClothSimulation {
  private particles: Particle[][] = [];
  private constraints: Constraint[] = [];
  private constraintLookup: Map<string, Constraint> = new Map();
  private clothGeometry: BufferGeometry;
  private clothMaterial: MeshBasicMaterial;
  private clothMesh: Mesh;
  private scene: Scene;
  private windSimulation: WindSimulation;
  private ballSystem: BallSystem;
  private groundPlane: GroundPlane;
  private positions: Float32Array;
  private indices: number[];

  constructor(scene: Scene) {
    this.scene = scene;
    this.windSimulation = new WindSimulation();
    this.ballSystem = new BallSystem(scene);
    this.groundPlane = new GroundPlane(scene);
    
    this.clothGeometry = new BufferGeometry();
    this.clothMaterial = new MeshBasicMaterial({ color: 0xff0000, side: 2 }); // Red color, double-sided
    this.clothMesh = new Mesh(this.clothGeometry, this.clothMaterial);
    
    this.createCloth();
  }

  private createCloth(): void {
    const { width, height, segmentsX, segmentsY } = clothParams;
    const restDistanceX = width / (segmentsX - 1);
    const restDistanceY = height / (segmentsY - 1);

    // Create particles grid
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

    // Pin all top row points
    for (let x = 0; x < segmentsX; x++) {
      this.particles[0][x].pinned = true;
    }

    // Create constraints and build lookup map
    this.constraints = [];
    this.constraintLookup.clear();
    
    for (let y = 0; y < segmentsY; y++) {
      for (let x = 0; x < segmentsX; x++) {
        if (x < segmentsX - 1) {
          const isTopEdge = y === 0;
          const constraint = { 
            p1: this.particles[y][x], 
            p2: this.particles[y][x + 1], 
            restDistance: restDistanceX, 
            active: true,
            tension: 0,
            reinforced: isTopEdge
          };
          this.constraints.push(constraint);
          // Create lookup key for horizontal constraints
          const key = `${y},${x}-${y},${x + 1}`;
          this.constraintLookup.set(key, constraint);
        }
        if (y < segmentsY - 1) {
          const isFromTopRow = y === 0;
          const constraint = { 
            p1: this.particles[y][x], 
            p2: this.particles[y + 1][x], 
            restDistance: restDistanceY, 
            active: true,
            tension: 0,
            reinforced: isFromTopRow
          };
          this.constraints.push(constraint);
          // Create lookup key for vertical constraints
          const key = `${y},${x}-${y + 1},${x}`;
          this.constraintLookup.set(key, constraint);
        }
      }
    }
    
    // Pre-allocate buffers for geometry updates
    const maxVertices = segmentsX * segmentsY;
    const maxTriangles = (segmentsX - 1) * (segmentsY - 1) * 2;
    this.positions = new Float32Array(maxVertices * 3);
    this.indices = new Array(maxTriangles * 3);

    this.scene.add(this.clothMesh);
    this.groundPlane.create();
  }

  update(deltaTime: number = 0.016): void {
    // Update wind simulation with delta time
    this.windSimulation.update(deltaTime);
    
    // Update ground plane
    this.groundPlane.update();
    
    // Integrate particles
    for (let y = 0; y < clothParams.segmentsY; y++) {
      for (let x = 0; x < clothParams.segmentsX; x++) {
        // Apply wind forces before integration
        if (clothParams.enableWind) {
          this.windSimulation.applyForce(this.particles[y][x], deltaTime);
        }
        this.particles[y][x].integrate(deltaTime);
      }
    }
    
    // Satisfy constraints
    for (let i = 0; i < physicsConfig.constraintIterations; i++) {
      satisfyConstraints(this.constraints);
    }
    
    // Update balls
    this.ballSystem.update(this.particles, clothParams.segmentsX, clothParams.segmentsY, this.constraints, deltaTime);
    
    // Update visual representation
    this.updateGeometry();
  }

  private updateGeometry(): void {
    const { segmentsX, segmentsY } = clothParams;
    
    // Update vertex positions in pre-allocated buffer
    let posIndex = 0;
    for (let y = 0; y < segmentsY; y++) {
      for (let x = 0; x < segmentsX; x++) {
        const particle = this.particles[y][x];
        this.positions[posIndex++] = particle.position.x;
        this.positions[posIndex++] = particle.position.y;
        this.positions[posIndex++] = particle.position.z;
      }
    }
    
    // Create triangular faces using fast constraint lookup
    let indexCount = 0;
    for (let y = 0; y < segmentsY - 1; y++) {
      for (let x = 0; x < segmentsX - 1; x++) {
        const topLeft = y * segmentsX + x;
        const topRight = y * segmentsX + (x + 1);
        const bottomLeft = (y + 1) * segmentsX + x;
        const bottomRight = (y + 1) * segmentsX + (x + 1);
        
        // Use fast lookup for constraint checks
        const horizontalTop = this.constraintLookup.get(`${y},${x}-${y},${x + 1}`)?.active || false;
        const horizontalBottom = this.constraintLookup.get(`${y + 1},${x}-${y + 1},${x + 1}`)?.active || false;
        const verticalLeft = this.constraintLookup.get(`${y},${x}-${y + 1},${x}`)?.active || false;
        const verticalRight = this.constraintLookup.get(`${y},${x + 1}-${y + 1},${x + 1}`)?.active || false;
        
        // First triangle (top-left, bottom-left, top-right)
        if (horizontalTop && verticalLeft) {
          this.indices[indexCount++] = topLeft;
          this.indices[indexCount++] = bottomLeft;
          this.indices[indexCount++] = topRight;
        }
        
        // Second triangle (top-right, bottom-left, bottom-right)
        if (horizontalBottom && verticalRight) {
          this.indices[indexCount++] = topRight;
          this.indices[indexCount++] = bottomLeft;
          this.indices[indexCount++] = bottomRight;
        }
      }
    }
    
    // Update geometry with exact index count
    this.clothGeometry.setAttribute('position', new BufferAttribute(this.positions, 3));
    this.clothGeometry.setIndex(this.indices.slice(0, indexCount));
    this.clothGeometry.computeVertexNormals();
  }

  private getTensionColor(tension: number, isReinforced: boolean): Color {
    if (!clothParams.showTensionColors) {
      return isReinforced ? new Color(0.9, 0.9, 1.0) : new Color(0.8, 0.8, 0.8);
    }
    
    // Calculate breaking tension threshold for this constraint
    const breakingTension = isReinforced 
      ? clothParams.breakingTension * clothParams.reinforcementStrength 
      : clothParams.breakingTension;
    
    // Calculate tension as percentage of breaking tension
    const tensionPercentage = tension / breakingTension;
    
    let color: Color;
    if (tensionPercentage < 0.1) {
      // Green: <10% of breaking tension (very safe)
      color = new Color(0, 1, 0);
    } else if (tensionPercentage < 0.3) {
      // Yellow: 10-30% of breaking tension (moderate tension)
      color = new Color(1, 1, 0);
    } else {
      // Red: 30%+ of breaking tension (high tension)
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
      
      // Project constraint endpoints to screen space
      const p1Screen = constraint.p1.position.clone().project(camera);
      const p2Screen = constraint.p2.position.clone().project(camera);
      
      // Calculate distance from mouse to line segment in screen space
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

  getMesh(): Mesh {
    return this.clothMesh;
  }

  getParticles(): Particle[][] {
    return this.particles;
  }

  getConstraints(): Constraint[] {
    return this.constraints;
  }

  private isConstraintActive(y1: number, x1: number, y2: number, x2: number): boolean {
    for (const constraint of this.constraints) {
      if (!constraint.active) continue;
      
      const p1 = this.particles[y1][x1];
      const p2 = this.particles[y2][x2];
      
      if ((constraint.p1 === p1 && constraint.p2 === p2) ||
          (constraint.p1 === p2 && constraint.p2 === p1)) {
        return true;
      }
    }
    return false;
  }
}
