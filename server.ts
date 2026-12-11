import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
  authUser?: {
    uid: string;
    email: string;
    emailVerified: boolean;
  };
}

// Track recent dispatched idempotency keys in memory to prevent duplicate LINE pushes
const recentDispatches = new Map<string, number>();

async function verifyFirebaseBearer(req: RawBodyRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: กรุณาเข้าสู่ระบบก่อนดำเนินการ' });
    return;
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    res.status(401).json({ error: 'Unauthorized: Token ไม่ถูกต้อง' });
    return;
  }

  try {
    const response = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      },
    );

    if (!response.ok) {
      res.status(401).json({ error: 'Unauthorized: เซสชันหมดอายุหรือไม่ถูกต้อง' });
      return;
    }

    const data = (await response.json()) as {
      users?: Array<{ localId: string; email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.localId || !user.emailVerified) {
      res.status(403).json({ error: 'Forbidden: บัญชีต้องผ่านการยืนยันอีเมล' });
      return;
    }

    req.authUser = {
      uid: user.localId,
      email: user.email ?? '',
      emailVerified: Boolean(user.emailVerified),
    };
    next();
  } catch (err) {
    console.error('Auth verification error:', err);
    res.status(500).json({ error: 'ไม่สามารถตรวจสอบสิทธิ์ผู้ใช้งานได้' });
  }
}

function buildLineFlexMessage(payload: {
  title: string;
  jobNumber: string;
  plateNumber: string;
  vehicleSummary: string;
  statusLabel: string;
  progressPercent: number;
  message: string;
  portalUrl?: string;
  imageUrl?: string;
}) {
  const safeProgress = Math.max(0, Math.min(100, Math.round(payload.progressPercent)));
  const flexContents: Record<string, unknown> = {
    type: 'bubble',
    size: 'mega',
    header: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: '#0F172A',
      paddingAll: '16px',
      contents: [
        {
          type: 'text',
          text: 'AUTO GARAGE PRO',
          color: '#38BDF8',
          size: 'xs',
          weight: 'bold',
        },
        {
          type: 'text',
          text: payload.title,
          color: '#FFFFFF',
          size: 'md',
          weight: 'bold',
          margin: 'xs',
          wrap: true,
        },
      ],
    },
    body: {
      type: 'box',
      layout: 'vertical',
      spacing: 'sm',
      contents: [
        {
          type: 'box',
          layout: 'horizontal',
          contents: [
            { type: 'text', text: 'เลขที่ใบงาน', size: 'xs', color: '#64748B', flex: 2 },
            { type: 'text', text: payload.jobNumber, size: 'xs', weight: 'bold', color: '#0F172A', flex: 3, align: 'end' },
          ],
        },
        {
          type: 'box',
          layout: 'horizontal',
          contents: [
            { type: 'text', text: 'รถยนต์ / ทะเบียน', size: 'xs', color: '#64748B', flex: 2 },
            { type: 'text', text: `${payload.plateNumber} · ${payload.vehicleSummary}`, size: 'xs', color: '#0F172A', flex: 3, align: 'end', wrap: true },
          ],
        },
        {
          type: 'box',
          layout: 'horizontal',
          contents: [
            { type: 'text', text: 'สถานะล่าสุด', size: 'xs', color: '#64748B', flex: 2 },
            { type: 'text', text: `${payload.statusLabel} (${safeProgress}%)`, size: 'xs', weight: 'bold', color: '#2563EB', flex: 3, align: 'end' },
          ],
        },
        {
          type: 'separator',
          margin: 'md',
        },
        {
          type: 'text',
          text: payload.message,
          size: 'sm',
          color: '#334155',
          wrap: true,
          margin: 'md',
        },
      ],
    },
  };

  if (payload.imageUrl && payload.imageUrl.startsWith('https://')) {
    flexContents.hero = {
      type: 'image',
      url: payload.imageUrl,
      size: 'full',
      aspectRatio: '16:9',
      aspectMode: 'cover',
    };
  }

  if (payload.portalUrl && payload.portalUrl.startsWith('https://')) {
    flexContents.footer = {
      type: 'box',
      layout: 'vertical',
      contents: [
        {
          type: 'button',
          style: 'primary',
          color: '#2563EB',
          action: {
            type: 'uri',
            label: 'ติดตามสถานะงานซ่อม',
            uri: payload.portalUrl,
          },
        },
      ],
    };
  }

  return {
    type: 'flex',
    altText: `${payload.title} (${payload.jobNumber}) - ${payload.statusLabel}`,
    contents: flexContents,
  };
}

