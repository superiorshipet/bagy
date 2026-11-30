'use client';

import React, { useState, useEffect } from 'react';
import { TopBar } from '@/components/layout/TopBar';
import { BottomNav, NavTab } from '@/components/layout/BottomNav';
import { BagConfiguratorModal } from '@/components/configurator/BagConfiguratorModal';
import { CartDrawer } from '@/components/cart/CartDrawer';
import { UserProfileModal } from '@/components/profile/UserProfileModal';
import { AdminDashboardModal } from '@/components/admin/AdminDashboardModal';
import { GiftServiceModal } from '@/components/gifts/GiftServiceModal';
import { BagCanvasPreview } from '@/components/configurator/BagCanvasPreview';
import { BAG_TYPES, FEATURED_PRODUCTS, COLORS } from '@/data/bagOptions';
import { BagCategory, CartItem, CustomBagConfiguration } from '@/types/bag';
import { formatPrice } from '@/lib/utils';
import { useAppSettings } from '@/context/ThemeContext';
import confetti from 'canvas-confetti';
import {
  Sparkles,
  ArrowLeft,
  Star,
  Truck,
  ShieldCheck,
  Heart,
  ChevronLeft,
  ChevronRight,
  Eye,
  Check,
  ShoppingBag,
  AlertCircle,
} from 'lucide-react';

const getProductSalePrice = (product: any) => {
  const price = Number(product?.price || 0);
  const discountPercent = Math.min(100, Math.max(0, Number(product?.discountPercent || 0)));
  return Math.max(0, price - (price * discountPercent) / 100);
};

interface ProductImageCarouselProps {
  product: any;
  isOutOfStock: boolean;
}

