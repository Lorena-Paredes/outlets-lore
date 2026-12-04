import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import {fileURLToPath} from 'url';
import {GoogleGenAI, Type} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PRIMARY_GEMINI_MODEL = 'gemini-3-flash-preview';
const MAX_OVERLOAD_RETRIES = 3;
const RETRY_DELAY_MS = 2000;
const MAX_IMAGE_BASE64_LENGTH = 10 * 1024 * 1024; // ~7.5MB decoded

let cachedWorkingModel: string | null = null;

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

function resolveServerApiKey(): string {
  return (process.env.GEMINI_API_KEY || '').trim();
}

function getAiClient(): {ai: GoogleGenAI; apiKey: string} {
  const apiKey = resolveServerApiKey();
  if (!apiKey) {
    throw new Error(
      'MISSING_API_KEY: No se encontró GEMINI_API_KEY en el entorno del servidor.'
    );
  }
  return {
    ai: new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    }),
    apiKey,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractTechnicalDetail(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const redacted = raw.replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[API_KEY]');
  try {
    const jsonStart = redacted.indexOf('{');
    if (jsonStart !== -1) {
      const parsed = JSON.parse(redacted.slice(jsonStart)) as {
        error?: {code?: number; status?: string; message?: string};
      };
      if (parsed?.error) {
        const parts = [
          parsed.error.code ? `HTTP ${parsed.error.code}` : '',
          parsed.error.status || '',
          parsed.error.message || '',
        ].filter(Boolean);
        if (parts.length > 0) {
          return parts.join(' · ').slice(0, 260);
        }
      }
    }
  } catch {
    // fallback to trimmed raw message
  }
  return redacted.slice(0, 260);
}

function isRetryableOverloadError(err: unknown): boolean {
  const raw = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    raw.includes('503') ||
    raw.includes('unavailable') ||
    raw.includes('overloaded') ||
    raw.includes('high demand') ||
    raw.includes('502') ||
    raw.includes('504') ||
    raw.includes('fetch failed') ||
    raw.includes('econnreset') ||
    raw.includes('etimedout')
  );
}

function isNotFoundError(err: unknown): boolean {
  const raw = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return raw.includes('404') || raw.includes('not_found') || raw.includes('is not found');
}

interface ListedGeminiModel {
  name?: string;
  supportedGenerationMethods?: string[];
}

