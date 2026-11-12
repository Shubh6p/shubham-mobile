interface StockBadgeProps {
  count: number;
  lowStockLimit: number;
}

export function StockBadge({ count, lowStockLimit }: StockBadgeProps) {
  if (count <= 0) {
    return (
      <span className="inline-flex items-center rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
        Out of stock
      </span>
    );
  }
  if (count <= lowStockLimit) {
    return (
      <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
        Low stock ({count})
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
      {count} in stock
    </span>
  );
}

