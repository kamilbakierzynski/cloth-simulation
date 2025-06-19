export const CANVAS_ID = 'scene';

export const clothParams = {
  width: 2,
  height: 2,
  segmentsX: 80, // Optimal balance between detail and performance
  segmentsY: 80,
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
  groundBounce: 0.05, // Less bounce for fabric-like behavior
  groundFriction: 0.6, // More friction for realistic fabric draping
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
  constraintIterations: 6, // Balanced iterations for stability and softness
  constraintCorrectionFactor: 0.85, // Slightly softer correction for fabric-like flexibility
  shearStiffness: 0.6, // Reduced shear stiffness for softer edges
  bendingStiffness: 0.3, // Lower bending stiffness for more natural draping
  edgeSoftening: 0.15, // New parameter for edge smoothing
};