async function createServer() {
  const app = express();
  app.set('trust proxy', true);

  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        (req as RawBodyRequest).rawBody = buf;
      },
    }),
  );

  // Health & LINE Channel connection status (never exposes secrets)
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      timezone: 'Asia/Bangkok',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/line/status', verifyFirebaseBearer, (_req, res) => {
    const hasAccessToken = Boolean(process.env.LINE_CHANNEL_ACCESS_TOKEN?.trim());
    const hasChannelSecret = Boolean(process.env.LINE_CHANNEL_SECRET?.trim());
    res.json({
      connected: hasAccessToken && hasChannelSecret,
      hasAccessToken,
      hasChannelSecret,
      webhookPath: '/api/line/webhook',
    });
  });

  // LINE Official Account Messaging API dispatch (server-side token only)
  app.post('/api/line/send', verifyFirebaseBearer, async (req: RawBodyRequest, res: Response) => {
    const channelAccessToken = process.env.LINE_CHANNEL_ACCESS_TOKEN?.trim();
    if (!channelAccessToken) {
      res.status(503).json({
        connected: false,
        error: 'ยังไม่ได้ตั้งค่า LINE_CHANNEL_ACCESS_TOKEN บน Server (Environment Secrets)',
      });
      return;
    }

    const body = req.body as {
      to?: string;
      idempotencyKey?: string;
      type?: 'text' | 'flex';
      text?: string;
      flex?: {
        title: string;
        jobNumber: string;
        plateNumber: string;
        vehicleSummary: string;
        statusLabel: string;
        progressPercent: number;
        message: string;
        portalUrl?: string;
        imageUrl?: string;
      };
    };

    const targetUserId = typeof body.to === 'string' ? body.to.trim() : '';
    if (!targetUserId || !/^U[0-9a-fA-F]{16,64}$/.test(targetUserId)) {
      res.status(400).json({ error: 'LINE User ID ไม่ถูกต้อง (ต้องขึ้นต้นด้วย U)' });
      return;
    }

    if (body.idempotencyKey) {
      const prevTs = recentDispatches.get(body.idempotencyKey);
      if (prevTs && Date.now() - prevTs < 5 * 60 * 1000) {
        res.status(200).json({ ok: true, deduplicated: true });
        return;
      }
      recentDispatches.set(body.idempotencyKey, Date.now());
      if (recentDispatches.size > 500) {
        const oldestKey = recentDispatches.keys().next().value;
        if (oldestKey) recentDispatches.delete(oldestKey);
      }
    }

    const messagePayload =
      body.type === 'flex' && body.flex
        ? buildLineFlexMessage(body.flex)
        : { type: 'text', text: String(body.text ?? '').slice(0, 2000) };

    try {
      const lineRes = await fetch('https://api.line.me/v2/bot/message/push', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${channelAccessToken}`,
        },
        body: JSON.stringify({
          to: targetUserId,
          messages: [messagePayload],
        }),
      });

      const responseText = await lineRes.text();
      if (!lineRes.ok) {
        res.status(lineRes.status).json({
          ok: false,
          error: `LINE API Error (${lineRes.status}): ${responseText}`,
        });
        return;
      }

      res.json({ ok: true, status: lineRes.status });
    } catch (err) {
      console.error('LINE push failed:', err);
      res.status(502).json({
        ok: false,
        error: 'เกิดข้อผิดพลาดในการเชื่อมต่อ LINE Messaging API',
      });
    }
  });

  // LINE Webhook endpoint with mandatory HMAC-SHA256 signature verification
  app.post('/api/line/webhook', (req: RawBodyRequest, res: Response) => {
    const channelSecret = process.env.LINE_CHANNEL_SECRET?.trim();
    if (!channelSecret) {
      res.status(503).json({ error: 'LINE_CHANNEL_SECRET not configured' });
      return;
    }

    const signature = req.headers['x-line-signature'];
    if (typeof signature !== 'string' || !req.rawBody) {
      res.status(401).json({ error: 'Missing X-Line-Signature' });
      return;
    }

    const expected = crypto
      .createHmac('sha256', channelSecret)
      .update(req.rawBody)
      .digest('base64');

    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(403).json({ error: 'Invalid LINE webhook signature' });
      return;
    }

    const events = Array.isArray((req.body as { events?: unknown[] })?.events)
      ? (req.body as { events: unknown[] }).events
      : [];

    res.status(200).json({ ok: true, receivedEvents: events.length });
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT || 3000);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`AUTO GARAGE PRO server listening on http://0.0.0.0:${port}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
