import { PerspectiveCamera } from 'three';
import { ClothSimulation } from './cloth';
import type { InteractionState, MouseState } from './types';

export class InteractionHandler {
  private mouse: MouseState = { x: 0, y: 0 };
  private state: InteractionState = {
    scissorsMode: true,
    isMouseDown: false
  };
  private canvas: HTMLElement;
  private camera: PerspectiveCamera;
  private clothSimulation: ClothSimulation;

  constructor(canvas: HTMLElement, camera: PerspectiveCamera, clothSimulation: ClothSimulation) {
    this.canvas = canvas;
    this.camera = camera;
    this.clothSimulation = clothSimulation;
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
    if (event.button === 0) {
      if (this.state.scissorsMode) {
        this.state.isMouseDown = true;
        this.cutCloth();
      }
    }
  }

  private onMouseUp(event: MouseEvent): void {
    if (event.button === 0) {
      this.state.isMouseDown = false;
    }
  }

  private onMouseLeave(): void {
    this.state.isMouseDown = false;
  }

  private cutCloth(): void {
    this.clothSimulation.cutAtPosition(this.mouse.x, this.mouse.y, this.camera);
  }

  setScissorsMode(enabled: boolean): void {
    this.state.scissorsMode = enabled;
    if (enabled) {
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
