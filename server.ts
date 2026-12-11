import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import * as dotenv from 'dotenv';
import { eq } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import { sensorDevices, sensorReadings } from './src/db/schema.ts';
import { createApiRouter, evaluateSensorThresholds, type WsBroadcaster } from './src/server/routes.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '2mb' }));

// Simple sliding-window API rate limiter
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
app.use('/api', (req, res, next) => {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt < now) {
    rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    next();
    return;
  }
  bucket.count += 1;
  if (bucket.count > 300) {
    res.status(429).json({ error: 'Rate limit exceeded. Please wait before retrying.' });
    return;
  }
  next();
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

interface ClientSocket extends WebSocket {
  companyId?: number;
}

wss.on('connection', (ws: ClientSocket, req) => {
  try {
    const url = new URL(req.url || '/ws', 'http://localhost');
    const cId = Number(url.searchParams.get('companyId') || '1');
    ws.companyId = Number.isFinite(cId) ? cId : 1;
  } catch {
    ws.companyId = 1;
  }
});

const broadcast: WsBroadcaster = (companyId, event, payload) => {
  const data = JSON.stringify({ event, payload, timestamp: new Date().toISOString() });
  wss.clients.forEach((client) => {
    const c = client as ClientSocket;
    if (c.readyState === WebSocket.OPEN && (!c.companyId || c.companyId === companyId)) {
      c.send(data);
    }
  });
};

// Controlled IoT Telemetry Simulator (Explicitly tagged dataSource = 'simulator')
let simTimer: NodeJS.Timeout | null = null;
let simCompanyId = 1;

async function emitSimulatedReadings(companyId: number) {
  try {
    const devices = await db.select().from(sensorDevices).where(eq(sensorDevices.companyId, companyId));
    for (const dev of devices) {
      if (dev.dataSource === 'hardware_mqtt_api') continue;
      const isAqua = dev.deviceType.toLowerCase().includes('water') || dev.deviceType.toLowerCase().includes('aquaculture');
      const tempJitter = (Math.random() - 0.45) * 2.2;
      const baseTemp = (dev.minTemp + dev.maxTemp) / 2;
      const temperatureC = Number((baseTemp + tempJitter).toFixed(1));
      const humidityPct = isAqua ? null : Number((62 + (Math.random() - 0.5) * 14).toFixed(1));
      const ammoniaPpm = isAqua ? null : Number((11 + Math.random() * 10.5).toFixed(1));
      const co2Ppm = isAqua ? null : Math.round(1100 + Math.random() * 900);
      const lux = isAqua ? null : Math.round(240 + Math.random() * 160);
      const waterPh = isAqua ? Number((7.8 + (Math.random() - 0.5) * 0.5).toFixed(2)) : null;
      const waterDoMgL = isAqua ? Number((5.2 + (Math.random() - 0.55) * 1.4).toFixed(2)) : null;

      const [reading] = await db
        .insert(sensorReadings)
        .values({
          companyId,
          deviceId: dev.id,
          temperatureC,
          humidityPct,
          ammoniaPpm,
          co2Ppm,
          lux,
          waterLevelPct: 93,
          waterPh,
          waterDoMgL,
          dataSource: 'simulator',
        })
        .returning();

      await db.update(sensorDevices).set({ lastSeenAt: new Date(), status: 'Online' }).where(eq(sensorDevices.id, dev.id));
      await evaluateSensorThresholds(dev, reading, 'simulator', broadcast);
      broadcast(companyId, 'sensor:reading', { deviceId: dev.id, reading });
    }
  } catch (err) {
    console.error('Simulator step error:', err);
  }
}

const simulatorController = {
  isRunning: () => simTimer !== null,
  start: (companyId: number) => {
    simCompanyId = companyId;
    if (simTimer) clearInterval(simTimer);
    void emitSimulatedReadings(simCompanyId);
    simTimer = setInterval(() => {
      void emitSimulatedReadings(simCompanyId);
    }, 6000);
  },
  stop: () => {
    if (simTimer) {
      clearInterval(simTimer);
      simTimer = null;
    }
  },
  stepOnce: async (companyId: number) => {
    await emitSimulatedReadings(companyId);
  },
};

app.use('/api', createApiRouter(broadcast, simulatorController));

async function setupFrontendAndStart() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  server.listen(port, '0.0.0.0', () => {
    console.log(`FARMA server running on http://0.0.0.0:${port}`);
  });
}

setupFrontendAndStart().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
