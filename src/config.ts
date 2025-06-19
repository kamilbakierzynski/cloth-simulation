// Configuration parameters for the cloth simulation
export const CANVAS_ID = 'scene';

export const clothParams = {
  width: 2,
  height: 2,
  segmentsX: 50,
  segmentsY: 50,
  breakingTension: 0.7,
  reinforcementStrength: 6,
  showTensionColors: false,
  enableTensionBreaking: true,
  ballImpactStrength: 1.2, // Increased to make cloth deform more dramatically
  ballBreakThreshold: 0.05, // Balanced to require some force but not too much
  enableBallColorChange: false,
  holeCreationRadius: 0.16, // Slightly smaller holes for more realistic tearing
  // Wind simulation parameters
  enableWind: true,
  windStrength: 0.2,
  windDirectionX: 0.0,
  windDirectionZ: 0.2,
  windVariability: 0.1,
  windGusts: true,
  // Ground collision parameters
  enableGroundCollision: true,
  groundHeight: 0.4,
  groundBounce: 0.1,
  groundFriction: 0.4,
};

export const ballConfig = {
  maxBalls: 10,
  defaultRadius: 0.08,
  frameCooldown: 5, // Reduced from 10 to allow faster hole creation
  ballSpeed: 0.4, // Adjustable speed for ejected balls
};

export const physicsConfig = {
  gravity: 0.0005,
  damping: 0.995,
  constraintIterations: 5,
  constraintCorrectionFactor: 0.8,
};
