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
  ballImpactStrength: 1.2,
  ballBreakThreshold: 0.1,
  enableBallColorChange: false,
  holeCreationRadius: 0.15,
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
  frameCooldown: 10,
};

export const physicsConfig = {
  gravity: 0.0005,
  damping: 0.995,
  constraintIterations: 5,
  constraintCorrectionFactor: 0.8,
};
