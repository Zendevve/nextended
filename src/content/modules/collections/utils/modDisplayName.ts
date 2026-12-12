import { CollectionModFile } from '../../../../common/types';

/** Display name for a mod file, falling back to the file name, then a placeholder. */
export function modDisplayName(mod: CollectionModFile): string {
  return mod.file.mod.name || mod.file.name || 'Unknown mod';
}
