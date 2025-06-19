export const CANVAS_ID = 'scene';

export const clothParams = {
  width: 2,
  height: 2,
  segmentsX: 40, // Reduced from 80 for better performance
  segmentsY: 40, // Reduced from 80 for better performance
  breakingTension: 3.7, // Softer breaking tension for more flexible fabric
  reinforcementStrength: 4, // Reduced for more natural fabric behavior
  showTensionColors: false,
  enableTensionBreaking: true,
  ballImpactStrength: 1.2,
  ballBreakThreshold: 8.0, // Reduced threshold for easier penetration
  enableBallColorChange: false,
  holeCreationRadius: 0.16,
  enableWind: true,
  windStrength: 0.12, // Gentler wind for softer fabric movement
  windDirectionX: 0.0,
  windDirectionZ: 0.2,
  windVariability: 0.15, // More variability for natural fabric flutter
  windGusts: true,
  enableGroundCollision: true,
  groundHeight: 0.4,
  groundBounce: 0.02, // Very little bounce for realistic fabric behavior
  groundFriction: 0.8, // High friction to help cloth rest on ground
};

export const ballConfig = {
  maxBalls: 10,
  defaultRadius: 0.08,
  frameCooldown: 5,
  ballSpeed: 25, // Increased speed for projectile behavior
};

export const physicsConfig = {
  gravity: 0.05, // Slightly reduced gravity for softer fabric behavior
  damping: 0.4, // Moderate damping for natural fabric movement
  constraintIterations: 2, // Heavily reduced for 60fps performance
  constraintCorrectionFactor: 0.9, // Increased to compensate for fewer iterations
  shearStiffness: 0.6, // Reduced shear stiffness for softer edges
  bendingStiffness: 0.3, // Lower bending stiffness for more natural draping
  edgeSoftening: 0.15, // New parameter for edge smoothing
  selfCollisionEnabled: true, // Enable particle self-collision
  selfCollisionRadius: 0.04, // Slightly larger radius to reduce collision pairs
  selfCollisionStiffness: 1.2, // Increased to be more effective with fewer checks
  selfCollisionInterval: 4, // Only check every 4th frame for massive performance boost
};
