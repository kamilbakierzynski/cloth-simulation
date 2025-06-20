export const CANVAS_ID = 'scene';

export const textureConfig = {
  useCustomTexture: true,
  customTexture: null as any, // Will hold the Three.js texture
  defaultTexturePath: '/the-great-wave.webp', // Default texture path
  textureRepeatU: 0.7,
  textureRepeatV: 1,
  textureOffsetU: 0.17,
  textureOffsetV: 0,
};

export const clothParams = {
  width: 2,
  height: 2,
  segmentsX: 80, // Reduced from 80 for better performance
  segmentsY: 80, // Reduced from 80 for better performance
  breakingTension: 2.5, // Increased to prevent excessive tearing
  reinforcementStrength: 8, // Increased for stronger fabric integrity
  enableTensionBreaking: true, // Actually disabled to prevent jagged tearing effects
  ballImpactStrength: 0.8, // Reduced impact strength
  ballBreakThreshold: 8.0, // Lower threshold for easier tearing
  holeCreationRadius: 0.15, // Larger holes to ensure balls can pass through reliably
  enableWind: true, // Disabled wind to stop rippling
  windStrength: 2, // Set to zero to eliminate wind effects
  windDirectionX: 0.0,
  windDirectionZ: 0.15, // Reduced wind direction force
  windVariability: 1.0, // Reduced variability for smoother motion
  windGusts: false, // Disabled gusts to prevent sudden jerky movements
  enableGroundCollision: true,
  groundHeight: 0.4,
  groundBounce: 0.01, // Even less bounce for smoother ground interaction
  groundFriction: 0.9, // Increased friction for better stability
};

export const ballConfig = {
  maxBalls: 10,
  defaultRadius: 0.08,
  frameCooldown: 5,
  ballSpeed: 25, // Increased speed for projectile behavior
};

export const physicsConfig = {
  gravity: 0.06, // Moderate gravity
  damping: 0.8, // Higher damping to reduce unwanted oscillations
  constraintIterations: 8, // Increased for better stability
  constraintCorrectionFactor: 0.6, // Reduced for smoother corrections
  shearStiffness: 0.9, // High stiffness for stable edges
  bendingStiffness: 0.7, // Higher for less random movement
  selfCollisionEnabled: true, // Enable particle self-collision
  selfCollisionRadius: 0.035, // Increased radius for better detection
  selfCollisionStiffness: 1.0, // Maximum stiffness for effective collision response
  selfCollisionInterval: 1, // Run self-collision detection every frame
};
