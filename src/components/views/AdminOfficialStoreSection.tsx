import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  BadgeCheck,
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  Mail,
  MapPin,
  Package,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  adminArchiveOfficialProduct,
  adminCreateOfficialProduct,
  adminCreateOfficialStore,
  adminDeleteOfficialProduct,
  adminDeleteOfficialProductImage,
  adminGetOfficialStore,
  adminListOfficialProducts,
  adminUpdateOfficialProduct,
  adminUpdateOfficialStore,
  createCategory,
  listCategories,
  uploadAsset,
} from '../../lib/api';
import { formatRWF } from '../../lib/format';
import type {
  OfficialStoreStats,
  ProductCategoryRecord,
  ProductImageRecord,
  ProductRecord,
  ShopRecord,
} from '../../types/domain';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { Dialog } from '../ui/Dialog';
import { EmptyState } from '../ui/EmptyState';

const INPUT_CLASS =
  'h-10 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#0D6E52] focus:outline-none dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6] dark:focus:border-[#2CA580]';

const DEFAULT_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const EMPTY_STATS: OfficialStoreStats = {
  totalProducts: 0,
  activeProducts: 0,
  archivedProducts: 0,
  outOfStockProducts: 0,
  lowStockProducts: 0,
};

export function AdminOfficialStoreSection() {
  const { authSession, activeRole, language, setActiveRoute } = useApp();
  const accessToken = authSession?.access_token ?? '';
  const isSuperAdmin = activeRole === 'super_admin';

  const [store, setStore] = useState<ShopRecord | null>(null);
  const [stats, setStats] = useState<OfficialStoreStats>(EMPTY_STATS);
  const [schemaFieldsReady, setSchemaFieldsReady] = useState(true);
  const [paymentFieldsReady, setPaymentFieldsReady] = useState(true);
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [categories, setCategories] = useState<ProductCategoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'in_stock' | 'low' | 'out'>('all');
  const [includeArchived, setIncludeArchived] = useState(false);

  // Store dialog state
  const [storeDialogOpen, setStoreDialogOpen] = useState(false);
  const [sName, setSName] = useState('E-Duka Official Store');
  const [sDescription, setSDescription] = useState('');
  const [sPhone, setSPhone] = useState('');
  const [sEmail, setSEmail] = useState('');
  const [sMtnMomoPhone, setSMtnMomoPhone] = useState('');
  const [sMtnMomoCode, setSMtnMomoCode] = useState('');
  const [sAirtelMoneyPhone, setSAirtelMoneyPhone] = useState('');
  const [sAirtelMoneyCode, setSAirtelMoneyCode] = useState('');
  const [sDistrict, setSDistrict] = useState('Gasabo');
  const [sSector, setSSector] = useState('');
  const [sCell, setSCell] = useState('');
  const [sAddressLine, setSAddressLine] = useState('');
  const [sCategory, setSCategory] = useState('Official Retail');
  const [sLatitude, setSLatitude] = useState('');
  const [sLongitude, setSLongitude] = useState('');
  const [sDays, setSDays] = useState<string[]>(DEFAULT_DAYS);
  const [sOpenTime, setSOpenTime] = useState('08:00');
  const [sCloseTime, setSCloseTime] = useState('20:00');
  const [sIsOpen, setSIsOpen] = useState(true);
  const [sIsVisible, setSIsVisible] = useState(true);
  const [sIsActive, setSIsActive] = useState(true);
  const [sLogoPath, setSLogoPath] = useState<string | null>(null);
  const [sLogoPreview, setSLogoPreview] = useState<string | null>(null);
  const [sBannerPath, setSBannerPath] = useState<string | null>(null);
  const [sBannerPreview, setSBannerPreview] = useState<string | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [savingStore, setSavingStore] = useState(false);
  const [storeFormError, setStoreFormError] = useState<string | null>(null);

  // Product dialog state
  const [prodDialogOpen, setProdDialogOpen] = useState(false);
  const [editingProd, setEditingProd] = useState<ProductRecord | null>(null);
  const [pName, setPName] = useState('');
  const [pSku, setPSku] = useState('');
  const [pDescription, setPDescription] = useState('');
  const [pCategoryId, setPCategoryId] = useState('');
  const [pPrice, setPPrice] = useState('');
  const [pComparePrice, setPComparePrice] = useState('');
  const [pCostPrice, setPCostPrice] = useState('');
  const [pStock, setPStock] = useState('10');
  const [pLowThreshold, setPLowThreshold] = useState('5');
  const [pIsActive, setPIsActive] = useState(true);
  const [pSpecRows, setPSpecRows] = useState<Array<{ key: string; value: string }>>([]);
  const [pExistingImages, setPExistingImages] = useState<ProductImageRecord[]>([]);
  const [pImagePath, setPImagePath] = useState<string | null>(null);
  const [pImagePreview, setPImagePreview] = useState<string | null>(null);
  const [uploadingProdImg, setUploadingProdImg] = useState(false);
  const [savingProd, setSavingProd] = useState(false);
  const [prodFormError, setProdFormError] = useState<string | null>(null);

  // Delete product confirm
  const [deleteTarget, setDeleteTarget] = useState<ProductRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Quick category creation
  const [catDialogOpen, setCatDialogOpen] = useState(false);
  const [catNameEn, setCatNameEn] = useState('');
  const [catNameRw, setCatNameRw] = useState('');
  const [catSaving, setCatSaving] = useState(false);

  const loadStoreAndCatalog = useCallback(async () => {
    if (!accessToken || !isSuperAdmin) return;
    setLoading(true);
    setError(null);
    const [storeRes, prodRes, catRes] = await Promise.all([
      adminGetOfficialStore(accessToken),
      adminListOfficialProducts(accessToken, {
        search,
        categoryId: categoryFilter || undefined,
        stockState: stockFilter,
        includeArchived,
      }),
      listCategories(accessToken),
    ]);

    if (storeRes.error) {
      setError(storeRes.error);
    } else if (storeRes.data) {
      setStore(storeRes.data.store);
      setStats(storeRes.data.stats ?? EMPTY_STATS);
      setSchemaFieldsReady(storeRes.data.schemaFieldsReady !== false);
      setPaymentFieldsReady(storeRes.data.paymentFieldsReady !== false);
    }

    if (prodRes.error) {
      setError((prev) => prev ?? prodRes.error);
      setProducts([]);
    } else {
      setProducts(prodRes.data?.products ?? []);
    }

    setCategories(catRes.data?.categories ?? []);
    setLoading(false);
  }, [accessToken, categoryFilter, includeArchived, isSuperAdmin, search, stockFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadStoreAndCatalog();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [loadStoreAndCatalog]);

  if (!isSuperAdmin) {
    return null;
  }

  const showNotice = (text: string) => {
    setNotice(text);
    window.setTimeout(() => setNotice((curr) => (curr === text ? null : curr)), 3200);
  };

  const openCreateStore = () => {
    setSName('E-Duka Official Store');
    setSDescription('Direct platform-owned catalog fulfilled by E-Duka across Rwanda.');
    setSPhone('');
    setSEmail('');
    setSMtnMomoPhone('');
    setSMtnMomoCode('');
    setSAirtelMoneyPhone('');
    setSAirtelMoneyCode('');
    setSDistrict('Gasabo');
    setSSector('');
    setSCell('');
    setSAddressLine('');
    setSCategory('Official Retail');
    setSLatitude('');
    setSLongitude('');
    setSDays(DEFAULT_DAYS);
    setSOpenTime('08:00');
    setSCloseTime('20:00');
    setSIsOpen(true);
    setSIsVisible(true);
    setSIsActive(true);
    setSLogoPath(null);
    setSLogoPreview(null);
    setSBannerPath(null);
    setSBannerPreview(null);
    setStoreFormError(null);
    setStoreDialogOpen(true);
  };

  const openEditStore = () => {
    if (!store) return;
    setSName(store.name);
    setSDescription(store.description ?? '');
    setSPhone(store.phone ?? '');
    setSEmail(store.email ?? '');
    setSMtnMomoPhone(store.mtn_momo_phone ?? '');
    setSMtnMomoCode(store.mtn_momo_code ?? '');
    setSAirtelMoneyPhone(store.airtel_money_phone ?? '');
    setSAirtelMoneyCode(store.airtel_money_code ?? '');
    setSDistrict(store.district);
    setSSector(store.sector ?? '');
    setSCell(store.cell ?? '');
    setSAddressLine(store.address_line ?? '');
    setSCategory(store.category ?? 'Official Retail');
    setSLatitude(store.latitude !== null ? String(store.latitude) : '');
    setSLongitude(store.longitude !== null ? String(store.longitude) : '');
    setSDays(store.opening_hours?.days ?? DEFAULT_DAYS);
    setSOpenTime(store.opening_hours?.open ?? '08:00');
    setSCloseTime(store.opening_hours?.close ?? '20:00');
    setSIsOpen(store.is_open !== false);
    setSIsVisible(store.is_visible !== false);
    setSIsActive(store.is_active);
    setSLogoPath(store.logo_path ?? null);
    setSLogoPreview(store.logo_url ?? null);
    setSBannerPath(store.banner_path ?? null);
    setSBannerPreview(store.banner_url ?? null);
    setStoreFormError(null);
    setStoreDialogOpen(true);
  };

  const handleUploadStoreAsset = async (
    kind: 'logo' | 'banner',
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !accessToken) return;
    if (kind === 'logo') setUploadingLogo(true);
    else setUploadingBanner(true);
    setStoreFormError(null);

    const res = await uploadAsset(accessToken, {
      target: kind === 'logo' ? 'shop_logo' : 'shop_banner',
      file,
      merchantId: null,
    });

    if (kind === 'logo') setUploadingLogo(false);
    else setUploadingBanner(false);

    if (res.error || !res.data) {
      setStoreFormError(res.error ?? `Failed to upload ${kind}.`);
      return;
    }
    if (kind === 'logo') {
      setSLogoPath(res.data.path);
      setSLogoPreview(res.data.publicUrl);
    } else {
      setSBannerPath(res.data.path);
      setSBannerPreview(res.data.publicUrl);
    }
  };

  const handleSaveStore = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !sName.trim() || !sDistrict.trim()) {
      setStoreFormError('Store name and district are required.');
      return;
    }
    setSavingStore(true);
    setStoreFormError(null);

    const payload = {
      name: sName.trim(),
      description: sDescription.trim(),
      phone: sPhone.trim() || '',
      email: sEmail.trim() || undefined,
      mtnMomoPhone: sMtnMomoPhone.trim(),
      mtnMomoCode: sMtnMomoCode.trim(),
      airtelMoneyPhone: sAirtelMoneyPhone.trim(),
      airtelMoneyCode: sAirtelMoneyCode.trim(),
      district: sDistrict.trim(),
      sector: sSector.trim() || undefined,
      cell: sCell.trim(),
      addressLine: sAddressLine.trim(),
      category: sCategory.trim() || 'Official Retail',
      latitude: sLatitude.trim() ? Number(sLatitude) : null,
      longitude: sLongitude.trim() ? Number(sLongitude) : null,
      openingHours: {
        days: sDays,
        open: sOpenTime,
        close: sCloseTime,
      },
      logoPath: sLogoPath,
      bannerPath: sBannerPath,
      isOpen: sIsOpen,
      isVisible: sIsVisible,
      isActive: sIsActive,
    };

    const res = store
      ? await adminUpdateOfficialStore(accessToken, payload)
      : await adminCreateOfficialStore(accessToken, payload);

    setSavingStore(false);
    if (res.error) {
      setStoreFormError(res.error);
      return;
    }
    setStoreDialogOpen(false);
    showNotice(store ? 'E-Duka Official Store updated.' : 'E-Duka Official Store created.');
    await loadStoreAndCatalog();
  };

  const handleToggleStoreActive = async () => {
    if (!store || !accessToken) return;
    const res = await adminUpdateOfficialStore(accessToken, {
      isActive: !store.is_active,
    });
    if (res.error) {
      setError(res.error);
      return;
    }
    showNotice(!store.is_active ? 'Official Store activated.' : 'Official Store deactivated.');
    await loadStoreAndCatalog();
  };

  const openCreateProduct = () => {
    setEditingProd(null);
    setPName('');
    setPSku('');
    setPDescription('');
    setPCategoryId(categories[0]?.id ?? '');
    setPPrice('');
    setPComparePrice('');
    setPCostPrice('');
    setPStock('10');
    setPLowThreshold('5');
    setPIsActive(true);
    setPSpecRows([]);
    setPExistingImages([]);
    setPImagePath(null);
    setPImagePreview(null);
    setProdFormError(null);
    setProdDialogOpen(true);
  };

  const openEditProduct = (product: ProductRecord) => {
    setEditingProd(product);
    setPName(product.name);
    setPSku(product.sku);
    setPDescription(product.description ?? '');
    setPCategoryId(product.category_id ?? '');
    setPPrice(String(product.price_rwf));
    setPComparePrice(
      product.compare_at_price_rwf !== null && product.compare_at_price_rwf !== undefined
        ? String(product.compare_at_price_rwf)
        : ''
    );
    setPCostPrice(
      product.cost_price_rwf !== null && product.cost_price_rwf !== undefined
        ? String(product.cost_price_rwf)
        : ''
    );
    setPStock(String(product.stock_quantity));
    setPLowThreshold(String(product.low_stock_threshold));
    setPIsActive(product.is_active);
    setPSpecRows(
      product.specifications
        ? Object.entries(product.specifications).map(([key, value]) => ({
            key,
            value: String(value),
          }))
        : []
    );
    setPExistingImages(product.images ?? []);
    setPImagePath(null);
    setPImagePreview(product.images?.[0]?.public_url ?? null);
    setProdFormError(null);
    setProdDialogOpen(true);
  };

  const handleUploadProductImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !accessToken) return;
    setUploadingProdImg(true);
    setProdFormError(null);
    const res = await uploadAsset(accessToken, {
      target: 'product_image',
      file,
      merchantId: null,
    });
    setUploadingProdImg(false);
    if (res.error || !res.data) {
      setProdFormError(res.error ?? 'Failed to upload product image.');
      return;
    }
    setPImagePath(res.data.path);
    setPImagePreview(res.data.publicUrl);
  };

  const handleRemoveExistingImage = async (imageId: string) => {
    if (!editingProd || !accessToken) return;
    const res = await adminDeleteOfficialProductImage(accessToken, editingProd.id, imageId);
    if (res.error) {
      setProdFormError(res.error);
      return;
    }
    setPExistingImages((prev) => prev.filter((img) => img.id !== imageId));
  };

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !pName.trim()) {
      setProdFormError('Product name is required.');
      return;
    }
    const priceNum = Number(pPrice);
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      setProdFormError('Enter a valid non-negative price (RWF).');
      return;
    }

    setSavingProd(true);
    setProdFormError(null);

    const specifications: Record<string, string> = {};
    for (const row of pSpecRows) {
      if (row.key.trim() && row.value.trim()) {
        specifications[row.key.trim()] = row.value.trim();
      }
    }

    const payload = {
      name: pName.trim(),
      sku: pSku.trim() || undefined,
      description: pDescription.trim(),
      categoryId: pCategoryId || null,
      priceRwf: priceNum,
      compareAtPriceRwf: pComparePrice.trim() ? Number(pComparePrice) : null,
      costPriceRwf: pCostPrice.trim() ? Number(pCostPrice) : null,
      stockQuantity: Number(pStock || 0),
      lowStockThreshold: Number(pLowThreshold || 5),
      specifications,
      isActive: pIsActive,
      imagePath: pImagePath ?? undefined,
    };

    const res = editingProd
      ? await adminUpdateOfficialProduct(accessToken, editingProd.id, payload)
      : await adminCreateOfficialProduct(accessToken, payload);

    setSavingProd(false);
    if (res.error) {
      setProdFormError(res.error);
      return;
    }
    setProdDialogOpen(false);
    showNotice(
      editingProd ? 'Official product updated.' : 'Official product added to Marketplace.'
    );
    await loadStoreAndCatalog();
  };

  const handleArchiveToggle = async (product: ProductRecord) => {
    if (!accessToken) return;
    const nextArchived = !Boolean(product.is_archived);
    const res = await adminArchiveOfficialProduct(accessToken, product.id, nextArchived);
    if (res.error) {
      setError(res.error);
      return;
    }
    showNotice(nextArchived ? 'Product archived.' : 'Product restored.');
    await loadStoreAndCatalog();
  };

  const handleDeleteProduct = async () => {
    if (!deleteTarget || !accessToken) return;
    setDeleting(true);
    const res = await adminDeleteOfficialProduct(accessToken, deleteTarget.id);
    setDeleting(false);
    if (res.error) {
      setError(res.error);
      setDeleteTarget(null);
      return;
    }
    setDeleteTarget(null);
    showNotice('Official product deleted.');
    await loadStoreAndCatalog();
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
    if (res.error || !res.data) {
      setError(res.error ?? 'Failed to create category.');
      return;
    }
    setCategories((prev) => [...prev, res.data!.category]);
    setPCategoryId(res.data.category.id);
    setCatNameEn('');
    setCatNameRw('');
    setCatDialogOpen(false);
  };

  const columns: DataTableColumn<ProductRecord>[] = useMemo(
    () => [
      {
        key: 'product',
        header: 'Product',
        render: (row) => {
          const thumb = row.images?.[0]?.public_url ?? null;
          return (
            <div className="flex items-center gap-3 py-1">
              {thumb ? (
                <img
                  src={thumb}
                  alt={row.name}
                  className="h-10 w-10 shrink-0 rounded-lg border border-[#E5E7EB] object-cover dark:border-[#272A30]"
                />
              ) : (
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F3F4F6] text-[#9CA3AF] dark:bg-[#1F2226]">
                  <Package className="h-4 w-4" />
                </div>
              )}
              <div className="min-w-0">
                <p className="truncate font-medium text-[#111827] dark:text-[#F3F4F6]">{row.name}</p>
                <p className="flex items-center gap-1.5 text-xs text-[#6B7280] dark:text-[#8B929E]">
                  <span className="font-mono">{row.sku}</span>
                  <span>·</span>
                  <span className="font-medium text-[#0D6E52] dark:text-[#2CA580]">
                    official_store
                  </span>
                </p>
              </div>
            </div>
          );
        },
      },
      {
        key: 'category',
        header: 'Category',
        render: (row) => (
          <span className="text-[13px] text-[#4B5563] dark:text-[#9CA3AF]">
            {(language === 'rw' ? row.category_name_rw : row.category_name_en) || '—'}
          </span>
        ),
      },
      {
        key: 'price',
        header: 'Price',
        align: 'right',
        render: (row) => (
          <div className="text-right font-mono text-[13px] tabular-nums">
            <p className="font-medium text-[#111827] dark:text-[#F3F4F6]">
              {formatRWF(row.price_rwf)}
            </p>
            {row.compare_at_price_rwf && row.compare_at_price_rwf > row.price_rwf && (
              <p className="text-[11px] text-[#9CA3AF] line-through">
                {formatRWF(row.compare_at_price_rwf)}
              </p>
            )}
          </div>
        ),
      },
      {
        key: 'stock',
        header: 'Stock',
        align: 'right',
        render: (row) => {
          const out = row.stock_quantity <= 0;
          const low = !out && row.stock_quantity <= row.low_stock_threshold;
          return (
            <span
              className={`font-mono text-[13px] font-medium tabular-nums ${
                out
                  ? 'text-[#DC2626] dark:text-[#F87171]'
                  : low
                    ? 'text-[#B45309] dark:text-[#FBBF24]'
                    : 'text-[#111827] dark:text-[#F3F4F6]'
              }`}
            >
              {row.stock_quantity}
            </span>
          );
        },
      },
      {
        key: 'status',
        header: 'Status',
        render: (row) => {
          if (row.is_archived) {
            return <span className="text-xs font-medium text-[#6B7280]">Archived</span>;
          }
          return (
            <span
              className={`text-xs font-medium ${
                row.is_active
                  ? 'text-[#16A34A] dark:text-[#4ADE80]'
                  : 'text-[#B45309] dark:text-[#FBBF24]'
              }`}
            >
              {row.is_active ? 'Active' : 'Hidden'}
            </span>
          );
        },
      },
      {
        key: 'actions',
        header: 'Actions',
        align: 'right',
        render: (row) => (
          <div className="inline-flex items-center justify-end gap-1">
            <Button variant="secondary" size="sm" onClick={() => openEditProduct(row)}>
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void handleArchiveToggle(row)}>
              {row.is_archived ? (
                <>
                  <ArchiveRestore className="h-3.5 w-3.5" />
                  Restore
                </>
              ) : (
                <>
                  <Archive className="h-3.5 w-3.5" />
                  Archive
                </>
              )}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Delete ${row.name}`}
              onClick={() => setDeleteTarget(row)}
            >
              <Trash2 className="h-3.5 w-3.5 text-[#DC2626] dark:text-[#F87171]" />
            </Button>
          </div>
        ),
      },
    ],
    [language]
  );

  return (
    <div className="space-y-6">
      {notice && (
        <div className="flex items-center gap-2.5 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 text-sm text-[#15803D] dark:border-[#14532D] dark:bg-[#0F2A22] dark:text-[#4ADE80]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!schemaFieldsReady && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E] dark:border-[#78350F] dark:bg-[#2A200D] dark:text-[#FCD34D]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Banner and contact email are currently stored via the existing shop metadata field. Apply{' '}
            <span className="font-mono">20261224000008_official_store_fields.sql</span> in Supabase
            to add dedicated <span className="font-mono">banner_path</span>,{' '}
            <span className="font-mono">email</span>, and <span className="font-mono">store_type</span> columns.
          </span>
        </div>
      )}

      {!paymentFieldsReady && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E] dark:border-[#78350F] dark:bg-[#2A200D] dark:text-[#FCD34D]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Official Store payment details are currently stored inside shop metadata. Apply{' '}
            <span className="font-mono">20261224000009_merchant_payment_routing.sql</span> in Supabase
            to add dedicated MoMo and Airtel Money columns.
          </span>
        </div>
      )}

      {/* Official Store Profile Card */}
      {loading && !store ? (
        <div className="h-52 animate-pulse rounded-xl border border-[#E5E7EB] bg-[#F7F7F8] dark:border-[#272A30] dark:bg-[#181A1D]" />
      ) : !store ? (
        <Card>
          <EmptyState
            icon={<BadgeCheck className="h-6 w-6 text-[#0D6E52] dark:text-[#2CA580]" />}
            title="E-Duka Official Store not set up yet"
            description="Create the single platform-owned Official Store (type: official, not linked to any merchant account) to publish E-Duka direct products on the public Marketplace."
            actionLabel="Create Official Store"
            onAction={openCreateStore}
          />
        </Card>
      ) : (
        <Card padding="none" className="overflow-hidden">
          {/* Banner Header */}
          <div className="relative h-40 w-full bg-gradient-to-r from-[#0D6E52] to-[#0A533E] sm:h-48">
            {store.banner_url ? (
              <img
                src={store.banner_url}
                alt={`${store.name} banner`}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full items-center justify-center px-6 text-center text-white/80">
                <div className="space-y-1">
                  <p className="text-xs font-medium uppercase tracking-wider text-white/70">
                    E-Duka Platform Storefront
                  </p>
                  <p className="text-lg font-semibold text-white">{store.name}</p>
                </div>
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/50 to-transparent" />
          </div>

          <div className="p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-4">
                <div className="-mt-12 relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 border-white bg-white shadow-sm dark:border-[#181A1D] dark:bg-[#131416]">
                  {store.logo_url ? (
                    <img
                      src={store.logo_url}
                      alt={store.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[#0D6E52] dark:text-[#2CA580]">
                      <BadgeCheck className="h-7 w-7" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-semibold text-[#111827] dark:text-[#F3F4F6]">
                      {store.name}
                    </h2>
                    <span className="inline-flex items-center gap-1 rounded-md border border-[#0D6E52]/30 bg-[#0D6E52]/10 px-2 py-0.5 text-[11px] font-medium text-[#0D6E52] dark:border-[#2CA580]/40 dark:bg-[#2CA580]/15 dark:text-[#2CA580]">
                      <BadgeCheck className="h-3 w-3" />
                      type: official
                    </span>
                    <span
                      className={`text-xs font-medium ${
                        store.is_active
                          ? 'text-[#16A34A] dark:text-[#4ADE80]'
                          : 'text-[#6B7280] dark:text-[#9CA3AF]'
                      }`}
                    >
                      {store.is_active ? 'Active' : 'Inactive'}
                      {store.is_visible === false ? ' · Hidden from Marketplace' : ''}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                    Owned by E-Duka Platform (not linked to any merchant account)
                  </p>
                  {store.description && (
                    <p className="max-w-2xl text-sm text-[#4B5563] dark:text-[#D1D5DB]">
                      {store.description}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setActiveRoute('official_store')}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  View Storefront
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleToggleStoreActive()}
                >
                  {store.is_active ? 'Deactivate' : 'Activate'}
                </Button>
                <Button variant="primary" size="sm" onClick={openEditStore}>
                  <Pencil className="h-3.5 w-3.5" />
                  Edit Store
                </Button>
              </div>
            </div>

            {/* Metadata Grid */}
            <div className="mt-5 grid grid-cols-1 gap-3 border-t border-[#E5E7EB] pt-4 text-xs text-[#4B5563] sm:grid-cols-3 dark:border-[#272A30] dark:text-[#9CA3AF]">
              <div className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0D6E52] dark:text-[#2CA580]" />
                <span>
                  {[store.address_line, store.cell, store.sector, store.district]
                    .filter(Boolean)
                    .join(', ') || store.district}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Phone className="h-3.5 w-3.5 shrink-0 text-[#0D6E52] dark:text-[#2CA580]" />
                <span>Hotline: {store.phone || 'Not set'}</span>
              </div>
              <div className="flex items-center gap-2">
                <Mail className="h-3.5 w-3.5 shrink-0 text-[#0D6E52] dark:text-[#2CA580]" />
                <span className="truncate">{store.email || 'No email set'}</span>
              </div>
            </div>

            {/* Separate Payment Details Summary */}
            <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[#E5E7EB] pt-3 text-xs sm:grid-cols-2 dark:border-[#272A30]">
              <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 dark:border-[#272A30] dark:bg-[#131416]">
                <p className="font-medium text-[#111827] dark:text-[#F3F4F6]">MTN MoMo Payment</p>
                <p className="mt-0.5 text-[#6B7280] dark:text-[#9CA3AF]">
                  Phone:{' '}
                  <span className="font-mono text-[#111827] dark:text-[#F3F4F6]">
                    {store.mtn_momo_phone || 'Not configured'}
                  </span>{' '}
                  · Code:{' '}
                  <span className="font-mono text-[#111827] dark:text-[#F3F4F6]">
                    {store.mtn_momo_code || 'Not configured'}
                  </span>
                </p>
              </div>
              <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 dark:border-[#272A30] dark:bg-[#131416]">
                <p className="font-medium text-[#111827] dark:text-[#F3F4F6]">Airtel Money Payment</p>
                <p className="mt-0.5 text-[#6B7280] dark:text-[#9CA3AF]">
                  Phone:{' '}
                  <span className="font-mono text-[#111827] dark:text-[#F3F4F6]">
                    {store.airtel_money_phone || 'Not configured'}
                  </span>{' '}
                  · Code:{' '}
                  <span className="font-mono text-[#111827] dark:text-[#F3F4F6]">
                    {store.airtel_money_code || 'Not configured'}
                  </span>
                </p>
              </div>
            </div>

            {/* Stats Row */}
            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[#E5E7EB] pt-4 sm:grid-cols-4 dark:border-[#272A30]">
              <div>
                <p className="text-xs text-[#6B7280] dark:text-[#8B929E]">Active products</p>
                <p className="font-mono text-lg font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                  {stats.activeProducts}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#6B7280] dark:text-[#8B929E]">Low stock</p>
                <p className="font-mono text-lg font-semibold tabular-nums text-[#B45309] dark:text-[#FBBF24]">
                  {stats.lowStockProducts}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#6B7280] dark:text-[#8B929E]">Out of stock</p>
                <p className="font-mono text-lg font-semibold tabular-nums text-[#DC2626] dark:text-[#F87171]">
                  {stats.outOfStockProducts}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#6B7280] dark:text-[#8B929E]">Archived</p>
                <p className="font-mono text-lg font-semibold tabular-nums text-[#6B7280] dark:text-[#9CA3AF]">
                  {stats.archivedProducts}
                </p>
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* Official Store Products Management */}
      {store && (
        <section className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-semibold text-[#111827] dark:text-[#F3F4F6]">
                Official Store Products
              </h3>
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                Managed exclusively by Super Admin with owner type{' '}
                <span className="font-mono">official_store</span> — distinct from merchant products.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void loadStoreAndCatalog()}
                disabled={loading}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setCatDialogOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                Category
              </Button>
              <Button variant="primary" size="sm" onClick={openCreateProduct}>
                <Plus className="h-4 w-4" />
                Add Official Product
              </Button>
            </div>
          </div>

          <Card padding="sm">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
              <div className="relative sm:col-span-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search official products or SKU..."
                  className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white pl-9 pr-3 text-sm text-[#111827] focus:border-[#0D6E52] focus:outline-none dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by category"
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
                aria-label="Filter by stock"
                className="h-9 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs text-[#111827] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
              >
                <option value="all">All stock levels</option>
                <option value="in_stock">In stock</option>
                <option value="low">Low stock</option>
                <option value="out">Out of stock</option>
              </select>
            </div>
            <div className="mt-2.5 flex items-center justify-between text-xs">
              <label className="inline-flex cursor-pointer items-center gap-2 text-[#4B5563] dark:text-[#9CA3AF]">
                <input
                  type="checkbox"
                  checked={includeArchived}
                  onChange={(e) => setIncludeArchived(e.target.checked)}
                  className="accent-[#0D6E52]"
                />
                Show archived official products
              </label>
              <span className="font-mono text-[#6B7280] tabular-nums dark:text-[#9CA3AF]">
                {products.length} {products.length === 1 ? 'item' : 'items'}
              </span>
            </div>
          </Card>

          <DataTable
            columns={columns}
            rows={products}
            rowKey={(row) => row.id}
            loading={loading}
            emptyIcon={<Package className="h-5 w-5" />}
            emptyTitle="No official store products yet"
            emptyDescription="Add E-Duka direct products here. They will appear in the Official Store section on the public Marketplace."
            emptyActionLabel="Add Official Product"
            onEmptyAction={openCreateProduct}
          />
        </section>
      )}

      {/* Create / Edit Official Store Dialog */}
      <Dialog
        open={storeDialogOpen}
        onClose={() => setStoreDialogOpen(false)}
        title={store ? 'Edit E-Duka Official Store' : 'Create E-Duka Official Store'}
        description="Official store type is fixed to official and owned by E-Duka (never linked to a merchant account)."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setStoreDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              type="submit"
              form="official-store-form"
              disabled={savingStore || uploadingLogo || uploadingBanner}
            >
              {savingStore ? 'Saving...' : store ? 'Save Changes' : 'Create Official Store'}
            </Button>
          </>
        }
      >
        <form id="official-store-form" onSubmit={(e) => void handleSaveStore(e)} className="space-y-4">
          {storeFormError && (
            <p className="text-xs font-medium text-[#DC2626] dark:text-[#F87171]">
              {storeFormError}
            </p>
          )}

          {/* Banner & Logo Uploads */}
          <div className="space-y-3 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3 dark:border-[#272A30] dark:bg-[#131416]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {sLogoPreview ? (
                  <img
                    src={sLogoPreview}
                    alt="Official store logo"
                    className="h-12 w-12 rounded-lg border border-[#E5E7EB] object-cover dark:border-[#272A30]"
                  />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#9CA3AF] dark:border-[#272A30] dark:bg-[#181A1D]">
                    <ImageIcon className="h-5 w-5" />
                  </div>
                )}
                <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-medium text-[#111827] hover:bg-[#F3F4F6] dark:border-[#272A30] dark:bg-[#181A1D] dark:text-[#F3F4F6]">
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingLogo ? 'Uploading...' : 'Upload Logo'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => void handleUploadStoreAsset('logo', e)}
                  />
                </label>
              </div>
              <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-medium text-[#111827] hover:bg-[#F3F4F6] dark:border-[#272A30] dark:bg-[#181A1D] dark:text-[#F3F4F6]">
                <Upload className="h-3.5 w-3.5" />
                {uploadingBanner ? 'Uploading...' : 'Upload Banner'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => void handleUploadStoreAsset('banner', e)}
                />
              </label>
            </div>
            {sBannerPreview && (
              <div className="relative h-24 w-full overflow-hidden rounded-lg border border-[#E5E7EB] dark:border-[#272A30]">
                <img
                  src={sBannerPreview}
                  alt="Official store banner preview"
                  className="h-full w-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSBannerPath(null);
                    setSBannerPreview(null);
                  }}
                  className="absolute right-2 top-2 cursor-pointer rounded-md bg-black/60 px-2 py-1 text-[11px] font-medium text-white hover:bg-black/80"
                >
                  Remove
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                Store name *
              </label>
              <input
                required
                value={sName}
                onChange={(e) => setSName(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                Description
              </label>
              <textarea
                rows={2}
                value={sDescription}
                onChange={(e) => setSDescription(e.target.value)}
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#0D6E52] focus:outline-none dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                Contact Hotline Phone (NOT for payments)
              </label>
              <input
                value={sPhone}
                onChange={(e) => setSPhone(e.target.value)}
                placeholder="+250 788 000 000"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                Contact email
              </label>
              <input
                type="email"
                value={sEmail}
                onChange={(e) => setSEmail(e.target.value)}
                placeholder="store@eduka.rw"
                className={INPUT_CLASS}
              />
            </div>

            <div className="sm:col-span-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3.5 dark:border-[#272A30] dark:bg-[#131416]">
              <p className="text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                Official Store Payment Details (Separate from Hotline)
              </p>
              <p className="mt-0.5 mb-3 text-[11px] text-[#6B7280] dark:text-[#8B929E]">
                Used exclusively for E-Duka Official Store products during checkout. Never falls
                back to the hotline phone number.
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                    MTN MoMo Payment Phone Number
                  </label>
                  <input
                    value={sMtnMomoPhone}
                    onChange={(e) => setSMtnMomoPhone(e.target.value)}
                    placeholder="+250 78X XXX XXX"
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                    MTN MoMo Merchant / Payment Code
                  </label>
                  <input
                    value={sMtnMomoCode}
                    onChange={(e) => setSMtnMomoCode(e.target.value)}
                    placeholder="e.g. 123456"
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                    Airtel Money Payment Phone Number
                  </label>
                  <input
                    value={sAirtelMoneyPhone}
                    onChange={(e) => setSAirtelMoneyPhone(e.target.value)}
                    placeholder="+250 73X XXX XXX"
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                    Airtel Money Merchant / Payment Code
                  </label>
                  <input
                    value={sAirtelMoneyCode}
                    onChange={(e) => setSAirtelMoneyCode(e.target.value)}
                    placeholder="e.g. 654321"
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                District *
              </label>
              <input
                required
                value={sDistrict}
                onChange={(e) => setSDistrict(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                Sector
              </label>
              <input
                value={sSector}
                onChange={(e) => setSSector(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                Cell
              </label>
              <input
                value={sCell}
                onChange={(e) => setSCell(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                Store category
              </label>
              <input
                value={sCategory}
                onChange={(e) => setSCategory(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                Street / Address line
              </label>
              <input
                value={sAddressLine}
                onChange={(e) => setSAddressLine(e.target.value)}
                placeholder="KN 4 Ave, Kigali"
                className={INPUT_CLASS}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                  Opens
                </label>
                <input
                  type="time"
                  value={sOpenTime}
                  onChange={(e) => setSOpenTime(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                  Closes
                </label>
                <input
                  type="time"
                  value={sCloseTime}
                  onChange={(e) => setSCloseTime(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                  Latitude
                </label>
                <input
                  type="number"
                  step="any"
                  value={sLatitude}
                  onChange={(e) => setSLatitude(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                  Longitude
                </label>
                <input
                  type="number"
                  step="any"
                  value={sLongitude}
                  onChange={(e) => setSLongitude(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <p className="mb-1.5 text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                Operating days
              </p>
              <div className="flex flex-wrap gap-1.5">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => {
                  const active = sDays.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() =>
                        setSDays((prev) =>
                          prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]
                        )
                      }
                      className={`h-8 cursor-pointer rounded-md border px-2.5 text-xs font-medium transition-colors ${
                        active
                          ? 'border-[#0D6E52] bg-[#0D6E52] text-white dark:border-[#2CA580] dark:bg-[#2CA580] dark:text-[#0F1114]'
                          : 'border-[#E5E7EB] text-[#4B5563] hover:bg-[#F3F4F6] dark:border-[#272A30] dark:text-[#9CA3AF]'
                      }`}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[#374151] dark:text-[#D1D5DB]">
              <input
                type="checkbox"
                checked={sIsActive}
                onChange={(e) => setSIsActive(e.target.checked)}
                className="h-4 w-4 accent-[#0D6E52]"
              />
              Active
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[#374151] dark:text-[#D1D5DB]">
              <input
                type="checkbox"
                checked={sIsOpen}
                onChange={(e) => setSIsOpen(e.target.checked)}
                className="h-4 w-4 accent-[#0D6E52]"
              />
              Open now
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[#374151] dark:text-[#D1D5DB]">
              <input
                type="checkbox"
                checked={sIsVisible}
                onChange={(e) => setSIsVisible(e.target.checked)}
                className="h-4 w-4 accent-[#0D6E52]"
              />
              Visible on public Marketplace
            </label>
          </div>
        </form>
      </Dialog>

      {/* Add / Edit Official Product Dialog */}
      <Dialog
        open={prodDialogOpen}
        onClose={() => setProdDialogOpen(false)}
        title={editingProd ? 'Edit Official Product' : 'Add Official Product'}
        description="Published under E-Duka Official Store (owner type: official_store)."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setProdDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              type="submit"
              form="official-product-form"
              disabled={savingProd || uploadingProdImg}
            >
              {savingProd ? 'Saving...' : editingProd ? 'Save Product' : 'Publish Product'}
            </Button>
          </>
        }
      >
        <form
          id="official-product-form"
          onSubmit={(e) => void handleSaveProduct(e)}
          className="space-y-4"
        >
          {prodFormError && (
            <p className="text-xs font-medium text-[#DC2626] dark:text-[#F87171]">
              {prodFormError}
            </p>
          )}

          {/* Image Upload & Existing Gallery */}
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              {pImagePreview ? (
                <img
                  src={pImagePreview}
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
                {uploadingProdImg ? 'Uploading...' : 'Upload Product Image'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => void handleUploadProductImage(e)}
                />
              </label>
            </div>
            {pExistingImages.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {pExistingImages.map((img) => (
                  <div
                    key={img.id}
                    className="relative h-14 w-14 overflow-hidden rounded-lg border border-[#E5E7EB] dark:border-[#272A30]"
                  >
                    {img.public_url && (
                      <img
                        src={img.public_url}
                        alt={img.alt_text}
                        className="h-full w-full object-cover"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => void handleRemoveExistingImage(img.id)}
                      className="absolute right-0.5 top-0.5 cursor-pointer rounded bg-black/70 px-1 text-[10px] text-white"
                      aria-label="Remove image"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                Product name *
              </label>
              <input
                required
                value={pName}
                onChange={(e) => setPName(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                SKU (optional)
              </label>
              <input
                value={pSku}
                onChange={(e) => setPSku(e.target.value)}
                placeholder="Auto-generated if blank"
                className={`${INPUT_CLASS} font-mono`}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                Category
              </label>
              <select
                value={pCategoryId}
                onChange={(e) => setPCategoryId(e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">Uncategorized</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {language === 'rw' ? cat.name_rw : cat.name_en}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                Price (RWF) *
              </label>
              <input
                required
                type="number"
                min="0"
                step="1"
                value={pPrice}
                onChange={(e) => setPPrice(e.target.value)}
                className={`${INPUT_CLASS} font-mono`}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                Compare-at price (RWF)
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={pComparePrice}
                onChange={(e) => setPComparePrice(e.target.value)}
                placeholder="Optional original price"
                className={`${INPUT_CLASS} font-mono`}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                Cost price (RWF, internal)
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={pCostPrice}
                onChange={(e) => setPCostPrice(e.target.value)}
                className={`${INPUT_CLASS} font-mono`}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                  Stock *
                </label>
                <input
                  required
                  type="number"
                  min="0"
                  step="1"
                  value={pStock}
                  onChange={(e) => setPStock(e.target.value)}
                  className={`${INPUT_CLASS} font-mono`}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                  Low stock alert
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={pLowThreshold}
                  onChange={(e) => setPLowThreshold(e.target.value)}
                  className={`${INPUT_CLASS} font-mono`}
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                Description
              </label>
              <textarea
                rows={3}
                value={pDescription}
                onChange={(e) => setPDescription(e.target.value)}
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#0D6E52] focus:outline-none dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
              />
            </div>

            {/* Specs */}
            <div className="sm:col-span-2 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                  Specifications (optional)
                </span>
                <button
                  type="button"
                  onClick={() => setPSpecRows((prev) => [...prev, { key: '', value: '' }])}
                  className="cursor-pointer text-xs font-medium text-[#0D6E52] hover:underline dark:text-[#2CA580]"
                >
                  + Add row
                </button>
              </div>
              {pSpecRows.map((row, idx) => (
                <div key={idx} className="flex gap-2">
                  <input
                    placeholder="Key (e.g. Brand)"
                    value={row.key}
                    onChange={(e) =>
                      setPSpecRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, key: e.target.value } : r))
                      )
                    }
                    className={INPUT_CLASS}
                  />
                  <input
                    placeholder="Value"
                    value={row.value}
                    onChange={(e) =>
                      setPSpecRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r))
                      )
                    }
                    className={INPUT_CLASS}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setPSpecRows((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    ×
                  </Button>
                </div>
              ))}
            </div>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[#374151] dark:text-[#D1D5DB]">
            <input
              type="checkbox"
              checked={pIsActive}
              onChange={(e) => setPIsActive(e.target.checked)}
              className="h-4 w-4 accent-[#0D6E52]"
            />
            Active on public Marketplace (Official Store section)
          </label>
        </form>
      </Dialog>

      {/* Quick Add Category Dialog */}
      <Dialog
        open={catDialogOpen}
        onClose={() => setCatDialogOpen(false)}
        title="Add Product Category"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setCatDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              type="submit"
              form="official-cat-form"
              disabled={catSaving}
            >
              {catSaving ? 'Saving...' : 'Create'}
            </Button>
          </>
        }
      >
        <form id="official-cat-form" onSubmit={(e) => void handleCreateCategory(e)} className="space-y-3">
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

      {/* Delete Official Product Confirm Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Official Product"
        description="This permanently removes the product from the E-Duka Official Store. Consider archiving instead if it has order history."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={deleting}
              onClick={() => void handleDeleteProduct()}
            >
              {deleting ? 'Deleting...' : 'Delete'}
            </Button>
          </>
        }
      >
        <p className="text-sm font-medium text-[#111827] dark:text-[#F3F4F6]">
          {deleteTarget?.name}
        </p>
      </Dialog>
    </div>
  );
}
