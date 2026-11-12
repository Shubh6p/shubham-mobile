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
  product_count: number;
}

export interface BrandItem {
  id: number;
  category_id: number;
  name: string;
  is_active: number;
  stock_count: number;
  product_count: number;
}

export interface ProductItem {
  id: number;
  category_id: number;
  brand_id: number | null;
  category_name: string;
  category_type: 'phone' | 'accessory' | 'other';
  has_brands: number;
  brand_name: string | null;
  name: string;
  colour: string | null;
  ram: string | null;
  storage: string | null;
  price: number;
  tax_percent: number;
  track_mode: 'unit' | 'quantity';
  quantity: number;
  stock_count: number;
  low_stock_limit: number;
  is_active: number;
}

export interface InventorySearchItem extends ProductItem {
  matched_stock_item_id: number | null;
  matched_imei1: string | null;
  matched_serial_no: string | null;
  matched_stock_status: 'in_stock' | 'sold' | null;
}

export interface StockItem {
  id: number;
  product_id: number;
  imei1: string | null;
  imei2: string | null;
  serial_no: string | null;
  status: 'in_stock' | 'sold';
  sold_invoice_id: number | null;
  sold_invoice_no: string | null;
  created_at: string | null;
}

export interface CustomerItem {
  id: number;
  name: string;
  phone: string;
  village: string | null;
  district: string | null;
  state: string | null;
  pincode: string | null;
}

export interface SaveProductInput {
  categoryId: number;
  brandId?: number | null;
  name: string;
  colour?: string;
  ram?: string;
  storage?: string;
  pricePaise: number;
  taxPercent: number;
  trackMode: 'unit' | 'quantity';
  imei1?: string;
  imei2?: string;
  serialNo?: string;
  quantity?: number;
  lowStockLimit?: number;
}

export interface SaveProductResult {
  product: ProductItem;
  stockItem: StockItem | null;
  mergedExisting: boolean;
}

export interface ShopApi {
  system: {
    getAppInfo: () => Promise<AppInfo>;
  };
  categories: {
    list: () => Promise<CategoryItem[]>;
    create: (input: { name: string; type?: 'accessory' | 'other'; hasBrands?: boolean }) => Promise<CategoryItem>;
    archive: (categoryId: number) => Promise<void>;
  };
  brands: {
    listByCategory: (categoryId: number) => Promise<BrandItem[]>;
    create: (input: { categoryId: number; name: string }) => Promise<BrandItem>;
    archive: (brandId: number) => Promise<void>;
  };
  products: {
    listByCategory: (params: { categoryId: number; brandId?: number | null }) => Promise<ProductItem[]>;
    search: (query: string) => Promise<InventorySearchItem[]>;
    save: (input: SaveProductInput) => Promise<SaveProductResult>;
    update: (input: {
      id: number;
      name: string;
      colour?: string;
      ram?: string;
      storage?: string;
      pricePaise: number;
      taxPercent: number;
      lowStockLimit: number;
    }) => Promise<ProductItem>;
    archive: (productId: number) => Promise<void>;
  };
  stock: {
    listByProduct: (productId: number) => Promise<StockItem[]>;
    update: (input: { id: number; imei1?: string; imei2?: string; serialNo?: string }) => Promise<StockItem>;
    delete: (stockItemId: number) => Promise<void>;
  };
  customers: {
    findByPhone: (phone: string) => Promise<CustomerItem | null>;
    upsert: (input: {
      name: string;
      phone: string;
      village?: string;
      district?: string;
      state?: string;
      pincode?: string;
    }) => Promise<CustomerItem>;
  };
  settings: {
    getAll: () => Promise<Record<string, string>>;
    save: (input: {
      shop_name: string;
      shop_address: string;
      shop_phone: string;
      shop_state: string;
      gstin: string;
      invoice_prefix: string;
      default_tax_percent: number;
      default_payment_mode: 'cash' | 'upi' | 'card' | 'mixed';
      low_stock_default: number;
      terms_text: string;
      bill_footer_note: string;
    }) => Promise<Record<string, string>>;
    getLogoDataUrl: () => Promise<string | null>;
    uploadLogo: () => Promise<string | null>;
    removeLogo: () => Promise<null>;
  };
}

declare global {
  interface Window {
    api: ShopApi;
  }
}
