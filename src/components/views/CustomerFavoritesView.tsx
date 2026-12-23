import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  Heart,
  Package,
  RefreshCw,
  ShoppingCart,
  Store,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  addCartItem,
  listCustomerFavorites,
  removeFavoriteProduct,
  removeFavoriteShop,
} from '../../lib/customerApi';
import { formatRWF } from '../../lib/format';
import type { MarketplaceShop } from '../../types/customer';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { EmptyState } from '../ui/EmptyState';
import { PageHeader } from '../ui/PageHeader';

interface FavoriteProductItem {
  id: string;
  owner_type: 'official_store' | 'merchant';
  name: string;
  price_rwf: number;
  compare_at_price_rwf: number | null;
  stock_quantity: number;
  is_active: boolean;
  primary_image_url: string | null;
}

export function CustomerFavoritesView() {
  const { authSession, language, refreshCartCount, setActiveRoute, t } = useApp();
  const accessToken = authSession?.access_token ?? '';

  const [products, setProducts] = useState<FavoriteProductItem[]>([]);
  const [shops, setShops] = useState<MarketplaceShop[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    const res = await listCustomerFavorites(accessToken);
    if (res.error) setError(res.error);
    setProducts(res.data?.products ?? []);
    setShops(res.data?.shops ?? []);
    setLoading(false);
  }, [accessToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRemoveProduct = async (productId: string) => {
    if (!accessToken) return;
    const res = await removeFavoriteProduct(accessToken, productId);
    if (res.error) {
      setError(res.error);
      return;
    }
    setProducts((prev) => prev.filter((p) => p.id !== productId));
  };

  const handleRemoveShop = async (shopId: string) => {
    if (!accessToken) return;
    const res = await removeFavoriteShop(accessToken, shopId);
    if (res.error) {
      setError(res.error);
      return;
    }
    setShops((prev) => prev.filter((s) => s.id !== shopId));
  };

  const handleAddToCart = async (product: FavoriteProductItem) => {
    if (!accessToken) return;
    const res = await addCartItem(accessToken, product.id, 1);
    if (res.error) {
      setError(res.error);
      return;
    }
    setNotice(`${product.name} — ${t('cust.addedToCart')}.`);
    void refreshCartCount();
  };

  const openInMarketplace = (kind: 'product' | 'shop', id: string) => {
    try {
      if (kind === 'product') sessionStorage.setItem('eduka_open_product_id', id);
      else sessionStorage.setItem('eduka_open_shop_id', id);
    } catch {
      // ignore
    }
    setActiveRoute('marketplace');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('cust.favorites.title')}
        description={t('cust.favorites.desc')}
        actions={
          <Button variant="secondary" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t('common.refresh')}
          </Button>
        }
      />

      {notice && (
        <div className="rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 text-sm text-[#15803D] dark:border-[#14532D] dark:bg-[#0F2A22] dark:text-[#4ADE80]">
          {notice}
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <Card>
          <p className="py-12 text-center text-sm text-[#6B7280] dark:text-[#9CA3AF]">
            {t('common.loading')}
          </p>
        </Card>
      ) : products.length === 0 && shops.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Heart className="h-5 w-5" />}
            title={t('cust.favorites.emptyTitle')}
            description={t('cust.favorites.emptyDesc')}
            actionLabel={t('nav.marketplace')}
            onAction={() => setActiveRoute('marketplace')}
          />
        </Card>
      ) : (
        <div className="space-y-6">
          {products.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-base font-semibold text-[#111827] dark:text-[#F3F4F6]">
                Products ({products.length})
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {products.map((prod) => (
                  <Card key={prod.id} padding="sm" className="flex flex-col gap-3">
                    <button
                      type="button"
                      onClick={() => openInMarketplace('product', prod.id)}
                      className="block aspect-[4/3] w-full cursor-pointer overflow-hidden rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] dark:border-[#272A30] dark:bg-[#131416]"
                    >
                      {prod.primary_image_url ? (
                        <img
                          src={prod.primary_image_url}
                          alt={prod.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[#9CA3AF]">
                          <Package className="h-6 w-6" />
                        </div>
                      )}
                    </button>
                    <div className="space-y-1">
                      <p className="flex items-center gap-1 text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                        {prod.owner_type === 'official_store' ? (
                          <span className="inline-flex items-center gap-1 text-[#0D6E52] dark:text-[#2CA580]">
                            <BadgeCheck className="h-3.5 w-3.5" />
                            E-Duka Official Store
                          </span>
                        ) : (
                          'Merchant'
                        )}
                      </p>
                      <button
                        type="button"
                        onClick={() => openInMarketplace('product', prod.id)}
                        className="line-clamp-2 cursor-pointer text-left text-sm font-semibold text-[#111827] hover:text-[#0D6E52] dark:text-[#F3F4F6]"
                      >
                        {prod.name}
                      </button>
                      <p className="font-mono text-sm font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                        {formatRWF(prod.price_rwf, language)}
                      </p>
                    </div>
                    <div className="mt-auto flex items-center gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={!prod.is_active || prod.stock_quantity <= 0}
                        onClick={() => void handleAddToCart(prod)}
                        className="flex-1"
                      >
                        <ShoppingCart className="h-3.5 w-3.5" />
                        {prod.stock_quantity <= 0 ? t('cust.outOfStock') : t('cust.addToCart')}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleRemoveProduct(prod.id)}
                        aria-label="Remove favorite"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            </section>
          )}

          {shops.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-base font-semibold text-[#111827] dark:text-[#F3F4F6]">
                Shops ({shops.length})
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {shops.map((shop) => (
                  <Card key={shop.id} padding="sm" className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => openInMarketplace('shop', shop.id)}
                      className="min-w-0 flex-1 cursor-pointer text-left"
                    >
                      <p className="flex items-center gap-1.5 text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                        <Store className="h-4 w-4 shrink-0 text-[#0D6E52] dark:text-[#2CA580]" />
                        <span className="truncate">{shop.name}</span>
                      </p>
                      <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                        {shop.is_official ? 'Official Store' : 'Merchant'} · {shop.district}
                      </p>
                    </button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleRemoveShop(shop.id)}
                      aria-label="Remove favorite shop"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </Card>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
