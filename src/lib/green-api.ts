import { prisma } from '@/lib/prisma';
import { notifyOrderOnWhatsApp as notifyViaEvolution } from '@/lib/evolution';

interface WhatsAppOrderInput {
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  deliveryArea: string;
  total: number;
  paymentMethod: string;
  paymentProof?: string | null;
  items: Array<{ summaryText: string; quantity: number }>;
}

const normalizePhone = (value: string) => {
  const digits = value.replace(/\D/g, '');
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('0')) return `20${digits.slice(1)}`;
  return digits;
};

const getRecipientNumber = async () => {
  const setting = await prisma.storeSetting.findUnique({
    where: { key: 'whatsappNotificationNumber' },
    select: { value: true },
  });

  return normalizePhone(setting?.value || process.env.WHATSAPP_ADMIN_NUMBER || '01093380006');
};

export const getGreenConfig = () => {
  const idInstance = process.env.GREEN_API_ID_INSTANCE;
  const token = process.env.GREEN_API_TOKEN_INSTANCE;

  if (!idInstance || !token) return null;

  return {
    apiUrl: (process.env.GREEN_API_URL || 'https://api.green-api.com').replace(/\/$/, ''),
    mediaUrl: (process.env.GREEN_API_MEDIA_URL || 'https://media.green-api.com').replace(/\/$/, ''),
    idInstance,
    token,
  };
};

const greenGet = async (url: string) => {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`GREEN-API ${response.status}: ${JSON.stringify(data).slice(0, 300)}`);
  }
  return data;
};

const getLinkedPhone = async (baseUrl: string, token: string) => {
  try {
    const settings = await greenGet(`${baseUrl}/getWaSettings/${encodeURIComponent(token)}`);
    return typeof settings.phone === 'string' && settings.phone ? settings.phone : null;
  } catch {
    return null;
  }
};

export async function getGreenConnection() {
  const config = getGreenConfig();
  if (!config) throw new Error('بيانات GREEN API غير مكتملة على السيرفر.');

  const baseUrl = `${config.apiUrl}/waInstance${encodeURIComponent(config.idInstance)}`;
  let stateInstance = 'unknown';
  try {
    const state = await greenGet(`${baseUrl}/getStateInstance/${encodeURIComponent(config.token)}`);
    stateInstance = state.stateInstance || stateInstance;
    if (stateInstance === 'authorized') {
      return {
        state: 'authorized',
        qr: null,
        linkedPhone: await getLinkedPhone(baseUrl, config.token),
      };
    }
  } catch {
    // Some Green API nodes intermittently delay this endpoint. The QR endpoint
    // below is authoritative for both unauthorized and already-logged states.
  }

  const qr = await greenGet(`${baseUrl}/qr/${encodeURIComponent(config.token)}`);
  if (qr.type === 'alreadyLogged') {
    return {
      state: 'authorized',
      qr: null,
      qrMessage: qr.message,
      linkedPhone: await getLinkedPhone(baseUrl, config.token),
    };
  }

  return {
    state: qr.type === 'qrCode' ? 'notAuthorized' : stateInstance,
    qr: qr.type === 'qrCode' ? `data:image/png;base64,${qr.message}` : null,
    qrMessage: qr.type !== 'qrCode' ? qr.message : undefined,
    linkedPhone: null,
  };
}

export async function logoutGreenInstance() {
  const config = getGreenConfig();
  if (!config) throw new Error('بيانات GREEN API غير مكتملة على السيرفر.');

  const baseUrl = `${config.apiUrl}/waInstance${encodeURIComponent(config.idInstance)}`;
  return greenGet(`${baseUrl}/logout/${encodeURIComponent(config.token)}`);
}

const greenRequest = async (url: string, body: Record<string, unknown>) => {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`GREEN-API ${response.status}: ${errorText.slice(0, 300)}`);
  }
};

const sendGreenText = async (message: string, recipient: string) => {
  const config = getGreenConfig();
  if (!config) return false;

  await greenRequest(
    `${config.apiUrl}/waInstance${encodeURIComponent(config.idInstance)}/sendMessage/${encodeURIComponent(config.token)}`,
    { chatId: `${recipient}@c.us`, message }
  );
  return true;
};

const sendGreenProof = async (paymentProof: string, orderNumber: string, recipient: string) => {
  const config = getGreenConfig();
  if (!config || !paymentProof.startsWith('data:')) return;

  const match = paymentProof.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return;

  const [, mimeType, base64] = match;
  const formData = new FormData();
  formData.append('chatId', `${recipient}@c.us`);
  formData.append('fileName', `${orderNumber}-payment-proof.jpg`);
  formData.append('caption', `إثبات الدفع للطلب ${orderNumber}`);
  formData.append(
    'file',
    new Blob([Buffer.from(base64, 'base64')], { type: mimeType || 'image/jpeg' }),
    `${orderNumber}-payment-proof.jpg`
  );

  const response = await fetch(
    `${config.mediaUrl}/waInstance${encodeURIComponent(config.idInstance)}/sendFileByUpload/${encodeURIComponent(config.token)}`,
    { method: 'POST', body: formData, signal: AbortSignal.timeout(30000) }
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`GREEN-API media ${response.status}: ${errorText.slice(0, 300)}`);
  }
};

const buildOrderMessage = (order: WhatsAppOrderInput) => {
  const itemsText = order.items.map((item) => `- ${item.summaryText} × ${item.quantity}`).join('\n');
  return [
    '🛍️ طلب جديد من BAGY',
    `رقم الطلب: ${order.orderNumber}`,
    `العميل: ${order.customerName}`,
    `الهاتف: ${order.customerPhone}`,
    `المنطقة: ${order.deliveryArea}`,
    `طريقة الدفع: ${order.paymentMethod}`,
    `الإجمالي: ${order.total}`,
    'المنتجات:',
    itemsText || '- لا توجد تفاصيل',
  ].join('\n');
};

export async function sendWhatsAppText(message: string) {
  const recipient = await getRecipientNumber();
  if (getGreenConfig()) {
    await sendGreenText(message, recipient);
    return;
  }

  throw new Error('بيانات GREEN API غير مكتملة على السيرفر.');
}

export async function notifyOrderOnWhatsApp(order: WhatsAppOrderInput) {
  const config = getGreenConfig();
  const recipient = await getRecipientNumber();
  if (!config) {
    await notifyViaEvolution(order, recipient);
    return false;
  }

  await sendGreenText(buildOrderMessage(order), recipient);

  if (order.paymentProof) {
    await sendGreenProof(order.paymentProof, order.orderNumber, recipient);
  }

  return true;
}
