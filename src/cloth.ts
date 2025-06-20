import { 
  BufferGeometry, 
  MeshPhongMaterial, 
  Mesh, 
  Scene, 
  BufferAttribute,
  Color,
  Texture,
  TextureLoader,
  RepeatWrapping
} from 'three';
import { Particle, satisfyConstraints, enforceGroundCollisions, enforceSelfCollisions } from './physics';
import { BallSystem } from './ballSystem';
import { GroundPlane } from './ground';
import { clothParams, physicsConfig, textureConfig } from './config';
import type { Constraint, Ball } from './types';

export class ClothSimulation {
  private particles: Particle[][] = [];
  private constraints: Constraint[] = [];
  private constraintLookup: Map<string, Constraint> = new Map();
  private clothGeometry: BufferGeometry;
  private clothMaterial: MeshPhongMaterial;
  private clothMesh: Mesh;
  private scene: Scene;
  private ballSystem: BallSystem;
  private groundPlane: GroundPlane;
  private positions!: Float32Array;
  private indices!: number[];
  private colors!: Float32Array;
  private texture!: Texture;
  private topologyChanged: boolean = false;
  private normalUpdateCounter: number = 0;
  private lastIndexCount: number = 0;

  constructor(scene: Scene) {
    this.scene = scene;
    this.ballSystem = new BallSystem(scene);
    this.groundPlane = new GroundPlane(scene);
    
    // Store reference to this simulation in scene for access from ball system
    scene.userData.clothSimulation = this;
    
    this.clothGeometry = new BufferGeometry();
    this.clothMaterial = new MeshPhongMaterial({ 
      color: new Color(0.9, 0.2, 0.2),
      side: 2,
      transparent: true,
      opacity: 0.95,
      shininess: 5,
      specular: new Color(0.1, 0.1, 0.1),
      flatShading: false,
      vertexColors: true
    });
    this.clothMesh = new Mesh(this.clothGeometry, this.clothMaterial);
    
    this.clothMesh.castShadow = true;
    this.clothMesh.receiveShadow = true;
    
    this.loadDefaultTexture();
    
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
            reinforced: isTopEdge,
            type: 'structural' as const
          };
          this.constraints.push(constraint);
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
            reinforced: isFromTopRow,
            type: 'structural' as const
          };
          this.constraints.push(constraint);
          const key = `${y},${x}-${y + 1},${x}`;
          this.constraintLookup.set(key, constraint);
        }
      }
    }
    
    const diagonalDistance = Math.sqrt(restDistanceX * restDistanceX + restDistanceY * restDistanceY);
    for (let y = 0; y < segmentsY - 1; y++) {
      for (let x = 0; x < segmentsX - 1; x++) {
        const constraint1 = {
          p1: this.particles[y][x],
          p2: this.particles[y + 1][x + 1],
          restDistance: diagonalDistance,
          active: true,
          tension: 0,
          reinforced: false,
          type: 'shear' as const
        };
        this.constraints.push(constraint1);
        
        const constraint2 = {
          p1: this.particles[y][x + 1],
          p2: this.particles[y + 1][x],
          restDistance: diagonalDistance,
          active: true,
          tension: 0,
          reinforced: false,
          type: 'shear' as const
        };
        this.constraints.push(constraint2);
      }
    }
    
    for (let y = 0; y < segmentsY; y++) {
      for (let x = 0; x < segmentsX - 2; x++) {
        const constraint = {
          p1: this.particles[y][x],
          p2: this.particles[y][x + 2],
          restDistance: restDistanceX * 2,
          active: true,
          tension: 0,
          reinforced: false,
          type: 'bending' as const
        };
        this.constraints.push(constraint);
      }
    }
    
    for (let y = 0; y < segmentsY - 2; y++) {
      for (let x = 0; x < segmentsX; x++) {
        const constraint = {
          p1: this.particles[y][x],
          p2: this.particles[y + 2][x],
          restDistance: restDistanceY * 2,
          active: true,
          tension: 0,
          reinforced: false,
          type: 'bending' as const
        };
        this.constraints.push(constraint);
      }
    }
    
    const maxVertices = segmentsX * segmentsY;
    const maxTriangles = (segmentsX - 1) * (segmentsY - 1) * 2;
    this.positions = new Float32Array(maxVertices * 3);
    this.indices = new Array(maxTriangles * 3);
    this.colors = new Float32Array(maxVertices * 3);
    
    const stripeHeight = Math.floor(segmentsY * 0.15);
    const whiteStripeHeight = Math.floor(segmentsY * 0.05);
    let colorIndex = 0;
    for (let y = 0; y < segmentsY; y++) {
      for (let x = 0; x < segmentsX; x++) {
        if (y >= segmentsY - stripeHeight) {
          this.colors[colorIndex++] = 0.9;
          this.colors[colorIndex++] = 0.4;
          this.colors[colorIndex++] = 0.6;
        } else if (y >= segmentsY - stripeHeight - whiteStripeHeight) {
          this.colors[colorIndex++] = 1.0;
          this.colors[colorIndex++] = 1.0;
          this.colors[colorIndex++] = 1.0;
        } else {
          this.colors[colorIndex++] = 0.9;
          this.colors[colorIndex++] = 0.2;
          this.colors[colorIndex++] = 0.2;
        }
      }
    }

    // Generate UV coordinates for texture mapping
    const uvs = new Float32Array(maxVertices * 2);
    let uvIndex = 0;
    for (let y = 0; y < segmentsY; y++) {
      for (let x = 0; x < segmentsX; x++) {
        uvs[uvIndex++] = x / (segmentsX - 1); // U coordinate (0 to 1)
        uvs[uvIndex++] = 1 - y / (segmentsY - 1); // V coordinate (0 to 1, flipped)
      }
    }

    // Set the UV attribute for the geometry
    this.clothGeometry.setAttribute('uv', new BufferAttribute(uvs, 2));

    this.scene.add(this.clothMesh);
    this.groundPlane.create();
  }

  update(deltaTime: number = 0.016): void {
    // Update ground plane
    this.groundPlane.update();
    
    // Integrate particles
    for (let y = 0; y < clothParams.segmentsY; y++) {
      for (let x = 0; x < clothParams.segmentsX; x++) {
        this.particles[y][x].integrate(deltaTime);
      }
    }
    
    // Satisfy constraints with adaptive iterations
    const maxIterations = physicsConfig.constraintIterations;
    for (let i = 0; i < maxIterations; i++) {
      satisfyConstraints(this.constraints);
      
      // Only apply self-collision every 3rd iteration and when i > 2 for stability
      if (physicsConfig.enableSelfCollision && i > 2 && i % 3 === 0) {
        enforceSelfCollisions(this.particles, clothParams.segmentsX, clothParams.segmentsY);
      }
    }

    // Enforce ground collisions after all constraint solving to prevent glitching
    enforceGroundCollisions(this.particles, clothParams.segmentsX, clothParams.segmentsY);
    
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
    
    // Update geometry with exact index count - optimized
    const positionAttribute = this.clothGeometry.getAttribute('position') as BufferAttribute;
    if (positionAttribute) {
      positionAttribute.needsUpdate = true;
    } else {
      this.clothGeometry.setAttribute('position', new BufferAttribute(this.positions, 3));
    }
    
    // Set initial indices or update when topology changes
    if (this.lastIndexCount === 0 || this.topologyChanged || this.lastIndexCount !== indexCount) {
      this.clothGeometry.setIndex(this.indices.slice(0, indexCount));
      this.lastIndexCount = indexCount;
      this.topologyChanged = false;
    }
    
    // Compute normals less frequently for better performance
    if (this.normalUpdateCounter++ % 3 === 0) {
      this.clothGeometry.computeVertexNormals();
    }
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

  createBallAtPosition(position: any, velocity?: any): Ball {
    return this.ballSystem.createBall(position, velocity);
  }

  clearBalls(): void {
    this.ballSystem.clearAll();
  }

  updateTexture(): void {
    if (textureConfig.useCustomTexture && textureConfig.customTexture) {
      this.clothMaterial.map = textureConfig.customTexture;
      this.clothMaterial.color = new Color(1, 1, 1); // White to show true texture colors
      this.clothMaterial.vertexColors = false; // Disable vertex colors when using texture
      
      // Apply texture repeat and offset settings
      const texture = this.clothMaterial.map;
      if (texture) {
        texture.repeat.set(textureConfig.textureRepeatU, textureConfig.textureRepeatV);
        texture.offset.set(textureConfig.textureOffsetU, textureConfig.textureOffsetV);
        texture.needsUpdate = true;
      }
    } else {
      this.clothMaterial.map = null;
      this.clothMaterial.color = new Color(0.9, 0.2, 0.2); // Return to red color
      this.clothMaterial.vertexColors = true; // Re-enable vertex colors
    }
    this.clothMaterial.needsUpdate = true;
  }

  recreate(): void {
    // Remove old mesh from scene
    this.scene.remove(this.clothMesh);
    
    // Dispose of old geometry to free memory
    this.clothGeometry.dispose();
    
    // Reset optimization counters
    this.topologyChanged = false;
    this.normalUpdateCounter = 0;
    this.lastIndexCount = 0;
    
    // Create new geometry
    this.clothGeometry = new BufferGeometry();
    this.clothMesh.geometry = this.clothGeometry;
    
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

  setTexture(imageUrl: string): void {
    // Load texture from URL and apply to cloth material
    const loader = new TextureLoader();
    loader.load(
      imageUrl,
      (texture) => {
        this.texture = texture;
        this.clothMaterial.map = texture;
        this.clothMaterial.needsUpdate = true;
      },
      undefined,
      (error) => {
        console.error('Error loading texture:', error);
      }
    );
  }

  applyTextureConfig(): void {
    if (!this.texture) return;
    
    // Repeat texture for each segment
    this.texture.wrapS = this.texture.wrapT = 1000;
    this.texture.repeat.set(clothParams.segmentsX, clothParams.segmentsY);
    
    // Offset texture to align with cloth particles
    const offsetX = 0.5 / clothParams.segmentsX;
    const offsetY = 0.5 / clothParams.segmentsY;
    this.texture.offset.set(offsetX, offsetY);
    
    this.clothMaterial.map = this.texture;
    this.clothMaterial.needsUpdate = true;
  }

  private loadDefaultTexture(): void {
    if (textureConfig.useCustomTexture && textureConfig.defaultTexturePath) {
      const loader = new TextureLoader();
      loader.load(
        textureConfig.defaultTexturePath,
        (texture) => {
          // Configure texture settings
          texture.wrapS = texture.wrapT = RepeatWrapping;
          texture.needsUpdate = true;
          
          textureConfig.customTexture = texture;
          this.texture = texture;
          this.updateTexture();
        },
        undefined,
        (error) => {
          console.error('Error loading default texture:', error);
          // Fallback to no texture if loading fails
          textureConfig.useCustomTexture = false;
        }
      );
    }
  }
}
