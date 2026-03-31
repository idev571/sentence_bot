import express, { Request, Response } from "express";
import cors from "cors";
import fs from "fs";
import {
  generateAudio,
  generateSentence,
  generateImage,
  Language,
} from "../services/openai";
import { logRequest } from "../services/logger";

const app = express();

app.use(cors());
app.use(express.json());

// Log all API requests
app.use((req, res, next) => {
  const ip = req.ip || req.socket.remoteAddress;
  console.log(
    `[API] ${new Date().toISOString()} ${req.method} ${req.path} from ${ip}`,
  );
  next();
});

const VALID_LANGS: Language[] = ["uz", "ru", "en"];

function isValidLang(lang: unknown): lang is Language {
  return typeof lang === "string" && VALID_LANGS.includes(lang as Language);
}

app.post("/api/audio", async (req: Request, res: Response) => {
  try {
    console.log("POST /api/audio request body:", req.body);
    const { word, lang } = req.body;

    if (!word || typeof word !== "string") {
      res.status(400).json({ error: "word is required" });
      return;
    }
    if (!isValidLang(lang)) {
      res.status(400).json({ error: "lang must be one of: uz, ru, en" });
      return;
    }

    logRequest(0, "app", word, lang);
    const filePath = await generateAudio(word, lang);

    if (!filePath) {
      res.status(503).json({ error: "not_available" });
      return;
    }

    res.sendFile(filePath, (err) => {
      fs.unlink(filePath, () => {});
      if (err && !res.headersSent) {
        res.status(500).json({ error: "failed to send file" });
      }
    });
  } catch (err) {
    console.error("POST /api/audio error:", err);
    res.status(500).json({ error: "internal_error" });
  }
});

app.post("/api/sentence", async (req: Request, res: Response) => {
  try {
    const { word, lang } = req.body;

    if (!word || typeof word !== "string") {
      res.status(400).json({ error: "word is required" });
      return;
    }
    if (!isValidLang(lang)) {
      res.status(400).json({ error: "lang must be one of: uz, ru, en" });
      return;
    }

    const sentence = await generateSentence(word, lang);

    if (sentence === null) {
      res.status(503).json({ error: "not_available" });
      return;
    }

    res.json({ sentence });
  } catch (err) {
    console.error("POST /api/sentence error:", err);
    res.status(500).json({ error: "internal_error" });
  }
});

app.post("/api/image", async (req: Request, res: Response) => {
  try {
    const { word } = req.body;

    if (!word || typeof word !== "string") {
      res.status(400).json({ error: "word is required" });
      return;
    }

    const filePath = await generateImage(word);

    if (!filePath) {
      res.status(503).json({ error: "not_available" });
      return;
    }

    res.sendFile(filePath, (err) => {
      fs.unlink(filePath, () => {});
      if (err && !res.headersSent) {
        res.status(500).json({ error: "failed to send file" });
      }
    });
  } catch (err) {
    console.error("POST /api/image error:", err);
    res.status(500).json({ error: "internal_error" });
  }
});

const PORT = parseInt(process.env.API_PORT || "3001", 10);

app.listen(PORT, () => {
  console.log(`API server running on port ${PORT}`);
});

export default app;
