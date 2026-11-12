import { registerBrandIpc } from './brands';
import { registerCategoryIpc } from './categories';
import { registerSettingsIpc } from './settings';
import { registerSystemIpc } from './system';

export function registerAllIpc(): void {
  registerSystemIpc();
  registerCategoryIpc();
  registerBrandIpc();
  registerSettingsIpc();
}

