import { contextBridge, ipcRenderer } from 'electron';

const api = {
  system: {
    getAppInfo: () => ipcRenderer.invoke('system:getAppInfo'),
    getStartupStatus: () => ipcRenderer.invoke('system:getStartupStatus')
  },
  backup: {
    getOverview: () => ipcRenderer.invoke('backup:getOverview'),
    backupNow: () => ipcRenderer.invoke('backup:backupNow'),
    chooseRestoreFile: () => ipcRenderer.invoke('backup:chooseRestoreFile'),
    selectDirectory: () => ipcRenderer.invoke('backup:selectDirectory'),
    setAutoBackupDir: (newDir: string) => ipcRenderer.invoke('backup:setAutoBackupDir', newDir),
    restoreFromFile: (backupFilePath: string) =>
      ipcRenderer.invoke('backup:restoreFromFile', backupFilePath),
    resetCorruptDb: () => ipcRenderer.invoke('backup:resetCorruptDb')
  },
  categories: {
    list: () => ipcRenderer.invoke('categories:list'),
    create: (input: { name: string; type?: 'accessory' | 'other'; hasBrands?: boolean }) =>
      ipcRenderer.invoke('categories:create', input),
    archive: (categoryId: number) => ipcRenderer.invoke('categories:archive', categoryId),
    restore: (categoryId: number) => ipcRenderer.invoke('categories:restore', categoryId)
  },
  brands: {
    listByCategory: (categoryId: number) => ipcRenderer.invoke('brands:listByCategory', categoryId),
    create: (input: { categoryId: number; name: string }) => ipcRenderer.invoke('brands:create', input),
    archive: (brandId: number) => ipcRenderer.invoke('brands:archive', brandId),
    restore: (brandId: number) => ipcRenderer.invoke('brands:restore', brandId)
  },
  products: {
    listByCategory: (params: { categoryId: number; brandId?: number | null }) =>
      ipcRenderer.invoke('products:listByCategory', params),
    search: (query: string) => ipcRenderer.invoke('products:search', query),
    save: (input: unknown) => ipcRenderer.invoke('products:save', input),
    update: (input: unknown) => ipcRenderer.invoke('products:update', input),
    archive: (productId: number, force?: boolean) => ipcRenderer.invoke('products:archive', productId, force),
    restore: (productId: number) => ipcRenderer.invoke('products:restore', productId)
  },
  stock: {
    listByProduct: (productId: number) => ipcRenderer.invoke('stock:listByProduct', productId),
    update: (input: { id: number; imei1?: string; imei2?: string; serialNo?: string }) =>
      ipcRenderer.invoke('stock:update', input),
    delete: (stockItemId: number) => ipcRenderer.invoke('stock:delete', stockItemId),
    restore: (input: { productId: number; imei1?: string | null; imei2?: string | null; serialNo?: string | null }) =>
      ipcRenderer.invoke('stock:restore', input)
  },
  customers: {
    listWithStats: (query?: string) => ipcRenderer.invoke('customers:listWithStats', query),
    listPaginated: (params?: { query?: string; page?: number; pageSize?: number }) =>
      ipcRenderer.invoke('customers:listPaginated', params),
    findByPhone: (phone: string) => ipcRenderer.invoke('customers:findByPhone', phone),
    upsert: (input: unknown) => ipcRenderer.invoke('customers:upsert', input),
    delete: (customerId: number) => ipcRenderer.invoke('customers:delete', customerId)
  },
  invoices: {
    issue: (input: unknown) => ipcRenderer.invoke('invoices:issue', input),
    update: (input: unknown) => ipcRenderer.invoke('invoices:update', input),
    getById: (invoiceId: number) => ipcRenderer.invoke('invoices:getById', invoiceId),
    listSales: (filter: unknown) => ipcRenderer.invoke('invoices:listSales', filter),
    cancel: (input: { invoiceId: number; reason: string }) => ipcRenderer.invoke('invoices:cancel', input),
    delete: (invoiceId: number) => ipcRenderer.invoke('invoices:delete', invoiceId),
    print: (invoiceId: number, pageSize?: string) => ipcRenderer.invoke('invoices:print', invoiceId, pageSize),
    savePdf: (invoiceId: number, pageSize?: string) => ipcRenderer.invoke('invoices:savePdf', invoiceId, pageSize),
    exportCsv: (filter: unknown) => ipcRenderer.invoke('invoices:exportCsv', filter)
  },
  settings: {
    getAll: () => ipcRenderer.invoke('settings:getAll'),
    save: (input: unknown) => ipcRenderer.invoke('settings:save', input),
    getLogoDataUrl: () => ipcRenderer.invoke('settings:getLogoDataUrl'),
    uploadLogo: () => ipcRenderer.invoke('settings:uploadLogo'),
    removeLogo: () => ipcRenderer.invoke('settings:removeLogo')
  }
};

contextBridge.exposeInMainWorld('api', api);
