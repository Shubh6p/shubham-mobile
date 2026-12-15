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

import type { BillSummaryResult } from '../lib/gst';

export interface SaveProductResult {
  product: ProductItem;
  stockItem: StockItem | null;
  mergedExisting: boolean;
}

export interface IssueInvoiceLineInput {
  productId: number;
  stockItemId?: number | null;
  unitPricePaise: number;
  taxPercent: number;
  quantity: number;
}

export interface IssueInvoiceInput {
  customer: {
    name: string;
    phone: string;
    village?: string;
    district?: string;
    state?: string;
    pincode?: string;
  };
  lines: IssueInvoiceLineInput[];
  paymentMode: 'cash' | 'upi' | 'card' | 'mixed' | 'emi';
  paymentDetails?: string | null;
  notes?: string;
}

export interface UpdateInvoiceLineInput {
  id?: number;
  productId?: number;
  stockItemId?: number | null;
  description?: string;
  imeiOrSerial?: string | null;
  quantity?: number;
  unitPricePaise: number;
  taxPercent?: number;
}

export interface UpdateInvoiceInput {
  invoiceId: number;
  customer: {
    name: string;
    phone: string;
    village?: string;
    district?: string;
    state?: string;
    pincode?: string;
  };
  paymentMode: 'cash' | 'upi' | 'card' | 'mixed' | 'emi';
  paymentDetails?: string | null;
  notes?: string;
  lines?: UpdateInvoiceLineInput[];
}

