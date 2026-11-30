import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const category = searchParams.get('category');

    const whereClause = category && category !== 'all' ? { category } : {};

    const products = await prisma.product.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({ success: true, products });
  } catch (error: any) {
    console.error('Error fetching products:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { nameEn, nameAr, category, price, discountPercent, image, images, isCustomizable, isBestSeller, stock } = body;
    const productImages = Array.isArray(images)
      ? images.filter((value: unknown): value is string => typeof value === 'string' && value.length > 0)
      : [];

    if (productImages.some((value: string) => value.length > 8_000_000)) {
      return NextResponse.json({ success: false, error: 'إحدى صور المنتج كبيرة جداً.' }, { status: 400 });
    }

    const normalizedDiscount = Math.min(100, Math.max(0, Number(discountPercent) || 0));
    const newProduct = await prisma.product.create({
      data: {
        nameEn: nameEn || nameAr,
        nameAr,
        category: category || 'tote',
        price: Number(price) || 1850,
        discountPercent: normalizedDiscount,
        stock: stock !== undefined ? Math.max(0, Number(stock)) : 20,
        image: image || productImages[0] || 'https://images.unsplash.com/photo-1590874103328-eac38a683ce7?auto=format&fit=crop&w=600&q=80',
        images: productImages,
        isCustomizable: isCustomizable !== false,
        isBestSeller: Boolean(isBestSeller),
      },
    });

    return NextResponse.json({ success: true, product: newProduct });
  } catch (error: any) {
    console.error('Error creating product:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { id, nameEn, nameAr, category, price, discountPercent, image, images, isBestSeller, isActive, stock } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: 'Product ID is required' }, { status: 400 });
    }

    const productImages = Array.isArray(images)
      ? images.filter((value: unknown): value is string => typeof value === 'string' && value.length > 0)
      : undefined;

    if (productImages?.some((value: string) => value.length > 8_000_000)) {
      return NextResponse.json({ success: false, error: 'إحدى صور المنتج كبيرة جداً.' }, { status: 400 });
    }

    const updated = await prisma.product.update({
      where: { id },
      data: {
        ...(nameEn !== undefined && { nameEn }),
        ...(nameAr !== undefined && { nameAr }),
        ...(category !== undefined && { category }),
        ...(price !== undefined && { price: Number(price) }),
        ...(discountPercent !== undefined && {
          discountPercent: Math.min(100, Math.max(0, Number(discountPercent) || 0)),
        }),
        ...(image !== undefined && { image }),
        ...(productImages !== undefined && {
          images: productImages,
          image: image || productImages[0] || undefined,
        }),
        ...(isBestSeller !== undefined && { isBestSeller: Boolean(isBestSeller) }),
        ...(isActive !== undefined && { isActive: Boolean(isActive) }),
        ...(stock !== undefined && { stock: Math.max(0, Number(stock)) }),
      },
    });

    return NextResponse.json({ success: true, product: updated });
  } catch (error: any) {
    console.error('Error updating product:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ success: false, error: 'Product ID is required' }, { status: 400 });
    }

    await prisma.product.delete({
      where: { id },
    });

    return NextResponse.json({ success: true, message: 'Product deleted successfully' });
  } catch (error: any) {
    console.error('Error deleting product:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

