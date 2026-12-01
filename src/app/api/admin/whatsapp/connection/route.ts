import { NextRequest, NextResponse } from 'next/server';
import { getGreenConnection, logoutGreenInstance } from '@/lib/green-api';
import { prisma } from '@/lib/prisma';

const formatPhoneForDisplay = (phone: string) => {
  const digits = phone.replace(/\D/g, '');
  return digits.startsWith('20') ? `0${digits.slice(2)}` : digits;
};

export async function GET() {
  try {
    const connection = await getGreenConnection();
    const linkedPhone = connection.linkedPhone;

    if (connection.state === 'authorized' && linkedPhone) {
      await prisma.storeSetting.upsert({
        where: { key: 'whatsappNotificationNumber' },
        update: { value: formatPhoneForDisplay(linkedPhone) },
        create: { key: 'whatsappNotificationNumber', value: formatPhoneForDisplay(linkedPhone) },
      });
    }

    return NextResponse.json({
      success: true,
      ...connection,
      linkedPhone: linkedPhone ? formatPhoneForDisplay(linkedPhone) : null,
    });
  } catch (error: any) {
    console.error('GREEN API connection status failed:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 502 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { action } = await req.json().catch(() => ({}));
    if (action !== 'logout') {
      return NextResponse.json({ success: false, error: 'الإجراء غير مدعوم.' }, { status: 400 });
    }

    await logoutGreenInstance();
    return NextResponse.json({ success: true, message: 'تم فصل الرقم. يمكنك الآن ربط رقم جديد عبر QR.' });
  } catch (error: any) {
    console.error('GREEN API logout failed:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 502 });
  }
}
