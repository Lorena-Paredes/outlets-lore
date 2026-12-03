import type {OrlandoSearchResult, PriceTagReadResult} from '../types/shopping';

export class ApiRequestError extends Error {
  readonly detail?: string;

  constructor(message: string, detail?: string) {
    super(message);
    this.name = 'ApiRequestError';
    this.detail = detail;
  }
}

export async function searchOrlandoBestPrice(query: string): Promise<OrlandoSearchResult> {
  let response: Response;
  try {
    response = await fetch('/api/search-orlando', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({query}),
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new ApiRequestError(
      'No pudimos conectarnos con el servidor del buscador. Revisá tu conexión y probá de nuevo.',
      `Network error: ${detail}`
    );
  }

  const rawBody = await response.text();
  let data: {error?: string; detail?: string} = {};
  try {
    data = rawBody ? (JSON.parse(rawBody) as {error?: string; detail?: string}) : {};
  } catch {
    data = {};
  }

  if (!response.ok) {
    const message =
      typeof data.error === 'string' && data.error.trim().length > 0
        ? data.error
        : 'No pudimos completar la búsqueda en Orlando.';
    const detail =
      typeof data.detail === 'string' && data.detail.trim().length > 0
        ? data.detail
        : `HTTP ${response.status} ${response.statusText}${rawBody ? ` · ${rawBody.slice(0, 140)}` : ''}`;
    throw new ApiRequestError(message, detail);
  }

  return data as unknown as OrlandoSearchResult;
}

export async function readPriceTagImage(
  imageBase64: string,
  mimeType: string
): Promise<PriceTagReadResult> {
  let response: Response;
  try {
    response = await fetch('/api/read-price-tag', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({imageBase64, mimeType}),
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new ApiRequestError(
      'No pudimos enviar la foto en este momento. Probá de nuevo o cargá el precio a mano.',
      `Network error: ${detail}`
    );
  }

  const rawBody = await response.text();
  let data: {error?: string; detail?: string} = {};
  try {
    data = rawBody ? (JSON.parse(rawBody) as {error?: string; detail?: string}) : {};
  } catch {
    data = {};
  }

  if (!response.ok) {
    const message =
      typeof data.error === 'string' && data.error.trim().length > 0
        ? data.error
        : 'No pudimos leer la etiqueta de precio. Probá sacar otra foto o cargalo a mano.';
    const detail =
      typeof data.detail === 'string' && data.detail.trim().length > 0
        ? data.detail
        : `HTTP ${response.status} ${response.statusText}${rawBody ? ` · ${rawBody.slice(0, 140)}` : ''}`;
    throw new ApiRequestError(message, detail);
  }

  return data as unknown as PriceTagReadResult;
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
