import type {OrlandoSearchResult, PriceTagReadResult} from '../types/shopping';

export async function searchOrlandoBestPrice(query: string): Promise<OrlandoSearchResult> {
  let response: Response;
  try {
    response = await fetch('/api/search-orlando', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({query}),
    });
  } catch {
    throw new Error(
      'No pudimos conectarnos con el buscador. Revisá tu conexión y probá de nuevo en unos segundos.'
    );
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      typeof data?.error === 'string' && !data.error.includes('{')
        ? data.error
        : 'El buscador está con mucha demanda en este momento. Probá tocar Buscar de nuevo en unos segundos.'
    );
  }

  return data as OrlandoSearchResult;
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
  } catch {
    throw new Error(
      'No pudimos enviar la foto en este momento. Probá de nuevo o cargá el precio a mano.'
    );
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      typeof data?.error === 'string' && !data.error.includes('{')
        ? data.error
        : 'No pudimos leer la etiqueta de precio. Probá sacar otra foto o cargalo a mano.'
    );
  }

  return data as PriceTagReadResult;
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
