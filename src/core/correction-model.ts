import type { CorrectionModel } from './correct';
import weights from './correction-model.json';

/** Written by eval/correction.py --write. */
export const CORRECTION = weights as unknown as CorrectionModel;
