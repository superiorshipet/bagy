import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { OrderStatus } from '@/generated/prisma/client';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId');

    const whereClause = userId ? { userId } : {};

    const orders = await prisma.order.findMany({
      where: whereClause,
      include: {
        items: {
          include: {
            customization: true,
            product: true,
          },
        },
        user: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({ success: true, orders });
  } catch (error: any) {
    console.error('Error fetching orders:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      userId,
      customerName,
      customerPhone,
      deliveryArea,
      fullAddress,
      notes,
      isGift,
      recipientName,
      giftMessage,
      subtotal,
      discount,
      deliveryFee,
      total,
      promoCode,
      paymentMethod,
      paymentProof,
      items,
    } = body;

    const requiresPaymentProof = !['cod', 'cash'].includes(String(paymentMethod || '').toLowerCase());

    if (requiresPaymentProof && (!paymentProof || typeof paymentProof !== 'string')) {
      return NextResponse.json(
        { success: false, error: 'يجب إرفاق صورة إثبات عملية الدفع قبل تأكيد الطلب.' },
        { status: 400 }
      );
    }

    if (typeof paymentProof === 'string' && paymentProof.length > 8_000_000) {
      return NextResponse.json(
        { success: false, error: 'صورة إثبات الدفع كبيرة جداً. يرجى اختيار صورة أصغر.' },
        { status: 400 }
      );
    }

    const orderNumber = `BGY-${Math.floor(100000 + Math.random() * 900000)}`;
    const catalogPrices = new Map<string, { price: number; discountPercent: number }>();

    // Verify stock for all catalog products before creating the order
    if (items && Array.isArray(items)) {
      for (const item of items) {
        const prodId = item.productId || item.product?.id;
        if (prodId) {
          const product = await prisma.product.findUnique({
            where: { id: prodId },
          });

          if (!product) {
            return NextResponse.json(
              { success: false, error: 'أحد المنتجات في سلتك غير متوفر في المتجر حالياً.' },
              { status: 400 }
            );
          }

          catalogPrices.set(product.id, {
            price: product.price,
            discountPercent: Math.min(100, Math.max(0, product.discountPercent || 0)),
          });

          if (product.stock <= 0) {
            return NextResponse.json(
              {
                success: false,
                error: `عذراً، المنتج "${product.nameAr}" نفد من المخزون تماماً (Out of Stock).`,
                code: 'OUT_OF_STOCK',
                productId: product.id,
              },
              { status: 400 }
            );
          }

          const requestedQty = Math.max(1, Number(item.quantity));
          if (requestedQty > product.stock) {
            return NextResponse.json(
              {
                success: false,
                error: `الكمية المطلوبة من "${product.nameAr}" (${requestedQty} قطع) تتجاوز المخزون المتاح (${product.stock} فقط). يرجى تقليل الكمية.`,
                code: 'INSUFFICIENT_STOCK',
                productId: product.id,
                availableStock: product.stock,
              },
              { status: 400 }
            );
          }
        }
      }
    }

    // Create order and decrement stock atomically within a transaction
    const calculatedSubtotal = (Array.isArray(items) ? items : []).reduce((sum: number, item: any) => {
      const quantity = Math.max(1, Number(item.quantity) || 1);
      if (item.configuration) return sum + Number(item.calculatedPrice || 0) * quantity;

      const productId = item.productId || item.product?.id;
      const catalogPrice = productId ? catalogPrices.get(productId) : undefined;
      const unitPrice = catalogPrice
        ? catalogPrice.price * (1 - catalogPrice.discountPercent / 100)
        : Number(item.calculatedPrice || 0);
      return sum + unitPrice * quantity;
    }, 0);
    const normalizedDiscount = Math.max(0, Number(discount) || 0);
    const normalizedDeliveryFee = Math.max(0, Number(deliveryFee) || 0);

    const newOrder = await prisma.$transaction(async (tx) => {
      const order = await tx.order.create({
        data: {
          orderNumber,
          userId: userId || null,
          customerName: customerName || 'عميل باجي',
          customerPhone: customerPhone || '01000000000',
          deliveryArea: deliveryArea || 'القاهرة',
          fullAddress,
          notes,
          isGift: !!isGift,
          recipientName,
          giftMessage,
          subtotal: calculatedSubtotal,
          discount: normalizedDiscount,
          deliveryFee: normalizedDeliveryFee,
          total: Math.max(0, calculatedSubtotal - normalizedDiscount + normalizedDeliveryFee),
          promoCode,
          paymentMethod: paymentMethod || 'apple_pay',
          paymentProof: requiresPaymentProof ? paymentProof : null,
          status: OrderStatus.PENDING,
          items: {
            create: items.map((item: any) => {
              if (item.configuration) {
                return {
                  unitPrice: Number(item.calculatedPrice),
                  quantity: Number(item.quantity),
                  summaryText: item.customSummaryText || 'شنطة مخصصة',
                  customization: {
                    create: {
                      bagType: item.configuration.bagType,
                      size: item.configuration.size,
                      materialId: item.configuration.materialId,
                      primaryColor: item.configuration.primaryColorId,
                      hardware: item.configuration.hardware,
                      strapId: item.configuration.strapId,
                      monogramEnabled: !!item.configuration.monogram?.enabled,
                      monogramText: item.configuration.monogram?.text || '',
                      monogramStyle: item.configuration.monogram?.style || 'gold_foil',
                      addons: item.configuration.selectedAddonIds || [],
                      calculatedPrice: Number(item.calculatedPrice),
                    },
                  },
                };
              } else {
                const productId = item.productId || item.product?.id;
                const catalogPrice = productId ? catalogPrices.get(productId) : undefined;
                const unitPrice = catalogPrice
                  ? catalogPrice.price * (1 - catalogPrice.discountPercent / 100)
                  : Number(item.calculatedPrice);
                return {
                  productId: productId || null,
                  unitPrice,
                  quantity: Number(item.quantity),
                  summaryText: item.customSummaryText || 'منتج جاهز',
                };
              }
            }),
          },
        },
        include: {
          items: {
            include: {
              customization: true,
            },
          },
        },
      });

      // Decrement stock for ordered catalog products
      for (const item of items) {
        const prodId = item.productId || item.product?.id;
        if (prodId) {
          const qty = Math.max(1, Number(item.quantity));
          await tx.product.update({
            where: { id: prodId },
            data: {
              stock: {
                decrement: qty,
              },
            },
          });
        }
      }

      return order;
    });

    // Create order notification for customer
    if (newOrder.userId) {
      try {
        await prisma.notification.create({
          data: {
            userId: newOrder.userId,
            title: `تم استلام طلبك ${newOrder.orderNumber} بنجاح 🎉`,
            message: `شكراً لثقتك في BAGY! طلبك قيد المراجعة وسنبدأ في تصنيعه يدوياً بعناية.`,
            type: 'order',
            orderId: newOrder.id,
          },
        });
      } catch (ne) {
        console.error('Failed to create notification on order create:', ne);
      }
    }

    return NextResponse.json({ success: true, order: newOrder });
  } catch (error: any) {
    console.error('Error creating order:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { orderId, action } = body;
    let status = body.status;

    if (action === 'cancel') {
      status = OrderStatus.CANCELLED;
    }

    if (!orderId) {
      return NextResponse.json({ error: 'Missing orderId' }, { status: 400 });
    }

    if (action === 'update_shipping_fee') {
      const shippingFee = Number(body.deliveryFee);
      if (!Number.isFinite(shippingFee) || shippingFee < 0) {
        return NextResponse.json({ success: false, error: 'قيمة الشحن غير صحيحة.' }, { status: 400 });
      }

      const existingOrder = await prisma.order.findUnique({ where: { id: orderId } });
      if (!existingOrder) {
        return NextResponse.json({ success: false, error: 'الطلب غير موجود.' }, { status: 404 });
      }
      if (existingOrder.status === OrderStatus.CANCELLED) {
        return NextResponse.json({ success: false, error: 'لا يمكن تعديل الشحن لطلب ملغي.' }, { status: 400 });
      }

      const updated = await prisma.order.update({
        where: { id: orderId },
        data: {
          deliveryFee: shippingFee,
          total: Math.max(0, existingOrder.total - existingOrder.deliveryFee + shippingFee),
        },
      });

      if (updated.userId) {
        try {
          const oldShippingFee = existingOrder.deliveryFee;
          const shippingMessage = oldShippingFee > 0
            ? `تم تعديل تكلفة الشحن من ${oldShippingFee.toLocaleString('ar-EG')} ج.م إلى ${shippingFee.toLocaleString('ar-EG')} ج.م. إجمالي طلبك الآن ${updated.total.toLocaleString('ar-EG')} ج.م.`
            : `تم تحديد تكلفة الشحن بـ ${shippingFee.toLocaleString('ar-EG')} ج.م. إجمالي طلبك الآن ${updated.total.toLocaleString('ar-EG')} ج.م.`;
          await prisma.notification.create({
            data: {
              userId: updated.userId,
              title: `تم تحديث تكلفة شحن الطلب ${updated.orderNumber} 🚚`,
              message: shippingMessage,
              type: 'order',
              orderId: updated.id,
            },
          });
        } catch (notificationError) {
          console.error('Failed to create shipping fee notification:', notificationError);
        }
      }

      return NextResponse.json({ success: true, order: updated });
    }

    if (!status) {
      return NextResponse.json({ error: 'Missing order status' }, { status: 400 });
    }

    const validStatuses = Object.values(OrderStatus) as string[];
    if (!validStatuses.includes(status)) {
      return NextResponse.json({ success: false, error: 'حالة الطلب غير صحيحة.' }, { status: 400 });
    }

    const existingOrder = await prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });

    if (!existingOrder) {
      return NextResponse.json({ success: false, error: 'الطلب غير موجود.' }, { status: 404 });
    }

    // CANCELLED is terminal. This also prevents restoring stock twice.
    if (existingOrder.status === OrderStatus.CANCELLED) {
      return NextResponse.json(
        { success: false, error: 'هذا الطلب ملغي نهائياً ولا يمكن تغيير حالته.' },
        { status: 400 }
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (status === OrderStatus.CANCELLED) {
        for (const item of existingOrder.items) {
          if (item.productId) {
            await tx.product.update({
              where: { id: item.productId },
              data: { stock: { increment: item.quantity } },
            });
          }
        }
      }

      return tx.order.update({
        where: { id: orderId },
        data: { status: status as OrderStatus },
      });
    });

    // Send notification to customer for status changes
    if (updated.userId) {
      let notifTitle = '';
      let notifMessage = '';

      if (status === 'CANCELLED') {
        notifTitle = `تم إلغاء الطلب ${updated.orderNumber}`;
        notifMessage = `تم إلغاء طلبك بنجاح. إذا كان لديك استفسار يمكنك التواصل مع خدمة عملاء باجي.`;
      } else if (status === 'IN_PRODUCTION') {
        notifTitle = `بدء التفصيل لطلبك ${updated.orderNumber} 🧵`;
        notifMessage = `شنطتك دخلت الآن خط الخياطة والتطريز اليدوي بعناية ودقة فائقة!`;
      } else if (status === 'QUALITY_CHECK') {
        notifTitle = `فحص الجودة لطلبك ${updated.orderNumber} 🔍`;
        notifMessage = `تخضع شنطتك الآن لفحص الجودة الدقيق للتأكد من مطابقة جميع التفاصيل.`;
      } else if (status === 'SHIPPED') {
        notifTitle = `طلبك في الطريق إليك ${updated.orderNumber} 🚚`;
        notifMessage = `تم تسليم شنطتك لمندوب الشحن وهي الآن في طريقها إلى عنوانك.`;
      } else if (status === 'DELIVERED') {
        notifTitle = `تم تسليم طلبك ${updated.orderNumber} بنجاح ✨`;
        notifMessage = `مبروك استلام شنطتك الفاخرة من BAGY! نأمل أن تنال إعجابك وتكون تجربة لا تُنسى.`;
      } else if (status === 'CONFIRMED') {
        notifTitle = `تم تأكيد طلبك ${updated.orderNumber} ✓`;
        notifMessage = `تم تأكيد طلبك وجاري تجهيز الخامات للبدء في خط الإنتاج.`;
      }

      if (notifTitle) {
        try {
          await prisma.notification.create({
            data: {
              userId: updated.userId,
              title: notifTitle,
              message: notifMessage,
              type: 'order',
              orderId: updated.id,
            },
          });
        } catch (ne) {
          console.error('Failed to create status notification:', ne);
        }
      }
    }

    return NextResponse.json({ success: true, order: updated });
  } catch (error: any) {
    console.error('Error updating order status:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
