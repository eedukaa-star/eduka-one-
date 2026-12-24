import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Check,
  Flag,
  Heart,
  MapPin,
  Minus,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  Star,
  Store,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  addCartItem,
  addFavoriteProduct,
  addFavoriteShop,
  deleteProductReview,
  getMarketplaceHome,
  getMarketplaceProductDetail,
  getMarketplaceProducts,
  getMarketplaceShopDetail,
  listCustomerFavorites,
  removeFavoriteProduct,
  removeFavoriteShop,
  reportProductReview,
  submitProductReview,
} from '../../lib/customerApi';
import { formatDate, formatRWF } from '../../lib/format';
import type {
  MarketplaceCategory,
  MarketplaceProduct,
  MarketplaceShop,
  ProductReviewRecord,
} from '../../types/customer';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Dialog } from '../ui/Dialog';
import { EmptyState } from '../ui/EmptyState';
import { PageHeader } from '../ui/PageHeader';

function ProductImageBox({
  src,
  alt,
  aspect = 'aspect-[4/3]',
}: {
  src: string | null;
  alt: string;
  aspect?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  return (
    <div
      className={`relative w-full overflow-hidden rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] dark:border-[#272A30] dark:bg-[#131416] ${aspect}`}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-[#9CA3AF] dark:text-[#6B7280]">
          <Package className="h-7 w-7 stroke-[1.5]" aria-hidden="true" />
          <span className="text-[11px] font-medium">E-Duka</span>
        </div>
      )}
    </div>
  );
}

function stockText(product: MarketplaceProduct, language: 'en' | 'rw') {
  if (product.stock_quantity <= 0) {
    return {
      label: language === 'rw' ? 'Byashize' : 'Out of stock',
      className: 'text-[#B91C1C] dark:text-[#F87171]',
    };
  }
  if (product.stock_quantity <= product.low_stock_threshold) {
    return {
      label:
        language === 'rw'
          ? `Hasigaye ${product.stock_quantity}`
          : `${product.stock_quantity} left`,
      className: 'text-[#B45309] dark:text-[#FBBF24]',
    };
  }
  return {
    label: language === 'rw' ? 'Birahari' : 'In stock',
    className: 'text-[#0D6E52] dark:text-[#2CA580]',
  };
}

interface MarketplaceViewProps {
  mode: 'marketplace' | 'official_store';
}

