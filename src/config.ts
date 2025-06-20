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
  breakingTension: 2.5,
  reinforcementStrength: 8,
  enableTensionBreaking: true,
  ballImpactStrength: 0.8,
  ballBreakThreshold: 8.0,
  holeCreationRadius: 0.15,
  enableWind: true,
  windStrength: 2,
  windDirectionX: 0.0,
  windDirectionZ: 0.15,
  windVariability: 1.0,
  windGusts: false,
  enableGroundCollision: true,
  groundHeight: 0.4,
  groundBounce: 0.01,
  groundFriction: 0.9,
};

export const ballConfig = {
  maxBalls: 10,
  defaultRadius: 0.08,
  frameCooldown: 5,
  ballSpeed: 25,
};

export const physicsConfig = {
  gravity: 0.06,
  damping: 0.8, // Higher damping reduces oscillations and stabilizes cloth behavior
  constraintIterations: 6, // Reduced from 8 for better performance
  constraintCorrectionFactor: 0.6, // Controls how aggressively constraints are corrected each iteration
  shearStiffness: 0.9,
  bendingStiffness: 0.7,
  // Self-collision parameters - optimized for performance
  enableSelfCollision: false,
  selfCollisionDistance: 0.06, // Slightly larger for more efficient spatial partitioning
  selfCollisionStiffness: 0.6, // Reduced for better stability
  selfCollisionSkipDistance: 2, // Reduced from 3 for more accurate collision detection
};
