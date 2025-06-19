// Ground plane management
import { Mesh, PlaneGeometry, MeshBasicMaterial, DoubleSide, Scene } from 'three';
import { clothParams } from './config';

export class GroundPlane {
  private groundPlane: Mesh | null = null;
  private scene: Scene;

  constructor(scene: Scene) {
    this.scene = scene;
  }

  create(): Mesh {
    // Remove existing ground plane if it exists
    if (this.groundPlane) {
      this.scene.remove(this.groundPlane);
    }
    
    const groundGeometry = new PlaneGeometry(8, 8);
    const groundMaterial = new MeshBasicMaterial({ 
      color: 0x444444, 
      transparent: true, 
      opacity: 0.3,
      side: DoubleSide
    });
    
    this.groundPlane = new Mesh(groundGeometry, groundMaterial);
    this.groundPlane.rotation.x = -Math.PI / 2; // Rotate to be horizontal
    this.groundPlane.position.y = clothParams.groundHeight;
    this.groundPlane.name = 'groundPlane';
    this.scene.add(this.groundPlane);
    
    return this.groundPlane;
  }

  update(): void {
    if (this.groundPlane) {
      this.groundPlane.position.y = clothParams.groundHeight;
      this.groundPlane.visible = clothParams.enableGroundCollision;
    }
  }

  getPlane(): Mesh | null {
    return this.groundPlane;
  }
}
