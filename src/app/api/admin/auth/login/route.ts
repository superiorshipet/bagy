import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { Role } from '@/generated/prisma/client';

const failedAttempts = new Map<string, { count: number; blockedUntil: number }>();
const MAX_ATTEMPTS = 5;
const BLOCK_DURATION_MS = 15 * 60 * 1000;

const getClientKey = (req: NextRequest) =>
  req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown-client';

const safeEqual = (left: string, right: string) => {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && Buffer.compare(leftBuffer, rightBuffer) === 0;
};

export async function POST(req: NextRequest) {
  const clientKey = getClientKey(req);
  const now = Date.now();
  const attempt = failedAttempts.get(clientKey);

  if (attempt?.blockedUntil && attempt.blockedUntil > now) {
    return NextResponse.json(
      { success: false, error: 'محاولات كثيرة. حاول مرة أخرى بعد قليل.' },
      { status: 429, headers: { 'Retry-After': String(Math.ceil((attempt.blockedUntil - now) / 1000)) } }
    );
  }

  try {
    const { email, password } = await req.json();
    const configuredEmail = process.env.ADMIN_LOGIN_EMAIL?.trim().toLowerCase();
    const configuredPassword = process.env.ADMIN_LOGIN_PASSWORD;

    if (!configuredEmail || !configuredPassword) {
      console.error('Admin login is disabled: ADMIN_LOGIN_EMAIL or ADMIN_LOGIN_PASSWORD is missing.');
      return NextResponse.json({ success: false, error: 'دخول الأدمن غير مفعّل على السيرفر.' }, { status: 503 });
    }

    const isValidCredentials =
      typeof email === 'string' &&
      typeof password === 'string' &&
      safeEqual(email.trim().toLowerCase(), configuredEmail) &&
      safeEqual(password, configuredPassword);

    const admin = isValidCredentials
      ? await prisma.user.findUnique({ where: { email: configuredEmail }, include: { addresses: true } })
      : null;

    if (!isValidCredentials || !admin || admin.role !== Role.ADMIN) {
      const nextAttempt = {
        count: (attempt?.count || 0) + 1,
        blockedUntil: (attempt?.count || 0) + 1 >= MAX_ATTEMPTS ? now + BLOCK_DURATION_MS : 0,
      };
      failedAttempts.set(clientKey, nextAttempt);
      return NextResponse.json({ success: false, error: 'بيانات دخول الأدمن غير صحيحة.' }, { status: 401 });
    }

    failedAttempts.delete(clientKey);
    return NextResponse.json({
      success: true,
      user: admin,
      token: `admin_session_${admin.id}`,
    });
  } catch (error) {
    console.error('Admin authentication error:', error);
    return NextResponse.json({ success: false, error: 'تعذر تسجيل دخول الأدمن.' }, { status: 400 });
  }
}
