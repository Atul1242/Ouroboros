/**
 * The ONLY place handlers get the engine from.
 * Today: the temporary stub. When Phase 1 (tasks 1.4–1.7) is merged into @ouroboros/core,
 * replace this line with: export { assess, decideAlert, ... } from '@ouroboros/core';
 */
export {
  assess,
  decideAlert,
  findAlternatives,
  isTripFinished,
  nextCheckDelayMin,
  stateVersion,
  type SentAlert,
} from './stubs/engine.js';

export const ENGINE_NAME = 'stub';
