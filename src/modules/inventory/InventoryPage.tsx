import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Boxes,
  ChevronLeft,
  ChevronRight,
  FolderPlus,
  Plus,
  Search,
  Smartphone,
  Tag,
  Trash2,
  X,
  Zap
} from 'lucide-react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ProductForm } from '../../components/ProductForm';
import { StockBadge } from '../../components/StockBadge';
import { getErrorMessage } from '../../lib/errors';
import { formatInr } from '../../lib/money';
import { useToastStore } from '../../stores/toastStore';
import type {
  BrandItem,
  CategoryItem,
  InventorySearchItem,
  ProductItem,
  StockItem
} from '../../types/api';
import { AddBrandModal } from './AddBrandModal';
import { AddCategoryModal } from './AddCategoryModal';
import { EditProductModal } from './EditProductModal';
import { EditStockItemModal } from './EditStockItemModal';
import { ProductTable } from './ProductTable';

export function InventoryPage({ onOpenInvoice }: { onOpenInvoice?: (invoiceId: number) => void }) {
  const showToast = useToastStore((s) => s.showToast);

  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [brands, setBrands] = useState<BrandItem[]>([]);
  const [selectedBrandId, setSelectedBrandId] = useState<number | null>(null);
  const [products, setProducts] = useState<ProductItem[]>([]);

  const selectedCategory = useMemo(
    () => categories.find((c) => c.id === selectedCategoryId) ?? null,
    [categories, selectedCategoryId]
  );
  const selectedBrand = useMemo(
    () => brands.find((b) => b.id === selectedBrandId) ?? null,
    [brands, selectedBrandId]
  );
  const [defaultTaxPercent, setDefaultTaxPercent] = useState<number>(18);
  const [loading, setLoading] = useState(true);
  const [hideOutOfStock, setHideOutOfStock] = useState(false);
  const [productPage, setProductPage] = useState(1);
  const INVENTORY_PAGE_SIZE = 50;

  // Global Search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<InventorySearchItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [highlightProductId, setHighlightProductId] = useState<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Modals
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [showAddBrand, setShowAddBrand] = useState(false);
  const [showProductForm, setShowProductForm] = useState(false);
  const [prefillProduct, setPrefillProduct] = useState<ProductItem | null>(null);
  const [editingProduct, setEditingProduct] = useState<ProductItem | null>(null);
  const [editingStock, setEditingStock] = useState<{ item: StockItem; isPhone: boolean } | null>(null);
  const [confirmArchiveCategory, setConfirmArchiveCategory] = useState<CategoryItem | null>(null);
  const [confirmArchiveBrand, setConfirmArchiveBrand] = useState<BrandItem | null>(null);

  const loadCategories = useCallback(async () => {
    const [cats, settings] = await Promise.all([
      window.api.categories.list(),
      window.api.settings.getAll()
    ]);
    setCategories(cats);
    const parsedTax = Number.parseFloat(settings.default_tax_percent ?? '18');
    if (Number.isFinite(parsedTax)) {
      setDefaultTaxPercent(parsedTax);
    }
    return cats;
  }, []);

  const loadCurrentView = useCallback(async () => {
    setLoading(true);
    try {
      const cats = await loadCategories();

      if (selectedCategoryId !== null) {
        const refreshedCat = cats.find((c) => c.id === selectedCategoryId) ?? null;
        if (!refreshedCat) {
          setSelectedCategoryId(null);
          setSelectedBrandId(null);
          setProducts([]);
          setBrands([]);
          return;
        }

        if (refreshedCat.has_brands === 1) {
          const brandList = await window.api.brands.listByCategory(refreshedCat.id);
          setBrands(brandList);
          if (selectedBrandId !== null) {
            const refreshedBrand = brandList.find((b) => b.id === selectedBrandId) ?? null;
            if (refreshedBrand) {
              const prods = await window.api.products.listByCategory({
                categoryId: refreshedCat.id,
                brandId: refreshedBrand.id
              });
              setProducts(prods);
            } else {
              setSelectedBrandId(null);
              setProducts([]);
            }
          } else {
            setProducts([]);
          }
        } else {
          setBrands([]);
          if (selectedBrandId !== null) {
            setSelectedBrandId(null);
          }
          const prods = await window.api.products.listByCategory({ categoryId: refreshedCat.id });
          setProducts(prods);
        }
      } else {
        setBrands([]);
        setProducts([]);
      }
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [loadCategories, selectedBrandId, selectedCategoryId, showToast]);

  useEffect(() => {
    void loadCurrentView();
  }, [loadCurrentView]);

  // Debounced live global search across products, IMEIs, and S/Ns
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    setSearching(true);
    const timer = window.setTimeout(() => {
      window.api.products
        .search(trimmed)
        .then((rows) => setSearchResults(rows))
        .catch((err) => showToast(getErrorMessage(err), 'error'))
        .finally(() => setSearching(false));
    }, 150);

    return () => window.clearTimeout(timer);
  }, [searchQuery, showToast]);

  const handleOpenSearchResult = async (item: InventorySearchItem) => {
    const cat = categories.find((c) => c.id === item.category_id);
    if (!cat) return;

    setSearchQuery('');
    setSearchResults([]);
    setHighlightProductId(item.id);
    setSelectedCategoryId(cat.id);

    if (cat.has_brands === 1 && item.brand_id) {
      setSelectedBrandId(item.brand_id);
    } else {
      setSelectedBrandId(null);
    }
  };

  const handleArchiveCategory = async () => {
    if (!confirmArchiveCategory) return;
    const archived = confirmArchiveCategory;
    try {
      await window.api.categories.archive(archived.id);
      setConfirmArchiveCategory(null);
      await loadCurrentView();
      showToast(`Category "${archived.name}" hidden`, 'success', {
        durationMs: 5000,
        actionLabel: 'Undo',
        onAction: async () => {
          await window.api.categories.restore(archived.id);
          await loadCurrentView();
          showToast(`Restored category "${archived.name}"`, 'info');
        }
      });
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
      setConfirmArchiveCategory(null);
    }
  };

  const handleArchiveBrand = async () => {
    if (!confirmArchiveBrand) return;
    const archived = confirmArchiveBrand;
    try {
      await window.api.brands.archive(archived.id);
      setConfirmArchiveBrand(null);
      await loadCurrentView();
      showToast(`Brand "${archived.name}" hidden`, 'success', {
        durationMs: 5000,
        actionLabel: 'Undo',
        onAction: async () => {
          await window.api.brands.restore(archived.id);
          await loadCurrentView();
          showToast(`Restored brand "${archived.name}"`, 'info');
        }
      });
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
      setConfirmArchiveBrand(null);
    }
  };

  const openAddProductModal = (productToPrefill: ProductItem | null = null) => {
    setPrefillProduct(productToPrefill);
    setShowProductForm(true);
  };

  const isBrandGridView = selectedCategory !== null && selectedCategory.has_brands === 1 && selectedBrand === null;
  const isProductListView =
    selectedCategory !== null && (selectedCategory.has_brands === 0 || selectedBrand !== null);

  const displayedProducts = useMemo(() => {
    const baseList = hideOutOfStock ? products.filter((p) => p.stock_count > 0) : products;
    const q = searchQuery.trim().toLowerCase();
    if (!isProductListView || !q) return baseList;

    const matchedIdsFromSearch = new Set(searchResults.map((item) => item.id));
    const brandName = selectedBrand?.name?.trim().toLowerCase() ?? '';

    return baseList.filter((p) => {
      if (p.stock_count <= 0) return false;
      const nameLower = p.name.trim().toLowerCase();
      const fullName = brandName ? `${brandName} ${nameLower}` : nameLower;
      if (nameLower.startsWith(q) || fullName.startsWith(q)) {
        return true;
      }
      // Also allow matching by IMEI or serial number via searchResults
      if (/^\d{4,}$/.test(q) || matchedIdsFromSearch.has(p.id)) {
        const hit = searchResults.find((r) => r.id === p.id);
        if (hit && (hit.matched_imei1 || hit.matched_serial_no)) {
          return true;
        }
      }
      return false;
    });
  }, [hideOutOfStock, isProductListView, products, searchQuery, searchResults, selectedBrand]);

  useEffect(() => {
    setProductPage(1);
  }, [selectedCategoryId, selectedBrandId, searchQuery, hideOutOfStock]);

  const totalProductPages = Math.max(1, Math.ceil(displayedProducts.length / INVENTORY_PAGE_SIZE));
  const safeProductPage = Math.min(productPage, totalProductPages);
  const paginatedProducts = useMemo(() => {
    const start = (safeProductPage - 1) * INVENTORY_PAGE_SIZE;
    return displayedProducts.slice(start, start + INVENTORY_PAGE_SIZE);
  }, [displayedProducts, safeProductPage]);

  return (
    <div className="space-y-6">
      {/* Header + Global Search */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <button
              type="button"
              onClick={() => {
                setSelectedCategoryId(null);
                setSelectedBrandId(null);
                setHighlightProductId(null);
              }}
              className={`font-medium transition-colors ${
                selectedCategory ? 'text-teal-600 hover:underline' : 'text-slate-900'
              }`}
            >
              Inventory
            </button>
            {selectedCategory && (
              <>
                <span>/</span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedBrandId(null);
                    setHighlightProductId(null);
                  }}
                  className={`font-medium transition-colors ${
                    selectedBrand ? 'text-teal-600 hover:underline' : 'text-slate-900'
                  }`}
                >
                  {selectedCategory.name}
                </button>
              </>
            )}
            {selectedBrand && (
              <>
                <span>/</span>
                <span className="font-medium text-slate-900">{selectedBrand.name}</span>
              </>
            )}
          </div>

          <h1 className="mt-1 text-2xl font-semibold text-slate-900">
            {selectedBrand
              ? `${selectedBrand.name} — ${selectedCategory?.name}`
              : selectedCategory
                ? selectedCategory.name
                : 'Inventory'}
          </h1>
        </div>

        <div className="relative w-full lg:w-96">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search products, IMEI, or S/N..."
            className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-9 pl-10 text-sm text-slate-900 shadow-xs focus:border-teal-500 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSearchResults([]);
              }}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}

          {!isProductListView && searchQuery.trim().length > 0 && (
            <div className="absolute right-0 left-0 z-30 mt-2 max-h-80 overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl">
              {searching ? (
                <p className="p-4 text-sm text-slate-500">Searching...</p>
              ) : searchResults.length === 0 ? (
                <p className="p-4 text-sm text-slate-500">No matching products, IMEIs, or serial numbers.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {searchResults.map((item, idx) => (
                    <li key={`${item.id}-${item.matched_stock_item_id ?? idx}`}>
                      <button
                        type="button"
                        onClick={() => void handleOpenSearchResult(item)}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900">
                            {[item.brand_name, item.name, item.colour].filter(Boolean).join(' ')}
                          </p>
                          <p className="text-xs text-slate-500">
                            {item.category_name}
                            {item.matched_imei1 ? ` • IMEI: ${item.matched_imei1}` : ''}
                            {item.matched_serial_no ? ` • S/N: ${item.matched_serial_no}` : ''}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-sm font-semibold text-slate-900">{formatInr(item.price)}</p>
                          <StockBadge count={item.stock_count} lowStockLimit={item.low_stock_limit} />
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Category Home */}
      {selectedCategory === null && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((cat) => {
            const Icon = cat.type === 'phone' ? Smartphone : cat.type === 'accessory' ? Zap : Boxes;
            return (
              <div
                key={cat.id}
                onClick={() => {
                  setHighlightProductId(null);
                  setSelectedCategoryId(cat.id);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedCategoryId(cat.id);
                  }
                }}
                className="group relative flex cursor-pointer items-center justify-between rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-teal-300 hover:shadow-lg"
              >
                <div className="flex items-center gap-4">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-teal-50 text-teal-600 transition-all duration-200 group-hover:scale-105 group-hover:bg-gradient-to-br group-hover:from-teal-600 group-hover:to-emerald-600 group-hover:text-white group-hover:shadow-md">
                    <Icon className="h-6 w-6" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">{cat.name}</h2>
                    <p className="text-xs capitalize text-slate-500">
                      {cat.has_brands === 1 ? 'Brand → Model flow' : `${cat.type} items`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                    {cat.stock_count} in stock
                  </span>
                  {cat.is_system === 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmArchiveCategory(cat);
                      }}
                      title="Hide custom category"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => setShowAddCategory(true)}
            className="flex items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-6 text-sm font-semibold text-slate-600 transition-colors hover:border-teal-400 hover:bg-teal-50/40 hover:text-teal-700"
          >
            <FolderPlus className="h-5 w-5" />
            <span>+ Add New Category</span>
          </button>
        </div>
      )}

      {/* Brand Grid (for Mobile Phones or custom categories with Has Brands) */}
      {isBrandGridView && selectedCategory && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setSelectedCategoryId(null)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>All Categories</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {brands.map((brand) => (
              <div
                key={brand.id}
                onClick={() => {
                  setHighlightProductId(null);
                  setSelectedBrandId(brand.id);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedBrandId(brand.id);
                  }
                }}
                className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-teal-300 hover:shadow-lg"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-600 transition-all duration-200 group-hover:scale-105 group-hover:bg-gradient-to-br group-hover:from-teal-600 group-hover:to-emerald-600 group-hover:text-white group-hover:shadow-sm">
                      <Tag className="h-4 w-4" />
                    </div>
                    <span className="font-semibold text-slate-900">{brand.name}</span>
                  </div>
                  {brand.product_count === 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmArchiveBrand(brand);
                      }}
                      title="Hide empty brand"
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <p className="mt-4 text-xs font-medium text-slate-500">{brand.stock_count} units in stock</p>
              </div>
            ))}

            <button
              type="button"
              onClick={() => setShowAddBrand(true)}
              className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-5 text-sm font-semibold text-slate-600 transition-colors hover:border-teal-400 hover:bg-teal-50/40 hover:text-teal-700"
            >
              <Plus className="h-5 w-5" />
              <span>+ Add Brand</span>
            </button>
          </div>
        </div>
      )}

      {/* Brand Detail or Accessory/Other Product List */}
      {isProductListView && selectedCategory && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                if (selectedBrand) {
                  setSelectedBrandId(null);
                } else {
                  setSelectedCategoryId(null);
                }
                setHighlightProductId(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>{selectedBrand ? `All ${selectedCategory.name} Brands` : 'All Categories'}</span>
            </button>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={hideOutOfStock}
                  onChange={(e) => setHideOutOfStock(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                />
                <span>Hide Out of Stock</span>
              </label>

              <button
                type="button"
                onClick={() => openAddProductModal(null)}
                className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs hover:bg-teal-700"
              >
                <Plus className="h-4 w-4" />
                <span>{selectedCategory.type === 'phone' ? '+ Add Phone' : '+ Add New'}</span>
              </button>
            </div>
          </div>

          {loading ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
              Loading products...
            </div>
          ) : products.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-600">
                {selectedCategory.type === 'phone' ? (
                  <Smartphone className="h-6 w-6" />
                ) : (
                  <Boxes className="h-6 w-6" />
                )}
              </div>
              <h3 className="mt-4 text-base font-semibold text-slate-900">
                {selectedCategory.type === 'phone'
                  ? `No ${selectedBrand?.name ?? ''} phones yet`
                  : `No items in ${selectedCategory.name} yet`}
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                {selectedCategory.type === 'phone'
                  ? 'Add the first phone with its IMEI and selling price.'
                  : 'Add your first product with serial number or quantity tracking.'}
              </p>
              <button
                type="button"
                onClick={() => openAddProductModal(null)}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
              >
                <Plus className="h-4 w-4" />
                <span>{selectedCategory.type === 'phone' ? 'Add First Phone' : 'Add First Item'}</span>
              </button>
            </div>
          ) : displayedProducts.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
              <p className="text-sm font-medium text-slate-700">
                No in-stock items starting with &ldquo;{searchQuery.trim()}&rdquo;
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="mt-3 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Clear Search
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <ProductTable
                products={paginatedProducts}
                isPhoneView={selectedCategory.type === 'phone'}
                onAddStockToProduct={(p) => openAddProductModal(p)}
                onEditProduct={(p) => setEditingProduct(p)}
                onEditStockItem={(item, isPhone) => setEditingStock({ item, isPhone })}
                onRefresh={() => void loadCurrentView()}
                onOpenInvoice={onOpenInvoice}
                highlightProductId={highlightProductId}
              />

              {displayedProducts.length > INVENTORY_PAGE_SIZE && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 shadow-xs">
                  <span>
                    Showing {(safeProductPage - 1) * INVENTORY_PAGE_SIZE + 1}–
                    {Math.min(safeProductPage * INVENTORY_PAGE_SIZE, displayedProducts.length)} of{' '}
                    {displayedProducts.length} products
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={safeProductPage <= 1}
                      onClick={() => setProductPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      <span>Prev</span>
                    </button>
                    <span className="font-medium text-slate-800">
                      Page {safeProductPage} of {totalProductPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeProductPage >= totalProductPages}
                      onClick={() => setProductPage((p) => Math.min(totalProductPages, p + 1))}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <span>Next</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Modals */}
      <AddCategoryModal
        open={showAddCategory}
        onClose={() => setShowAddCategory(false)}
        onCreated={() => void loadCurrentView()}
      />

      {selectedCategory && (
        <AddBrandModal
          open={showAddBrand}
          categoryId={selectedCategory.id}
          categoryName={selectedCategory.name}
          onClose={() => setShowAddBrand(false)}
          onCreated={() => void loadCurrentView()}
        />
      )}

      {selectedCategory && (
        <ProductForm
          open={showProductForm}
          onClose={() => {
            setShowProductForm(false);
            setPrefillProduct(null);
          }}
          onSaved={() => void loadCurrentView()}
          categories={categories}
          initialCategoryId={selectedCategory.id}
          initialBrandId={selectedBrand?.id ?? null}
          lockCategoryAndBrand={true}
          initialProduct={prefillProduct}
          defaultTaxPercent={defaultTaxPercent}
        />
      )}

      <EditProductModal
        open={Boolean(editingProduct)}
        product={editingProduct}
        onClose={() => setEditingProduct(null)}
        onUpdated={() => void loadCurrentView()}
      />

      <EditStockItemModal
        open={Boolean(editingStock)}
        item={editingStock?.item ?? null}
        isPhone={editingStock?.isPhone ?? true}
        onClose={() => setEditingStock(null)}
        onUpdated={() => void loadCurrentView()}
      />

      <ConfirmDialog
        open={Boolean(confirmArchiveCategory)}
        title="Hide Category"
        message={`Hide category "${confirmArchiveCategory?.name ?? ''}"? Categories with active products cannot be hidden.`}
        confirmLabel="Hide Category"
        onConfirm={() => void handleArchiveCategory()}
        onCancel={() => setConfirmArchiveCategory(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmArchiveBrand)}
        title="Hide Brand"
        message={`Hide brand "${confirmArchiveBrand?.name ?? ''}"?`}
        confirmLabel="Hide Brand"
        onConfirm={() => void handleArchiveBrand()}
        onCancel={() => setConfirmArchiveBrand(null)}
      />
    </div>
  );
}
