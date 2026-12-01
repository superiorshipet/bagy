import { NextResponse } from 'next/server';
import { sendWhatsAppText } from '@/lib/green-api';

export async function POST() {
  try {
    await sendWhatsAppText('✅ رسالة اختبار من BAGY\nتم تغيير رقم استقبال إشعارات الواتساب بنجاح.');
    return NextResponse.json({ success: true, message: 'تم إرسال رسالة الاختبار.' });
  } catch (error: any) {
    console.error('WhatsApp test failed:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'فشل إرسال رسالة الاختبار.' },
      { status: 502 }
    );
  }
}
