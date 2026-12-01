'use client';

import React, { useEffect, useState } from 'react';
import { CartItem } from '@/types/bag';
import { formatPrice } from '@/lib/utils';
import { useAuth } from '@/context/AuthContext';
import { useAppSettings } from '@/context/ThemeContext';
import {
  X,
  Trash2,
  Plus,
  Minus,
  ShoppingCart,
  Gift,
  CreditCard,
  MapPin,
  CheckCircle2,
  Lock,
  AlertCircle,
  MessageCircle,
} from 'lucide-react';
import confetti from 'canvas-confetti';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  onUpdateQuantity: (id: string, delta: number) => void;
  onRemoveItem: (id: string) => void;
  onClearCart: () => void;
  onOrderSuccess?: (orderedItems: CartItem[]) => void;
  onRefreshStock?: () => void;
}

interface SavedAddress {
  id: string;
  label: string;
  city: string;
  area: string;
  street: string;
  building?: string | null;
  isDefault: boolean;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  onClose,
  items,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  onOrderSuccess,
  onRefreshStock,
}) => {
  const { user, openAuthModal } = useAuth();
  const { currency } = useAppSettings();

  const [promoCode, setPromoCode] = useState('');
  const [discountPercent, setDiscountPercent] = useState(0);
  const [promoError, setPromoError] = useState('');
  const [orderError, setOrderError] = useState('');
  const [isGift, setIsGift] = useState(false);
  const [giftMessage, setGiftMessage] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [deliveryArea, setDeliveryArea] = useState('');
  const [fullAddress, setFullAddress] = useState('');
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [isSavingAddress, setIsSavingAddress] = useState(false);
  const [newAddress, setNewAddress] = useState({
    label: 'المنزل',
    city: 'القاهرة',
    area: '',
    street: '',
    building: '',
    isDefault: true,
  });
  const [paymentMethod, setPaymentMethod] = useState<'instapay' | 'bank_transfer' | 'cod'>('cod');
  const [paymentProof, setPaymentProof] = useState('');
  const [isPreparingProof, setIsPreparingProof] = useState(false);
  const [paymentSettings, setPaymentSettings] = useState({
    instapayNumber: '01050033328',
    bankAccountNumber: '',
    bankName: '',
    bankAccountName: '',
  });
  const [isOrderPlaced, setIsOrderPlaced] = useState(false);
  const [placedOrderNumber, setPlacedOrderNumber] = useState('');
  const [placedOrderTotal, setPlacedOrderTotal] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isApplyingPromo, setIsApplyingPromo] = useState(false);
  const [appliedPromoCode, setAppliedPromoCode] = useState('');

  useEffect(() => {
    if (!isOpen) return;

    fetch('/api/settings', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.settings) setPaymentSettings(data.settings);
      })
      .catch((error) => console.error('Failed to load payment settings:', error));
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !user?.id) return;

    fetch(`/api/user/addresses?userId=${encodeURIComponent(user.id)}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (!data.success || !Array.isArray(data.addresses)) return;
        setSavedAddresses(data.addresses);
        const preferred = data.addresses.find((address: SavedAddress) => address.isDefault) || data.addresses[0];
        if (preferred) {
          setSelectedAddressId(preferred.id);
          setDeliveryArea(preferred.area);
          setFullAddress([preferred.city, preferred.area, preferred.street, preferred.building].filter(Boolean).join('، '));
        }
      })
      .catch(() => setSavedAddresses([]));
  }, [isOpen, user?.id]);

  if (!isOpen) return null;

  const subtotal = items.reduce((sum, item) => sum + item.calculatedPrice * item.quantity, 0);
  const deliveryFee = 0;
  const discountAmount = (subtotal * discountPercent) / 100;
  const total = Math.max(0, subtotal - discountAmount + deliveryFee);

  const handlePaymentProofChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setOrderError('يرجى اختيار صورة صحيحة لإثبات الدفع.');
      return;
    }

    setIsPreparingProof(true);
    setOrderError('');
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const maxDimension = 1000;
        const scale = Math.min(1, maxDimension / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const context = canvas.getContext('2d');
        if (!context) {
          setOrderError('تعذر تجهيز صورة إثبات الدفع. حاول اختيار صورة أخرى.');
          setIsPreparingProof(false);
          return;
        }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        setPaymentProof(canvas.toDataURL('image/jpeg', 0.68));
        setIsPreparingProof(false);
      };
      image.onerror = () => {
        setOrderError('تعذر قراءة صورة إثبات الدفع. حاول اختيار صورة أخرى.');
        setIsPreparingProof(false);
      };
      image.src = String(reader.result);
    };
    reader.onerror = () => {
      setOrderError('تعذر قراءة صورة إثبات الدفع. حاول اختيار صورة أخرى.');
      setIsPreparingProof(false);
    };
    reader.readAsDataURL(file);
  };

  const handleApplyPromo = async () => {
    const cleanCode = promoCode.trim().toUpperCase();
    if (!cleanCode) {
      setPromoError('يرجى إدخال كود الخصم أولاً');
      return;
    }
    setIsApplyingPromo(true);
    setPromoError('');
    try {
      const res = await fetch(`/api/promos?code=${encodeURIComponent(cleanCode)}`);
      const data = await res.json();
      if (data.success && data.promo) {
        setDiscountPercent(data.promo.discountPercent);
        setAppliedPromoCode(data.promo.code);
        setPromoError('');
        try {
          confetti({
            particleCount: 40,
            spread: 50,
            origin: { y: 0.6 },
            colors: ['#10b981', '#9b287b', '#ffffff'],
          });
        } catch (e) {}
      } else {
        setDiscountPercent(0);
        setAppliedPromoCode('');
        setPromoError(data.error || 'كود الخصم غير صالح أو منتهي الصلاحية');
      }
    } catch (e) {
      setDiscountPercent(0);
      setAppliedPromoCode('');
      setPromoError('فشل الاتصال بالخادم للتحقق من كود الخصم');
    } finally {
      setIsApplyingPromo(false);
    }
  };

  const handleSelectAddress = (addressId: string) => {
    const address = savedAddresses.find((item) => item.id === addressId);
    setSelectedAddressId(addressId);
    if (!address) return;
    setDeliveryArea(address.area);
    setFullAddress([address.city, address.area, address.street, address.building].filter(Boolean).join('، '));
  };

  const handleSaveAddress = async () => {
    if (!user?.id) {
      openAuthModal(() => {});
      return;
    }
    if (!newAddress.area.trim() || !newAddress.street.trim()) {
      setOrderError('اكتب المنطقة واسم الشارع لإضافة عنوان الشحن.');
      return;
    }

    setIsSavingAddress(true);
    setOrderError('');
    try {
      const res = await fetch('/api/user/addresses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: user.id, ...newAddress }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.address) {
        setOrderError(data.error || 'تعذر حفظ عنوان الشحن.');
        return;
      }

      const nextAddresses = newAddress.isDefault
        ? savedAddresses.map((address) => ({ ...address, isDefault: false })).concat(data.address)
        : [...savedAddresses, data.address];
      setSavedAddresses(nextAddresses);
      setSelectedAddressId(data.address.id);
      setDeliveryArea(data.address.area);
      setFullAddress([data.address.city, data.address.area, data.address.street, data.address.building].filter(Boolean).join('، '));
      setShowAddressForm(false);
      setNewAddress({ label: 'المنزل', city: 'القاهرة', area: '', street: '', building: '', isDefault: false });
    } catch {
      setOrderError('تعذر الاتصال بالخادم لحفظ العنوان.');
    } finally {
      setIsSavingAddress(false);
    }
  };

  const handlePlaceOrder = async () => {
    // GATING: Require user login before order can be placed!
    if (!user) {
      openAuthModal(() => {
        // Callback after login if needed
      });
      return;
    }

    setOrderError('');

    if (!selectedAddressId || !fullAddress.trim()) {
      setOrderError('يجب اختيار أو إضافة عنوان شحن قبل تأكيد الطلب.');
      return;
    }

    const requiresPaymentProof = paymentMethod !== 'cod';
    if (requiresPaymentProof && !paymentProof) {
      setOrderError('يجب إرفاق صورة إثبات عملية الدفع قبل تأكيد الطلب.');
      return;
    }

    if (isPreparingProof) {
      setOrderError('جاري تجهيز صورة إثبات الدفع، انتظر لحظة ثم حاول مرة أخرى.');
      return;
    }

    // Pre-flight check: verify stock for all cart items
    const invalidStockItem = items.find((item) => {
      const stock = item.product?.stock;
      return stock !== undefined && (stock <= 0 || item.quantity > stock);
    });

    if (invalidStockItem) {
      const stock = invalidStockItem.product?.stock ?? 0;
      const itemName = invalidStockItem.product?.nameAr || invalidStockItem.customSummaryText;
      if (stock <= 0) {
        setOrderError(`منتج "${itemName}" نفد من المخزون تماماً. يرجى حذفه للمتابعة.`);
      } else {
        setOrderError(`الكمية المطلوبة من "${itemName}" (${invalidStockItem.quantity} قطع) تتجاوز المخزون المتاح (${stock} فقط). يرجى تقليل الكمية.`);
      }
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          customerName: user.name || recipientName || 'عميل باجي',
          customerPhone: user.phone || '01000000000',
          deliveryArea,
          fullAddress,
          isGift,
          recipientName,
          giftMessage,
          subtotal,
          discount: discountAmount,
          deliveryFee,
          total,
          promoCode,
          paymentMethod,
          paymentProof: requiresPaymentProof ? paymentProof : null,
          items,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.order) {
        setOrderError(data.error || 'عذراً، تعذر إتمام الطلب. يرجى التحقق من توفر المنتجات.');
        if (data.code === 'OUT_OF_STOCK' || data.code === 'INSUFFICIENT_STOCK') {
          onRefreshStock?.();
        }
        setIsSubmitting(false);
        return;
      }

      const orderedItems = [...items];
      setPlacedOrderTotal(total);
      setPlacedOrderNumber(data.order.orderNumber);
      setIsSubmitting(false);
      setIsOrderPlaced(true);

      // Send the order text and payment proof after the order response so a
      // slow Green API media upload cannot block the checkout screen.
      void fetch('/api/orders/notify-whatsapp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: data.order.id, userId: user.id }),
      }).catch((whatsappError) => {
        console.error('Failed to start WhatsApp order notification:', whatsappError);
      });

      setPromoCode('');
      setDiscountPercent(0);
      setAppliedPromoCode('');
      setPaymentProof('');
      setOrderError('');

      // Immediately notify parent to update remaining stock in UI & re-fetch from DB
      onOrderSuccess?.(orderedItems);
      onClearCart();

      try {
        confetti({
          particleCount: 120,
          spread: 90,
          origin: { y: 0.5 },
          colors: ['#9b287b', '#c69b59', '#2dd36f', '#ffffff'],
        });
      } catch (e) {}
    } catch (e) {
      setOrderError('حدث خطأ أثناء الاتصال بالخادم لتسجيل الطلب.');
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    if (isOrderPlaced) {
      setIsOrderPlaced(false);
    }
    onClose();
  };

  return (
    <div className={`fixed inset-0 z-50 flex bg-black/60 backdrop-blur-sm ${isOrderPlaced ? 'items-center justify-center p-4' : 'justify-end'}`} dir="rtl">
      <div className={`w-full max-w-md bg-white dark:bg-[#15151e] text-stone-900 dark:text-white shadow-2xl flex flex-col justify-between overflow-hidden border-stone-200 dark:border-stone-800 transition-colors ${isOrderPlaced ? 'h-auto max-h-[90vh] rounded-3xl border' : 'h-full border-r'}`}>
        {/* Top Header */}
        <div className="p-4 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between bg-white dark:bg-[#15151e] sticky top-0 z-10">
          <div className="flex items-center gap-2">
            <ShoppingCart className="w-5 h-5 text-[#9b287b]" />
            <h2 className="text-base font-bold text-stone-900 dark:text-white">عربة التسوق ({items.length})</h2>
          </div>
          <button
            onClick={handleClose}
            className="w-8 h-8 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center hover:bg-stone-200 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Success screen after order placed */}
        {isOrderPlaced ? (
          <div className="flex-1 p-6 flex flex-col items-center justify-center text-center space-y-4">
            <div className="w-20 h-20 rounded-full bg-[#fdf2f8] dark:bg-[#2a1122] text-[#9b287b] flex items-center justify-center shadow-lg">
              <CheckCircle2 className="w-12 h-12" />
            </div>
            <h3 className="text-xl font-black text-stone-900 dark:text-white">تم استلام طلبك بنجاح! 🎉</h3>
            <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed max-w-xs">
              رقم الطلب: <strong className="text-stone-900 dark:text-white">{placedOrderNumber}</strong>
              <br />
              تم حفظ الطلب في حسابك بقاعدة البيانات ونقله لورشة التصنيع.
            </p>
            <div className="p-4 bg-stone-50 dark:bg-stone-900/60 rounded-2xl border border-stone-200 dark:border-stone-800 text-right w-full text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-stone-500">منطقة التوصيل:</span>
                <span className="font-bold text-stone-800 dark:text-stone-200">{deliveryArea}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">طريقة الدفع:</span>
                <span className="font-bold text-stone-800 dark:text-stone-200">
                  {paymentMethod === 'instapay'
                    ? 'InstaPay'
                    : paymentMethod === 'bank_transfer'
                    ? 'تحويل بنكي'
                    : 'كاش عند الاستلام'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">المبلغ الإجمالي:</span>
                <span className="font-bold text-[#9b287b]">{formatPrice(placedOrderTotal, currency, 'ar')}</span>
              </div>
            </div>
            <a
              href={`https://wa.me/201093380006?text=${encodeURIComponent(`مرحباً، أريد استكمال الطلب رقم ${placedOrderNumber}`)}`}
              target="_blank"
              rel="noreferrer"
              className="w-full py-3.5 rounded-2xl bg-[#25D366] text-white font-bold text-sm shadow-md hover:bg-[#1ebe5d] transition-all flex items-center justify-center gap-2"
            >
              <MessageCircle className="w-5 h-5" />
              <span>لاستكمال الطلب عبر واتساب: 01093380006</span>
            </a>
            <button
              onClick={handleClose}
              className="w-full py-3.5 rounded-2xl bg-[#9b287b] text-white font-bold text-sm shadow-md hover:bg-[#831f67] transition-all"
            >
              متابعة التسوق
            </button>
          </div>
        ) : items.length === 0 ? (
          /* Empty Cart */
          <div className="flex-1 p-8 flex flex-col items-center justify-center text-center space-y-3">
            <div className="w-16 h-16 rounded-full bg-stone-100 dark:bg-stone-800 flex items-center justify-center text-stone-400">
              <ShoppingCart className="w-8 h-8" />
            </div>
            <h3 className="text-base font-bold text-stone-800 dark:text-stone-200">عربتك فارغة حالياً</h3>
            <p className="text-xs text-stone-500 max-w-xs">
              ابدأ الآن بتخصيص شنطتك المميزة واختيار ألوانك وحفر حروفك بأعلى جودة يدوية.
            </p>
            <button
              onClick={onClose}
              className="mt-3 px-6 py-2.5 rounded-2xl bg-[#9b287b] text-white text-xs font-bold shadow-md hover:bg-[#831f67] transition-all"
            >
              اكتشف الشنط وخصص الآن
            </button>
          </div>
        ) : (
          /* Items List & Checkout Sections */
          <div className="flex-1 overflow-y-auto p-4 space-y-4 no-scrollbar">
            {/* User Login Notice if not logged in (Lola.do Style) */}
            {!user && (
              <div className="p-3.5 bg-gradient-to-r from-pink-50 to-purple-50 dark:from-pink-950/40 dark:to-purple-950/40 rounded-2xl border border-pink-200 dark:border-pink-900/40 flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <h4 className="text-xs font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-[#9b287b]" />
                    تسجيل الدخول مطلوب لإتمام الطلب
                  </h4>
                  <p className="text-[11px] text-stone-500">سجل برقم هاتفك لربط الطلب وحفظ نقاطك وعناوينك</p>
                </div>
                <button
                  onClick={() => openAuthModal()}
                  className="px-3 py-1.5 rounded-xl bg-[#9b287b] text-white text-xs font-bold hover:bg-[#831f67] shadow-sm flex-shrink-0"
                >
                  دخول
                </button>
              </div>
            )}

            {/* Cart Items */}
            <div className="space-y-3">
              {items.map((item) => {
                const stock = item.product?.stock;
                const isOutOfStock = stock !== undefined && stock <= 0;
                const isExceeded = stock !== undefined && item.quantity > stock;
                const isAtMax = stock !== undefined && item.quantity >= stock && !isExceeded;

                return (
                  <div
                    key={item.id}
                    className={`p-3.5 rounded-2xl border bg-stone-50/50 dark:bg-stone-900/40 flex flex-col gap-2.5 transition-colors ${
                      isOutOfStock || isExceeded
                        ? 'border-red-300 dark:border-red-900/60 bg-red-50/30 dark:bg-red-950/20'
                        : 'border-stone-200 dark:border-stone-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 flex-1 min-w-0">
                        {(item.previewDataUrl || item.product?.image) && (
                          <img
                            src={item.previewDataUrl || item.product?.image}
                            alt={item.customSummaryText}
                            className={`w-12 h-12 rounded-xl object-cover border border-stone-200 dark:border-stone-700 flex-shrink-0 bg-stone-100 ${
                              isOutOfStock ? 'opacity-50 grayscale-[40%]' : ''
                            }`}
                          />
                        )}
                        <div className="flex-1 min-w-0">
                          <h4 className="text-xs font-bold text-stone-900 dark:text-white leading-snug line-clamp-2">
                            {item.customSummaryText}
                          </h4>
                          <p className="text-[11px] text-[#9b287b] font-semibold mt-0.5">
                            {formatPrice(item.calculatedPrice, currency, 'ar')}
                          </p>
                          {Number(item.product?.discountPercent || 0) > 0 && !item.configuration && (
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span className="text-[10px] text-stone-400 line-through">
                                {formatPrice(Number(item.product?.price || 0), currency, 'ar')}
                              </span>
                              <span className="text-[9px] font-black text-emerald-700 dark:text-emerald-300">
                                خصم {Number(item.product?.discountPercent)}%
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      <button
                        onClick={() => onRemoveItem(item.id)}
                        className="text-stone-400 hover:text-red-500 transition-colors p-1 flex-shrink-0 cursor-pointer"
                        title="حذف من السلة"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Stock Status / Warnings */}
                    {isOutOfStock ? (
                      <div className="text-[11px] font-bold text-red-600 dark:text-red-400 bg-red-100/70 dark:bg-red-950/50 px-2.5 py-1 rounded-xl flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                        <span>نفدت الكمية من المخزون! يرجى حذف المنتج للمتابعة.</span>
                      </div>
                    ) : isExceeded ? (
                      <div className="text-[11px] font-bold text-red-600 dark:text-red-400 bg-red-100/70 dark:bg-red-950/50 px-2.5 py-1 rounded-xl flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                        <span>الكمية المطلوبة ({item.quantity}) تتجاوز المخزون المتاح ({stock} فقط).</span>
                      </div>
                    ) : null}

                    {/* Quantity Controls & Stock Info */}
                    <div className="flex items-center justify-between pt-1 border-t border-stone-200/60 dark:border-stone-800">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-stone-500">الكمية:</span>
                        {stock !== undefined && !isOutOfStock && !isExceeded && (
                          <span
                            className={`text-[10px] font-medium ${
                              isAtMax ? 'text-amber-600 dark:text-amber-400 font-bold' : 'text-stone-400'
                            }`}
                          >
                            {isAtMax ? `(أقصى حد متوفر: ${stock})` : `(المتبقي: ${stock})`}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 bg-white dark:bg-stone-800 px-2 py-1 rounded-xl border border-stone-200 dark:border-stone-700">
                        <button
                          onClick={() => onUpdateQuantity(item.id, -1)}
                          className="text-stone-600 dark:text-stone-300 hover:text-stone-900 cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="text-xs font-bold text-stone-900 dark:text-white px-1">
                          {item.quantity}
                        </span>
                        <button
                          onClick={() => onUpdateQuantity(item.id, 1)}
                          disabled={isAtMax || isOutOfStock}
                          title={isAtMax ? 'وصلت للحد الأقصى للمخزون' : 'زيادة الكمية'}
                          className={`text-stone-600 dark:text-stone-300 hover:text-stone-900 ${
                            isAtMax || isOutOfStock ? 'opacity-30 cursor-not-allowed' : 'cursor-pointer'
                          }`}
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Gift Options (Like Lola) */}
            <div className="p-3.5 bg-pink-50/50 dark:bg-pink-950/20 rounded-2xl border border-pink-200/50 dark:border-pink-900/30 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Gift className="w-4 h-4 text-[#9b287b]" />
                  <span className="text-xs font-bold text-stone-900 dark:text-white">إرسال كهدية لشخص عزيز؟</span>
                </div>
                <input
                  type="checkbox"
                  checked={isGift}
                  onChange={(e) => setIsGift(e.target.checked)}
                  className="w-4 h-4 accent-[#9b287b] rounded cursor-pointer"
                />
              </div>

              {isGift && (
                <div className="space-y-2 pt-1">
                  <input
                    type="text"
                    placeholder="اسم مستلم الهدية"
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-900 dark:text-white"
                  />
                  <textarea
                    rows={2}
                    placeholder="اكتب كارت إهداء لطيف (نطبعه ونضعه داخل البوكس)..."
                    value={giftMessage}
                    onChange={(e) => setGiftMessage(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-900 dark:text-white"
                  />
                </div>
              )}
            </div>

            {/* Saved shipping addresses */}
            <div className="p-3.5 bg-stone-50 dark:bg-stone-900/40 rounded-2xl border border-stone-200 dark:border-stone-800 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-stone-800 dark:text-stone-200">
                <MapPin className="w-4 h-4 text-[#9b287b]" />
                <span>عنوان الشحن:</span>
              </div>
              {savedAddresses.length > 0 ? (
                <select
                  value={selectedAddressId}
                  onChange={(e) => handleSelectAddress(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-800 dark:text-stone-200"
                >
                  {savedAddresses.map((address) => (
                    <option key={address.id} value={address.id}>
                      {address.label} — {address.area}، {address.street}
                      {address.isDefault ? ' (افتراضي)' : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <p className="text-[11px] text-amber-700 dark:text-amber-300">أضف عنوانًا للمتابعة وإتمام الشحن.</p>
              )}
              {fullAddress && <p className="text-[11px] text-stone-500 dark:text-stone-400">{fullAddress}</p>}
              <button
                type="button"
                onClick={() => setShowAddressForm((value) => !value)}
                className="text-xs font-bold text-[#9b287b] hover:underline"
              >
                {showAddressForm ? 'إخفاء إضافة العنوان' : '+ إضافة عنوان جديد'}
              </button>

              {showAddressForm && (
                <div className="space-y-2 pt-2 border-t border-stone-200 dark:border-stone-700">
                  <div className="grid grid-cols-2 gap-2">
                    <input placeholder="اسم العنوان (المنزل)" value={newAddress.label} onChange={(e) => setNewAddress({ ...newAddress, label: e.target.value })} className="px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800" />
                    <input placeholder="المدينة" value={newAddress.city} onChange={(e) => setNewAddress({ ...newAddress, city: e.target.value })} className="px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800" />
                  </div>
                  <input placeholder="المنطقة *" value={newAddress.area} onChange={(e) => setNewAddress({ ...newAddress, area: e.target.value })} className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800" />
                  <input placeholder="اسم الشارع بالتفصيل *" value={newAddress.street} onChange={(e) => setNewAddress({ ...newAddress, street: e.target.value })} className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800" />
                  <input placeholder="رقم العمارة / علامة مميزة" value={newAddress.building} onChange={(e) => setNewAddress({ ...newAddress, building: e.target.value })} className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800" />
                  <label className="flex items-center gap-2 text-[11px] text-stone-600 dark:text-stone-300">
                    <input type="checkbox" checked={newAddress.isDefault} onChange={(e) => setNewAddress({ ...newAddress, isDefault: e.target.checked })} />
                    استخدمه كعنوان افتراضي دائمًا
                  </label>
                  <button type="button" onClick={handleSaveAddress} disabled={isSavingAddress} className="w-full py-2 rounded-xl bg-[#9b287b] text-white text-xs font-bold disabled:opacity-50">
                    {isSavingAddress ? 'جاري حفظ العنوان...' : 'حفظ واستخدام العنوان'}
                  </button>
                </div>
              )}
            </div>

            {/* Payment Method Selector */}
            <div className="p-3.5 bg-stone-50 dark:bg-stone-900/40 rounded-2xl border border-stone-200 dark:border-stone-800 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-stone-800 dark:text-stone-200">
                <CreditCard className="w-4 h-4 text-[#9b287b]" />
                <span>طريقة الدفع المفضلة:</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {[
                  { id: 'cod', name: 'كاش عند الاستلام' },
                  { id: 'instapay', name: 'InstaPay' },
                  { id: 'bank_transfer', name: 'تحويل بنكي' },
                ].map((pm) => (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => {
                      const nextPaymentMethod = pm.id as 'instapay' | 'bank_transfer' | 'cod';
                      setPaymentMethod(nextPaymentMethod);
                      if (nextPaymentMethod === 'cod') setPaymentProof('');
                    }}
                    className={`py-2 px-2.5 rounded-xl border text-center font-bold transition-all ${
                      paymentMethod === pm.id
                        ? 'border-[#9b287b] bg-[#fdf2f8] dark:bg-[#2a1122] text-[#9b287b]'
                        : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300'
                    }`}
                  >
                    {pm.name}
                  </button>
                ))}
              </div>
              {paymentMethod === 'instapay' && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 text-[11px] text-emerald-800 dark:text-emerald-300 leading-relaxed">
                  حوّل قيمة الطلب على رقم InstaPay:
                  <strong className="block text-sm mt-1 tracking-wider" dir="ltr">{paymentSettings.instapayNumber}</strong>
                  <span className="block mt-1">بعد التحويل احتفظ بصورة الإيصال، وسيتواصل معك فريقنا لتأكيد الطلب.</span>
                </div>
              )}
              {paymentMethod === 'bank_transfer' && (
                <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/50 text-[11px] text-blue-800 dark:text-blue-300 leading-relaxed">
                  <span>بيانات الحساب البنكي للتحويل:</span>
                  {paymentSettings.bankName && <strong className="block mt-1">البنك: {paymentSettings.bankName}</strong>}
                  <strong className="block text-sm mt-1 tracking-wider" dir="ltr">
                    {paymentSettings.bankAccountNumber || 'سيتم إضافة رقم الحساب قريباً'}
                  </strong>
                  {paymentSettings.bankAccountName && <span className="block mt-1">اسم الحساب: {paymentSettings.bankAccountName}</span>}
                </div>
              )}
            </div>

            {/* Payment Proof */}
            {paymentMethod !== 'cod' ? (
            <div className="p-3.5 bg-amber-50 dark:bg-amber-950/20 rounded-2xl border border-amber-200 dark:border-amber-900/50 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
                <span className="text-base">📸</span>
                <span>إرفاق صورة إثبات الدفع (مطلوب)</span>
              </div>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePaymentProofChange}
                className="w-full text-[11px] text-stone-600 dark:text-stone-300 file:ml-2 file:px-3 file:py-2 file:rounded-xl file:border-0 file:bg-[#9b287b] file:text-white file:font-bold file:cursor-pointer"
              />
              {isPreparingProof && <p className="text-[11px] text-amber-700 dark:text-amber-300">جاري تجهيز الصورة...</p>}
              {paymentProof && !isPreparingProof && (
                <div className="flex items-center gap-3">
                  <img src={paymentProof} alt="معاينة إثبات الدفع" className="w-16 h-16 rounded-xl object-cover border border-amber-200" />
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">تم إرفاق صورة إثبات الدفع ✓</span>
                </div>
              )}
            </div>
            ) : (
              <div className="p-3.5 bg-stone-50 dark:bg-stone-900/40 rounded-2xl border border-stone-200 dark:border-stone-800 text-[11px] text-stone-600 dark:text-stone-300">
                الدفع كاش عند الاستلام — لا تحتاج إلى إرفاق صورة تحويل.
              </div>
            )}

            {/* Promo Code */}
            <div className="space-y-1.5">
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="أدخل كود الخصم (Promo Code)..."
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                  className="flex-1 px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 uppercase font-mono font-bold"
                />
                <button
                  type="button"
                  onClick={handleApplyPromo}
                  disabled={isApplyingPromo}
                  className="px-4 py-2 rounded-xl bg-stone-900 dark:bg-white text-white dark:text-stone-900 text-xs font-bold hover:bg-black transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isApplyingPromo ? 'جاري التحقق...' : 'تطبيق'}
                </button>
              </div>
              {discountPercent > 0 && appliedPromoCode && (
                <div className="flex items-center justify-between text-[11px] text-emerald-600 dark:text-emerald-400 font-bold bg-emerald-50 dark:bg-emerald-950/40 p-2 rounded-xl border border-emerald-200 dark:border-emerald-900/40">
                  <span>✓ تم تفعيل كود ({appliedPromoCode}) بخصم {discountPercent}%</span>
                  <button
                    type="button"
                    onClick={() => {
                      setDiscountPercent(0);
                      setAppliedPromoCode('');
                      setPromoCode('');
                    }}
                    className="text-stone-400 hover:text-red-500 font-normal underline"
                  >
                    إلغاء
                  </button>
                </div>
              )}
              {promoError && <p className="text-[11px] text-red-500 font-medium">{promoError}</p>}
            </div>

            {/* Order Error Notification */}
            {orderError && (
              <div className="p-3.5 bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-900/60 rounded-2xl text-xs font-bold text-red-700 dark:text-red-300 flex items-start gap-2 animate-in fade-in">
                <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
                <span className="leading-relaxed">{orderError}</span>
              </div>
            )}

            {/* Price Breakdown */}
            <div className="p-3.5 bg-stone-50 dark:bg-stone-900/40 rounded-2xl border border-stone-200 dark:border-stone-800 text-xs space-y-2">
              <div className="flex justify-between text-stone-600 dark:text-stone-400">
                <span>المجموع الفرعي:</span>
                <span className="font-semibold">{formatPrice(subtotal, currency, 'ar')}</span>
              </div>
              {discountPercent > 0 && (
                <div className="flex justify-between text-green-600 font-bold">
                  <span>الخصم ({discountPercent}%):</span>
                  <span>-{formatPrice(discountAmount, currency, 'ar')}</span>
                </div>
              )}
              <div className="flex justify-between text-stone-600 dark:text-stone-400">
                <span>رسوم التوصيل:</span>
                <span className="font-semibold">
                  {deliveryFee === 0 ? 'سيتم تحديدها عبر واتساب' : formatPrice(deliveryFee, currency, 'ar')}
                </span>
              </div>
              <div className="flex justify-between text-stone-950 dark:text-white font-black text-sm pt-2 border-t border-stone-200 dark:border-stone-800">
                <span>الإجمالي النهائي:</span>
                <span className="text-[#9b287b]">{formatPrice(total, currency, 'ar')}</span>
              </div>
            </div>
          </div>
        )}

        {/* Bottom Checkout CTA */}
        {!isOrderPlaced && items.length > 0 && (
          <div className="p-4 border-t border-stone-100 dark:border-stone-800 bg-white dark:bg-[#15151e] sticky bottom-0 z-10 pb-safe">
            {(() => {
              const hasStockIssue = items.some((item) => {
                const stock = item.product?.stock;
                return stock !== undefined && (stock <= 0 || item.quantity > stock);
              });

              if (hasStockIssue) {
                return (
                  <button
                    disabled
                    className="w-full py-3.5 rounded-2xl bg-stone-200 dark:bg-stone-800 text-stone-500 dark:text-stone-400 font-bold text-sm cursor-not-allowed flex items-center justify-center gap-2 border border-stone-300 dark:border-stone-700"
                  >
                    <AlertCircle className="w-4 h-4 text-red-500" />
                    <span>يرجى تعديل الكميات للمتابعة</span>
                  </button>
                );
              }

              return (
                <button
                  onClick={handlePlaceOrder}
                  disabled={isSubmitting}
                  className="w-full py-3.5 rounded-2xl bg-[#9b287b] hover:bg-[#831f67] text-white font-bold text-sm shadow-lg shadow-[#9b287b]/25 flex items-center justify-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
                >
                  {!user ? (
                    <>
                      <Lock className="w-4 h-4" />
                      <span>تسجيل الدخول للمتابعة والدفع</span>
                    </>
                  ) : (
                    <>
                      <span>{isSubmitting ? 'جاري تسجيل الطلب...' : 'تأكيد الطلب ودفع'}</span>
                      <span className="bg-white/20 px-2 py-0.5 rounded-lg text-xs">
                        {formatPrice(total, currency, 'ar')}
                      </span>
                    </>
                  )}
                </button>
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
};
