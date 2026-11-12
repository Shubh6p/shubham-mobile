import { useEffect, useState } from 'react';
import { Boxes, Smartphone, Tag, Zap } from 'lucide-react';
import type { BrandItem, CategoryItem } from '../../types/api';

export function InventoryPage() {
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [brands, setBrands] = useState<BrandItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadSeedData() {
      try {
        setLoading(true);
        const cats = await window.api.categories.list();
        setCategories(cats);

        const mobileCategory = cats.find((c) => c.has_brands === 1);
        if (mobileCategory) {
          const mobileBrands = await window.api.brands.listByCategory(mobileCategory.id);
          setBrands(mobileBrands);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load inventory data.');
      } finally {
        setLoading(false);
      }
    }
    void loadSeedData();
  }, []);

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
        Loading inventory categories...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Inventory</h1>
          <p className="mt-1 text-sm text-slate-500">
            Categories and seeded mobile brands loaded from local SQLite database.
          </p>
        </div>
      </div>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
          Categories ({categories.length})
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {categories.map((cat) => {
            const Icon = cat.type === 'phone' ? Smartphone : cat.type === 'accessory' ? Zap : Boxes;
            return (
              <div
                key={cat.id}
                className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="flex items-center gap-3.5">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900">{cat.name}</p>
                    <p className="text-xs capitalize text-slate-500">{cat.type}</p>
                  </div>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                  {cat.stock_count} in stock
                </span>
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
          Seeded Mobile Phone Brands ({brands.length})
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {brands.map((brand) => (
            <div
              key={brand.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
            >
              <div className="flex items-center gap-2 text-slate-800">
                <Tag className="h-4 w-4 text-indigo-600" />
                <span className="font-medium">{brand.name}</span>
              </div>
              <span className="mt-2 text-xs text-slate-500">{brand.stock_count} units</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

