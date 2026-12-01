import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const PORT = Number(process.env.PORT) || 3000;

const app = express();
app.use(express.json({ limit: '8mb' }));

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

app.post('/api/detect-card-corners', async (req, res) => {
  try {
    const { imageBase64, mimeType } = req.body as {
      imageBase64?: string;
      mimeType?: string;
    };

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return res.status(400).json({ error: 'Missing imageBase64 payload' });
    }

    if (!ai) {
      return res.json({
        cardDetected: false,
        aiAvailable: false,
      });
    }

    const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '');
    const safeMime =
      mimeType && /^image\/(jpeg|jpg|png|webp)$/i.test(mimeType)
        ? mimeType
        : 'image/jpeg';

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: safeMime,
              data: cleanBase64,
            },
          },
          {
            text: `Locate the physical business card in this photo with extreme precision so it can be cleanly cropped out from any desk, table, hand, surface, shadow, or background.

Return the 4 exact outer corners of the business card itself (excluding any background, fingers, or drop shadows) in normalized 0..1000 image coordinates where x=0 is the left edge of the image, x=1000 is the right edge, y=0 is the top edge, and y=1000 is the bottom edge.

CRITICAL ORIENTATION RULE:
- Define topLeft, topRight, bottomRight, bottomLeft relative to the business card's OWN upright reading orientation (so the line from topLeft to topRight is the TOP edge of the card's text/design, and bottomLeft to bottomRight is the BOTTOM edge).
- If the image is ALREADY a tight digital business card graphic with zero background margins, set hasBackground=false and set the 4 corners to the exact image boundaries (0,0), (1000,0), (1000,1000), (0,1000).
- Set cardOrientation to "portrait" if the upright card is taller than wide, or "landscape" if wider than tall.`,
          },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            cardDetected: { type: Type.BOOLEAN },
            hasBackground: { type: Type.BOOLEAN },
            cardOrientation: { type: Type.STRING },
            topLeft: {
              type: Type.OBJECT,
              properties: {
                x: { type: Type.NUMBER },
                y: { type: Type.NUMBER },
              },
              required: ['x', 'y'],
            },
            topRight: {
              type: Type.OBJECT,
              properties: {
                x: { type: Type.NUMBER },
                y: { type: Type.NUMBER },
              },
              required: ['x', 'y'],
            },
            bottomRight: {
              type: Type.OBJECT,
              properties: {
                x: { type: Type.NUMBER },
                y: { type: Type.NUMBER },
              },
              required: ['x', 'y'],
            },
            bottomLeft: {
              type: Type.OBJECT,
              properties: {
                x: { type: Type.NUMBER },
                y: { type: Type.NUMBER },
              },
              required: ['x', 'y'],
            },
          },
          required: [
            'cardDetected',
            'hasBackground',
            'cardOrientation',
            'topLeft',
            'topRight',
            'bottomRight',
            'bottomLeft',
          ],
        },
      },
    });

    const rawText = (response.text ?? '{}').trim();
    const parsed = JSON.parse(rawText);
    return res.json(parsed);
  } catch (err) {
    console.error('Card corner detection failed:', err);
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to detect card corners',
    });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('App build not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Tapfolio server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