export interface InvoiceRecord {
  id: number;
  invoice_no: string;
  customer_id: number;
  customer_name: string | null;
  customer_phone: string | null;
  customer_address: string | null;
  customer_state: string | null;
  shop_gstin: string | null;
  invoice_date: string;
  subtotal: number;
  cgst: number;
  sgst: number;
  igst: number;
  discount: number;
  round_off: number;
  grand_total: number;
  payment_mode: 'cash' | 'upi' | 'card' | 'mixed' | 'emi';
  payment_details: string | null;
  notes: string | null;
  status: 'active' | 'cancelled';
  cancelled_reason: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface InvoiceItemRecord {
  id: number;
  invoice_id: number;
  product_id: number;
  stock_item_id: number | null;
  description: string;
  imei_or_serial: string | null;
  quantity: number;
  unit_price: number;
  tax_percent: number;
  taxable_value: number;
  tax_amount: number;
  line_total: number;
}

export interface CustomerWithStats extends CustomerItem {
  invoice_count: number;
  total_spent: number;
  last_purchase_date: string | null;
}

export interface CustomersQueryResult {
  rows: CustomerWithStats[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  totalCustomersAll: number;
  repeatBuyerCount: number;
  topCustomers: CustomerWithStats[];
}

export interface InvoiceShopSnapshot {
  shop_name: string;
  shop_address: string;
  shop_phone: string;
  shop_state: string;
  gstin: string;
  terms_text: string;
  bill_footer_note: string;
}

export interface InvoiceDetail {
  invoice: InvoiceRecord;
  items: InvoiceItemRecord[];
  summary: BillSummaryResult;
  shop: InvoiceShopSnapshot;
}

export interface SalesFilterInput {
  fromDate?: string;
  toDate?: string;
  paymentMode?: 'all' | 'cash' | 'upi' | 'card' | 'mixed' | 'emi';
  status?: 'all' | 'active' | 'cancelled';
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface SalesRow {
  id: number;
  invoice_no: string;
  invoice_date: string;
  customer_name: string | null;
  customer_phone: string | null;
  items_count: number;
  subtotal: number;
  cgst: number;
  sgst: number;
  igst: number;
  round_off: number;
  grand_total: number;
  payment_mode: 'cash' | 'upi' | 'card' | 'mixed' | 'emi';
  status: 'active' | 'cancelled';
  cancelled_reason: string | null;
}

export interface SalesDailyPoint {
  date: string;
  label: string;
  totalSalesPaise: number;
  billCount: number;
}

export interface SalesSummaryStats {
  totalSalesPaise: number;
  totalTaxPaise: number;
  billCount: number;
  phonesSold: number;
  bestSellingBrand: { name: string; unitsSold: number; revenuePaise: number } | null;
  dailySeries: SalesDailyPoint[];
}

export interface SalesQueryResult {
  rows: SalesRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  summary: SalesSummaryStats;
}

export interface AutoBackupEntry {
  fileName: string;
  filePath: string;
  sizeBytes: number;
  modifiedAt: string;
}

export interface StartupStatus {
  dbHealthy: boolean;
  dbError: string | null;
  dbPath: string;
  autoBackupDir: string;
  autoBackups: AutoBackupEntry[];
}

export interface ShopApi {
  system: {
    getAppInfo: () => Promise<AppInfo>;
    getStartupStatus: () => Promise<StartupStatus>;
  };
  backup: {
    getOverview: () => Promise<{
      autoBackupDir: string;
      autoBackups: AutoBackupEntry[];
      lastAutoBackupTime?: string | null;
    }>;
    backupNow: () => Promise<{ canceled: boolean; filePath: string | null }>;
    chooseRestoreFile: () => Promise<{
      canceled: boolean;
      filePath: string | null;
      valid: boolean;
      schemaVersion: number;
      error?: string;
    }>;
    selectDirectory: () => Promise<{ canceled: boolean; dirPath: string | null }>;
    setAutoBackupDir: (newDir: string) => Promise<string>;
    restoreFromFile: (
      backupFilePath: string
    ) => Promise<{ safetyCopyPath: string | null; schemaVersion: number }>;
    resetCorruptDb: () => Promise<{ safetyCopyPath: string | null }>;
  };
  categories: {
    list: () => Promise<CategoryItem[]>;
    create: (input: { name: string; type?: 'accessory' | 'other'; hasBrands?: boolean }) => Promise<CategoryItem>;
    archive: (categoryId: number) => Promise<void>;
    restore: (categoryId: number) => Promise<CategoryItem>;
  };
  brands: {
    listByCategory: (categoryId: number) => Promise<BrandItem[]>;
    create: (input: { categoryId: number; name: string }) => Promise<BrandItem>;
    archive: (brandId: number) => Promise<void>;
    restore: (brandId: number) => Promise<BrandItem>;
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
      quantity?: number;
      trackMode?: 'unit' | 'quantity';
    }) => Promise<ProductItem>;
    archive: (productId: number, force?: boolean) => Promise<void>;
    restore: (productId: number) => Promise<ProductItem>;
  };
  stock: {
    listByProduct: (productId: number) => Promise<StockItem[]>;
    update: (input: { id: number; imei1?: string; imei2?: string; serialNo?: string }) => Promise<StockItem>;
    delete: (stockItemId: number) => Promise<void>;
    restore: (input: {
      productId: number;
      imei1?: string | null;
      imei2?: string | null;
      serialNo?: string | null;
    }) => Promise<StockItem>;
  };
  customers: {
    listWithStats: (query?: string) => Promise<CustomerWithStats[]>;
    listPaginated: (params?: {
      query?: string;
      page?: number;
      pageSize?: number;
    }) => Promise<CustomersQueryResult>;
    findByPhone: (phone: string) => Promise<CustomerItem | null>;
    upsert: (input: {
      name: string;
      phone: string;
      village?: string;
      district?: string;
      state?: string;
      pincode?: string;
    }) => Promise<CustomerItem>;
    delete: (customerId: number) => Promise<{ id: number; deleted: boolean }>;
  };
  invoices: {
    issue: (input: IssueInvoiceInput) => Promise<InvoiceDetail>;
    update: (input: UpdateInvoiceInput) => Promise<InvoiceDetail>;
    getById: (invoiceId: number) => Promise<InvoiceDetail | null>;
    listSales: (filter: SalesFilterInput) => Promise<SalesQueryResult>;
    cancel: (input: { invoiceId: number; reason: string }) => Promise<InvoiceDetail>;
    delete: (invoiceId: number) => Promise<{
      deletedInvoiceNo: string;
      deletedCustomer: boolean;
      rolledBackCounter: boolean;
    }>;
    print: (invoiceId: number, pageSize?: 'half-a4' | 'a4' | 'a5' | 'letter') => Promise<{ printed: boolean; failureReason?: string }>;
    savePdf: (invoiceId: number, pageSize?: 'half-a4' | 'a4' | 'a5' | 'letter') => Promise<{ canceled: boolean; filePath: string | null }>;
    exportCsv: (filter: SalesFilterInput) => Promise<{
      canceled: boolean;
      filePath: string | null;
      rowCount: number;
    }>;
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
      default_payment_mode: 'cash' | 'upi' | 'card' | 'mixed' | 'emi';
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
