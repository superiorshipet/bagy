import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

const MAX_FILES = 10;
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

export async function POST(req: NextRequest) {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  if (!cloudName || !apiKey || !apiSecret) {
    return NextResponse.json(
      { success: false, error: 'إعدادات Cloudinary غير مكتملة على السيرفر.' },
      { status: 500 }
    );
  }

  try {
    const formData = await req.formData();
    const files = formData.getAll('files').filter((value): value is File => value instanceof File);

    if (files.length === 0) {
      return NextResponse.json({ success: false, error: 'لم يتم اختيار صور.' }, { status: 400 });
    }
    if (files.length > MAX_FILES) {
      return NextResponse.json({ success: false, error: `الحد الأقصى ${MAX_FILES} صور.` }, { status: 400 });
    }

    for (const file of files) {
      if (!ALLOWED_TYPES.has(file.type)) {
        return NextResponse.json({ success: false, error: 'نوع الصورة غير مدعوم.' }, { status: 400 });
      }
      if (file.size > MAX_FILE_SIZE) {
        return NextResponse.json({ success: false, error: 'حجم الصورة يجب ألا يتجاوز 5MB.' }, { status: 400 });
      }
    }

    const folder = 'bagy/products';
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const signature = createHash('sha1')
      .update(`folder=${folder}&timestamp=${timestamp}${apiSecret}`)
      .digest('hex');

    const urls: string[] = [];
    for (const file of files) {
      const uploadData = new FormData();
      uploadData.append('file', file);
      uploadData.append('api_key', apiKey);
      uploadData.append('timestamp', timestamp);
      uploadData.append('folder', folder);
      uploadData.append('signature', signature);

      const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
        method: 'POST',
        body: uploadData,
      });
      const result = await response.json();
      if (!response.ok || !result.secure_url) {
        console.error('Cloudinary upload failed:', result.error?.message || response.status);
        return NextResponse.json({ success: false, error: 'فشل رفع إحدى الصور.' }, { status: 502 });
      }
      urls.push(result.secure_url);
    }

    return NextResponse.json({ success: true, urls });
  } catch (error) {
    console.error('Image upload failed:', error);
    return NextResponse.json({ success: false, error: 'حدث خطأ أثناء رفع الصور.' }, { status: 500 });
  }
}
