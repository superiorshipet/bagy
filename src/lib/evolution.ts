interface OrderNotificationInput {
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  deliveryArea: string;
  total: number;
  paymentMethod: string;
  paymentProof?: string | null;
  items: Array<{ summaryText: string; quantity: number }>;
}

const normalizeWhatsAppNumber = (value: string) => {
  const digits = value.replace(/\D/g, '');
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('0')) return `20${digits.slice(1)}`;
  return digits;
};

const sendEvolutionRequest = async (url: string, apiKey: string, body: Record<string, unknown>) => {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: apiKey },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Evolution API ${response.status}: ${errorText.slice(0, 300)}`);
  }
};

export async function notifyOrderOnWhatsApp(order: OrderNotificationInput, recipientOverride?: string) {
  const apiUrl = process.env.EVOLUTION_API_URL?.replace(/\/$/, '');
  const apiKey = process.env.EVOLUTION_API_KEY;
  const instance = process.env.EVOLUTION_INSTANCE;
  const recipient = recipientOverride || process.env.WHATSAPP_ADMIN_NUMBER || '01093380006';

  if (!apiUrl || !apiKey || !instance) {
    console.warn('Evolution notification skipped: missing Evolution environment variables.');
    return;
  }

  const number = normalizeWhatsAppNumber(recipient);
  const itemsText = order.items.map((item) => `- ${item.summaryText} × ${item.quantity}`).join('\n');
  const text = [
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

  const baseUrl = `${apiUrl}/message`;
  await sendEvolutionRequest(`${baseUrl}/sendText/${encodeURIComponent(instance)}`, apiKey, {
    number,
    text,
  });

  if (order.paymentProof) {
    await sendEvolutionRequest(`${baseUrl}/sendMedia/${encodeURIComponent(instance)}`, apiKey, {
      number,
      mediatype: 'image',
      mimetype: 'image/jpeg',
      fileName: `${order.orderNumber}-payment-proof.jpg`,
      caption: `إثبات الدفع للطلب ${order.orderNumber}`,
      media: order.paymentProof,
    });
  }
}
