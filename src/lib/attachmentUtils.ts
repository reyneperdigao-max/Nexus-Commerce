import { Client, Sale } from '../types';

export type ClientAttachmentKey = 'documentFront' | 'documentBack' | 'deliveryProof';

export const MAX_ATTACHMENT_DATA_URL_LENGTH = 230000;

export const CLIENT_ATTACHMENT_SLOTS: Array<{
  key: ClientAttachmentKey;
  label: string;
  contractLabel: string;
  shortLabel: string;
  hint: string;
}> = [
  {
    key: 'documentFront',
    label: 'Frente do documento (RG/CNH)',
    contractLabel: 'FRENTE DO DOCUMENTO',
    shortLabel: 'Frente (RG/CNH)',
    hint: 'RG ou CNH oficial com foto (frente)',
  },
  {
    key: 'documentBack',
    label: 'Verso do documento (RG/CNH)',
    contractLabel: 'VERSO DO DOCUMENTO',
    shortLabel: 'Verso (RG/CNH)',
    hint: 'Verso do RG/CNH com CPF e filiação legíveis',
  },
  {
    key: 'deliveryProof',
    label: 'Foto segurando o documento',
    contractLabel: 'FOTO SEGURANDO O DOCUMENTO',
    shortLabel: 'Foto com doc.',
    hint: 'Foto do cliente segurando o documento oficial de identificação',
  },
];

/**
 * Compresses an uploaded image file to a JPEG Data URL guaranteed to fit safely
 * under the Firestore per-field and per-document size limits while keeping PDF clarity.
 */
export async function compressDocumentImage(file: File): Promise<string> {
  const isLikelyImage =
    file.type.startsWith('image/') ||
    /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name || '');

  if (!isLikelyImage) {
    throw new Error('Envie uma imagem válida (JPG, PNG ou WEBP) para anexar ao documento.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo selecionado.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(new Error('Formato de imagem não suportado pelo navegador. Use JPG ou PNG.'));
    image.src = rawDataUrl;
  });

  const maxDims = [1080, 900, 720, 560];
  const qualities = [0.78, 0.65, 0.52, 0.4];

  for (const maxDim of maxDims) {
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round((img.width || 1) * scale));
    const height = Math.max(1, Math.round((img.height || 1) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Não foi possível processar a imagem neste dispositivo.');
    }

    // White background prevents transparent PNGs from turning black in JPEG
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    for (const q of qualities) {
      const encoded = canvas.toDataURL('image/jpeg', q);
      if (encoded.length <= MAX_ATTACHMENT_DATA_URL_LENGTH) {
        return encoded;
      }
    }
  }

  throw new Error('A imagem é muito grande mesmo após compressão. Tente outra foto.');
}

/**
 * Resolves the linked Client profile for a Sale (by clientId first, then by normalized name).
 */
export function findClientForSale(
  sale?: Sale | null,
  clients?: Client[]
): Client | undefined {
  if (!sale || !clients || clients.length === 0) return undefined;
  if (sale.clientId) {
    const byId = clients.find((c) => c.id === sale.clientId);
    if (byId) return byId;
  }
  const normalizedName = (sale.client || '').trim().toLowerCase();
  if (!normalizedName) return undefined;
  return clients.find((c) => (c.name || '').trim().toLowerCase() === normalizedName);
}

export function getClientAttachmentCount(client?: Client | null): number {
  if (!client) return 0;
  let count = 0;
  if (client.documentFront) count++;
  if (client.documentBack) count++;
  if (client.deliveryProof) count++;
  return count;
}
