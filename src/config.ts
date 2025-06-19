export const CANVAS_ID = 'scene';

export const clothParams = {
  width: 2,
  height: 2,
  segmentsX: 80, // Reduced from 80 for better performance
  segmentsY: 80, // Reduced from 80 for better performance
  breakingTension: 3, // Increased to prevent excessive tearing
  reinforcementStrength: 8, // Increased for stronger fabric integrity
  showTensionColors: false,
  enableTensionBreaking: true, // Disabled to prevent jagged tearing effects
  ballImpactStrength: 0.8, // Reduced impact strength
  ballBreakThreshold: 15.0, // Much higher threshold to prevent easy tearing
  enableBallColorChange: false,
  holeCreationRadius: 0.08, // Smaller holes for cleaner breaks
  enableWind: true,
  windStrength: 2, // Reduced wind for gentler movement
  windDirectionX: 0.0,
  windDirectionZ: 0.15, // Reduced wind direction force
  windVariability: 0.08, // Reduced variability for smoother motion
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
  gravity: 0.06, // Reduced gravity for gentler movement
  damping: 0.6, // Increased damping to reduce oscillations and jagged motion
  constraintIterations: 6, // Increased for better stability and smoother edges
  constraintCorrectionFactor: 0.7, // Reduced for smoother corrections
  shearStiffness: 0.8, // Increased for better edge stability
  bendingStiffness: 0.5, // Increased for smoother bending behavior
  edgeSoftening: 0.25, // Increased edge smoothing to reduce harsh edges
  selfCollisionEnabled: true, // Enable particle self-collision
  selfCollisionRadius: 0.03, // Slightly reduced for finer collision detection
  selfCollisionStiffness: 0.6, // Reduced for softer self-collision response
};
