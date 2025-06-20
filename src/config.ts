export const CANVAS_ID = 'scene';

export const textureConfig = {
  useCustomTexture: true,
  customTexture: null as any,
  defaultTexturePath: '/the-great-wave.webp',
  textureRepeatU: 0.7,
  textureRepeatV: 1,
  textureOffsetU: 0.17,
  textureOffsetV: 0,
};

export const clothParams = {
  width: 2,
  height: 2,
  segmentsX: 80,
  segmentsY: 80,
  breakingTension: 2.6,
  reinforcementStrength: 12,
  enableTensionBreaking: true,
  enableGroundCollision: true,
  groundHeight: 0.4,
  groundBounce: 0.01,
  groundFriction: 0.05,
};

export const physicsConfig = {
  gravity: 0.06,
  damping: 0.4,
  constraintIterations: 6,
  constraintCorrectionFactor: 0.5,
  structuralStiffness: 1.4,
  shearStiffness: 1.4,
  bendingStiffness: 1.0,
  enableSelfCollision: true,
  selfCollisionDistance: 0.06,
  selfCollisionStiffness: 0.4,
  selfCollisionSkipDistance: 2,
  particleFriction: 0.6,
  enableParticleFriction: true,
};

export const windConfig = {
  enabled: true,
  strength: 0.6,
  directionX: 0.2,
  directionY: 0.0,
  directionZ: 0.5,
  turbulence: 0.8,
  frequency: 1.5,
};
