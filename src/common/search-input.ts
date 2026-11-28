import { z } from 'zod';
import { readInput, singleLine } from './business-input';

export function searchText(value: unknown) {
  return readInput(singleLine(160).optional(), value)?.replace(/[\\%_]/g, '\\$&') ?? '';
}
