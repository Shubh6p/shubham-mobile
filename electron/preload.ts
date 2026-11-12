import { contextBridge, ipcRenderer } from 'electron';

export interface ShopApi {
  system: {
    getAppInfo: () => Promise<{
      appVersion: string;
      userDataPath: string;
      dbPath: string;
      schemaVersion: number;
    }>;
  };
  categories: {
    list: () => Promise<
      Array<{
        id: number;
        name: string;
        type: 'phone' | 'accessory' | 'other';
        has_brands: number;
        is_system: number;
        is_active: number;
        stock_count: number;
      }>
    >;
  };
  brands: {
    listByCategory: (categoryId: number) => Promise<
      Array<{
        id: number;
        category_id: number;
        name: string;
        is_active: number;
        stock_count: number;
      }>
    >;
  };
  settings: {
    getAll: () => Promise<Record<string, string>>;
  };
}

const api: ShopApi = {
  system: {
    getAppInfo: () => ipcRenderer.invoke('system:getAppInfo')
  },
  categories: {
    list: () => ipcRenderer.invoke('categories:list')
  },
  brands: {
    listByCategory: (categoryId: number) => ipcRenderer.invoke('brands:listByCategory', categoryId)
  },
  settings: {
    getAll: () => ipcRenderer.invoke('settings:getAll')
  }
};

contextBridge.exposeInMainWorld('api', api);

