import type {OrlandoSearchResult, PriceTagReadResult} from '../types/shopping';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

export class ApiRequestError extends Error {
  readonly detail?: string;

  constructor(message: string, detail?: string) {
    super(message);
    this.name = 'ApiRequestError';
    this.detail = detail;
  }
}

async function postJson<T>(url: string, body: unknown, fallbackMessage: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new ApiRequestError(
      'No pudimos conectarnos con el servidor. Revisá tu conexión e intentá de nuevo.',
      detail
    );
  }

  const text = await response.text();
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    const message =
      parsed && typeof parsed.error === 'string' && parsed.error.trim().length > 0
        ? parsed.error
        : fallbackMessage;
    const detail =
      parsed && typeof parsed.detail === 'string' && parsed.detail.trim().length > 0
        ? parsed.detail
        : `HTTP ${response.status}`;
    throw new ApiRequestError(message, detail);
  }

  if (!parsed) {
    throw new ApiRequestError(fallbackMessage, 'Respuesta vacía del servidor.');
  }

  return parsed as unknown as T;
}

export async function searchOrlandoBestPrice(query: string): Promise<OrlandoSearchResult> {
  const trimmed = query.trim();
  if (!trimmed || trimmed.length < 2) {
    throw new ApiRequestError('Escribí el producto que querés buscar en Orlando.');
  }

  return postJson<OrlandoSearchResult>(
    '/api/search-orlando',
    {query: trimmed},
    'No pudimos completar la búsqueda en Orlando.'
  );
}

export async function readPriceTagImage(
  imageBase64: string,
  mimeType: string
): Promise<PriceTagReadResult> {
  if (!imageBase64.trim()) {
    throw new ApiRequestError('No se recibió la foto de la etiqueta.');
  }

  const normalizedMime = ALLOWED_MIME_TYPES.has(mimeType.toLowerCase())
    ? mimeType.toLowerCase()
    : 'image/jpeg';

  return postJson<PriceTagReadResult>(
    '/api/read-price-tag',
    {
      imageBase64,
      mimeType: normalizedMime,
    },
    'No pudimos leer la etiqueta de precio. Probá sacar otra foto o cargalo a mano.'
  );
}

export function compressImageFileToBase64(file: File, maxDimension = 1280): Promise<{
  base64: string;
  mimeType: string;
  previewUrl: string;
}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => {
        const commaIndex = dataUrl.indexOf(',');
        if (commaIndex === -1) {
          reject(new Error('Formato de imagen no compatible.'));
          return;
        }
        resolve({
          base64: dataUrl.slice(commaIndex + 1),
          mimeType: file.type || 'image/jpeg',
          previewUrl: dataUrl,
        });
      };
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          const commaIndex = dataUrl.indexOf(',');
          resolve({
            base64: dataUrl.slice(commaIndex + 1),
            mimeType: file.type || 'image/jpeg',
            previewUrl: dataUrl,
          });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressedUrl = canvas.toDataURL('image/jpeg', 0.82);
        const commaIndex = compressedUrl.indexOf(',');
        resolve({
          base64: compressedUrl.slice(commaIndex + 1),
          mimeType: 'image/jpeg',
          previewUrl: compressedUrl,
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}
