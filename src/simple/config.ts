export const CANVAS_ID = 'scene';

export const clothParams = {
  width: 2,
  height: 2,
  segmentsX: 50,
  segmentsY: 50,
  breakingTension: 4,
  reinforcementStrength: 6,
  showTensionColors: false,
  enableTensionBreaking: true,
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

export const physicsConfig = {
  gravity: 0.06,
  damping: 0.3,
  constraintIterations: 5,
  constraintCorrectionFactor: 0.8,
};
