import { prisma } from '@/lib/prisma';
import { createHash } from 'node:crypto';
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

const uploadProofToCloudinary = async (paymentProof: string, orderNumber: string) => {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error('Cloudinary credentials are not configured for payment proof upload.');
  }

  const folder = 'bagy/payment-proofs';
  const publicId = `${orderNumber}-payment-proof`;
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = createHash('sha1')
    .update(`folder=${folder}&public_id=${publicId}&timestamp=${timestamp}${apiSecret}`)
    .digest('hex');
  const uploadData = new FormData();
  uploadData.append('file', paymentProof);
  uploadData.append('api_key', apiKey);
  uploadData.append('timestamp', timestamp);
  uploadData.append('folder', folder);
  uploadData.append('public_id', publicId);
  uploadData.append('signature', signature);

  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: 'POST',
    body: uploadData,
    signal: AbortSignal.timeout(30000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || typeof data.secure_url !== 'string') {
    throw new Error(`Cloudinary payment proof upload failed: ${JSON.stringify(data).slice(0, 300)}`);
  }

  return data.secure_url as string;
};

const sendGreenProof = async (paymentProof: string, orderNumber: string, recipient: string) => {
  const config = getGreenConfig();
  if (!config || !paymentProof.startsWith('data:')) return;

  const proofUrl = await uploadProofToCloudinary(paymentProof, orderNumber);
  await greenRequest(
    `${config.apiUrl}/waInstance${encodeURIComponent(config.idInstance)}/sendFileByUrl/${encodeURIComponent(config.token)}`,
    {
      chatId: `${recipient}@c.us`,
      urlFile: proofUrl,
      fileName: `${orderNumber}-payment-proof.jpg`,
      caption: `إثبات الدفع للطلب ${orderNumber}`,
    },
  );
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