export function MarketplaceView({ mode }: MarketplaceViewProps) {
  const {
    authSession,
    authUser,
    language,
    openAuth,
    consumePendingAuthAction,
    refreshCartCount,
    setActiveRoute,
    t,
  } = useApp();
  const accessToken = authSession?.access_token ?? '';

  const [subView, setSubView] = useState<'browse' | 'product' | 'shop'>('browse');
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [selectedShopId, setSelectedShopId] = useState<string | null>(null);

  // Browse / Home data
  const [categories, setCategories] = useState<MarketplaceCategory[]>([]);
  const [featured, setFeatured] = useState<MarketplaceProduct[]>([]);
  const [popular, setPopular] = useState<MarketplaceProduct[]>([]);
  const [recent, setRecent] = useState<MarketplaceProduct[]>([]);
  const [officialStore, setOfficialStore] = useState<MarketplaceShop | null>(null);
  const [officialProducts, setOfficialProducts] = useState<MarketplaceProduct[]>([]);
  const [shops, setShops] = useState<MarketplaceShop[]>([]);
  const [products, setProducts] = useState<MarketplaceProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [ownerFilter, setOwnerFilter] = useState<'' | 'official_store' | 'merchant'>(
    mode === 'official_store' ? 'official_store' : ''
  );
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sort, setSort] = useState<'newest' | 'popular' | 'price_asc' | 'price_desc'>('newest');

  // Favorites
  const [favProductIds, setFavProductIds] = useState<Set<string>>(new Set());
  const [favShopIds, setFavShopIds] = useState<Set<string>>(new Set());

  // Feedback
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [addedId, setAddedId] = useState<string | null>(null);

  // Product detail state
  const [pdpLoading, setPdpLoading] = useState(false);
  const [pdpProduct, setPdpProduct] = useState<MarketplaceProduct | null>(null);
  const [pdpShop, setPdpShop] = useState<MarketplaceShop | null>(null);
  const [pdpReviews, setPdpReviews] = useState<ProductReviewRecord[]>([]);
  const [pdpRelated, setPdpRelated] = useState<MarketplaceProduct[]>([]);
  const [pdpImageIdx, setPdpImageIdx] = useState(0);
  const [pdpQty, setPdpQty] = useState(1);

  // Review form
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);

  // Report review dialog
  const [reportingReviewId, setReportingReviewId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState<
    'spam' | 'harassment' | 'misleading' | 'inappropriate' | 'other'
  >('inappropriate');
  const [reportDetails, setReportDetails] = useState('');
  const [reportBusy, setReportBusy] = useState(false);

  // Shop detail state
  const [shopLoading, setShopLoading] = useState(false);
  const [shopDetail, setShopDetail] = useState<MarketplaceShop | null>(null);
  const [shopProducts, setShopProducts] = useState<MarketplaceProduct[]>([]);

  // Reset owner filter when switching between Marketplace and Official Store routes
  useEffect(() => {
    setOwnerFilter(mode === 'official_store' ? 'official_store' : '');
    setSubView('browse');
    setSelectedProductId(null);
    setSelectedShopId(null);
  }, [mode]);

  // Support handoff from Favorites view
  useEffect(() => {
    try {
      const pendingProduct = sessionStorage.getItem('eduka_open_product_id');
      const pendingShop = sessionStorage.getItem('eduka_open_shop_id');
      if (pendingProduct) {
        sessionStorage.removeItem('eduka_open_product_id');
        setSelectedProductId(pendingProduct);
        setSubView('product');
      } else if (pendingShop) {
        sessionStorage.removeItem('eduka_open_shop_id');
        setSelectedShopId(pendingShop);
        setSubView('shop');
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const loadFavorites = useCallback(async () => {
    if (!accessToken) {
      setFavProductIds(new Set());
      setFavShopIds(new Set());
      return;
    }
    const res = await listCustomerFavorites(accessToken);
    if (res.data) {
      setFavProductIds(new Set(res.data.favoriteProductIds ?? []));
      setFavShopIds(new Set(res.data.favoriteShopIds ?? []));
    }
  }, [accessToken]);

  useEffect(() => {
    void loadFavorites();
  }, [loadFavorites]);

  // Replay pending protected marketplace action after guest signs in
  useEffect(() => {
    if (!accessToken) return;
    const pending = consumePendingAuthAction();
    if (!pending || !pending.action) return;
    if (pending.route !== mode) return;

    const run = async () => {
      if (pending.action === 'add_to_cart' && pending.productId) {
        const res = await addCartItem(accessToken, pending.productId, pending.quantity ?? 1);
        if (res.error) {
          setNotice({ type: 'error', text: res.error });
        } else {
          setNotice({ type: 'success', text: `${t('cust.addedToCart')}.` });
          void refreshCartCount();
        }
      } else if (pending.action === 'favorite_product' && pending.productId) {
        const res = await addFavoriteProduct(accessToken, pending.productId);
        if (!res.error) {
          setFavProductIds((prev) => new Set(prev).add(pending.productId!));
        }
      } else if (pending.action === 'favorite_shop' && pending.shopId) {
        const res = await addFavoriteShop(accessToken, pending.shopId);
        if (!res.error) {
          setFavShopIds((prev) => new Set(prev).add(pending.shopId!));
        }
      }
    };
    void run();
  }, [accessToken, consumePendingAuthAction, mode, refreshCartCount, t]);

  const loadHomeAndCatalog = useCallback(async () => {
    setLoading(true);
    setError(null);
    const effectiveOwner = mode === 'official_store' ? 'official_store' : ownerFilter;
    const [homeRes, productsRes] = await Promise.all([
      getMarketplaceHome(),
      getMarketplaceProducts({
        q: query || undefined,
        categoryId: categoryId || undefined,
        ownerType: effectiveOwner || undefined,
        minPrice: minPrice || undefined,
        maxPrice: maxPrice || undefined,
        inStock: inStockOnly || undefined,
        sort,
      }),
    ]);

    if (homeRes.error && productsRes.error) {
      setError(productsRes.error || homeRes.error);
    }
    if (homeRes.data) {
      setCategories(homeRes.data.categories ?? []);
      setFeatured(homeRes.data.featuredProducts ?? []);
      setPopular(homeRes.data.popularProducts ?? []);
      setRecent(homeRes.data.recentProducts ?? []);
      setOfficialStore(homeRes.data.officialStore ?? null);
      setOfficialProducts(homeRes.data.officialProducts ?? []);
      setShops(homeRes.data.shops ?? []);
    }
    if (productsRes.data) {
      setProducts(productsRes.data.products ?? []);
    }
    setLoading(false);
  }, [categoryId, inStockOnly, maxPrice, minPrice, mode, ownerFilter, query, sort]);

  useEffect(() => {
    if (subView === 'browse') {
      void loadHomeAndCatalog();
    }
  }, [loadHomeAndCatalog, subView]);

  const openProduct = useCallback(async (productId: string) => {
    setSelectedProductId(productId);
    setSubView('product');
    setPdpLoading(true);
    setPdpImageIdx(0);
    setPdpQty(1);
    setNotice(null);
    const res = await getMarketplaceProductDetail(productId);
    if (res.error || !res.data) {
      setNotice({ type: 'error', text: res.error ?? 'Product unavailable.' });
      setPdpProduct(null);
    } else {
      setPdpProduct(res.data.product);
      setPdpShop(res.data.shop);
      setPdpReviews(res.data.reviews ?? []);
      setPdpRelated(res.data.relatedProducts ?? []);
    }
    setPdpLoading(false);
  }, []);

  const openShop = useCallback(async (shopId: string) => {
    setSelectedShopId(shopId);
    setSubView('shop');
    setShopLoading(true);
    setNotice(null);
    const res = await getMarketplaceShopDetail(shopId);
    if (res.error || !res.data) {
      setNotice({ type: 'error', text: res.error ?? 'Shop unavailable.' });
      setShopDetail(null);
      setShopProducts([]);
    } else {
      setShopDetail(res.data.shop);
      setShopProducts(res.data.products ?? []);
    }
    setShopLoading(false);
  }, []);

  useEffect(() => {
    if (subView === 'product' && selectedProductId && !pdpProduct && !pdpLoading) {
      void openProduct(selectedProductId);
    }
  }, [openProduct, pdpLoading, pdpProduct, selectedProductId, subView]);

  useEffect(() => {
    if (subView === 'shop' && selectedShopId && !shopDetail && !shopLoading) {
      void openShop(selectedShopId);
    }
  }, [openShop, selectedShopId, shopDetail, shopLoading, subView]);

  const handleAddToCart = async (product: MarketplaceProduct, quantity = 1) => {
    if (!accessToken) {
      openAuth('login', {
        route: mode,
        productId: product.id,
        action: 'add_to_cart',
        quantity,
      });
      return;
    }
    setAddingId(product.id);
    setNotice(null);
    const res = await addCartItem(accessToken, product.id, quantity);
    setAddingId(null);
    if (res.error) {
      setNotice({ type: 'error', text: res.error });
      return;
    }
    setAddedId(product.id);
    setNotice({
      type: 'success',
      text: `${product.name} — ${t('cust.addedToCart')}.`,
    });
    void refreshCartCount();
    window.setTimeout(() => {
      setAddedId((curr) => (curr === product.id ? null : curr));
    }, 1800);
  };

  const toggleFavProduct = async (productId: string) => {
    if (!accessToken) {
      openAuth('login', {
        route: mode,
        productId,
        action: 'favorite_product',
      });
      return;
    }
    const isFav = favProductIds.has(productId);
    const res = isFav
      ? await removeFavoriteProduct(accessToken, productId)
      : await addFavoriteProduct(accessToken, productId);
    if (res.error) {
      setNotice({ type: 'error', text: res.error });
      return;
    }
    setFavProductIds((prev) => {
      const next = new Set(prev);
      if (isFav) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const toggleFavShop = async (shopId: string) => {
    if (!accessToken) {
      openAuth('login', {
        route: mode,
        shopId,
        action: 'favorite_shop',
      });
      return;
    }
    const isFav = favShopIds.has(shopId);
    const res = isFav
      ? await removeFavoriteShop(accessToken, shopId)
      : await addFavoriteShop(accessToken, shopId);
    if (res.error) {
      setNotice({ type: 'error', text: res.error });
      return;
    }
    setFavShopIds((prev) => {
      const next = new Set(prev);
      if (isFav) next.delete(shopId);
      else next.add(shopId);
      return next;
    });
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdpProduct || !accessToken) return;
    if (!reviewComment.trim()) {
      setNotice({
        type: 'error',
        text: language === 'rw' ? 'Andika igitekerezo cyawe.' : 'Please write your review comment.',
      });
      return;
    }
    setReviewSubmitting(true);
    setNotice(null);
    const res = await submitProductReview(accessToken, pdpProduct.id, {
      rating: reviewRating,
      title: reviewTitle.trim(),
      comment: reviewComment.trim(),
    });
    setReviewSubmitting(false);
    if (res.error) {
      setNotice({ type: 'error', text: res.error });
      return;
    }
    setReviewTitle('');
    setReviewComment('');
    setNotice({
      type: 'success',
      text: language === 'rw' ? 'Igitekerezo cyawe cyabitswe.' : 'Your review has been saved.',
    });
    void openProduct(pdpProduct.id);
  };

  const handleDeleteReview = async (reviewId: string) => {
    if (!accessToken || !pdpProduct) return;
    const res = await deleteProductReview(accessToken, reviewId);
    if (res.error) {
      setNotice({ type: 'error', text: res.error });
      return;
    }
    setPdpReviews((prev) => prev.filter((r) => r.id !== reviewId));
  };

  const handleReportReview = async () => {
    if (!accessToken || !reportingReviewId) return;
    setReportBusy(true);
    const res = await reportProductReview(accessToken, reportingReviewId, {
      reason: reportReason,
      details: reportDetails.trim(),
    });
    setReportBusy(false);
    if (res.error) {
      setNotice({ type: 'error', text: res.error });
      return;
    }
    setReportingReviewId(null);
    setReportDetails('');
    setNotice({
      type: 'success',
      text: language === 'rw' ? 'Ikirego cyoherejwe.' : 'Review report submitted for moderation.',
    });
  };

  const hasActiveFilters = useMemo(
    () =>
      Boolean(
        query ||
          categoryId ||
          (mode !== 'official_store' && ownerFilter) ||
          minPrice ||
          maxPrice ||
          inStockOnly ||
          sort !== 'newest'
      ),
    [categoryId, inStockOnly, maxPrice, minPrice, mode, ownerFilter, query, sort]
  );

  const clearFilters = () => {
    setSearchInput('');
    setQuery('');
    setCategoryId('');
    setOwnerFilter(mode === 'official_store' ? 'official_store' : '');
    setMinPrice('');
    setMaxPrice('');
    setInStockOnly(false);
    setSort('newest');
  };

  const renderProductCard = (product: MarketplaceProduct) => {
    const stock = stockText(product, language);
    const isFav = favProductIds.has(product.id);
    const isAdding = addingId === product.id;
    const isAdded = addedId === product.id;
    const out = product.stock_quantity <= 0;

    return (
      <article
        key={product.id}
        className="group flex flex-col overflow-hidden rounded-xl border border-[#E5E7EB] bg-white transition-colors hover:border-[#D1D5DB] dark:border-[#272A30] dark:bg-[#181A1D] dark:hover:border-[#3A3E47]"
      >
        <div className="relative p-3 pb-0">
          <button
            type="button"
            onClick={() => void openProduct(product.id)}
            className="block w-full cursor-pointer text-left focus-visible:outline-none"
          >
            <ProductImageBox src={product.primary_image_url} alt={product.name} />
          </button>
          <button
            type="button"
            onClick={() => void toggleFavProduct(product.id)}
            aria-label={isFav ? 'Remove from favorites' : 'Save to favorites'}
            className={`absolute right-5 top-5 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border bg-white/95 backdrop-blur-xs transition-colors dark:bg-[#181A1D]/95 ${
              isFav
                ? 'border-[#DC2626]/40 text-[#DC2626] dark:border-[#F87171]/40 dark:text-[#F87171]'
                : 'border-[#E5E7EB] text-[#6B7280] hover:text-[#111827] dark:border-[#272A30] dark:text-[#9CA3AF] dark:hover:text-[#F3F4F6]'
            }`}
          >
            <Heart className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`} />
          </button>
        </div>

        <div className="flex flex-1 flex-col p-3.5">
          <p className="flex items-center gap-1 truncate text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">
            {product.is_official_store ? (
              <>
                <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-[#0D6E52] dark:text-[#2CA580]" />
                <span className="truncate text-[#0D6E52] dark:text-[#2CA580]">
                  E-Duka Official Store
                </span>
              </>
            ) : (
              <span className="truncate">{product.seller_name}</span>
            )}
          </p>

          <button
            type="button"
            onClick={() => void openProduct(product.id)}
            className="mt-1 line-clamp-2 cursor-pointer text-left text-sm font-semibold leading-snug text-[#111827] hover:text-[#0D6E52] dark:text-[#F3F4F6] dark:hover:text-[#2CA580]"
          >
            {product.name}
          </button>

          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-mono text-sm font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
              {formatRWF(product.price_rwf, language)}
            </span>
            {product.compare_at_price_rwf && product.compare_at_price_rwf > product.price_rwf && (
              <span className="font-mono text-[11px] tabular-nums text-[#9CA3AF] line-through">
                {formatRWF(product.compare_at_price_rwf, language)}
              </span>
            )}
          </div>

          <p className="mt-1 text-[11px] text-[#6B7280] dark:text-[#8B929E]">
            <span className={`font-medium ${stock.className}`}>{stock.label}</span>
            {product.review_count > 0 && product.average_rating !== null && (
              <>
                {' · '}
                <span className="inline-flex items-center gap-0.5 tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                  <Star className="h-3 w-3 fill-[#D97706] text-[#D97706]" />
                  {product.average_rating.toFixed(1)} ({product.review_count})
                </span>
              </>
            )}
          </p>

          <div className="mt-auto pt-3">
            <Button
              variant={isAdded ? 'secondary' : 'primary'}
              size="sm"
              disabled={out || isAdding}
              onClick={() => void handleAddToCart(product, 1)}
              className="w-full"
            >
              {isAdded ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('cust.addedToCart')}
                </>
              ) : out ? (
                t('cust.outOfStock')
              ) : (
                <>
                  <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
                  {isAdding ? t('common.saving') : t('cust.addToCart')}
                </>
              )}
            </Button>
          </div>
        </div>
      </article>
    );
  };

  // ==================== PRODUCT DETAIL VIEW ====================
  if (subView === 'product') {
    const gallery = pdpProduct?.images ?? [];
    const activeImg =
      gallery[pdpImageIdx]?.public_url ?? pdpProduct?.primary_image_url ?? null;
    const stock = pdpProduct ? stockText(pdpProduct, language) : null;
    const specsEntries = Object.entries(pdpProduct?.specifications ?? {});

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setSubView('browse');
              setPdpProduct(null);
            }}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t('cust.backToShop')}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setActiveRoute('cart')}>
            <ShoppingCart className="h-3.5 w-3.5" />
            {t('nav.cart')}
          </Button>
        </div>

        {notice && (
          <div
            className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${
              notice.type === 'success'
                ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] dark:border-[#14532D] dark:bg-[#0F2A22] dark:text-[#4ADE80]'
                : 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1515] dark:text-[#FCA5A5]'
            }`}
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{notice.text}</span>
          </div>
        )}

        {pdpLoading ? (
          <Card>
            <p className="py-12 text-center text-sm text-[#6B7280] dark:text-[#9CA3AF]">
              {t('common.loading')}
            </p>
          </Card>
        ) : !pdpProduct ? (
          <Card>
            <EmptyState
              icon={<Package className="h-5 w-5" />}
              title={t('cust.emptyProducts')}
              description={t('cust.emptyProductsDesc')}
            />
          </Card>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="space-y-3 lg:col-span-6">
                <ProductImageBox src={activeImg} alt={pdpProduct.name} aspect="aspect-square" />
                {gallery.length > 1 && (
                  <div className="grid grid-cols-5 gap-2">
                    {gallery.map((img, i) => (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() => setPdpImageIdx(i)}
                        className={`overflow-hidden rounded-lg border cursor-pointer ${
                          pdpImageIdx === i
                            ? 'border-[#0D6E52] dark:border-[#2CA580]'
                            : 'border-[#E5E7EB] dark:border-[#272A30]'
                        }`}
                      >
                        <ProductImageBox
                          src={img.public_url ?? null}
                          alt={img.alt_text || pdpProduct.name}
                          aspect="aspect-square"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-5 lg:col-span-6">
                <div>
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                    {pdpProduct.is_official_store ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#0D6E52] dark:text-[#2CA580]">
                        <BadgeCheck className="h-4 w-4" />
                        E-Duka Official Store
                      </span>
                    ) : (
                      <span className="font-medium text-[#111827] dark:text-[#F3F4F6]">
                        {pdpProduct.seller_name}
                      </span>
                    )}
                    {pdpProduct.category_name_en && (
                      <>
                        <span>·</span>
                        <span>
                          {language === 'rw' && pdpProduct.category_name_rw
                            ? pdpProduct.category_name_rw
                            : pdpProduct.category_name_en}
                        </span>
                      </>
                    )}
                    <span>·</span>
                    <span className="font-mono">SKU {pdpProduct.sku}</span>
                  </p>

                  <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#111827] dark:text-[#F3F4F6]">
                    {pdpProduct.name}
                  </h1>

                  <div className="mt-3 flex flex-wrap items-baseline gap-3">
                    <span className="font-mono text-2xl font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                      {formatRWF(pdpProduct.price_rwf, language)}
                    </span>
                    {pdpProduct.compare_at_price_rwf &&
                      pdpProduct.compare_at_price_rwf > pdpProduct.price_rwf && (
                        <span className="font-mono text-sm tabular-nums text-[#9CA3AF] line-through">
                          {formatRWF(pdpProduct.compare_at_price_rwf, language)}
                        </span>
                      )}
                  </div>

                  <p className="mt-2 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                    <span className={`font-medium ${stock?.className}`}>{stock?.label}</span>
                    <span> · </span>
                    <span className="tabular-nums">{pdpProduct.stock_quantity} available</span>
                    {pdpProduct.review_count > 0 && pdpProduct.average_rating !== null && (
                      <>
                        <span> · </span>
                        <span className="inline-flex items-center gap-1 tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                          <Star className="h-3.5 w-3.5 fill-[#D97706] text-[#D97706]" />
                          {pdpProduct.average_rating.toFixed(1)} ({pdpProduct.review_count})
                        </span>
                      </>
                    )}
                  </p>
                </div>

                <p className="whitespace-pre-line text-sm leading-relaxed text-[#4B5563] dark:text-[#D1D5DB]">
                  {pdpProduct.description}
                </p>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="inline-flex items-center rounded-lg border border-[#E5E7EB] bg-white dark:border-[#272A30] dark:bg-[#131416]">
                    <button
                      type="button"
                      onClick={() => setPdpQty((q) => Math.max(1, q - 1))}
                      disabled={pdpQty <= 1}
                      aria-label="Decrease quantity"
                      className="inline-flex h-10 w-10 cursor-pointer items-center justify-center text-[#374151] disabled:opacity-40 dark:text-[#D1D5DB]"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="w-10 text-center font-mono text-sm font-medium tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                      {pdpQty}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setPdpQty((q) => Math.min(Math.max(1, pdpProduct.stock_quantity), q + 1))
                      }
                      disabled={pdpQty >= pdpProduct.stock_quantity}
                      aria-label="Increase quantity"
                      className="inline-flex h-10 w-10 cursor-pointer items-center justify-center text-[#374151] disabled:opacity-40 dark:text-[#D1D5DB]"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>

                  <Button
                    variant="primary"
                    disabled={pdpProduct.stock_quantity <= 0 || addingId === pdpProduct.id}
                    onClick={() => void handleAddToCart(pdpProduct, pdpQty)}
                    className="flex-1"
                  >
                    <ShoppingCart className="h-4 w-4" />
                    {pdpProduct.stock_quantity <= 0
                      ? t('cust.outOfStock')
                      : addingId === pdpProduct.id
                        ? t('common.saving')
                        : t('cust.addToCart')}
                  </Button>

                  <Button
                    variant="secondary"
                    onClick={() => void toggleFavProduct(pdpProduct.id)}
                    aria-label="Toggle favorite"
                  >
                    <Heart
                      className={`h-4 w-4 ${
                        favProductIds.has(pdpProduct.id) ? 'fill-[#DC2626] text-[#DC2626]' : ''
                      }`}
                    />
                  </Button>
                </div>

                {pdpShop && (
                  <Card padding="sm">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                          <Store className="h-4 w-4 shrink-0 text-[#0D6E52] dark:text-[#2CA580]" />
                          <span className="truncate">{pdpShop.name}</span>
                        </p>
                        <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                          {pdpProduct.is_official_store
                            ? 'Fulfilled directly by E-Duka'
                            : 'Independent approved merchant'}
                          {pdpShop.district ? ` · ${pdpShop.district}` : ''}
                        </p>
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void openShop(pdpShop.id)}
                      >
                        {t('cust.viewShop')}
                      </Button>
                    </div>
                  </Card>
                )}

                {specsEntries.length > 0 && (
                  <Card padding="none">
                    <div className="border-b border-[#E5E7EB] px-4 py-3 text-sm font-semibold text-[#111827] dark:border-[#272A30] dark:text-[#F3F4F6]">
                      {t('cust.specs')}
                    </div>
                    <dl className="divide-y divide-[#E5E7EB] text-sm dark:divide-[#272A30]">
                      {specsEntries.map(([key, val]) => (
                        <div key={key} className="flex justify-between gap-4 px-4 py-2.5">
                          <dt className="text-[#6B7280] dark:text-[#9CA3AF]">{key}</dt>
                          <dd className="text-right font-medium text-[#111827] dark:text-[#F3F4F6]">
                            {String(val)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </Card>
                )}
              </div>
            </div>

            {/* Reviews Section */}
            <Card padding="none">
              <div className="border-b border-[#E5E7EB] px-5 py-4 dark:border-[#272A30]">
                <h2 className="text-base font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  {t('cust.reviews')} ({pdpReviews.length})
                </h2>
                <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                  {language === 'rw'
                    ? 'Ibitekerezo bishobora gutangwa gusa nyuma yo kurangiza itumiza.'
                    : 'Only customers with a completed order for this product can post a review.'}
                </p>
              </div>

              <div className="grid grid-cols-1 divide-y divide-[#E5E7EB] lg:grid-cols-12 lg:divide-x lg:divide-y-0 dark:divide-[#272A30]">
                <div className="space-y-4 p-5 lg:col-span-7">
                  {pdpReviews.length === 0 ? (
                    <p className="py-6 text-sm text-[#6B7280] dark:text-[#9CA3AF]">
                      {language === 'rw'
                        ? 'Nta bitekerezo biratangwa kuri iki gicuruzwa.'
                        : 'No reviews yet for this product.'}
                    </p>
                  ) : (
                    pdpReviews.map((rev) => (
                      <div
                        key={rev.id}
                        className="border-b border-[#E5E7EB] pb-4 last:border-b-0 last:pb-0 dark:border-[#272A30]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-semibold text-[#111827] dark:text-[#F3F4F6]">
                              {rev.reviewer_name}
                            </span>
                            {rev.is_verified_purchase && (
                              <span className="inline-flex items-center gap-1 font-medium text-[#0D6E52] dark:text-[#2CA580]">
                                <BadgeCheck className="h-3.5 w-3.5" />
                                {t('cust.verifiedPurchase')}
                              </span>
                            )}
                            <span className="text-[#6B7280] dark:text-[#8B929E]">
                              · {formatDate(rev.created_at, language)}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            {authUser?.id === rev.user_id ? (
                              <button
                                type="button"
                                onClick={() => void handleDeleteReview(rev.id)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[#B91C1C] hover:bg-[#FEF2F2] dark:text-[#F87171] dark:hover:bg-[#2A1515]"
                              >
                                <Trash2 className="h-3 w-3" />
                                {t('common.delete')}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  if (!accessToken) {
                                    openAuth('login', {
                                      route: mode,
                                      productId: pdpProduct.id,
                                      action: 'report_review',
                                    });
                                    return;
                                  }
                                  setReportingReviewId(rev.id);
                                }}
                                className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[#6B7280] hover:bg-[#F3F4F6] dark:text-[#9CA3AF] dark:hover:bg-[#1F2226]"
                              >
                                <Flag className="h-3 w-3" />
                                {t('cust.reportReview')}
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="mt-1.5 flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <Star
                              key={star}
                              className={`h-3.5 w-3.5 ${
                                star <= rev.rating
                                  ? 'fill-[#D97706] text-[#D97706]'
                                  : 'text-[#D1D5DB] dark:text-[#374151]'
                              }`}
                            />
                          ))}
                        </div>
                        {rev.title && (
                          <p className="mt-1.5 text-sm font-medium text-[#111827] dark:text-[#F3F4F6]">
                            {rev.title}
                          </p>
                        )}
                        <p className="mt-1 text-sm text-[#4B5563] dark:text-[#9CA3AF]">
                          {rev.comment}
                        </p>
                      </div>
                    ))
                  )}
                </div>

                {!authUser ? (
                  <div className="flex flex-col items-start justify-center gap-3 p-5 lg:col-span-5">
                    <h3 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                      {t('cust.writeReview')}
                    </h3>
                    <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                      {language === 'rw'
                        ? 'Injira muri konti yawe kugira ngo wandike igitekerezo kuri iki gicuruzwa.'
                        : 'Sign in with your account to share a verified review of this product.'}
                    </p>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() =>
                        openAuth('login', {
                          route: mode,
                          productId: pdpProduct.id,
                          action: 'review',
                        })
                      }
                    >
                      {t('auth.signInCta')}
                    </Button>
                  </div>
                ) : (
                <form onSubmit={handleSubmitReview} className="space-y-3 p-5 lg:col-span-5">
                  <h3 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                    {t('cust.writeReview')}
                  </h3>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
                      Rating
                    </label>
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4, 5].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setReviewRating(val)}
                          aria-label={`${val} stars`}
                          className="cursor-pointer rounded p-1 hover:bg-[#F3F4F6] dark:hover:bg-[#1F2226]"
                        >
                          <Star
                            className={`h-5 w-5 ${
                              val <= reviewRating
                                ? 'fill-[#D97706] text-[#D97706]'
                                : 'text-[#D1D5DB] dark:text-[#374151]'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
                      Title (optional)
                    </label>
                    <input
                      type="text"
                      value={reviewTitle}
                      onChange={(e) => setReviewTitle(e.target.value)}
                      maxLength={120}
                      className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm text-[#111827] focus:border-[#0D6E52] focus:outline-none dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
                      Comment
                    </label>
                    <textarea
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      rows={3}
                      required
                      maxLength={1200}
                      className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#0D6E52] focus:outline-none dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
                    />
                  </div>
                  <Button type="submit" variant="primary" size="sm" disabled={reviewSubmitting}>
                    {reviewSubmitting ? t('common.saving') : t('cust.writeReview')}
                  </Button>
                </form>
                )}
              </div>
            </Card>

            {pdpRelated.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-base font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  {t('cust.relatedProducts')}
                </h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {pdpRelated.map(renderProductCard)}
                </div>
              </section>
            )}
          </>
        )}

        <Dialog
          open={Boolean(reportingReviewId)}
          onClose={() => setReportingReviewId(null)}
          title={t('cust.reportReview')}
          description="Flag spam, misleading claims, or inappropriate content for review."
          footer={
            <>
              <Button variant="secondary" size="sm" onClick={() => setReportingReviewId(null)}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={reportBusy}
                onClick={() => void handleReportReview()}
              >
                {reportBusy ? t('common.saving') : t('cust.reportReview')}
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
                Reason
              </label>
              <select
                value={reportReason}
                onChange={(e) =>
                  setReportReason(
                    e.target.value as 'spam' | 'harassment' | 'misleading' | 'inappropriate' | 'other'
                  )
                }
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm text-[#111827] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
              >
                <option value="spam">Spam</option>
                <option value="misleading">Misleading information</option>
                <option value="inappropriate">Inappropriate content</option>
                <option value="harassment">Harassment</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
                Details (optional)
              </label>
              <textarea
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                rows={3}
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
              />
            </div>
          </div>
        </Dialog>
      </div>
    );
  }

  // ==================== SHOP PROFILE VIEW ====================
  if (subView === 'shop') {
    const isFavShop = shopDetail ? favShopIds.has(shopDetail.id) : false;
    return (
      <div className="space-y-6">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            setSubView('browse');
            setShopDetail(null);
          }}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t('cust.backToShop')}
        </Button>

        {notice && (
          <div
            className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${
              notice.type === 'success'
                ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] dark:border-[#14532D] dark:bg-[#0F2A22] dark:text-[#4ADE80]'
                : 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1515] dark:text-[#FCA5A5]'
            }`}
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{notice.text}</span>
          </div>
        )}

        {shopLoading ? (
          <Card>
            <p className="py-12 text-center text-sm text-[#6B7280] dark:text-[#9CA3AF]">
              {t('common.loading')}
            </p>
          </Card>
        ) : !shopDetail ? (
          <Card>
            <EmptyState
              icon={<Store className="h-5 w-5" />}
              title="Shop not found"
              description="This shop may be inactive or no longer approved."
            />
          </Card>
        ) : (
          <>
            <Card>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1.5">
                  <p className="flex items-center gap-1.5 text-xs font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                    {shopDetail.is_official ? (
                      <span className="inline-flex items-center gap-1 text-[#0D6E52] dark:text-[#2CA580]">
                        <BadgeCheck className="h-4 w-4" />
                        E-Duka Official Store
                      </span>
                    ) : (
                      <span>Approved Merchant Shop</span>
                    )}
                    <span>·</span>
                    <span>{shopDetail.is_open ? 'Open' : 'Closed'}</span>
                  </p>
                  <h1 className="text-xl font-semibold text-[#111827] dark:text-[#F3F4F6]">
                    {shopDetail.name}
                  </h1>
                  {shopDetail.description && (
                    <p className="max-w-2xl text-sm text-[#4B5563] dark:text-[#9CA3AF]">
                      {shopDetail.description}
                    </p>
                  )}
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-[#6B7280] dark:text-[#8B929E]">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" />
                      {shopDetail.district}
                      {shopDetail.address_line ? `, ${shopDetail.address_line}` : ''}
                    </span>
                    {shopDetail.phone && <span>· {shopDetail.phone}</span>}
                    {shopDetail.opening_hours?.open && shopDetail.opening_hours?.close && (
                      <span>
                        · {shopDetail.opening_hours.open}–{shopDetail.opening_hours.close}
                      </span>
                    )}
                  </p>
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void toggleFavShop(shopDetail.id)}
                >
                  <Heart
                    className={`h-4 w-4 ${isFavShop ? 'fill-[#DC2626] text-[#DC2626]' : ''}`}
                  />
                  {isFavShop ? 'Saved' : 'Save shop'}
                </Button>
              </div>
            </Card>

            {shopProducts.length === 0 ? (
              <Card>
                <EmptyState
                  icon={<Package className="h-5 w-5" />}
                  title={t('cust.emptyProducts')}
                  description={t('cust.emptyProductsDesc')}
                />
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {shopProducts.map(renderProductCard)}
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  // ==================== BROWSE / HOME VIEW ====================
  return (
    <div className="space-y-6">
      <PageHeader
        title={mode === 'official_store' ? t('cust.official.title') : t('cust.marketplace.title')}
        description={
          mode === 'official_store' ? t('cust.official.desc') : t('cust.marketplace.desc')
        }
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void loadHomeAndCatalog()}
              disabled={loading}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {t('common.refresh')}
            </Button>
            <Button variant="primary" size="sm" onClick={() => setActiveRoute('cart')}>
              <ShoppingCart className="h-3.5 w-3.5" />
              {t('nav.cart')}
            </Button>
          </div>
        }
      />

      {notice && (
        <div
          className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${
            notice.type === 'success'
              ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] dark:border-[#14532D] dark:bg-[#0F2A22] dark:text-[#4ADE80]'
              : 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1515] dark:text-[#FCA5A5]'
          }`}
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice.text}</span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Official Store Banner Header when viewing /official-store */}
      {mode === 'official_store' && officialStore && (
        <Card padding="none" className="overflow-hidden">
          <div className="relative h-36 w-full bg-gradient-to-r from-[#0D6E52] to-[#0A533E] sm:h-44">
            {officialStore.banner_url && (
              <img
                src={officialStore.banner_url}
                alt={`${officialStore.name} banner`}
                className="h-full w-full object-cover"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/20 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 flex items-end gap-3.5 p-4 sm:p-5">
              {officialStore.logo_url ? (
                <img
                  src={officialStore.logo_url}
                  alt={officialStore.name}
                  className="h-14 w-14 shrink-0 rounded-xl border-2 border-white bg-white object-cover shadow-sm"
                />
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border-2 border-white bg-white text-[#0D6E52] shadow-sm">
                  <BadgeCheck className="h-7 w-7" />
                </div>
              )}
              <div className="min-w-0 text-white">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-lg font-semibold">{officialStore.name}</h2>
                  <span className="inline-flex items-center gap-1 rounded-md bg-white/20 px-2 py-0.5 text-[11px] font-medium backdrop-blur-sm">
                    <BadgeCheck className="h-3 w-3" />
                    Official Store
                  </span>
                </div>
                {officialStore.description && (
                  <p className="mt-0.5 line-clamp-1 text-xs text-white/90">
                    {officialStore.description}
                  </p>
                )}
              </div>
            </div>
          </div>
          {(officialStore.district || officialStore.phone || officialStore.email) && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-[#E5E7EB] px-4 py-2.5 text-xs text-[#4B5563] dark:border-[#272A30] dark:text-[#9CA3AF]">
              {officialStore.district && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-[#0D6E52] dark:text-[#2CA580]" />
                  {[officialStore.address_line, officialStore.sector, officialStore.district]
                    .filter(Boolean)
                    .join(', ')}
                </span>
              )}
              {officialStore.phone && <span>{officialStore.phone}</span>}
              {officialStore.email && <span>{officialStore.email}</span>}
            </div>
          )}
        </Card>
      )}

      {/* Search & Filter Toolbar */}
      <Card padding="sm">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(searchInput.trim());
          }}
          className="space-y-3"
        >
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={
                  language === 'rw' ? 'Shakisha igicuruzwa cyangwa SKU...' : 'Search products or SKU...'
                }
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white pl-9 pr-3 text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#0D6E52] focus:outline-none dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
              />
            </div>
            <Button type="submit" variant="primary" size="sm">
              {t('common.search')}
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              aria-label="Category filter"
              className="h-9 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs text-[#111827] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
            >
              <option value="">{t('cust.allCategories')}</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {language === 'rw' ? cat.name_rw : cat.name_en}
                </option>
              ))}
            </select>

            {mode !== 'official_store' && (
              <select
                value={ownerFilter}
                onChange={(e) =>
                  setOwnerFilter(e.target.value as '' | 'official_store' | 'merchant')
                }
                aria-label="Seller filter"
                className="h-9 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs text-[#111827] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
              >
                <option value="">{t('cust.allSellers')}</option>
                <option value="official_store">{t('cust.officialOnly')}</option>
                <option value="merchant">{t('cust.merchantsOnly')}</option>
              </select>
            )}

            <input
              type="number"
              min="0"
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
              placeholder="Min RWF"
              className="h-9 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-mono text-[#111827] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
            />
            <input
              type="number"
              min="0"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              placeholder="Max RWF"
              className="h-9 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-mono text-[#111827] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
            />

            <select
              value={sort}
              onChange={(e) =>
                setSort(e.target.value as 'newest' | 'popular' | 'price_asc' | 'price_desc')
              }
              aria-label="Sort products"
              className="h-9 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs text-[#111827] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
            >
              <option value="newest">{t('cust.sortNewest')}</option>
              <option value="popular">{t('cust.sortPopular')}</option>
              <option value="price_asc">{t('cust.sortPriceAsc')}</option>
              <option value="price_desc">{t('cust.sortPriceDesc')}</option>
            </select>

            <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs text-[#374151] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#D1D5DB]">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => setInStockOnly(e.target.checked)}
                className="accent-[#0D6E52]"
              />
              <span className="truncate">{t('cust.inStockOnly')}</span>
            </label>
          </div>

          {hasActiveFilters && (
            <div className="flex items-center justify-between border-t border-[#E5E7EB] pt-2.5 text-xs dark:border-[#272A30]">
              <span className="text-[#6B7280] tabular-nums dark:text-[#9CA3AF]">
                {products.length} {products.length === 1 ? 'product' : 'products'} found
              </span>
              <button
                type="button"
                onClick={clearFilters}
                className="cursor-pointer font-medium text-[#0D6E52] hover:underline dark:text-[#2CA580]"
              >
                Clear filters
              </button>
            </div>
          )}
        </form>
      </Card>

      {/* Clean category text strip */}
      {categories.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setCategoryId('')}
            className={`shrink-0 cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              !categoryId
                ? 'border-[#0D6E52] bg-[#0D6E52] text-white dark:border-[#2CA580] dark:bg-[#2CA580] dark:text-[#0E0F11]'
                : 'border-[#E5E7EB] bg-white text-[#374151] hover:bg-[#F7F7F8] dark:border-[#272A30] dark:bg-[#181A1D] dark:text-[#D1D5DB]'
            }`}
          >
            {t('cust.allCategories')}
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryId(cat.id === categoryId ? '' : cat.id)}
              className={`shrink-0 cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                categoryId === cat.id
                  ? 'border-[#0D6E52] bg-[#0D6E52] text-white dark:border-[#2CA580] dark:bg-[#2CA580] dark:text-[#0E0F11]'
                  : 'border-[#E5E7EB] bg-white text-[#374151] hover:bg-[#F7F7F8] dark:border-[#272A30] dark:bg-[#181A1D] dark:text-[#D1D5DB]'
              }`}
            >
              {language === 'rw' ? cat.name_rw : cat.name_en}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-72 animate-pulse rounded-xl border border-[#E5E7EB] bg-[#F7F7F8] dark:border-[#272A30] dark:bg-[#181A1D]"
            />
          ))}
        </div>
      ) : (
        <>
          {/* Dedicated E-Duka Official Store Section */}
          {!hasActiveFilters &&
            mode === 'marketplace' &&
            (officialStore || officialProducts.length > 0) && (
              <section className="space-y-3 rounded-2xl border border-[#0D6E52]/25 bg-[#0D6E52]/[0.03] p-4 sm:p-5 dark:border-[#2CA580]/30 dark:bg-[#2CA580]/[0.05]">
                {officialStore?.banner_url && (
                  <div className="relative h-32 w-full overflow-hidden rounded-xl border border-[#E5E7EB] sm:h-40 dark:border-[#272A30]">
                    <img
                      src={officialStore.banner_url}
                      alt={`${officialStore.name} banner`}
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3">
                    {officialStore?.logo_url ? (
                      <img
                        src={officialStore.logo_url}
                        alt={officialStore.name}
                        className="h-11 w-11 shrink-0 rounded-xl border border-[#E5E7EB] bg-white object-cover dark:border-[#272A30]"
                      />
                    ) : (
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0D6E52] text-white dark:bg-[#2CA580] dark:text-[#0F1114]">
                        <BadgeCheck className="h-6 w-6" />
                      </div>
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-semibold text-[#111827] dark:text-[#F3F4F6]">
                          {officialStore?.name ?? t('cust.official.title')}
                        </h2>
                        <span className="inline-flex items-center gap-1 rounded-md border border-[#0D6E52]/30 bg-[#0D6E52]/10 px-2 py-0.5 text-[11px] font-medium text-[#0D6E52] dark:border-[#2CA580]/40 dark:bg-[#2CA580]/15 dark:text-[#2CA580]">
                          <BadgeCheck className="h-3 w-3" />
                          Official Store
                        </span>
                      </div>
                      <p className="text-xs text-[#4B5563] dark:text-[#9CA3AF]">
                        {officialStore?.description ||
                          'Direct products owned and fulfilled by E-Duka.'}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setActiveRoute('official_store')}
                  >
                    Visit Official Store
                  </Button>
                </div>

                {officialProducts.length > 0 ? (
                  <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2 lg:grid-cols-4">
                    {officialProducts.slice(0, 4).map(renderProductCard)}
                  </div>
                ) : (
                  <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                    No official products published yet. Check back soon.
                  </p>
                )}
              </section>
            )}

          {/* Home Highlights when no filters applied */}
          {!hasActiveFilters && mode === 'marketplace' && featured.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-baseline justify-between">
                <h2 className="text-base font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  {t('cust.featured')}
                </h2>
                <span className="text-xs text-[#6B7280] tabular-nums dark:text-[#9CA3AF]">
                  {featured.length} items
                </span>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {featured.slice(0, 4).map(renderProductCard)}
              </div>
            </section>
          )}

          {!hasActiveFilters && mode === 'marketplace' && popular.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-base font-semibold text-[#111827] dark:text-[#F3F4F6]">
                {t('cust.popular')}
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {popular.slice(0, 4).map(renderProductCard)}
              </div>
            </section>
          )}

          {/* Main Catalog Grid */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-base font-semibold text-[#111827] dark:text-[#F3F4F6]">
                {hasActiveFilters
                  ? language === 'rw'
                    ? 'Ibisubizo'
                    : 'Results'
                  : mode === 'official_store'
                    ? t('cust.official.title')
                    : t('cust.recent')}
              </h2>
              <span className="text-xs text-[#6B7280] tabular-nums dark:text-[#9CA3AF]">
                {products.length} {products.length === 1 ? 'item' : 'items'}
              </span>
            </div>

            {products.length === 0 ? (
              <Card>
                <EmptyState
                  icon={<Package className="h-5 w-5" />}
                  title={t('cust.emptyProducts')}
                  description={t('cust.emptyProductsDesc')}
                  actionLabel={hasActiveFilters ? 'Clear filters' : undefined}
                  onAction={hasActiveFilters ? clearFilters : undefined}
                />
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {(hasActiveFilters ? products : recent.length > 0 ? recent : products).map(
                  renderProductCard
                )}
              </div>
            )}
          </section>

          {/* Approved Shops Directory */}
          {mode === 'marketplace' && shops.length > 0 && !hasActiveFilters && (
            <section className="space-y-3">
              <h2 className="text-base font-semibold text-[#111827] dark:text-[#F3F4F6]">
                {t('cust.shops')}
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {shops.map((shop) => (
                  <button
                    key={shop.id}
                    type="button"
                    onClick={() => void openShop(shop.id)}
                    className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-white p-4 text-left transition-colors hover:border-[#0D6E52] dark:border-[#272A30] dark:bg-[#181A1D] dark:hover:border-[#2CA580]"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="flex items-center gap-1.5 text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                        {shop.is_official && (
                          <BadgeCheck className="h-4 w-4 shrink-0 text-[#0D6E52] dark:text-[#2CA580]" />
                        )}
                        <span className="truncate">{shop.name}</span>
                      </p>
                      <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                        {shop.is_official ? 'Official Store' : 'Merchant'}
                        {shop.district ? ` · ${shop.district}` : ''}
                        {typeof shop.product_count === 'number'
                          ? ` · ${shop.product_count} products`
                          : ''}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs font-medium text-[#0D6E52] dark:text-[#2CA580]">
                      {t('cust.viewShop')}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
