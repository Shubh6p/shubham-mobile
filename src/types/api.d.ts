export interface AppInfo {
  appVersion: string;
  userDataPath: string;
  dbPath: string;
  schemaVersion: number;
}

export interface CategoryItem {
  id: number;
  name: string;
  type: 'phone' | 'accessory' | 'other';
  has_brands: number;
  is_system: number;
  is_active: number;
  stock_count: number;
}

export interface BrandItem {
  id: number;
  category_id: number;
  name: string;
  is_active: number;
  stock_count: number;
}

export interface ShopApi {
  system: {
    getAppInfo: () => Promise<AppInfo>;
  };
  categories: {
    list: () => Promise<CategoryItem[]>;
  };
  brands: {
    listByCategory: (categoryId: number) => Promise<BrandItem[]>;
  };
  settings: {
    getAll: () => Promise<Record<string, string>>;
  };
}

declare global {
  interface Window {
    api: ShopApi;
  }
}

