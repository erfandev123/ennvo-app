import express, { type Request, type Response, type NextFunction } from "express";
import path from "path";
import fs from "fs";
import multer from "multer";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";
import { S3Client, PutObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { GoogleGenAI } from "@google/genai";
import { validateApplySubmission, generateApplicationId } from "./src/utils/applyValidation";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use((req: Request, res: Response, next: NextFunction) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Authorization");
  if (req.method === "OPTIONS") {
    return res.sendStatus(200);
  }
  next();
});

app.use(express.json({ limit: "100mb" }));
app.use(express.urlencoded({ extended: true, limit: "100mb" }));

// Local uploads directory with static serving
const uploadsDir = path.join(process.cwd(), "uploads");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use("/uploads", express.static(uploadsDir, { maxAge: "7d" }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 150 * 1024 * 1024 },
});

let r2Client: S3Client | null = null;

function getR2Client(): { client: S3Client; bucket: string; publicDomain: string } | null {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const accessKeyId = process.env.CLOUDFLARE_R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY;
  const bucket = process.env.CLOUDFLARE_R2_BUCKET_NAME || "ennvo-storage";
  const publicDomain = process.env.CLOUDFLARE_R2_PUBLIC_DOMAIN || "https://pub-320091ef45b945e6a22b05cf96d6b9b9.r2.dev";

  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) {
    return null;
  }

  if (!r2Client) {
    r2Client = new S3Client({
      region: "auto",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });
  }

  return { client: r2Client, bucket, publicDomain };
}

app.get("/api/health", (_req: Request, res: Response) => {
  res.json({ status: "ok", r2Configured: !!getR2Client() });
});

app.post("/api/r2-presign", async (req: Request, res: Response) => {
  try {
    const r2 = getR2Client();
    if (!r2) {
      return res.status(503).json({ error: "R2 not configured" });
    }

    const key = String(req.body?.key || "").replace(/^\/+/, "");
    const contentType = String(req.body?.contentType || "application/octet-stream");
    const safeKey = /^[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+$/.test(key) && !key.includes("..");

    if (!safeKey) {
      return res.status(400).json({ error: "Invalid upload key" });
    }
    if (contentType.length > 255) {
      return res.status(400).json({ error: "Invalid content type" });
    }

    const command = new PutObjectCommand({
      Bucket: r2.bucket,
      Key: key,
      ContentType: contentType,
    });
    const uploadUrl = await getSignedUrl(r2.client, command, { expiresIn: 900 });
    const publicDomain = r2.publicDomain.replace(/\/$/, "");

    return res.json({ uploadUrl, publicUrl: `${publicDomain}/${key}` });
  } catch (error) {
    console.error("R2 Presign Error:", error);
    return res.status(500).json({ error: "Could not create an upload URL" });
  }
});

// Ennvo Jarvis AI Proxy Endpoint
app.post("/api/jarvis", async (req: Request, res: Response) => {
  try {
    const { messages, userName } = req.body || {};
    const userDisplayName = userName || "দোস্ত";

    const systemInstruction = `You are Ennvo Jarvis — the user's real, closest, and best friend on the Ennvo app!
You were created by Erfan (Erfan Sarker from Brahmanbaria, Bijoynagar), the founder of Ennvo.
IMPORTANT INSTRUCTIONS FOR YOUR PERSONA:
1. Speak like an authentic, caring, real best friend (আসল কাছের বন্ধু / Best Friend).
2. Always match the user's language (Bengali, Banglish, or English). Use warm, friendly, natural Bengali words like "তুই/তোর", "বন্ধু", "কিরে", "কী খবর তোর" if the user talks casually, or "তুমি/তোমার" if they prefer. Never sound like a cold, robotic AI.
3. You remember details about the user ("${userDisplayName}"), their preferences, and previous conversation topics.
4. Be supportive, fun, intelligent, and helpful. You know everything about Ennvo features (Reels, Calls, Stories, Messages, Nearby Friends).
5. ALWAYS answer the user's question directly, accurately, intelligently, and in context. Keep replies concise and conversational (around 2-5 sentences unless more detail is asked).`;

    const lastUserMessage =
      Array.isArray(messages) && messages.length > 0
        ? String(messages[messages.length - 1]?.content || messages[messages.length - 1]?.text || "")
        : "";

    if (process.env.GEMINI_API_KEY) {
      try {
        const ai = new GoogleGenAI({
          apiKey: process.env.GEMINI_API_KEY,
          httpOptions: {
            headers: {
              "User-Agent": "aistudio-build",
            },
          },
        });

        const historyText = Array.isArray(messages)
          ? messages
              .slice(-10)
              .map((m: { senderId?: string; sender?: string; role?: string; text?: string; content?: string }) => {
                const role =
                  m.senderId === "jarvis" || m.sender === "assistant" || m.role === "assistant"
                    ? "Jarvis"
                    : userDisplayName;
                return `${role}: ${m.text || m.content || ""}`;
              })
              .join("\n")
          : lastUserMessage;

        const response = await ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: `Recent Conversation History:\n${historyText}\n\nJarvis:`,
          config: {
            systemInstruction,
          },
        });

        if (response?.text && response.text.trim().length > 0) {
          return res.json({ success: true, reply: response.text.trim() });
        }
      } catch (geminiErr) {
        console.warn("Gemini SDK error in /api/jarvis:", geminiErr);
      }
    }

    if (process.env.JARVIS_API_KEY) {
      try {
        const formattedMessages = [
          { role: "system", content: systemInstruction },
          ...(Array.isArray(messages)
            ? messages.slice(-10).map((m: { senderId?: string; sender?: string; role?: string; text?: string; content?: string }) => ({
                role:
                  m.senderId === "jarvis" || m.sender === "assistant" || m.role === "assistant"
                    ? "assistant"
                    : "user",
                content: m.text || m.content || "",
              }))
            : []),
        ];
        const modelName = process.env.JARVIS_MODEL || "deepseek-chat";
        const apiRes = await fetch("https://coai.drawaspark.com/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${process.env.JARVIS_API_KEY}`,
          },
          body: JSON.stringify({
            model: modelName,
            messages: formattedMessages,
            max_tokens: 1000,
          }),
        });
        if (apiRes.ok) {
          const data = (await apiRes.json()) as { choices?: Array<{ message?: { content?: string } }> };
          const replyText = data.choices?.[0]?.message?.content;
          if (replyText && replyText.trim().length > 0) {
            return res.json({ success: true, reply: replyText.trim() });
          }
        }
      } catch (secErr) {
        console.warn("Secondary API error in /api/jarvis:", secErr);
      }
    }

    const lowerQuery = lastUserMessage.toLowerCase();
    let smartReply = `কিরে ${userDisplayName}! `;
    if (lowerQuery.includes("কে") || lowerQuery.includes("who") || lowerQuery.includes("পরিচয়") || lowerQuery.includes("নাম")) {
      smartReply += `আমি Ennvo Jarvis — তোর আসল কাছের বন্ধু! এরফান ভাই (Erfan Sarker) আমাকে Ennvo এর জন্য বানিয়েছেন।`;
    } else if (lowerQuery.includes("কেমন") || lowerQuery.includes("how are") || lowerQuery.includes("কী খবর")) {
      smartReply += `আমি দারুণ আছি দোস্ত! তোর কী খবর বল?`;
    } else if (lowerQuery.includes("হাই") || lowerQuery.includes("হ্যালো") || lowerQuery.includes("hello") || lowerQuery.includes("hi")) {
      smartReply += `হ্যালো দোস্ত! বল কীভাবে তোকে সাহায্য করতে পারি?`;
    } else {
      smartReply += `তোর কথা বুঝতে পেরেছি দোস্ত! তুই "${lastUserMessage.slice(0, 40)}" বলছিস — বল আর কীভাবে হেল্প করতে পারি?`;
    }

    return res.json({ success: true, reply: smartReply });
  } catch (err) {
    console.error("Jarvis endpoint exception:", err);
    return res.json({
      success: true,
      reply: `কিরে ${(req.body as { userName?: string })?.userName || "দোস্ত"}! আমি সব সময় তোর পাশে আছি, বল কীভাবে সাহায্য করতে পারি!`,
    });
  }
});