async function discoverAvailableFlashModel(
  apiKey: string,
  excludedModel?: string
): Promise<string | null> {
  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
    headers: {
      'x-goog-api-key': apiKey,
      'User-Agent': 'aistudio-build',
    },
  });
  if (!response.ok) {
    return null;
  }

  const data = (await response.json()) as {models?: ListedGeminiModel[]};
  const models = Array.isArray(data.models) ? data.models : [];

  const candidates = models
    .filter((m) => {
      const name = (m.name || '').toLowerCase();
      const methods = Array.isArray(m.supportedGenerationMethods)
        ? m.supportedGenerationMethods
        : [];
      return name.includes('flash') && methods.includes('generateContent');
    })
    .map((m) => (m.name || '').replace(/^models\//, ''))
    .filter((id) => id.length > 0 && id !== excludedModel);

  if (candidates.length === 0) {
    return null;
  }

  const generalFlash = candidates.find(
    (id) =>
      !id.includes('image') &&
      !id.includes('tts') &&
      !id.includes('audio') &&
      !id.includes('live')
  );

  return generalFlash ?? candidates[0];
}

async function generateWithModelRetry(
  ai: GoogleGenAI,
  model: string,
  request: {
    contents: Parameters<GoogleGenAI['models']['generateContent']>[0]['contents'];
    config: NonNullable<Parameters<GoogleGenAI['models']['generateContent']>[0]['config']>;
  }
) {
  let lastError: unknown;

  for (let attempt = 0; attempt <= MAX_OVERLOAD_RETRIES; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: request.contents,
        config: request.config,
      });

      const text = (response.text ?? '').trim();
      if (!text) {
        throw new Error('503 UNAVAILABLE: Respuesta vacía de Gemini.');
      }
      return response;
    } catch (err) {
      lastError = err;
      if (attempt < MAX_OVERLOAD_RETRIES && isRetryableOverloadError(err)) {
        console.warn(
          `Gemini (${model}) intento ${attempt + 1} devolvió error transitorio; reintentando en ${RETRY_DELAY_MS}ms...`
        );
        await sleep(RETRY_DELAY_MS);
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}

async function generateWithAutoDiscovery(
  request: {
    contents: Parameters<GoogleGenAI['models']['generateContent']>[0]['contents'];
    config: NonNullable<Parameters<GoogleGenAI['models']['generateContent']>[0]['config']>;
  }
) {
  const {ai, apiKey} = getAiClient();
  const initialModel = cachedWorkingModel || PRIMARY_GEMINI_MODEL;

  try {
    const response = await generateWithModelRetry(ai, initialModel, request);
    cachedWorkingModel = initialModel;
    return response;
  } catch (err) {
    if (!isNotFoundError(err)) {
      throw err;
    }

    const discoveredModel = await discoverAvailableFlashModel(apiKey, initialModel);
    if (!discoveredModel) {
      throw err;
    }

    const fallbackResponse = await generateWithModelRetry(ai, discoveredModel, request);
    cachedWorkingModel = discoveredModel;
    return fallbackResponse;
  }
}

function getFriendlyGeminiError(err: unknown): {
  status: number;
  message: string;
  detail: string;
} {
  const raw = (err instanceof Error ? err.message : String(err)).toLowerCase();
  const detail = extractTechnicalDetail(err);

  if (raw.includes('missing_api_key')) {
    return {
      status: 500,
      message: 'Falta configurar la clave de Gemini API en el servidor (Settings > Secrets).',
      detail,
    };
  }
  if (
    raw.includes('api_key_invalid') ||
    raw.includes('api key not valid') ||
    raw.includes('permission_denied') ||
    raw.includes('403')
  ) {
    return {
      status: 403,
      message: 'La clave de Gemini API no es válida o no tiene permisos. Revisala en Settings > Secrets.',
      detail,
    };
  }
  if (raw.includes('resource_exhausted') || raw.includes('429') || raw.includes('quota')) {
    return {
      status: 429,
      message: 'Se alcanzó el límite de consultas de la API de Gemini. Probá de nuevo en un minuto.',
      detail,
    };
  }
  if (isNotFoundError(err)) {
    return {
      status: 404,
      message: 'No encontramos un modelo Flash habilitado en v1beta para esta clave de API.',
      detail,
    };
  }
  if (isRetryableOverloadError(err)) {
    return {
      status: 503,
      message: 'El servicio de Gemini está saturado en este momento. Probá de nuevo en unos segundos.',
      detail,
    };
  }
  return {
    status: 500,
    message: 'No pudimos completar la consulta a Gemini en este momento.',
    detail,
  };
}

async function createServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.use(express.json({limit: '12mb'}));

  app.get('/api/health', (_req, res) => {
    res.json({ok: true});
  });

  app.post('/api/search-orlando', async (req, res) => {
    try {
      const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
      if (!query || query.length < 2) {
        res.status(400).json({error: 'Escribí el producto que querés buscar en Orlando.'});
        return;
      }
      if (query.length > 220) {
        res.status(400).json({error: 'La búsqueda es demasiado larga. Probá con menos palabras.'});
        return;
      }

      const systemInstruction = `Sos el asistente experto en compras en Orlando, Florida, para "Compras Orlando - Grupo Lore" (Lore, Tía Celia, Rena y Máximo).
Hablá siempre en español rioplatense claro, práctico y cercano ("conviene", "buscá", "te ahorrás", "llevate").

Reglas estrictas de evaluación multi-outlet en Orlando:
1. NUNCA te limites a un solo centro comercial. Evaluá todas las opciones reales de Orlando según el producto:
   - Ropa, zapatillas, botines y accesorios: compará entre Orlando International Premium Outlets (destacando Nike Clearance Store y tiendas deportivas grandes), Orlando Vineland Premium Outlets, Lake Buena Vista Factory Stores (ideal para ofertas tranquilas sin multitudes y buenos descuentos en Gap, Nike, Reebok, Levi's, Tommy) y tiendas off-price como Ross Dress for Less, Marshalls y TJ Maxx.
   - Tecnología (iPhone liberados/Unlocked, Apple Watch, AirPods, iPad, MacBook, notebooks HP/Lenovo/Dell, periféricos): compará precios oficiales de Apple Store (Florida Mall / Mall at Millenia) y ofertas o equipos Open-Box certificados en Best Buy y Best Buy Outlet de Orlando.
2. Todos los precios estimados en USD que devuelvas deben ser SIN impuestos (sin el 6,5% de Sales Tax de Orange County), ya que la app calcula y muestra automáticamente el +6,5% de tax.
3. Mapeá cada recomendación a uno de estos 5 outletId exactos:
   - "international" (Orlando International Premium Outlets)
   - "vineland" (Orlando Vineland Premium Outlets)
   - "lake_buena_vista" (Lake Buena Vista Factory Stores)
   - "ross_marshalls" (Ross / Marshalls / TJ Maxx)
   - "bestbuy_apple" (Best Buy / Best Buy Outlet / Apple Store)
4. Sé realista con los precios actuales de mercado en Orlando en USD y brindá un consejo práctico concreto para conseguir mejor precio (Open-Box, pared de clearance, cuponera VIP Simon, horarios menos concurridos).
5. SIEMPRE incluí en "recommendedModels" entre 3 y 4 modelos concretos y reales disponibles hoy en el mercado de Estados Unidos/Orlando que coincidan con la búsqueda (con su nombre exacto de modelo/versión, una descripción técnica breve y útil —por ej. procesador/RAM/almacenamiento/pantalla en tecnología, o línea/material/amortiguación/tipo de tapones/calce en calzado y ropa—, precio estimado real en USD SIN impuestos y tienda donde se consigue mejor).`;

      const response = await generateWithAutoDiscovery({
        contents: `Producto buscado en Orlando: "${query}". Recomendá dónde conviene buscarlo primero para conseguir el mejor precio, listá obligatoriamente 3 o 4 modelos concretos disponibles en el mercado con su nombre exacto, características técnicas cortas y precio estimado en USD sin impuestos, más 2 a 3 alternativas en otros outlets/tiendas de Orlando.`,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              productName: {
                type: Type.STRING,
                description: 'Nombre claro y prolijo del producto buscado.',
              },
              category: {
                type: Type.STRING,
                description: 'Una de: ropa_calzado, apple, notebooks, accesorios',
              },
              bestOutletId: {
                type: Type.STRING,
                description:
                  'Exactamente uno de: international, vineland, lake_buena_vista, ross_marshalls, bestbuy_apple',
              },
              bestStoreName: {
                type: Type.STRING,
                description:
                  'Tienda y shopping específico recomendado primero (ej: Nike Clearance Store — International Premium Outlets).',
              },
              whyBest: {
                type: Type.STRING,
                description:
                  'Explicación clara en español rioplatense (2 a 3 oraciones) de por qué conviene ir primero ahí.',
              },
              estimatedPriceUsd: {
                type: Type.NUMBER,
                description: 'Precio promedio estimado en USD sin tax.',
              },
              priceRangeMinUsd: {
                type: Type.NUMBER,
                description: 'Precio mínimo típico en oferta/clearance/Open-Box en USD sin tax.',
              },
              priceRangeMaxUsd: {
                type: Type.NUMBER,
                description: 'Precio habitual alto en USD sin tax.',
              },
              openBoxOrDealTip: {
                type: Type.STRING,
                description:
                  'Consejo práctico para ahorrar más en Orlando (cuponera, pared de liquidación, Open-Box, horarios).',
              },
              recommendedModels: {
                type: Type.ARRAY,
                description:
                  'Lista obligatoria de 3 a 4 modelos concretos reales disponibles en el mercado con nombre exacto, características técnicas breves y precio USD sin impuestos.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    modelName: {
                      type: Type.STRING,
                      description:
                        'Nombre exacto y concreto del modelo (ej: Lenovo IdeaPad Slim 5 14", Nike Mercurial Vapor 16 Academy, iPhone 16 Pro 256GB Unlocked).',
                    },
                    specsSummary: {
                      type: Type.STRING,
                      description:
                        'Descripción corta de sus características técnicas clave en español rioplatense.',
                    },
                    estimatedPriceUsd: {
                      type: Type.NUMBER,
                      description: 'Precio estimado real de este modelo en USD SIN impuestos.',
                    },
                    recommendedStore: {
                      type: Type.STRING,
                      description:
                        'Tienda o sección puntual en Orlando donde conviene buscar este modelo.',
                    },
                  },
                  required: ['modelName', 'specsSummary', 'estimatedPriceUsd', 'recommendedStore'],
                },
              },
              alternatives: {
                type: Type.ARRAY,
                description: 'Entre 2 y 3 opciones alternativas en otros shoppings o tiendas de Orlando.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    outletId: {
                      type: Type.STRING,
                      description:
                        'Exactamente uno de: international, vineland, lake_buena_vista, ross_marshalls, bestbuy_apple',
                    },
                    storeName: {
                      type: Type.STRING,
                      description: 'Nombre de la tienda y shopping alternativo.',
                    },
                    estimatedPriceUsd: {
                      type: Type.NUMBER,
                      description: 'Precio promedio estimado en USD sin tax en ese lugar.',
                    },
                    note: {
                      type: Type.STRING,
                      description: 'Breve motivo por el cual conviene como alternativa.',
                    },
                  },
                  required: ['outletId', 'storeName', 'estimatedPriceUsd', 'note'],
                },
              },
            },
            required: [
              'productName',
              'category',
              'bestOutletId',
              'bestStoreName',
              'whyBest',
              'estimatedPriceUsd',
              'priceRangeMinUsd',
              'priceRangeMaxUsd',
              'openBoxOrDealTip',
              'recommendedModels',
              'alternatives',
            ],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({error: 'La IA devolvió una respuesta vacía. Probá nuevamente.'});
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (err) {
      console.error('Error in /api/search-orlando:', extractTechnicalDetail(err));
      const {status, message, detail} = getFriendlyGeminiError(err);
      res.status(status).json({error: message, detail});
    }
  });

  app.post('/api/read-price-tag', async (req, res) => {
    try {
      const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64.trim() : '';
      const rawMime = typeof req.body?.mimeType === 'string' ? req.body.mimeType.toLowerCase() : 'image/jpeg';
      const mimeType = ALLOWED_MIME_TYPES.has(rawMime) ? rawMime : 'image/jpeg';

      if (!imageBase64) {
        res.status(400).json({error: 'No se recibió la foto de la etiqueta.'});
        return;
      }
      if (imageBase64.length > MAX_IMAGE_BASE64_LENGTH || !/^[A-Za-z0-9+/=\s]+$/.test(imageBase64)) {
        res.status(400).json({error: 'La foto no tiene un formato válido o supera el tamaño permitido.'});
        return;
      }

      const response = await generateWithAutoDiscovery({
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: imageBase64,
              },
            },
            {
              text: `Analizá esta foto de una etiqueta de precio o cartel de tienda en Estados Unidos (Orlando).
Extraé:
1. El precio principal a pagar en USD (si hay precio tachado y precio rebajado/clearance en sticker naranja o rojo, tomá el precio rebajado actual como detectedPriceUsd). Si no se ve ningún número de precio, devolvé 0.
2. Si la etiqueta o cartel dice un descuento porcentual adicional para aplicar en caja (ej. "Extra 20% off", "30% off", "40% off"), indicá el número entero más cercano (0, 15, 20, 30, 40 o 50). Si ya está aplicado en el precio final del sticker o no hay descuento extra, devolvé 0.
3. Qué producto o marca se alcanza a leer (en español rioplatense corto).
4. Qué tienda se identifica si aparece (ej: Nike, Gap, Ross, Marshalls, Best Buy, Apple, Tommy, etc.).
5. Una nota cortita en español rioplatense explicando qué se leyó.`,
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedPriceUsd: {
                type: Type.NUMBER,
                description: 'Precio base detectado en USD (0 si no se pudo leer).',
              },
              detectedDiscountPercent: {
                type: Type.NUMBER,
                description: 'Porcentaje de descuento adicional visible (0 si no aplica).',
              },
              productGuess: {
                type: Type.STRING,
                description: 'Nombre o descripción corta del producto leído.',
              },
              storeGuess: {
                type: Type.STRING,
                description: 'Marca o tienda detectada, o vacío.',
              },
              confidence: {
                type: Type.STRING,
                description: 'Una de: alta, media, baja',
              },
              notes: {
                type: Type.STRING,
                description: 'Resumen breve en español rioplatense de lo leído en la etiqueta.',
              },
            },
            required: [
              'detectedPriceUsd',
              'detectedDiscountPercent',
              'productGuess',
              'storeGuess',
              'confidence',
              'notes',
            ],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({error: 'No se pudo interpretar la etiqueta. Probá con otra foto o cargalo a mano.'});
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (err) {
      console.error('Error in /api/read-price-tag:', extractTechnicalDetail(err));
      const {status, message, detail} = getFriendlyGeminiError(err);
      res.status(status).json({error: message, detail});
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript');
      res.send(`
const sheetsMap = new Map();

export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}

export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}

export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}

export function injectQuery(url, queryToInject) {
  if (typeof url !== 'string' || !queryToInject) return url;
  return url.includes('?') ? url + '&' + queryToInject : url + '?' + queryToInject;
}

export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Aplicación no compilada. Ejecutá npm run build.');
      }
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Compras Orlando - Grupo Lore server listening on http://0.0.0.0:${port}`);
  });
}

createServer().catch((error) => {
  console.error('Fatal server startup error:', error);
  process.exit(1);
});
