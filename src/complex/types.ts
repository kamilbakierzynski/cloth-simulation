import { Vector3 } from 'three';

export interface Constraint {
  p1: Particle;
  p2: Particle;
  restDistance: number;
  active: boolean;
  tension: number;
  reinforced: boolean;
  type?: 'structural' | 'shear' | 'bending';
}

export interface Particle {
  position: Vector3;
  previous: Vector3;
  original: Vector3;
  mass: number;
  pinned: boolean;
  addForce(force: Vector3, deltaTime?: number): void;
  integrate(deltaTime?: number): void;
}

export interface MouseState {
  x: number;
  y: number;
}

export interface InteractionState {
  scissorsMode: boolean;
  isMouseDown: boolean;
}
