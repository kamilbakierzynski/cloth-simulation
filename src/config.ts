export const CANVAS_ID = 'scene';

export const clothParams = {
  width: 2,
  height: 2,
  segmentsX: 100,
  segmentsY: 100,
  breakingTension: 10, // increased from 0.7 for stronger cloth
  reinforcementStrength: 6,
  showTensionColors: false,
  enableTensionBreaking: true,
  ballImpactStrength: 1.2,
  ballBreakThreshold: 8.0, // Reduced threshold for easier penetration
  enableBallColorChange: false,
  holeCreationRadius: 0.16,
  enableWind: true,
  windStrength: 0.2,
  windDirectionX: 0.0,
  windDirectionZ: 0.2,
  windVariability: 0.1,
  windGusts: true,
  enableGroundCollision: true,
  groundHeight: 0.4,
  groundBounce: 0.1,
  groundFriction: 0.4,
};

export const ballConfig = {
  maxBalls: 10,
  defaultRadius: 0.08,
  frameCooldown: 5,
  ballSpeed: 25, // Increased speed for projectile behavior
};

export const physicsConfig = {
  gravity: 0.06, // per second - reduced from 0.08 for gentler motion
  damping: 0.6, // per second - increased damping for smoother movement
  constraintIterations: 5,
  constraintCorrectionFactor: 0.8,
};
