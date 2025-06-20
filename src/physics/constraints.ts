import { clothParams, physicsConfig } from '../config';
import type { Constraint } from '../types';

export function satisfyConstraints(constraints: Constraint[]): void {
  const constraintLength = constraints.length;
  
  for (let i = 0; i < constraintLength; i++) {
    const constraint = constraints[i];
    if (!constraint.active) continue;
    
    const { p1, p2, restDistance } = constraint;
    const dx = p2.position.x - p1.position.x;
    const dy = p2.position.y - p1.position.y;
    const dz = p2.position.z - p1.position.z;
    
    // Use squared distance to avoid sqrt where possible
    const distanceSquared = dx * dx + dy * dy + dz * dz;
    if (distanceSquared < 0.000001) continue; // Avoid division by zero
    
    // Early exit optimization - skip small corrections
    const restDistanceSquared = restDistance * restDistance;
    const errorSquared = Math.abs(distanceSquared - restDistanceSquared);
    if (errorSquared < 0.000001) continue; // Skip tiny corrections
    
    const distance = Math.sqrt(distanceSquared);
    
    // Calculate tension (how much the constraint is stretched) - optimized with smoothing
    const currentTension = Math.abs(distance - restDistance) / restDistance;
    
    // Apply temporal smoothing to prevent tension spikes during collisions
    if (constraint.tension === undefined) constraint.tension = currentTension;
    constraint.tension = constraint.tension * 0.85 + currentTension * 0.15; // Smooth with 85% previous, 15% current
    
    // Break constraint if tension is too high
    if (clothParams.enableTensionBreaking) {
      // Use a higher multiplier to account for collision-induced tension spikes
      const collisionSafetyMultiplier = 1.5;
      const breakingTension = (constraint.reinforced 
        ? clothParams.breakingTension * clothParams.reinforcementStrength 
        : clothParams.breakingTension) * collisionSafetyMultiplier;
        
      if (constraint.tension > breakingTension) {
        constraint.active = false;
        continue;
      }
    }
    
    // Apply different stiffness based on constraint type - cached multipliers
    let stiffnessMultiplier = 1.0;
    if ('type' in constraint) {
      switch (constraint.type) {
        case 'shear':
          stiffnessMultiplier = physicsConfig.shearStiffness;
          break;
        case 'bending':
          stiffnessMultiplier = physicsConfig.bendingStiffness;
          break;
        case 'structural':
          stiffnessMultiplier = physicsConfig.structuralStiffness;
          break;
      }
    }
    
    // Apply constraint correction using optimized math with gentler corrections
    const baseCorrection = physicsConfig.constraintCorrectionFactor * stiffnessMultiplier * (1 - restDistance / distance);
    
    // Reduce correction factor when constraints are under high tension to prevent spikes
    const tensionDamping = constraint.tension > 0.5 ? 0.7 : 1.0;
    const correctionFactor = baseCorrection * tensionDamping;
    
    const correctionX = dx * correctionFactor;
    const correctionY = dy * correctionFactor;
    const correctionZ = dz * correctionFactor;
    
    if (!p1.pinned) {
      p1.position.x += correctionX;
      p1.position.y += correctionY;
      p1.position.z += correctionZ;
    }
    if (!p2.pinned) {
      p2.position.x -= correctionX;
      p2.position.y -= correctionY;
      p2.position.z -= correctionZ;
    }
  }
}
