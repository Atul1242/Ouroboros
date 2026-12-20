/**
 * The ONLY place handlers get the engine from: the real Phase 1 engine in @ouroboros/core.
 */
export {
  assess,
  decideAlert,
  findAlternatives,
  isTripFinished,
  nextCheckDelayMin,
  stateVersion,
  type SentAlert,
} from '@ouroboros/core';

export const ENGINE_NAME = 'core';