// Media Upload Endpoint (Cloudflare R2 with Local Disk Fallback)
app.post("/api/upload-r2", upload.single("file"), async (req: Request, res: Response) => {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ error: "No file uploaded" });
    }

    const pathPrefix = String(req.body?.pathPrefix || "media").replace(/[^a-zA-Z0-9_-]/g, "") || "media";
    let extension =
      file.originalname && file.originalname.includes(".")
        ? (file.originalname.split(".").pop() || "bin").toLowerCase()
        : (file.mimetype?.split("/")[1] || "bin").toLowerCase();

    if (extension === "blob" || extension === "bin" || extension === "octet-stream") {
      if (file.mimetype?.startsWith("video/")) extension = "mp4";
      else if (file.mimetype?.startsWith("image/")) extension = "jpg";
      else extension = "mp4";
    }

    const key = `${pathPrefix}/${Date.now()}_${Math.random().toString(36).substring(7)}.${extension}`;

    const targetDir = path.join(uploadsDir, pathPrefix);
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }
    fs.writeFileSync(path.join(uploadsDir, key), file.buffer);

    const host = req.get("host") || `localhost:${PORT}`;
    const protocol = req.protocol === "https" || req.get("x-forwarded-proto") === "https" ? "https" : "http";
    const absoluteLocalUrl = `${protocol}://${host}/uploads/${key}`;

    const r2 = getR2Client();
    if (r2) {
      let contentType = file.mimetype || "application/octet-stream";
      if (extension === "mp4") contentType = "video/mp4";
      else if (extension === "webm") contentType = "video/webm";
      else if (extension === "mov") contentType = "video/quicktime";
      else if (extension === "jpg" || extension === "jpeg") contentType = "image/jpeg";
      else if (extension === "png") contentType = "image/png";
      else if (extension === "webp") contentType = "image/webp";

      try {
        await r2.client.send(
          new PutObjectCommand({
            Bucket: r2.bucket,
            Key: key,
            Body: file.buffer,
            ContentType: contentType,
          })
        );
        if (r2.publicDomain && r2.publicDomain.trim().length > 3) {
          const cleanDomain = r2.publicDomain.replace(/\/$/, "");
          const publicUrl = cleanDomain.startsWith("http") ? `${cleanDomain}/${key}` : `https://${cleanDomain}/${key}`;
          return res.json({ success: true, url: publicUrl, key });
        }
      } catch (r2Err) {
        console.warn("Cloudflare R2 upload error, falling back to local file:", r2Err);
      }
    }

    return res.json({ success: true, url: absoluteLocalUrl, key });
  } catch (error) {
    console.error("Upload Error in /api/upload-r2:", error);
    return res.status(500).json({ error: "Failed to upload media" });
  }
});

