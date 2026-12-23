import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  History,
  Image as ImageIcon,
  Package,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  adjustProductStock,
  createCategory,
  createProduct,
  deleteProduct,
  deleteProductImage,
  listCategories,
  listProductMovements,
  listProducts,
  listShops,
  updateProduct,
  uploadAsset,
} from '../../lib/api';
import { formatDate, formatRWF } from '../../lib/format';
import type {
  ProductCategoryRecord,
  ProductImageRecord,
  ProductRecord,
  ShopRecord,
  StockMovementRecord,
} from '../../types/domain';
import { Button } from '../ui/Button';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { Dialog } from '../ui/Dialog';
import { PageHeader } from '../ui/PageHeader';

const INPUT_CLASS =
  'h-10 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#0D6E52] focus:outline-none dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6] dark:focus:border-[#2CA580]';

export function MerchantProductsView() {
  const {
    authSession,
    activeRole,
    activeMerchantId,
    isApprovedMerchantOwner,
    hasMerchantPermission,
    setActiveRoute,
    language,
    t,
  } = useApp();
  const accessToken = authSession?.access_token ?? '';
  const isAdmin = activeRole === 'super_admin';
  const canWrite = isAdmin || hasMerchantPermission('products:write');
  const canDelete = isAdmin || isApprovedMerchantOwner;

  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [shops, setShops] = useState<ShopRecord[]>([]);
  const [categories, setCategories] = useState<ProductCategoryRecord[]>([]);
  const [search, setSearch] = useState('');
  const [shopFilter, setShopFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'in_stock' | 'low' | 'out'>('all');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ProductRecord | null>(null);
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [description, setDescription] = useState('');
  const [shopId, setShopId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [priceRwf, setPriceRwf] = useState('0');
  const [costPriceRwf, setCostPriceRwf] = useState('');
  const [stockQuantity, setStockQuantity] = useState('0');
  const [lowStockThreshold, setLowStockThreshold] = useState('5');
  const [isActive, setIsActive] = useState(true);
  const [isArchived, setIsArchived] = useState(false);
  const [specRows, setSpecRows] = useState<Array<{ key: string; value: string }>>([]);
  const [existingImages, setExistingImages] = useState<ProductImageRecord[]>([]);
  const [imagePath, setImagePath] = useState<string | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [stockTarget, setStockTarget] = useState<ProductRecord | null>(null);
  const [adjustDelta, setAdjustDelta] = useState('1');
  const [adjustType, setAdjustType] = useState('restock');
  const [adjustReason, setAdjustReason] = useState('');
  const [stockError, setStockError] = useState<string | null>(null);
  const [stockSaving, setStockSaving] = useState(false);

  const [historyTarget, setHistoryTarget] = useState<ProductRecord | null>(null);
  const [movements, setMovements] = useState<StockMovementRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<ProductRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [catDialogOpen, setCatDialogOpen] = useState(false);
  const [catNameEn, setCatNameEn] = useState('');
  const [catNameRw, setCatNameRw] = useState('');
  const [catSaving, setCatSaving] = useState(false);

  const loadAll = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    const [prodRes, shopRes, catRes] = await Promise.all([
      listProducts(accessToken, {
        merchantId: isAdmin ? undefined : activeMerchantId,
        shopId: shopFilter || undefined,
        categoryId: categoryFilter || undefined,
        stockState: stockFilter,
        includeArchived,
        search,
      }),
      listShops(accessToken, isAdmin ? undefined : activeMerchantId),
      listCategories(accessToken),
    ]);

    if (prodRes.error) {
      setError(prodRes.error);
      setProducts([]);
    } else {
      setProducts(prodRes.data?.products ?? []);
    }
    setShops(shopRes.data?.shops ?? []);
    setCategories(catRes.data?.categories ?? []);
    setLoading(false);
  }, [accessToken, activeMerchantId, isAdmin, shopFilter, categoryFilter, stockFilter, includeArchived, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadAll();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadAll]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setSku('');
    setDescription('');
    setShopId(shops[0]?.id ?? '');
    setCategoryId(categories[0]?.id ?? '');
    setPriceRwf('0');
    setCostPriceRwf('');
    setStockQuantity('0');
    setLowStockThreshold('5');
    setIsActive(true);
    setIsArchived(false);
    setSpecRows([]);
    setExistingImages([]);
    setImagePath(null);
    setImagePreview(null);
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = (product: ProductRecord) => {
    setEditing(product);
    setName(product.name);
    setSku(product.sku);
    setDescription(product.description ?? '');
    setShopId(product.shop_id);
    setCategoryId(product.category_id ?? '');
    setPriceRwf(String(product.price_rwf));
    setCostPriceRwf(
      product.cost_price_rwf !== null && product.cost_price_rwf !== undefined
        ? String(product.cost_price_rwf)
        : ''
    );
    setStockQuantity(String(product.stock_quantity));
    setLowStockThreshold(String(product.low_stock_threshold));
    setIsActive(product.is_active);
    setIsArchived(Boolean(product.is_archived));
    setSpecRows(
      product.specifications
        ? Object.entries(product.specifications).map(([key, value]) => ({
            key,
            value: String(value),
          }))
        : []
    );
    setExistingImages(product.images ?? []);
    setImagePath(null);
    setImagePreview(product.images?.[0]?.public_url ?? null);
    setFormError(null);
    setDialogOpen(true);
  };

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !accessToken) return;
    setUploading(true);
    setFormError(null);
    const res = await uploadAsset(accessToken, {
      target: 'product_image',
      file,
      merchantId: isAdmin ? undefined : activeMerchantId,
    });
    setUploading(false);
    if (res.error || !res.data) {
      setFormError(res.error ?? 'Failed to upload product image.');
      return;
    }
    setImagePath(res.data.path);
    setImagePreview(res.data.publicUrl);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !name.trim() || !shopId) {
      setFormError('Product name and shop are required.');
      return;
    }
    setSaving(true);
    setFormError(null);
    const specifications: Record<string, string> = {};
    for (const r of specRows) {
      if (r.key.trim()) specifications[r.key.trim()] = r.value.trim();
    }
    const payload = {
      name: name.trim(),
      sku: sku.trim() || undefined,
      description: description.trim(),
      shopId,
      categoryId: categoryId || null,
      priceRwf: Number(priceRwf),
      costPriceRwf: costPriceRwf.trim() ? Number(costPriceRwf) : null,
      specifications,
      stockQuantity: Number(stockQuantity),
      lowStockThreshold: Number(lowStockThreshold),
      isActive: isArchived ? false : isActive,
      isArchived,
      imagePath: imagePath ?? undefined,
    };
    const res = editing
      ? await updateProduct(accessToken, editing.id, payload)
      : await createProduct(accessToken, payload);
    setSaving(false);

    if (res.error) {
      setFormError(res.error);
      return;
    }
    setDialogOpen(false);
    await loadAll();
  };

  const handleDeleteGalleryImage = async (imageId: string) => {
    if (!editing || !accessToken) return;
    const res = await deleteProductImage(accessToken, editing.id, imageId);
    if (res.error) {
      setFormError(res.error);
      return;
    }
    setExistingImages((prev) => prev.filter((img) => img.id !== imageId));
  };

  const handleAdjustStock = async () => {
    if (!stockTarget || !accessToken) return;
    const delta = Math.floor(Number(adjustDelta));
    if (!Number.isFinite(delta) || delta === 0) {
      setStockError('Enter a non-zero integer delta (e.g. +10 or -2).');
      return;
    }
    setStockSaving(true);
    setStockError(null);
    const res = await adjustProductStock(accessToken, stockTarget.id, {
      quantityDelta: delta,
      changeType: adjustType,
      reason: adjustReason.trim() || adjustType,
    });
    setStockSaving(false);
    if (res.error) {
      setStockError(res.error);
      return;
    }
    setStockTarget(null);
    await loadAll();
  };

  const openStockHistory = async (product: ProductRecord) => {
    if (!accessToken) return;
    setHistoryTarget(product);
    setMovements([]);
    setHistoryLoading(true);
    const res = await listProductMovements(accessToken, product.id);
    setHistoryLoading(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setMovements(res.data?.movements ?? []);
  };

  const handleDelete = async () => {
    if (!deleteTarget || !accessToken) return;
    setDeleting(true);
    const res = await deleteProduct(accessToken, deleteTarget.id);
    setDeleting(false);
    if (res.error) {
      setError(res.error);
      setDeleteTarget(null);
      return;
    }
    setDeleteTarget(null);
    await loadAll();
  };

  const handleCreateCategory = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !catNameEn.trim()) return;
    setCatSaving(true);
    const res = await createCategory(accessToken, {
      nameEn: catNameEn.trim(),
      nameRw: catNameRw.trim() || catNameEn.trim(),
    });
    setCatSaving(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setCatNameEn('');
    setCatNameRw('');
    setCatDialogOpen(false);
    await loadAll();
  };

  const columns: DataTableColumn<ProductRecord>[] = useMemo(
    () => [
      {
        key: 'product',
        header: t('products.name'),
        render: (row) => (
          <div className="flex items-center gap-3 py-1">
            {row.images?.[0]?.public_url ? (
              <img
                src={row.images[0].public_url}
                alt={row.name}
                className="h-9 w-9 rounded-md border border-[#E5E7EB] object-cover dark:border-[#272A30]"
              />
            ) : (
              <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[#F3F4F6] text-[#9CA3AF] dark:bg-[#1F2226]">
                <Package className="h-4 w-4" />
              </div>
            )}
            <div className="min-w-[140px]">
              <p className="font-medium text-[#111827] dark:text-[#F3F4F6]">{row.name}</p>
              <p className="font-mono text-[11px] text-[#6B7280] dark:text-[#8B929E]">
                {row.sku} ·{' '}
                {row.owner_type === 'official_store'
                  ? t('common.ownerOfficial')
                  : row.shop_name || '—'}
              </p>
            </div>
          </div>
        ),
      },
      {
        key: 'category',
        header: t('products.category'),
        render: (row) => (
          <span className="text-[13px] text-[#4B5563] dark:text-[#9CA3AF]">
            {(language === 'rw' ? row.category_name_rw : row.category_name_en) || '—'}
          </span>
        ),
      },
      {
        key: 'price',
        header: t('products.price'),
        align: 'right',
        render: (row) => (
          <span className="font-mono text-xs tabular-nums">
            {formatRWF(row.price_rwf, language)}
          </span>
        ),
      },
      {
        key: 'stock',
        header: t('products.stock'),
        align: 'right',
        render: (row) => (
          <span
            className={`font-mono text-xs font-medium tabular-nums ${
              row.stock_quantity <= 0
                ? 'text-[#DC2626] dark:text-[#F87171]'
                : row.stock_quantity <= row.low_stock_threshold
                  ? 'text-[#B45309] dark:text-[#FBBF24]'
                  : 'text-[#111827] dark:text-[#F3F4F6]'
            }`}
          >
            {row.stock_quantity}
          </span>
        ),
      },
      {
        key: 'status',
        header: t('admin.merchants.colStatus'),
        render: (row) => (
          <span
            className={`text-xs font-medium ${
              row.is_active
                ? 'text-[#16A34A] dark:text-[#4ADE80]'
                : 'text-[#6B7280] dark:text-[#9CA3AF]'
            }`}
          >
            {row.is_active ? t('shops.active') : t('products.unavailable')}
          </span>
        ),
      },
      {
        key: 'actions',
        header: t('admin.merchants.colActions'),
        align: 'right',
        render: (row) => {
          const protectedOfficial = row.owner_type === 'official_store' && !isAdmin;
          if (protectedOfficial) {
            return <span className="text-xs text-[#6B7280]">{t('products.officialProtected')}</span>;
          }
          return (
            <div className="inline-flex items-center justify-end gap-1">
              <Button
                variant="ghost"
                size="sm"
                title="Stock movement history"
                onClick={() => void openStockHistory(row)}
              >
                <History className="h-3.5 w-3.5" />
              </Button>
              {canWrite && (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setStockTarget(row);
                      setAdjustDelta('1');
                      setAdjustType('restock');
                      setAdjustReason('');
                      setStockError(null);
                    }}
                  >
                    Stock
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => openEdit(row)}>
                    {t('common.edit')}
                  </Button>
                </>
              )}
              {canDelete && (
                <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(row)}>
                  {t('common.delete')}
                </Button>
              )}
            </div>
          );
        },
      },
    ],
    [canDelete, canWrite, isAdmin, language, t]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('products.title')}
        description={t('products.desc')}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => void loadAll()} disabled={loading}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {t('common.refresh')}
            </Button>
            {isAdmin && (
              <Button variant="secondary" size="sm" onClick={() => setCatDialogOpen(true)}>
                {t('products.addCategory')}
              </Button>
            )}
            {canWrite && (
              <Button
                variant="primary"
                size="sm"
                onClick={openCreate}
                disabled={shops.length === 0}
              >
                <Plus className="h-4 w-4" />
                {t('products.add')}
              </Button>
            )}
          </>
        }
      />

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{error}</p>
        </div>
      )}

      {!loading && shops.length === 0 && canWrite && (
        <div className="flex flex-col gap-3 rounded-xl border border-[#E5E7EB] bg-[#F7F7F8] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-[#272A30] dark:bg-[#181A1D]">
          <p className="text-sm text-[#374151] dark:text-[#D1D5DB]">{t('products.needShopFirst')}</p>
          <Button variant="primary" size="sm" onClick={() => setActiveRoute('shops')}>
            {t('shops.add')}
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <select
          value={shopFilter}
          onChange={(e) => setShopFilter(e.target.value)}
          className="h-9 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs text-[#111827] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
        >
          <option value="">All shops</option>
          {shops.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="h-9 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs text-[#111827] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {language === 'rw' ? c.name_rw : c.name_en}
            </option>
          ))}
        </select>
        <select
          value={stockFilter}
          onChange={(e) =>
            setStockFilter(e.target.value as 'all' | 'in_stock' | 'low' | 'out')
          }
          className="h-9 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs text-[#111827] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
        >
          <option value="all">All stock states</option>
          <option value="in_stock">In stock</option>
          <option value="low">Low stock</option>
          <option value="out">Out of stock</option>
        </select>
        <label className="ml-1 inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#4B5563] dark:text-[#9CA3AF]">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => setIncludeArchived(e.target.checked)}
            className="h-3.5 w-3.5 accent-[#0D6E52]"
          />
          Show archived
        </label>
      </div>

      <DataTable
        columns={columns}
        rows={products}
        rowKey={(row) => row.id}
        loading={loading}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={t('products.search')}
        emptyIcon={<Package className="h-5 w-5" />}
        emptyTitle={t('products.emptyTitle')}
        emptyDescription={t('products.emptyBody')}
        emptyActionLabel={canWrite && shops.length > 0 ? t('products.add') : undefined}
        onEmptyAction={canWrite && shops.length > 0 ? openCreate : undefined}
      />

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={editing ? t('products.edit') : t('products.add')}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setDialogOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              type="submit"
              form="product-form"
              disabled={saving || uploading}
            >
              {saving ? t('common.saving') : t('common.save')}
            </Button>
          </>
        }
      >
        <form id="product-form" onSubmit={(e) => void handleSave(e)} className="space-y-4">
          {formError && <p className="text-xs text-[#DC2626] dark:text-[#F87171]">{formError}</p>}

          <div className="space-y-2">
            <div className="flex items-center gap-3">
              {imagePreview ? (
                <img
                  src={imagePreview}
                  alt="Product preview"
                  className="h-14 w-14 rounded-lg border border-[#E5E7EB] object-cover dark:border-[#272A30]"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] text-[#9CA3AF] dark:border-[#272A30] dark:bg-[#131416]">
                  <ImageIcon className="h-5 w-5" />
                </div>
              )}
              <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-medium text-[#111827] hover:bg-[#F3F4F6] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]">
                <Upload className="h-3.5 w-3.5" />
                {uploading ? t('common.uploading') : 'Upload image'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => void handleImageUpload(e)}
                />
              </label>
            </div>
            {editing && existingImages.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {existingImages.map((img) => (
                  <div key={img.id} className="relative h-12 w-12 overflow-hidden rounded border border-[#E5E7EB] dark:border-[#272A30]">
                    {img.public_url && (
                      <img src={img.public_url} alt={img.alt_text} className="h-full w-full object-cover" />
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDeleteGalleryImage(img.id)}
                      aria-label="Remove image"
                      className="absolute right-0.5 top-0.5 flex h-4 w-4 cursor-pointer items-center justify-center rounded bg-black/70 text-white hover:bg-[#DC2626]"
                    >
                      <Trash2 className="h-2.5 w-2.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                {t('products.name')} *
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                {t('products.shop')} *
              </label>
              <select
                required
                value={shopId}
                onChange={(e) => setShopId(e.target.value)}
                className={INPUT_CLASS}
              >
                {shops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.is_official ? ' (Official)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                {t('products.category')}
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">—</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {language === 'rw' ? c.name_rw : c.name_en}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                {t('products.price')} *
              </label>
              <input
                type="number"
                min="0"
                step="1"
                required
                value={priceRwf}
                onChange={(e) => setPriceRwf(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                {t('products.stock')} *
              </label>
              <input
                type="number"
                min="0"
                step="1"
                required
                value={stockQuantity}
                onChange={(e) => setStockQuantity(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                {t('products.sku')}
              </label>
              <input value={sku} onChange={(e) => setSku(e.target.value)} className={INPUT_CLASS} />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                {t('products.lowStock')}
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                Cost price (RWF, optional)
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={costPriceRwf}
                onChange={(e) => setCostPriceRwf(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div className="sm:col-span-2">
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                  Specifications
                </label>
                <button
                  type="button"
                  onClick={() => setSpecRows((prev) => [...prev, { key: '', value: '' }])}
                  className="cursor-pointer text-xs font-medium text-[#0D6E52] hover:underline dark:text-[#2CA580]"
                >
                  + Add field
                </button>
              </div>
              <div className="space-y-1.5">
                {specRows.map((row, idx) => (
                  <div key={idx} className="flex gap-2">
                    <input
                      placeholder="Key (e.g. Color)"
                      value={row.key}
                      onChange={(e) =>
                        setSpecRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, key: e.target.value } : r))
                        )
                      }
                      className={INPUT_CLASS}
                    />
                    <input
                      placeholder="Value (e.g. Black)"
                      value={row.value}
                      onChange={(e) =>
                        setSpecRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r))
                        )
                      }
                      className={INPUT_CLASS}
                    />
                    <button
                      type="button"
                      onClick={() => setSpecRows((prev) => prev.filter((_, i) => i !== idx))}
                      className="cursor-pointer px-2 text-xs text-[#6B7280] hover:text-[#DC2626]"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                {t('merchant.apply.description')}
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#0D6E52] focus:outline-none dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[#374151] dark:text-[#D1D5DB]">
              <input
                type="checkbox"
                checked={isActive}
                disabled={isArchived}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 accent-[#0D6E52]"
              />
              {t('products.availability')}
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[#374151] dark:text-[#D1D5DB]">
              <input
                type="checkbox"
                checked={isArchived}
                onChange={(e) => setIsArchived(e.target.checked)}
                className="h-4 w-4 accent-[#0D6E52]"
              />
              Archive product
            </label>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(stockTarget)}
        onClose={() => setStockTarget(null)}
        title="Atomic Stock Adjustment"
        description={
          stockTarget
            ? `${stockTarget.name} · Current stock: ${stockTarget.stock_quantity}`
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setStockTarget(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={stockSaving}
              onClick={() => void handleAdjustStock()}
            >
              {stockSaving ? t('common.saving') : t('common.save')}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {stockError && <p className="text-xs text-[#DC2626]">{stockError}</p>}
          <div>
            <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
              Adjustment delta (+ to add, - to deduct)
            </label>
            <input
              type="number"
              step="1"
              value={adjustDelta}
              onChange={(e) => setAdjustDelta(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
              Movement type
            </label>
            <select
              value={adjustType}
              onChange={(e) => setAdjustType(e.target.value)}
              className={INPUT_CLASS}
            >
              <option value="restock">Restock</option>
              <option value="manual_adjustment">Manual adjustment</option>
              <option value="damaged">Damaged / loss</option>
              <option value="return">Customer return</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
              Reason
            </label>
            <input
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
              placeholder="Supplier delivery note or reason"
              className={INPUT_CLASS}
            />
          </div>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        title={`Stock History · ${historyTarget?.name ?? ''}`}
        footer={
          <Button variant="secondary" size="sm" onClick={() => setHistoryTarget(null)}>
            {t('common.close')}
          </Button>
        }
      >
        {historyLoading ? (
          <p className="text-sm text-[#6B7280]">{t('common.loading')}</p>
        ) : movements.length === 0 ? (
          <p className="text-sm text-[#6B7280]">No stock movements recorded yet.</p>
        ) : (
          <ul className="divide-y divide-[#E5E7EB] text-xs dark:divide-[#272A30]">
            {movements.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 py-2.5">
                <div>
                  <p className="font-medium text-[#111827] dark:text-[#F3F4F6]">
                    {m.change_type.replace(/_/g, ' ')} · {m.reason || '—'}
                  </p>
                  <p className="text-[#6B7280]">
                    {m.previous_quantity} → {m.new_quantity} · {formatDate(m.created_at, language)}
                  </p>
                </div>
                <span
                  className={`font-mono font-semibold tabular-nums ${
                    m.quantity_delta >= 0
                      ? 'text-[#16A34A] dark:text-[#4ADE80]'
                      : 'text-[#DC2626] dark:text-[#F87171]'
                  }`}
                >
                  {m.quantity_delta >= 0 ? `+${m.quantity_delta}` : m.quantity_delta}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={t('products.delete')}
        description={t('products.confirmDelete')}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setDeleteTarget(null)}>
              {t('common.cancel')}
            </Button>
            <Button variant="danger" size="sm" disabled={deleting} onClick={() => void handleDelete()}>
              {deleting ? t('common.saving') : t('common.delete')}
            </Button>
          </>
        }
      >
        <p className="text-sm font-medium text-[#111827] dark:text-[#F3F4F6]">
          {deleteTarget?.name}
        </p>
      </Dialog>

      <Dialog
        open={catDialogOpen}
        onClose={() => setCatDialogOpen(false)}
        title={t('products.addCategory')}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setCatDialogOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" size="sm" type="submit" form="cat-form" disabled={catSaving}>
              {catSaving ? t('common.saving') : t('common.create')}
            </Button>
          </>
        }
      >
        <form id="cat-form" onSubmit={(e) => void handleCreateCategory(e)} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
              Category name (English) *
            </label>
            <input
              required
              value={catNameEn}
              onChange={(e) => setCatNameEn(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
              Category name (Kinyarwanda)
            </label>
            <input
              value={catNameRw}
              onChange={(e) => setCatNameRw(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
        </form>
      </Dialog>
    </div>
  );
}