const ProductImageCarousel: React.FC<ProductImageCarouselProps> = ({ product, isOutOfStock }) => {
  const images = Array.from(new Set([product.image, ...(Array.isArray(product.images) ? product.images : [])].filter(Boolean)));
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (images.length <= 1) return;

    const intervalId = window.setInterval(() => {
      setActiveIndex((current) => (current + 1) % images.length);
    }, 7000);

    return () => window.clearInterval(intervalId);
  }, [images.length]);

  const move = (direction: number) => {
    setActiveIndex((current) => (current + direction + images.length) % images.length);
  };

  return (
    <div className="relative w-full h-full group/carousel">
      <img
        key={`${images[activeIndex]}-${activeIndex}`}
        src={images[activeIndex] || product.image}
        alt={product.nameAr}
        className={`w-full h-full object-cover animate-in fade-in duration-700 ${isOutOfStock ? 'opacity-50 grayscale-[40%]' : ''}`}
      />
      {images.length > 1 && (
        <>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              move(-1);
            }}
            aria-label="الصورة السابقة"
            className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 dark:bg-stone-900/90 text-stone-800 dark:text-white shadow-md flex items-center justify-center opacity-100 sm:opacity-0 sm:group-hover/carousel:opacity-100 transition-opacity hover:scale-105"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              move(1);
            }}
            aria-label="الصورة التالية"
            className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 dark:bg-stone-900/90 text-stone-800 dark:text-white shadow-md flex items-center justify-center opacity-100 sm:opacity-0 sm:group-hover/carousel:opacity-100 transition-opacity hover:scale-105"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2 py-1 rounded-full bg-black/35 backdrop-blur-sm">
            {images.map((image: string, index: number) => (
              <button
                key={`${image}-${index}`}
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  setActiveIndex(index);
                }}
                aria-label={`عرض الصورة ${index + 1}`}
                className={`w-1.5 h-1.5 rounded-full transition-all ${index === activeIndex ? 'bg-white w-4' : 'bg-white/60'}`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
};

export default function HomePage() {
  const { currency } = useAppSettings();
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [isConfiguratorOpen, setIsConfiguratorOpen] = useState(false);
  const [selectedBagTypeForConfig, setSelectedBagTypeForConfig] = useState<BagCategory>('tote');
  const [selectedProductForConfig, setSelectedProductForConfig] = useState<any>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [isGiftModalOpen, setIsGiftModalOpen] = useState(false);
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [stockToast, setStockToast] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [likedProductIds, setLikedProductIds] = useState<string[]>([]);
  const [dbProducts, setDbProducts] = useState<any[]>(FEATURED_PRODUCTS);
  const [dbCategories, setDbCategories] = useState<any[]>(BAG_TYPES);

  const fetchProducts = () => {
    fetch(`/api/products?t=${Date.now()}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.products && data.products.length > 0) {
          setDbProducts(data.products);
          setCartItems((prevCart) =>
            prevCart.map((cartItem) => {
              const pid = cartItem.productId || cartItem.product?.id;
              if (!pid) return cartItem;
              const latestProd = data.products.find((p: any) => p.id === pid);
              return latestProd ? { ...cartItem, product: latestProd } : cartItem;
            })
          );
        }
      })
      .catch((e) => console.log('Using local fallback products', e));
  };

  const fetchCategories = () => {
    fetch('/api/categories')
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.categories && data.categories.length > 0) {
          setDbCategories(data.categories);
        }
      })
      .catch((e) => console.log('Using local fallback categories', e));
  };

  // Fetch live products and categories from PostgreSQL API
  useEffect(() => {
    fetchProducts();
    fetchCategories();
  }, []);

  // Interactive Live Preview on Home Page
  const [homePreviewConfig, setHomePreviewConfig] = useState<CustomBagConfiguration>({
    bagType: 'tote',
    size: 'medium',
    materialId: 'smooth_calfskin',
    primaryColorId: 'onyx_black',
    accentColorId: 'sand_beige',
    hardware: 'gold',
    strapId: 'matching_leather',
    monogram: {
      enabled: true,
      text: 'BAGY',
      style: 'gold_foil',
      font: 'serif',
      placement: 'front_center',
    },
    selectedAddonIds: ['bag_charm'],
  });

  // Category selection handler
  const handleSelectCategory = (categoryId: string) => {
    setSelectedCategory(categoryId);
    if (categoryId !== 'all') {
      const bagType = categoryId as BagCategory;
      setHomePreviewConfig((prev) => ({
        ...prev,
        bagType: bagType,
      }));
      setSelectedBagTypeForConfig(bagType);
    }
  };

  // Cart operations
  const handleAddToCart = (item: CartItem) => {
    let limitReached = false;
    let available = 0;

    setCartItems((prev) => {
      const existingIndex = prev.findIndex((i) => i.id === item.id);
      const productStock = item.product?.stock;

      if (existingIndex > -1) {
        const next = [...prev];
        const existing = next[existingIndex];
        const currentQty = existing.quantity;
        const maxStock = existing.product?.stock ?? productStock;

        if (maxStock !== undefined) {
          if (maxStock <= 0) {
            limitReached = true;
            available = 0;
            return prev;
          }
          if (currentQty + item.quantity > maxStock) {
            limitReached = true;
            available = maxStock;
            next[existingIndex] = {
              ...existing,
              quantity: maxStock,
            };
            return next;
          }
        }

        next[existingIndex] = {
          ...next[existingIndex],
          quantity: currentQty + item.quantity,
        };
        return next;
      }

      if (productStock !== undefined && productStock <= 0) {
        limitReached = true;
        available = 0;
        return prev;
      }

      return [...prev, item];
    });

    if (limitReached) {
      setStockToast(
        available <= 0
          ? 'عذراً، هذا المنتج غير متوفر حالياً في المخزون.'
          : `تم ضبط الكمية إلى الحد الأقصى المتوفر بالمخزون (${available} قطع).`
      );
      setTimeout(() => setStockToast(null), 4000);
    }

    setIsCartOpen(true);
  };

  // Direct fast buy for ready-made catalog products
  const handleDirectBuy = (product: any, e?: React.MouseEvent) => {
    e?.stopPropagation();

    // Check if product is out of stock
    if (product.stock !== undefined && product.stock <= 0) {
      setStockToast(`عذراً، منتج "${product.nameAr}" نفد من المخزون حالياً.`);
      setTimeout(() => setStockToast(null), 4000);
      return;
    }

    // Check if product is already in cart at max capacity
    const existingInCart = cartItems.find((i) => i.id === `direct_${product.id}`);
    if (
      existingInCart &&
      product.stock !== undefined &&
      existingInCart.quantity >= product.stock
    ) {
      setStockToast(
        `لديك بالفعل الحد الأقصى المتوفر من "${product.nameAr}" في سلتك (${product.stock} فقط).`
      );
      setTimeout(() => setStockToast(null), 4000);
      setIsCartOpen(true);
      return;
    }

    try {
      confetti({
        particleCount: 50,
        spread: 60,
        origin: { y: 0.7 },
        colors: ['#9b287b', '#c69b59', '#10b981'],
      });
    } catch (err) {}

    const cartItem: CartItem = {
      id: `direct_${product.id}`,
      productId: product.id,
      product: product,
      calculatedPrice: getProductSalePrice(product),
      quantity: 1,
      customSummaryText: `${product.nameAr} - تصميم جاهز`,
      previewDataUrl: product.image,
    };

    handleAddToCart(cartItem);
  };

  const handleUpdateQuantity = (id: string, delta: number) => {
    setCartItems((prev) =>
      prev
        .map((item) => {
          if (item.id === id) {
            const maxStock = item.product?.stock;
            const newQty = item.quantity + delta;

            if (delta > 0 && maxStock !== undefined && newQty > maxStock) {
              setStockToast(`لا يمكن زيادة الكمية؛ المخزون المتاح هو ${maxStock} قطع فقط.`);
              setTimeout(() => setStockToast(null), 3500);
              return item;
            }

            return newQty > 0 ? { ...item, quantity: newQty } : null;
          }
          return item;
        })
        .filter(Boolean) as CartItem[]
    );
  };

  const handleRemoveItem = (id: string) => {
    setCartItems((prev) => prev.filter((i) => i.id !== id));
  };

  const handleOpenConfiguratorWithBag = (bagType: BagCategory) => {
    setSelectedProductForConfig(null);
    setSelectedBagTypeForConfig(bagType);
    setIsConfiguratorOpen(true);
  };

  const handleOpenConfiguratorWithProduct = (product: any) => {
    setSelectedProductForConfig(product);
    if (product.category) {
      setSelectedBagTypeForConfig(product.category);
    }
    setIsConfiguratorOpen(true);
  };

  const toggleLike = (id: string) => {
    setLikedProductIds((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  };

  // Filter products based on selected category
  const filteredProducts =
    selectedCategory === 'all'
      ? dbProducts
      : dbProducts.filter((p) => p.category === selectedCategory);

  const activeCategoryObj =
    dbCategories.find((t) => (t.slug || t.id) === homePreviewConfig.bagType) ||
    dbCategories[0] ||
    BAG_TYPES[0];

  return (
    <div className="app-container bg-background text-foreground transition-colors" dir="rtl">
      {/* 1. Header TopBar */}
      <TopBar
        cartCount={cartItems.reduce((acc, i) => acc + i.quantity, 0)}
        onOpenCart={() => setIsCartOpen(true)}
        onOpenProfile={() => setIsProfileOpen(true)}
        onOpenAdmin={() => setIsAdminOpen(true)}
        activeTab={activeTab}
        onChangeTab={(tab) => {
          setActiveTab(tab);
          if (tab === 'catalog') {
            document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
          } else if (tab === 'customize') {
            setIsConfiguratorOpen(true);
          } else if (tab === 'orders') {
            setIsProfileOpen(true);
          } else if (tab === 'gifts') {
            setIsGiftModalOpen(true);
            document.getElementById('gifts-section')?.scrollIntoView({ behavior: 'smooth' });
          }
        }}
        onOpenCustomize={() => setIsConfiguratorOpen(true)}
      />

      {/* 2. Main Scrollable Page Area */}
      <main className="flex-1 pb-28 md:pb-16 space-y-10 sm:space-y-14 max-w-[1536px] mx-auto w-full px-3 sm:px-6 lg:px-10 xl:px-14 pt-2 sm:pt-4">
        {/* Hero Section */}
        <section className="pt-1">
          <div className="relative rounded-3xl sm:rounded-[2.5rem] overflow-hidden bg-gradient-to-br from-[#1c1917] via-[#2c1825] to-[#8a1d63] dark:from-[#0d0d12] dark:via-[#1f0f1b] dark:to-[#631448] text-white p-5 sm:p-10 lg:p-14 xl:p-16 shadow-2xl">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-12 items-center relative z-10">
              {/* Right Column (Hero Typography & CTAs) */}
              <div className="md:col-span-7 space-y-4 sm:space-y-6">
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 backdrop-blur-md text-xs sm:text-sm font-bold text-amber-300 border border-white/15">
                  <Sparkles className="w-4 h-4" />
                  <span>المنصة الأولى لتفصيل الشنط المخصصة أونلاين في مصر</span>
                </div>

                <h1 className="text-3xl sm:text-5xl lg:text-6xl xl:text-[4.2rem] font-black leading-[1.16] tracking-tight">
                  صممي شنطتك الحلم <br className="hidden sm:inline" />
                  <span className="text-[#e2b77a] inline-block mt-1 sm:mt-2">بكل تفاصيلها بلمسة يدك</span>
                </h1>

                <p className="text-xs sm:text-base lg:text-lg text-stone-200/90 leading-relaxed max-w-2xl font-medium">
                  اختاري القصة المناسبة، نوع الجلد، الألوان، ولمعان الإكسسوارات المعدنية، واكتبي اسمك أو حروفك بحفر الذهب الخالص لتصلك لباب بيتك أينما كنتِ في مصر.
                </p>

                <div className="pt-2 sm:pt-4 flex flex-col min-[480px]:flex-row items-stretch min-[480px]:items-center gap-3 sm:gap-4">
                  <button
                    onClick={() => handleOpenConfiguratorWithBag(homePreviewConfig.bagType)}
                    className="px-7 sm:px-8 py-3.5 sm:py-4 rounded-2xl bg-white text-stone-950 text-sm sm:text-base font-black shadow-xl hover:bg-stone-100 active:scale-95 transition-all flex items-center justify-center gap-2.5"
                  >
                    <span>ابدئي التفصيل الآن</span>
                    <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5" />
                  </button>

                  <button
                    onClick={() => {
                      document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="px-6 sm:px-7 py-3.5 sm:py-4 rounded-2xl bg-white/10 hover:bg-white/15 text-white text-sm sm:text-base font-bold border border-white/20 transition-all flex items-center justify-center gap-2"
                  >
                    <span>استكشفي الموديلات</span>
                    <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5 rotate-180" />
                  </button>
                </div>
              </div>

              {/* Left Column (Hero Visual Bag Card) */}
              <div className="md:col-span-5 flex justify-center">
                <div className="relative w-full max-w-sm sm:max-w-md lg:max-w-lg rounded-3xl p-4 sm:p-6 bg-white/10 backdrop-blur-md border border-white/20 shadow-2xl">
                  <div className="text-center mb-2.5">
                    <span className="text-xs sm:text-sm font-bold text-amber-300">موديل اليوم الأكثر طلباً</span>
                  </div>
                  <div className="aspect-[4/3] rounded-2xl overflow-hidden bg-white/95 p-3 shadow-inner">
                    <BagCanvasPreview config={homePreviewConfig} />
                  </div>
                  <div className="mt-3.5 flex items-center justify-between text-xs sm:text-sm text-white/90 px-1 font-bold">
                    <span>{activeCategoryObj?.nameAr}</span>
                    <span className="text-amber-300 font-extrabold text-sm sm:text-base">
                      {formatPrice(activeCategoryObj?.basePrice || 1850, currency, 'ar')}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Ambient Background Glow */}
            <div className="absolute -bottom-12 -left-12 w-80 h-80 rounded-full bg-[#9b287b]/40 blur-3xl pointer-events-none" />
          </div>
        </section>

        {/* 3. Horizontal Stories / Categories */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg sm:text-2xl font-black text-stone-900 dark:text-white">الموديلات والقصات</h2>
              <p className="text-xs sm:text-sm text-stone-500">اضغطي على أي موديل لتغيير المعاينة الحية فوراً وفلترة الكتالوج</p>
            </div>
            {selectedCategory !== 'all' && (
              <button
                onClick={() => handleSelectCategory('all')}
                className="text-xs sm:text-sm font-bold text-[#9b287b] dark:text-[#be3999] bg-[#fdf2f8] dark:bg-[#281223] px-3.5 py-1.5 rounded-full hover:underline"
              >
                إلغاء الفلتر (عرض الكل)
              </button>
            )}
          </div>

          <div className="flex gap-3 sm:gap-4 overflow-x-auto no-scrollbar scroll-touch pb-3 pt-1.5 -mx-3 px-3 sm:mx-0 sm:px-0">
            {/* "All" button */}
            <button
              onClick={() => handleSelectCategory('all')}
              className={`flex-shrink-0 flex flex-col items-center gap-2 p-2.5 sm:p-3.5 rounded-3xl transition-all cursor-pointer ${
                selectedCategory === 'all'
                  ? 'bg-[#fdf2f8] dark:bg-[#281223] text-[#9b287b] dark:text-[#be3999] font-black ring-2 ring-[#9b287b]/40 shadow-sm'
                  : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 bg-white dark:bg-[#15151e] border border-stone-200/80 dark:border-stone-800'
              }`}
            >
              <div
                className={`w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center text-2xl sm:text-3xl shadow-sm border transition-transform ${
                  selectedCategory === 'all'
                    ? 'border-[#9b287b] bg-white dark:bg-stone-800 ring-2 ring-[#9b287b]/20 scale-105'
                    : 'border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900'
                }`}
              >
                ✨
              </div>
              <span className="text-xs sm:text-sm font-bold">الكل ({dbProducts.length})</span>
            </button>

            {/* Bag Types */}
            {dbCategories.map((bag) => {
              const bagSlug = bag.slug || bag.id;
              const isSelected = selectedCategory === bagSlug || homePreviewConfig.bagType === bagSlug;
              const count = dbProducts.filter((p) => p.category === bagSlug).length;
              return (
                <button
                  key={bagSlug}
                  onClick={() => handleSelectCategory(bagSlug)}
                  className={`flex-shrink-0 flex flex-col items-center gap-2 p-2.5 sm:p-3.5 rounded-3xl transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#fdf2f8] dark:bg-[#281223] text-[#9b287b] dark:text-[#be3999] font-black ring-2 ring-[#9b287b]/40 shadow-sm'
                      : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 bg-white dark:bg-[#15151e] border border-stone-200/80 dark:border-stone-800'
                  }`}
                >
                  <div
                    className={`w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center text-3xl sm:text-4xl shadow-sm border transition-transform ${
                      isSelected
                        ? 'border-[#9b287b] bg-white dark:bg-stone-800 ring-2 ring-[#9b287b]/30 scale-105'
                        : 'border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900'
                    }`}
                  >
                    {bag.icon || '👜'}
                  </div>
                  <span className="text-xs sm:text-sm font-bold truncate max-w-[95px]">{bag.nameAr}</span>
                  <span className="text-[10px] sm:text-xs text-stone-400">({count} موديل)</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 4. Live Interactive Sandbox Card */}
        <section className="bg-white dark:bg-[#15151e] rounded-3xl sm:rounded-[2.5rem] border border-stone-200/80 dark:border-stone-800 p-5 sm:p-8 lg:p-10 shadow-sm space-y-6 transition-colors">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-100 dark:border-stone-800 pb-5">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] sm:text-xs font-black uppercase text-[#9b287b] dark:text-[#be3999] tracking-wider bg-[#fdf2f8] dark:bg-[#281223] px-3 py-1 rounded-md border border-[#9b287b]/20">
                  تفاعلي مباشر
                </span>
                <span className="text-xs sm:text-sm font-bold text-stone-500">
                  الموديل المختار حالياً: <strong className="text-stone-900 dark:text-white">{activeCategoryObj?.nameAr}</strong>
                </span>
              </div>
              <h3 className="text-lg sm:text-2xl font-black text-stone-900 dark:text-white mt-1.5">
                جربي تغيير الموديل، الألوان، والحفر الآن:
              </h3>
            </div>

            <button
              onClick={() => handleOpenConfiguratorWithBag(homePreviewConfig.bagType)}
              className="text-xs sm:text-sm font-bold text-white bg-[#9b287b] hover:bg-[#831f67] px-5 py-3 rounded-2xl flex items-center gap-2 shadow-md transition-all self-start sm:self-auto"
            >
              <Sparkles className="w-4 h-4 text-amber-300" />
              <span>فتح معالج التفصيل الكامل (8 خطوات)</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 lg:gap-10 items-center">
            {/* Canvas Preview Column */}
            <div className="md:col-span-6 lg:col-span-7">
              <BagCanvasPreview
                config={homePreviewConfig}
                imageUrl={activeCategoryObj?.image || filteredProducts[0]?.image}
                className="max-h-[340px] sm:max-h-[440px]"
              />
            </div>

            {/* Interactive Controls Column */}
            <div className="md:col-span-6 lg:col-span-5 space-y-5 sm:space-y-6">
              {/* Quick Model Selector Pills */}
              <div className="space-y-2.5">
                <span className="text-xs sm:text-sm font-bold text-stone-800 dark:text-stone-200 block">اختيار قصة الشنطة المعروضة:</span>
                <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
                  {dbCategories.map((type) => {
                    const typeSlug = type.slug || type.id;
                    const isCurrent = homePreviewConfig.bagType === typeSlug;
                    return (
                      <button
                        key={typeSlug}
                        onClick={() => handleSelectCategory(typeSlug)}
                        className={`p-2.5 rounded-2xl text-xs sm:text-sm font-bold border transition-all flex items-center justify-center gap-1.5 ${
                          isCurrent
                            ? 'border-[#9b287b] bg-[#fdf2f8] dark:bg-[#281223] text-[#9b287b] dark:text-[#be3999] shadow-sm'
                            : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300 hover:bg-stone-50'
                        }`}
                      >
                        <span className="text-base sm:text-lg">{type.icon || '👜'}</span>
                        <span className="truncate">{type.nameAr?.split(' ')[0] || type.nameAr}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quick Live Color Toggles */}
              <div className="space-y-2.5">
                <span className="text-xs sm:text-sm font-bold text-stone-800 dark:text-stone-200 block">اختيار لون الجلد:</span>
                <div className="flex flex-wrap gap-2.5 sm:gap-3">
                  {COLORS.map((col) => (
                    <button
                      key={col.id}
                      onClick={() => setHomePreviewConfig({ ...homePreviewConfig, primaryColorId: col.id })}
                      className={`w-9 h-9 sm:w-11 sm:h-11 rounded-full border transition-all flex items-center justify-center ${
                        homePreviewConfig.primaryColorId === col.id
                          ? 'ring-2 ring-offset-2 ring-[#9b287b] scale-110 shadow-md'
                          : 'border-black/10 hover:scale-105'
                      }`}
                      style={{ backgroundColor: col.hex }}
                      title={col.nameAr}
                    >
                      {homePreviewConfig.primaryColorId === col.id && (
                        <Check className="w-4 h-4 sm:w-5 sm:h-5 text-white drop-shadow-md" />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* Quick Monogram Input */}
              <div className="space-y-2.5">
                <span className="text-xs sm:text-sm font-bold text-stone-800 dark:text-stone-200 block">حفر اسمك أو حروفك بالذهب:</span>
                <div className="flex gap-2.5 items-center">
                  <input
                    type="text"
                    maxLength={6}
                    value={homePreviewConfig.monogram.text}
                    onChange={(e) =>
                      setHomePreviewConfig({
                        ...homePreviewConfig,
                        monogram: { ...homePreviewConfig.monogram, text: e.target.value.toUpperCase() },
                      })
                    }
                    placeholder="مثلاً: LOLA"
                    className="flex-1 px-4 py-3 text-xs sm:text-sm font-bold rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 uppercase tracking-widest text-center focus:ring-2 focus:ring-[#9b287b] focus:outline-none"
                  />
                  <button
                    onClick={() => handleOpenConfiguratorWithBag(homePreviewConfig.bagType)}
                    className="px-5 sm:px-6 py-3 bg-stone-900 dark:bg-white text-white dark:text-stone-900 text-xs sm:text-sm font-bold rounded-2xl shadow-sm hover:opacity-90 transition-opacity flex-shrink-0"
                  >
                    تثبيت وطلب
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 5. Featured Bags Catalog Grid */}
        <section id="catalog-section" className="space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl sm:text-2xl lg:text-3xl font-black text-stone-900 dark:text-white">
                {selectedCategory === 'all'
                  ? 'أكثر الشنط طلباً في مصر'
                  : `شنط ${activeCategoryObj?.nameAr || ''}`}
              </h2>
              <p className="text-xs sm:text-sm text-stone-500">
                عرض {filteredProducts.length} تصميم جاهز للشحن أو قابل للتعديل بالكامل
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-6">
            {filteredProducts.map((prod) => {
              const isLiked = likedProductIds.includes(prod.id);
              const isOutOfStock = prod.stock !== undefined && prod.stock <= 0;
              const isLowStock = prod.stock !== undefined && prod.stock > 0 && prod.stock <= 5;
              const productDiscount = Math.min(100, Math.max(0, Number(prod.discountPercent || 0)));
              const salePrice = getProductSalePrice(prod);

              return (
                <div
                  key={prod.id}
                  className={`rounded-3xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#15151e] overflow-hidden shadow-sm flex flex-col justify-between hover:shadow-xl transition-all group ${
                    isOutOfStock ? 'border-dashed border-stone-300 dark:border-stone-700' : ''
                  }`}
                >
                  <div className="relative aspect-square overflow-hidden bg-stone-100 dark:bg-stone-900">
                    <ProductImageCarousel product={prod} isOutOfStock={isOutOfStock} />

                    {/* Like button */}
                    <button
                      onClick={() => toggleLike(prod.id)}
                      className="absolute top-2.5 left-2.5 sm:top-3 sm:left-3 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/90 dark:bg-stone-900/90 backdrop-blur-md flex items-center justify-center text-stone-600 dark:text-stone-300 shadow-sm hover:scale-110 transition-transform"
                    >
                      <Heart
                        className={`w-4 h-4 sm:w-4.5 sm:h-4.5 transition-colors ${
                          isLiked ? 'fill-red-500 text-red-500' : 'text-stone-600 dark:text-stone-300'
                        }`}
                      />
                    </button>

                    {/* Badges: Out of Stock, Low Stock, or Best Seller */}
                    <div className="absolute top-2.5 right-2.5 sm:top-3 sm:right-3 flex flex-col gap-1 items-end z-10">
                      {isOutOfStock ? (
                        <span className="bg-stone-900/95 text-stone-200 text-[9px] sm:text-[11px] font-black px-2.5 py-1 rounded-full shadow-md border border-stone-700/80 backdrop-blur-sm">
                          نفدت الكمية
                        </span>
                      ) : isLowStock ? (
                        <span className="bg-amber-600/95 text-white text-[9px] sm:text-[10px] font-black px-2 py-0.5 rounded-full shadow-md animate-pulse">
                          {prod.stock === 1 ? 'باقي قطعة واحدة!' : `باقي ${prod.stock} فقط!`}
                        </span>
                      ) : prod.isBestSeller ? (
                        <span className="bg-[#9b287b] text-white text-[9px] sm:text-[11px] font-black px-2.5 py-1 rounded-full shadow-sm">
                          الأكثر مبيعاً ⭐
                        </span>
                      ) : null}
                    </div>

                    {/* Quick Add To Cart icon button directly on the photo (only if in stock) */}
                    {!isOutOfStock && (
                      <button
                        onClick={(e) => handleDirectBuy(prod, e)}
                        title="شراء فوري مباشر"
                        className="absolute bottom-2.5 left-2.5 sm:bottom-3 sm:left-3 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#9b287b] hover:bg-[#831f67] text-white shadow-lg flex items-center justify-center active:scale-90 transition-transform cursor-pointer z-10"
                      >
                        <ShoppingBag className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div className="p-3.5 sm:p-5 space-y-2.5">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-1 text-xs">
                        <div className="flex items-center gap-1 text-amber-500 font-bold">
                          <Star className="w-3.5 h-3.5 fill-amber-400" />
                          <span>{prod.rating || 5.0}</span>
                          <span className="text-stone-400 font-normal">({prod.reviewCount || 40})</span>
                        </div>

                        {/* Remaining Stock indicator */}
                        {isOutOfStock ? (
                          <span className="text-[10px] sm:text-[11px] font-black text-red-500 bg-red-50 dark:bg-red-950/40 px-1.5 py-0.5 rounded-md">
                            غير متوفر
                          </span>
                        ) : isLowStock ? (
                          <span className="text-[10px] sm:text-[11px] font-black text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 rounded-md">
                            المتبقي: {prod.stock} قطع
                          </span>
                        ) : (
                          <span className="text-[10px] sm:text-[11px] text-stone-400 font-medium">
                            المتبقي: {prod.stock ?? 10}
                          </span>
                        )}
                      </div>

                      <h3 className="text-xs sm:text-base font-bold text-stone-900 dark:text-white line-clamp-1">
                        {prod.nameAr}
                      </h3>
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <p className="text-sm sm:text-lg font-black text-[#9b287b] dark:text-[#be3999]">
                          {formatPrice(salePrice, currency, 'ar')}
                        </p>
                        {productDiscount > 0 && (
                          <>
                            <span className="text-[10px] sm:text-xs text-stone-400 line-through">
                              {formatPrice(prod.price, currency, 'ar')}
                            </span>
                            <span className="text-[9px] sm:text-[10px] font-black text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded-md">
                              خصم {productDiscount}%
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="pt-1.5 flex flex-col gap-2">
                      {/* Direct Buy Button (Fast Add to Cart) */}
                      {isOutOfStock ? (
                        <button
                          disabled
                          className="w-full py-2.5 sm:py-3 rounded-xl sm:rounded-2xl bg-stone-100 dark:bg-stone-800 text-stone-400 dark:text-stone-500 text-xs sm:text-sm font-bold cursor-not-allowed flex items-center justify-center gap-2 border border-stone-200 dark:border-stone-700/60"
                        >
                          <span>نفدت الكمية من المخزون</span>
                        </button>
                      ) : (
                        <button
                          onClick={(e) => handleDirectBuy(prod, e)}
                          className="w-full py-2.5 sm:py-3 rounded-xl sm:rounded-2xl bg-[#9b287b] hover:bg-[#831f67] active:scale-95 text-white text-xs sm:text-sm font-bold shadow-md shadow-[#9b287b]/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <ShoppingBag className="w-4 h-4" />
                          <span>شراء فوري</span>
                        </button>
                      )}

                      {/* Customize in 3D Button */}
                      {isOutOfStock ? (
                        <button
                          disabled
                          className="w-full py-2 sm:py-2.5 rounded-xl sm:rounded-2xl bg-stone-100 dark:bg-stone-800 text-stone-400 dark:text-stone-500 text-xs sm:text-sm font-medium border border-stone-200 dark:border-stone-700/40 cursor-not-allowed flex items-center justify-center gap-1.5 opacity-60"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>غير متوفر للتخصيص</span>
                        </button>
                      ) : (
                        <button
                          onClick={() => handleOpenConfiguratorWithProduct(prod)}
                          className="w-full py-2 sm:py-2.5 rounded-xl sm:rounded-2xl bg-[#fdf2f8] dark:bg-[#281223] text-[#9b287b] dark:text-[#be3999] hover:bg-[#fae8f3] dark:hover:bg-[#381531] text-xs sm:text-sm font-bold border border-[#9b287b]/20 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>خصصها بذوقك</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 6. Gifting & Luxury Experience Banner */}
        <section id="gifts-section">
          <div className="p-6 sm:p-8 rounded-3xl bg-gradient-to-r from-amber-50 via-orange-50 to-pink-50 dark:from-amber-950/20 dark:via-orange-950/20 dark:to-pink-950/20 border border-amber-200/60 dark:border-amber-900/40 flex flex-col sm:flex-row items-center gap-6">
            <div className="w-16 h-16 rounded-3xl bg-amber-500/10 text-amber-800 dark:text-amber-300 flex items-center justify-center flex-shrink-0 text-3xl shadow-sm">
              🎁
            </div>
            <div className="space-y-1.5 text-center sm:text-right flex-1">
              <h3 className="text-base sm:text-lg font-black text-amber-950 dark:text-amber-200">خدمة الإهداء الملكي الفاخرة</h3>
              <p className="text-xs sm:text-sm text-amber-900/80 dark:text-amber-300/80 leading-relaxed max-w-2xl">
                نوصل الشنطة في بوكس فاخر مغناطيسي مع شريطة ستان وكارت يحمل كلماتك الخاصة مباشرة لصاحب الهدية أينما كان في مصر مع إخفاء الفاتورة تماماً.
              </p>
            </div>
            <div className="flex items-center gap-2.5 flex-shrink-0 w-full sm:w-auto">
              <button
                onClick={() => setIsGiftModalOpen(true)}
                className="flex-1 sm:flex-none px-4 py-3 rounded-2xl bg-white dark:bg-stone-800 text-stone-800 dark:text-white border border-stone-200 dark:border-stone-700 text-xs font-bold hover:bg-stone-50 dark:hover:bg-stone-750 transition-all shadow-sm"
              >
                تفاصيل التغليف الملكي
              </button>
              <button
                onClick={() => {
                  setSelectedBagTypeForConfig('crossbody');
                  setSelectedProductForConfig(null);
                  setIsConfiguratorOpen(true);
                }}
                className="flex-1 sm:flex-none px-6 py-3 rounded-2xl bg-[#9b287b] text-white text-xs font-bold hover:bg-[#831f67] shadow-md transition-all"
              >
                تفصيل شنطة كهدية
              </button>
            </div>
          </div>
        </section>

        {/* 7. Trust & Guarantee Badges */}
        <section className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 text-center">
          <div className="p-4 bg-white dark:bg-[#15151e] rounded-3xl border border-stone-200 dark:border-stone-800 space-y-1.5 shadow-sm">
            <ShieldCheck className="w-6 h-6 text-[#9b287b] mx-auto" />
            <span className="text-xs font-bold text-stone-900 dark:text-white block">جلد طبيعي 100%</span>
            <span className="text-[11px] text-stone-500 block">خامات إيطالية ممتازة</span>
          </div>

          <div className="p-4 bg-white dark:bg-[#15151e] rounded-3xl border border-stone-200 dark:border-stone-800 space-y-1.5 shadow-sm">
            <Truck className="w-6 h-6 text-[#9b287b] mx-auto" />
            <span className="text-xs font-bold text-stone-900 dark:text-white block">شحن لكل محافظات مصر</span>
            <span className="text-[11px] text-stone-500 block">معاينة الشنطة عند الاستلام</span>
          </div>

          <div className="p-4 bg-white dark:bg-[#15151e] rounded-3xl border border-stone-200 dark:border-stone-800 space-y-1.5 shadow-sm">
            <Sparkles className="w-6 h-6 text-[#9b287b] mx-auto" />
            <span className="text-xs font-bold text-stone-900 dark:text-white block">حفر بالذهب الخالص</span>
            <span className="text-[11px] text-stone-500 block">حراري يدوم للأبد</span>
          </div>

          <div className="p-4 bg-white dark:bg-[#15151e] rounded-3xl border border-stone-200 dark:border-stone-800 space-y-1.5 shadow-sm">
            <Eye className="w-6 h-6 text-[#9b287b] mx-auto" />
            <span className="text-xs font-bold text-stone-900 dark:text-white block">معاينة لحظية 100%</span>
            <span className="text-[11px] text-stone-500 block">مطابقة للواقع تماماً</span>
          </div>
        </section>
      </main>

      {/* 8. Bottom Navigation (Mobile Only) */}
      <BottomNav
        activeTab={activeTab}
        onChangeTab={(tab) => {
          setActiveTab(tab);
          if (tab === 'catalog') {
            document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
          } else if (tab === 'customize') {
            setIsConfiguratorOpen(true);
          } else if (tab === 'orders') {
            setIsProfileOpen(true);
          } else if (tab === 'gifts') {
            setIsGiftModalOpen(true);
            document.getElementById('gifts-section')?.scrollIntoView({ behavior: 'smooth' });
          }
        }}
        onOpenCustomize={() => setIsConfiguratorOpen(true)}
        cartCount={cartItems.reduce((acc, i) => acc + i.quantity, 0)}
      />

      {/* 9. Interactive Configurator Wizard Modal */}
      <BagConfiguratorModal
        isOpen={isConfiguratorOpen}
        onClose={() => {
          setIsConfiguratorOpen(false);
          setSelectedProductForConfig(null);
        }}
        initialBagType={selectedBagTypeForConfig}
        initialProduct={selectedProductForConfig}
        categories={dbCategories}
        onAddToCart={handleAddToCart}
      />

      {/* 10. Sliding Cart & Checkout Drawer */}
      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        items={cartItems}
        onUpdateQuantity={handleUpdateQuantity}
        onRemoveItem={handleRemoveItem}
        onClearCart={() => setCartItems([])}
        onOrderSuccess={(orderedItems) => {
          // Immediately reflect decremented stock in UI before AJAX refetch completes
          setDbProducts((prev) =>
            prev.map((prod) => {
              const orderedQty = orderedItems
                .filter((item) => (item.productId || item.product?.id) === prod.id)
                .reduce((sum, item) => sum + item.quantity, 0);
              if (orderedQty > 0 && prod.stock !== undefined) {
                return { ...prod, stock: Math.max(0, prod.stock - orderedQty) };
              }
              return prod;
            })
          );
          fetchProducts();
        }}
        onRefreshStock={fetchProducts}
      />

      {/* 11. User Profile & Order History Modal */}
      <UserProfileModal
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
        onOpenAdmin={() => setIsAdminOpen(true)}
        onOrderUpdated={fetchProducts}
      />

      {/* 12. Admin Control Panel Modal */}
      <AdminDashboardModal
        isOpen={isAdminOpen}
        onClose={() => setIsAdminOpen(false)}
        onProductsUpdated={fetchProducts}
        onCategoriesUpdated={fetchCategories}
      />

      {/* 13. Luxury Gifting Experience Modal */}
      <GiftServiceModal
        isOpen={isGiftModalOpen}
        onClose={() => setIsGiftModalOpen(false)}
        onStartGiftBag={() => {
          setSelectedBagTypeForConfig('crossbody');
          setSelectedProductForConfig(null);
          setIsConfiguratorOpen(true);
        }}
      />

      {/* 14. Stock limit notification toast */}
      {stockToast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-stone-900/95 dark:bg-stone-800/95 text-white px-5 py-3 rounded-2xl shadow-2xl border border-stone-700 text-xs sm:text-sm font-bold animate-in fade-in slide-in-from-bottom-4 flex items-center gap-2.5 backdrop-blur-md max-w-[90vw]">
          <AlertCircle className="w-4 h-4 text-amber-400 flex-shrink-0" />
          <span>{stockToast}</span>
        </div>
      )}
    </div>
  );
}
