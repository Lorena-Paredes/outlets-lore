import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import {fileURLToPath} from 'url';
import {GoogleGenAI, ThinkingLevel, Type} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'Falta configurar GEMINI_API_KEY en el servidor (panel Settings > Secrets).'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const GEMINI_MODEL_FALLBACKS = [
  'gemini-2.5-flash',
  'gemini-3.1-flash-lite',
  'gemini-4-hydrogen',
] as const;

const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 2000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientOrOverloadError(err: unknown): boolean {
  const raw = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    raw.includes('503') ||
    raw.includes('unavailable') ||
    raw.includes('overloaded') ||
    raw.includes('high demand') ||
    raw.includes('429') ||
    raw.includes('resource_exhausted') ||
    raw.includes('500') ||
    raw.includes('502') ||
    raw.includes('504') ||
    raw.includes('deadline') ||
    raw.includes('timeout') ||
    raw.includes('fetch failed') ||
    raw.includes('econnreset')
  );
}

function isModelNotFoundError(err: unknown): boolean {
  const raw = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return raw.includes('404') || raw.includes('not_found') || raw.includes('is not found');
}

async function generateWithRetryAndFallback(
  ai: GoogleGenAI,
  request: {
    contents: Parameters<GoogleGenAI['models']['generateContent']>[0]['contents'];
    config: NonNullable<Parameters<GoogleGenAI['models']['generateContent']>[0]['config']>;
  }
) {
  let lastError: unknown;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const model =
      GEMINI_MODEL_FALLBACKS[Math.min(attempt, GEMINI_MODEL_FALLBACKS.length - 1)];

    const configForModel =
      model === 'gemini-4-hydrogen'
        ? {...request.config, thinkingConfig: {thinkingLevel: ThinkingLevel.LOW}}
        : request.config;

    try {
      const response = await ai.models.generateContent({
        model,
        contents: request.contents,
        config: configForModel,
      });

      const text = (response.text ?? '').trim();
      if (!text) {
        throw new Error('empty_response_503');
      }
      return response;
    } catch (err) {
      lastError = err;
      const transient = isTransientOrOverloadError(err);
      const notFound = isModelNotFoundError(err);

      if (attempt < MAX_RETRIES && (transient || notFound)) {
        console.warn(
          `Gemini intento ${attempt + 1} con ${model} falló; reintentando con fallback...`
        );
        if (transient) {
          await sleep(RETRY_DELAY_MS);
        }
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}

function getFriendlyGeminiError(err: unknown): {status: number; message: string} {
  const raw = (err instanceof Error ? err.message : String(err)).toLowerCase();
  if (
    raw.includes('gemini_api_key') ||
    raw.includes('api_key_invalid') ||
    raw.includes('permission_denied') ||
    raw.includes('403')
  ) {
    return {
      status: 403,
      message:
        'No pudimos conectar con el asistente de precios. Revisá la clave de API en Settings > Secrets.',
    };
  }
  if (isTransientOrOverloadError(err)) {
    return {
      status: 503,
      message:
        'El buscador está con mucha demanda justo ahora. Probá tocar Buscar de nuevo en unos segundos.',
    };
  }
  return {
    status: 500,
    message: 'No pudimos completar la consulta en este momento. Probá nuevamente en unos segundos.',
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

      const ai = getAiClient();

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
4. Sé realista con los precios actuales de mercado en Orlando en USD y brindá un consejo práctico concreto para conseguir mejor precio (Open-Box, pared de clearance, cuponera VIP Simon, horarios menos concurridos).`;

      const response = await generateWithRetryAndFallback(ai, {
        contents: `Producto buscado en Orlando: "${query}". Recomendá dónde conviene buscarlo primero para conseguir el mejor precio, cuánto sale aproximadamente en USD sin impuestos y 2 a 3 alternativas en otros outlets/tiendas de Orlando.`,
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
      console.error('Error in /api/search-orlando:', err);
      const {status, message} = getFriendlyGeminiError(err);
      res.status(status).json({error: message});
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

      const ai = getAiClient();

      const response = await generateWithRetryAndFallback(ai, {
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
      console.error('Error in /api/read-price-tag:', err);
      const {status, message} = getFriendlyGeminiError(err);
      res.status(status).json({error: message});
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