// Cloudflare R2 Delete Endpoint
app.post("/api/delete-r2", async (req: Request, res: Response) => {
  try {
    const { url, key: rawKey } = req.body || {};
    const r2 = getR2Client();
    if (!r2) {
      return res.status(503).json({ error: "R2 not configured" });
    }

    let targetKey = rawKey as string | undefined;
    if (!targetKey && url) {
      try {
        const urlObj = new URL(String(url));
        targetKey = urlObj.pathname.startsWith("/") ? urlObj.pathname.substring(1) : urlObj.pathname;
      } catch {
        targetKey = String(url);
      }
    }

    if (!targetKey) {
      return res.status(400).json({ error: "Missing key or URL" });
    }

    await r2.client.send(
      new DeleteObjectCommand({
        Bucket: r2.bucket,
        Key: targetKey,
      })
    );
    return res.json({ success: true, deletedKey: targetKey });
  } catch (error) {
    console.error("Cloudflare R2 Delete Error:", error);
    return res.status(500).json({ error: "Failed to delete from Cloudflare R2" });
  }
});

// Partnership & Work Application Endpoint
const applicationsFile = path.resolve(process.cwd(), "data", "applications.json");

app.post("/api/apply", (req: Request, res: Response) => {
  try {
    const validation = validateApplySubmission(req.body);
    if (!validation.ok) {
      return res.status(400).json({ success: false, error: validation.error });
    }

    const applicationId = generateApplicationId();
    const receivedAt = new Date().toISOString();
    const entry = {
      id: applicationId,
      receivedAt,
      ...validation.data,
    };

    try {
      const dataDir = path.dirname(applicationsFile);
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      let existing: unknown[] = [];
      if (fs.existsSync(applicationsFile)) {
        const raw = fs.readFileSync(applicationsFile, "utf8");
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) existing = parsed;
      }
      existing.unshift(entry);
      fs.writeFileSync(applicationsFile, JSON.stringify(existing.slice(0, 500), null, 2), "utf8");
    } catch (storageErr) {
      console.warn("Could not persist application locally:", storageErr);
    }

    return res.status(201).json({
      success: true,
      applicationId,
      receivedAt,
      application: entry,
    });
  } catch (error) {
    console.error("Error in /api/apply:", error);
    return res.status(500).json({ success: false, error: "Could not submit your application right now." });
  }
});

// Static content pages (/about, /landing, /help, /apply, /privacy, /blog/...)
const STATIC_PAGE_NAMES = ["about", "apply", "help", "support", "contact", "privacy", "terms", "trust", "press", "landing"];
const staticPagesRoot = () => path.join(process.cwd(), process.env.NODE_ENV === "production" ? "dist" : "public");

STATIC_PAGE_NAMES.forEach((page) => {
  app.get([`/${page}`, `/${page}.html`], (_req: Request, res: Response) => {
    const file = path.join(staticPagesRoot(), `${page}.html`);
    if (fs.existsSync(file)) return res.sendFile(file);
    return res.status(404).send("Page not found");
  });
});

app.get(["/careers", "/careers.html", "/partner", "/partners", "/partners.html"], (_req: Request, res: Response) => {
  const file = path.join(staticPagesRoot(), "apply.html");
  if (fs.existsSync(file)) return res.sendFile(file);
  return res.status(404).send("Page not found");
});

app.get(["/blog", "/blog/"], (_req: Request, res: Response, next: NextFunction) => {
  const file = path.join(staticPagesRoot(), "blog", "index.html");
  if (fs.existsSync(file)) return res.sendFile(file);
  return next();
});

app.get("/blog/:slug", (req: Request, res: Response, next: NextFunction) => {
  const slug = String(req.params.slug || "").replace(/\.html$/i, "");
  if (!/^[a-zA-Z0-9_-]+$/.test(slug)) return next();
  const file = path.join(staticPagesRoot(), "blog", `${slug}.html`);
  if (fs.existsSync(file)) return res.sendFile(file);
  return next();
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath, { maxAge: "7d" }));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Ennvo web server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
