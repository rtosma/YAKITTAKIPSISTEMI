import path from 'path';
import express from 'express';
import swaggerUi from 'swagger-ui-express';
import swaggerJsdoc from 'swagger-jsdoc';

// Configure Swagger
const swaggerOptions = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Yakıttakip Sistemi API',
      version: '1.0.0',
      description:
        'Saha ikmal ve araç yakıt takip sistemi API dokümantasyonu. ' +
        'Tüm uçlar /api/v1 altında yayınlanır; aşağıdaki yollar bu tabana görelidir.',
    },
    // #212'den: route JSDoc'larındaki yollar /api/v1 ÖNEKİ OLMADAN yazılı
    // (router o önekle mount ediliyor), bu yüzden önek burada olmalı. Göreli
    // tutulması "Try it out"un sayfayı sunan origin'e gitmesini sağlar
    // (proxy arkasında, farklı host portunda, üretimde spec değişmeden).
    // Önceki 'http://localhost:5000' ile her deneme /api/v1'siz yola gidiyordu.
    servers: [
      {
        url: '/api/v1',
        description: 'API tabanı',
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
    security: [{ bearerAuth: [] }],
  },
  // #212'den: swagger-jsdoc TypeScript KAYNAĞINI okur. Tek bir cwd-göreli glob,
  // süreç başka bir dizinden başlatılınca sessizce BOŞ spec üretir; iki gerçek
  // düzen de kapsanır: cwd=backend/ (imaj ve `npm run dev`) ve cwd=repo kökü.
  // __dirname bilerek kullanılmıyor: tsx altında gerçek ES modülü olarak
  // çalışır ve __dirname yoktur (yalnızca esbuild'in CJS paketinde var).
  apis: [
    path.join(process.cwd(), 'src/routes/**/*.ts'),
    path.join(process.cwd(), 'backend/src/routes/**/*.ts'),
  ],
};

// swaggerJsdoc() route dosyalarını glob'layıp JSDoc parse ediyor — yalnızca
// birisi gerçekten /api-docs'a gittiğinde gereken bir maliyet, her sunucu
// açılışında değil. İlk istekte hesaplanıp bellekte tutulur (memoize).
let cachedSwaggerSpec: object | undefined;
function getSwaggerSpec(): object {
  if (!cachedSwaggerSpec) {
    cachedSwaggerSpec = swaggerJsdoc(swaggerOptions);
  }
  return cachedSwaggerSpec;
}

/** /api-docs (arayüz) ve /api-docs.json (ham spec). */
export function mountApiDocs(app: express.Express): void {
  // #212'den: ham spec — istemci kod üretimi ve sözleşme testleri için. Bu uç
  // olmadan spec'e yalnızca UI paketini kazıyarak ulaşılabiliyordu.
  app.get('/api-docs.json', (_req: express.Request, res: express.Response) => {
    res.json(getSwaggerSpec());
  });
  app.use('/api-docs', swaggerUi.serve, (req: express.Request, res: express.Response, next: express.NextFunction) =>
    swaggerUi.setup(getSwaggerSpec())(req, res, next)
  );
}
