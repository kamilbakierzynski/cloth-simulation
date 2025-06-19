import { Vector2, Vector3, Raycaster, PerspectiveCamera } from 'three';
import { ClothSimulation } from './cloth';
import { ballConfig } from './config';
import type { InteractionState, MouseState } from './types';

export class InteractionHandler {
  private mouse: MouseState = { x: 0, y: 0 };
  private state: InteractionState = {
    scissorsMode: true,
    ballMode: false,
    isMouseDown: false
  };
  private raycaster: Raycaster;
  private canvas: HTMLElement;
  private camera: PerspectiveCamera;
  private clothSimulation: ClothSimulation;

  constructor(canvas: HTMLElement, camera: PerspectiveCamera, clothSimulation: ClothSimulation) {
    this.canvas = canvas;
    this.camera = camera;
    this.clothSimulation = clothSimulation;
    this.raycaster = new Raycaster();
    this.setupEventListeners();
  }

  private setupEventListeners(): void {
    this.canvas.addEventListener('mousemove', (event) => this.onMouseMove(event));
    this.canvas.addEventListener('mousedown', (event) => this.onMouseDown(event));
    this.canvas.addEventListener('mouseup', (event) => this.onMouseUp(event));
    this.canvas.addEventListener('mouseleave', () => this.onMouseLeave());
  }

  private onMouseMove(event: MouseEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    
    if (this.state.scissorsMode && this.state.isMouseDown) {
      this.cutCloth();
    }
  }

  private onMouseDown(event: MouseEvent): void {
    if (event.button === 0) { // Left mouse button
      if (this.state.scissorsMode) {
        this.state.isMouseDown = true;
        this.cutCloth();
      } else if (this.state.ballMode) {
        this.createBall();
      }
    }
  }

  private onMouseUp(event: MouseEvent): void {
    if (event.button === 0) { // Left mouse button
      this.state.isMouseDown = false;
    }
  }

  private onMouseLeave(): void {
    this.state.isMouseDown = false;
  }

  private cutCloth(): void {
    this.clothSimulation.cutAtPosition(this.mouse.x, this.mouse.y, this.camera);
  }

  private createBall(): void {
    const mouseVector = new Vector2(this.mouse.x, this.mouse.y);
    this.raycaster.setFromCamera(mouseVector, this.camera);
    
    const particles = this.clothSimulation.getParticles();
    let closestParticle = null;
    let closestDistance = Infinity;
    let targetPosition = new Vector3();
    
    for (let y = 0; y < particles.length; y++) {
      for (let x = 0; x < particles[y].length; x++) {
        const particle = particles[y][x];
        const distance = this.raycaster.ray.distanceToPoint(particle.position);
        
        if (distance < closestDistance && distance < 0.2) {
          closestDistance = distance;
          closestParticle = particle;
          this.raycaster.ray.closestPointToPoint(particle.position, targetPosition);
        }
      }
    }
    
    if (!closestParticle) {
      const rayDistance = 5.0;
      targetPosition = this.raycaster.ray.origin.clone().add(
        this.raycaster.ray.direction.clone().multiplyScalar(rayDistance)
      );
    }
    
    // Calculate launch position perpendicular to cloth
    // The cloth is positioned at Y=3.0, spanning from X=-1 to X=1 and Z=-1 to Z=1
    // Position the shooter behind the cloth (positive Z direction)
    const launchDistance = 2.5;  // Distance from cloth plane
    const launchPosition = new Vector3(
      targetPosition.x,  // Same X as target for direct hit
      targetPosition.y,  // Same Y as target for direct hit  
      targetPosition.z + launchDistance  // Position behind cloth
    );
    
    // Calculate direction from launch position to target (perpendicular to cloth)
    const direction = targetPosition.clone().sub(launchPosition).normalize();
    const launchSpeed = ballConfig.ballSpeed;
    const velocity = direction.multiplyScalar(launchSpeed);
    
    this.clothSimulation.createBallAtPosition(launchPosition, velocity);
  }

  setScissorsMode(enabled: boolean): void {
    this.state.scissorsMode = enabled;
    if (enabled) {
      this.state.ballMode = false;
      this.canvas.style.cursor = 'crosshair';
    } else {
      this.canvas.style.cursor = 'default';
    }
  }

  setBallMode(enabled: boolean): void {
    this.state.ballMode = enabled;
    if (enabled) {
      this.state.scissorsMode = false;
      this.canvas.style.cursor = 'crosshair';
    } else {
      this.canvas.style.cursor = 'default';
    }
  }

  getState(): InteractionState {
    return { ...this.state };
  }

  getMouse(): MouseState {
    return { ...this.mouse };
  }
}
