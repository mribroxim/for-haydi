import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const AUDIO_DIR = path.resolve(__dirname, IS_PROD ? 'dist/audio' : 'public/audio');

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '32kb' }));

  // Serve pre-generated voice clips with immutable caching for instant playback
  app.use(
    '/audio',
    express.static(AUDIO_DIR, {
      maxAge: '365d',
      immutable: true,
    })
  );

  // Fallback endpoint in case a specific clip is ever missing on disk
  app.post('/api/tts', async (req, res) => {
    try {
      const body = (req.body || {}) as { id?: number; text?: string };
      const id = typeof body.id === 'number' && Number.isInteger(body.id) ? body.id : -1;
      const text = typeof body.text === 'string' ? body.text.trim() : '';

      if (id >= 0 && id < 200) {
        const staticPath = path.join(AUDIO_DIR, `phrase_${id}.mp3`);
        if (fs.existsSync(staticPath)) {
          res.setHeader('Content-Type', 'audio/mpeg');
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          res.sendFile(staticPath);
          return;
        }
      }

      if (!text || text.length > 220) {
        res.status(400).json({ error: 'Invalid phrase text.' });
        return;
      }

      const tts = new MsEdgeTTS();
      await tts.setMetadata(
        'en-US-BrianMultilingualNeural',
        OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3
      );
      const { audioStream } = tts.toStream(text);
      const chunks: Buffer[] = [];
      for await (const chunk of audioStream) {
        chunks.push(Buffer.from(chunk));
      }
      const mp3 = Buffer.concat(chunks);

      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(mp3);
    } catch (err) {
      console.error('[/api/tts] Error:', err);
      res.status(500).json({ error: 'Audio could not be loaded. Please try again.' });
    }
  });

  if (!IS_PROD) {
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[For Haydi] Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
