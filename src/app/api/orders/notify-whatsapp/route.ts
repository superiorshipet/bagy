import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { notifyOrderOnWhatsApp } from '@/lib/green-api';

export async function POST(req: NextRequest) {
  try {
    const { orderId, userId } = await req.json();
    if (!orderId || !userId) {
      return NextResponse.json({ success: false, error: 'بيانات الطلب غير مكتملة.' }, { status: 400 });
    }

    const order = await prisma.order.findFirst({
      where: { id: orderId, userId },
      include: { items: true },
    });

    if (!order) {
      return NextResponse.json({ success: false, error: 'الطلب غير موجود.' }, { status: 404 });
    }

    await notifyOrderOnWhatsApp({
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      deliveryArea: order.deliveryArea,
      total: order.total,
      paymentMethod: order.paymentMethod,
      paymentProof: order.paymentProof,
      items: order.items.map((item) => ({
        summaryText: item.summaryText,
        quantity: item.quantity,
      })),
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Failed to send order WhatsApp notification:', error);
    return NextResponse.json({ success: false, error: 'تعذر إرسال الطلب وصورة التحويل عبر واتساب.' }, { status: 502 });
  }
}
