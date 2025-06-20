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
  breakingTension: 2.6, // Increased to prevent breaking during collisions
  reinforcementStrength: 12, // Increased reinforcement for seams
  enableTensionBreaking: true,
  ballImpactStrength: 0.8,
  ballBreakThreshold: 8.0,
  holeCreationRadius: 0.15,
  enableGroundCollision: true,
  groundHeight: 0.4,
  groundBounce: 0.01,
  groundFriction: 0.05,
};

export const ballConfig = {
  maxBalls: 10,
  defaultRadius: 0.08,
  frameCooldown: 5,
  ballSpeed: 25,
};

export const physicsConfig = {
  gravity: 0.08, // Increased gravity for more natural falling speed
  damping: 0.4, // Balanced damping - prevents waving but allows natural motion
  constraintIterations: 6, // Reduced from 8 for better performance
  constraintCorrectionFactor: 0.5, // Balanced constraint correction
  structuralStiffness: 1.4, // Denim-like stiffness for main structural constraints
  shearStiffness: 1.4, // Denim-like stiffness for diagonal shear constraints
  bendingStiffness: 1.0, // Denim-like stiffness for bending constraints
  // Self-collision parameters - adjusted for stability
  enableSelfCollision: true,
  selfCollisionDistance: 0.06, // Slightly larger for more efficient spatial partitioning
  selfCollisionStiffness: 0.4, // Reduced further for better stability during collisions
  selfCollisionSkipDistance: 2, // Reduced from 3 for more accurate collision detection
  // Friction parameters for particle-to-particle interactions
  particleFriction: 0.6, // Friction coefficient between cloth particles during collision
  enableParticleFriction: true, // Enable/disable friction between colliding particles
};

export const windConfig = {
  enabled: true, // Enable/disable wind simulation
  strength: 0.6, // Overall wind strength multiplier
  directionX: 0.0, // Wind direction X component (-1 to 1)
  directionY: 0.0, // Wind direction Y component (-1 to 1)
  directionZ: 0.6, // Wind direction Z component (-1 to 1)
  turbulence: 0.7, // Amount of turbulence/randomness in wind
  frequency: 1.0, // Frequency of wind variations
};
