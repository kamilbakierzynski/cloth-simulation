// Types and interfaces for the cloth simulation
import { Vector3, Mesh } from 'three';

export interface Ball {
  position: Vector3;
  velocity: Vector3;
  radius: number;
  mesh: Mesh;
  hasHitCloth: boolean;
  lastCollisionFrame: number;
}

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

export type WindPhase = 'calm' | 'gentle' | 'building' | 'gust' | 'dying';

export interface MouseState {
  x: number;
  y: number;
}

export interface InteractionState {
  scissorsMode: boolean;
  ballMode: boolean;
  isMouseDown: boolean;
}
