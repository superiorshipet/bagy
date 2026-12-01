import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

const clean = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export async function GET(req: NextRequest) {
  const userId = new URL(req.url).searchParams.get('userId');
  if (!userId) {
    return NextResponse.json({ success: false, error: 'معرّف العميل مطلوب.' }, { status: 400 });
  }

  const addresses = await prisma.address.findMany({
    where: { userId },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
  });

  return NextResponse.json({ success: true, addresses });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const userId = clean(body.userId);
    const label = clean(body.label) || 'المنزل';
    const city = clean(body.city) || 'القاهرة';
    const area = clean(body.area);
    const street = clean(body.street);
    const building = clean(body.building);
    const requestedDefault = body.isDefault === true;

    if (!userId || !area || !street) {
      return NextResponse.json(
        { success: false, error: 'المنطقة واسم الشارع مطلوبان.' },
        { status: 400 },
      );
    }

    const existingCount = await prisma.address.count({ where: { userId } });
    const isDefault = requestedDefault || existingCount === 0;

    const address = await prisma.$transaction(async (tx) => {
      if (isDefault) {
        await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
      }

      return tx.address.create({
        data: {
          userId,
          label,
          city,
          area,
          street,
          building: building || null,
          isDefault,
        },
      });
    });

    return NextResponse.json({ success: true, address }, { status: 201 });
  } catch (error) {
    console.error('Error creating address:', error);
    return NextResponse.json({ success: false, error: 'تعذر حفظ العنوان.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const userId = clean(body.userId);
    const addressId = clean(body.addressId);

    if (!userId || !addressId) {
      return NextResponse.json({ success: false, error: 'بيانات العنوان غير مكتملة.' }, { status: 400 });
    }

    const address = await prisma.address.findFirst({ where: { id: addressId, userId } });
    if (!address) {
      return NextResponse.json({ success: false, error: 'العنوان غير موجود.' }, { status: 404 });
    }

    await prisma.$transaction([
      prisma.address.updateMany({ where: { userId }, data: { isDefault: false } }),
      prisma.address.update({ where: { id: addressId }, data: { isDefault: true } }),
    ]);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error setting default address:', error);
    return NextResponse.json({ success: false, error: 'تعذر تعيين العنوان الافتراضي.' }, { status: 500 });
  }
}
