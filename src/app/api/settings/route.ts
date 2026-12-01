import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

const DEFAULT_PAYMENT_SETTINGS = {
  instapayNumber: '01050033328',
  bankAccountNumber: '',
  bankName: '',
  bankAccountName: '',
  whatsappNotificationNumber: '01093380006',
};

async function getPaymentSettings() {
  const rows = await prisma.storeSetting.findMany({
    where: { key: { in: Object.keys(DEFAULT_PAYMENT_SETTINGS) } },
  });
  const saved = Object.fromEntries(rows.map((row) => [row.key, row.value]));

  return {
    instapayNumber: saved.instapayNumber ?? DEFAULT_PAYMENT_SETTINGS.instapayNumber,
    bankAccountNumber: saved.bankAccountNumber ?? DEFAULT_PAYMENT_SETTINGS.bankAccountNumber,
    bankName: saved.bankName ?? DEFAULT_PAYMENT_SETTINGS.bankName,
    bankAccountName: saved.bankAccountName ?? DEFAULT_PAYMENT_SETTINGS.bankAccountName,
    whatsappNotificationNumber:
      saved.whatsappNotificationNumber ?? DEFAULT_PAYMENT_SETTINGS.whatsappNotificationNumber,
  };
}

export async function GET() {
  try {
    return NextResponse.json({ success: true, settings: await getPaymentSettings() });
  } catch (error: any) {
    console.error('Error fetching store settings:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const updates = Object.keys(DEFAULT_PAYMENT_SETTINGS).map((key) => ({
      key,
      value: String(body[key] ?? '').trim(),
    }));

    await prisma.$transaction(
      updates.map(({ key, value }) =>
        prisma.storeSetting.upsert({
          where: { key },
          update: { value },
          create: { key, value },
        })
      )
    );

    return NextResponse.json({ success: true, settings: await getPaymentSettings() });
  } catch (error: any) {
    console.error('Error updating store settings:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
