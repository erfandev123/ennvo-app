import express, { type Request, type Response, type NextFunction } from "express";
import crypto from "crypto";
import path from "path";
import fs from "fs";
import zlib from "zlib";
import multer from "multer";
import nodemailer from "nodemailer";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";
import { S3Client, PutObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { GoogleGenAI } from "@google/genai";
import { validateApplySubmission, generateApplicationId } from "./src/utils/applyValidation";
import {
  PHOTO_CATEGORIES,
  PHOTO_LAB_DEFAULT_REGION,
  sanitizePhotoQuery,
  normalizePhotoCategory,
  normalizePhotoMediaFilter,
  mapEnnvoLabPin,
  isAllowedPhotoProxyHost,
  encodePhotoLabCursor,
  decodePhotoLabCursor,
  interleaveMediaItems,
  parseByteRangeHeader,
  type PhotoLabItem,
} from "./src/utils/photoLab";
import {
  SONG_LAB_CATEGORIES,
  SONG_LAB_DEFAULT_REGION,
  mapAudiusTrack,
  mapSaavnTrack,
  mapDeezerTrack,
  mapItunesTrack,
  normalizeSongLabCategory,
  normalizeSongLabQuery,
  type SongLabCategory,
  type SongLabTrack,
} from "./src/utils/songLab";

dotenv.config();

const app = express();
const PORT =
  process.env.NODE_ENV === "production"
    ? Number(process.env.PORT) || 3000
    : 3000;

app.use((req: Request, res: Response, next: NextFunction) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Authorization, Range");
  res.header("Access-Control-Expose-Headers", "Accept-Ranges, Content-Range, Content-Length, Content-Disposition");
  if (req.method === "OPTIONS") {
    return res.sendStatus(200);
  }
  next();
});

// Lightweight built-in gzip compression for fast page & API loads
app.use((req: Request, res: Response, next: NextFunction) => {
  const acceptEncoding = String(req.headers["accept-encoding"] || "");
  if (req.method === "HEAD" || !acceptEncoding.includes("gzip")) {
    return next();
  }
  const origJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    try {
      const jsonStr = JSON.stringify(body);
      if (jsonStr.length > 1024 && !res.headersSent) {
        const compressed = zlib.gzipSync(Buffer.from(jsonStr, "utf8"), { level: 5 });
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Content-Encoding", "gzip");
        res.setHeader("Vary", "Accept-Encoding");
        res.setHeader("Content-Length", String(compressed.length));
        return res.end(compressed);
      }
    } catch {}
    return origJson(body);
  }) as Response["json"];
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

const tempUploadsDir = path.join(uploadsDir, "_tmp");
if (!fs.existsSync(tempUploadsDir)) {
  fs.mkdirSync(tempUploadsDir, { recursive: true });
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, tempUploadsDir),
    filename: (_req, file, cb) => {
      const safeExt = (path.extname(file.originalname || "") || ".bin").replace(/[^a-zA-Z0-9.]/g, "").slice(0, 12);
      cb(null, `${Date.now()}_${Math.random().toString(36).slice(2, 10)}${safeExt}`);
    },
  }),
  limits: { fileSize: 200 * 1024 * 1024 },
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
      // Critical for Cloudflare R2 presigned PUT URLs with AWS SDK v3:
      // prevents embedding x-amz-checksum-crc32=AAAAAA== (empty-body hash)
      // which causes R2 to reject non-empty video/photo/story uploads.
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
  }

  return { client: r2Client, bucket, publicDomain };
}

type OtpAction = "verify_email" | "deactivate_account" | "delete_account";

interface OtpChallengeRecord {
  codeHash: string;
  action: OtpAction;
  uid: string;
  expiresAt: number;
  attempts: number;
  lastSentAt: number;
}

interface OtpRateBucket {
  count: number;
  windowStart: number;
}

const VALID_OTP_ACTIONS = new Set<OtpAction>([
  "verify_email",
  "deactivate_account",
  "delete_account",
]);

const otpChallenges = new Map<string, OtpChallengeRecord>();
const otpSendRateByIp = new Map<string, OtpRateBucket>();
const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 45 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RUNTIME_SECRET =
  process.env.OTP_SECRET?.trim() || crypto.randomBytes(32).toString("hex");

function normalizeOtpEmail(raw: unknown): string {
  return String(raw || "").trim().toLowerCase();
}

function isValidEmailAddress(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 254;
}

function hashOtpCode(email: string, action: OtpAction, code: string): string {
  return crypto
    .createHmac("sha256", OTP_RUNTIME_SECRET)
    .update(`${email}:${action}:${code}`)
    .digest("hex");
}

function createSignedOtpToken(email: string, action: OtpAction, uid: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      email,
      action,
      uid,
      exp: Date.now() + 15 * 60 * 1000,
    }),
    "utf8"
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", OTP_RUNTIME_SECRET)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

function hasSmtpConfig(): boolean {
  return Boolean(
    process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim() &&
      (process.env.SMTP_HOST?.trim() || process.env.SMTP_USER.includes("@gmail.com"))
  );
}

function isOtpMailConfigured(): boolean {
  return hasSmtpConfig() || Boolean(process.env.RESEND_API_KEY?.trim());
}

async function dispatchOtpEmail({
  toEmail,
  code,
  action,
}: {
  toEmail: string;
  code: string;
  action: OtpAction;
}): Promise<void> {
  const actionTitle =
    action === "delete_account"
      ? "Delete Your Ennvo Account"
      : action === "deactivate_account"
        ? "Deactivate Your Ennvo Account"
        : "Verify Your Ennvo Email";
  const actionDesc =
    action === "delete_account"
      ? "Enter this 6-digit verification code in Ennvo to permanently confirm account deletion."
      : action === "deactivate_account"
        ? "Enter this 6-digit verification code in Ennvo to temporarily deactivate your account."
        : "Enter this 6-digit verification code in Ennvo Settings to verify your email address.";

  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#ffffff;border-radius:16px;border:1px solid #e5e7eb;">
      <h2 style="margin:0 0 8px;color:#0f172a;font-size:20px;">${actionTitle}</h2>
      <p style="margin:0 0 20px;color:#475569;font-size:14px;line-height:1.5;">${actionDesc}</p>
      <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;padding:16px;text-align:center;margin-bottom:20px;">
        <span style="font-size:30px;font-weight:800;letter-spacing:8px;color:#1d4ed8;">${code}</span>
      </div>
      <p style="margin:0;color:#64748b;font-size:12px;">This code expires in 10 minutes. If you did not request this, you can safely ignore this email.</p>
    </div>
  `.trim();
  const text = `${actionTitle}\n\nYour Ennvo verification code is: ${code}\n\n${actionDesc}\nThis code expires in 10 minutes.`;

  if (hasSmtpConfig()) {
    const smtpUser = process.env.SMTP_USER!.trim();
    const smtpPass = process.env.SMTP_PASS!.trim();
    const smtpHost = process.env.SMTP_HOST?.trim() || "smtp.gmail.com";
    const smtpPort = Number(process.env.SMTP_PORT || 465);
    const smtpSecure =
      process.env.SMTP_SECURE != null
        ? process.env.SMTP_SECURE === "true"
        : smtpPort === 465;

    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpSecure,
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
    });
    await transporter.sendMail({
      from: process.env.OTP_FROM_EMAIL?.trim() || `"Ennvo Security" <${smtpUser}>`,
      to: toEmail,
      subject: `${code} — ${actionTitle}`,
      text,
      html,
    });
    return;
  }

  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${resendKey}`,
      },
      body: JSON.stringify({
        from: process.env.OTP_FROM_EMAIL?.trim() || "Ennvo Security <onboarding@resend.dev>",
        to: [toEmail],
        subject: `${code} — ${actionTitle}`,
        text,
        html,
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Resend delivery error: ${res.status} ${errText}`);
    }
    return;
  }

  throw new Error("Email OTP transport is not configured");
}

app.get("/api/health", (_req: Request, res: Response) => {
  res.json({
    status: "ok",
    r2Configured: !!getR2Client(),
    otpConfigured: isOtpMailConfigured(),
  });
});

app.post("/api/otp/send", async (req: Request, res: Response) => {
  try {
    const email = normalizeOtpEmail(req.body?.email);
    const rawAction = String(req.body?.action || "verify_email").trim() as OtpAction;
    const uid = String(req.body?.uid || "").trim().slice(0, 128);

    if (!isValidEmailAddress(email)) {
      return res.status(400).json({ error: "Please enter a valid email address" });
    }
    if (!VALID_OTP_ACTIONS.has(rawAction)) {
      return res.status(400).json({ error: "Invalid verification action" });
    }
    if (!isOtpMailConfigured()) {
      return res.status(503).json({
        error:
          "Email verification service is not configured on the server (set SMTP_USER & SMTP_PASS or RESEND_API_KEY).",
      });
    }

    const clientIp = (req.ip || req.socket.remoteAddress || "unknown").toString();
    const now = Date.now();
    const rateBucket = otpSendRateByIp.get(clientIp);
    if (rateBucket && now - rateBucket.windowStart < 15 * 60 * 1000) {
      if (rateBucket.count >= 8) {
        return res.status(429).json({ error: "Too many OTP requests. Please try again in a few minutes." });
      }
      rateBucket.count += 1;
    } else {
      otpSendRateByIp.set(clientIp, { count: 1, windowStart: now });
    }

    const challengeKey = `${email}:${rawAction}`;
    const existing = otpChallenges.get(challengeKey);
    if (existing && now - existing.lastSentAt < OTP_RESEND_COOLDOWN_MS) {
      const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - (now - existing.lastSentAt)) / 1000);
      return res.status(429).json({ error: `Please wait ${waitSec}s before requesting another code.` });
    }

    const code = String(crypto.randomInt(100000, 1000000));
    otpChallenges.set(challengeKey, {
      codeHash: hashOtpCode(email, rawAction, code),
      action: rawAction,
      uid,
      expiresAt: now + OTP_TTL_MS,
      attempts: 0,
      lastSentAt: now,
    });

    // Prune stale OTP entries lazily
    for (const [k, v] of otpChallenges.entries()) {
      if (now > v.expiresAt + 60 * 1000) {
        otpChallenges.delete(k);
      }
    }

    await dispatchOtpEmail({ toEmail: email, code, action: rawAction });
    return res.json({
      success: true,
      expiresInSec: Math.floor(OTP_TTL_MS / 1000),
      message: `Verification code sent to ${email}`,
    });
  } catch (error) {
    console.error("OTP send error:", error);
    return res.status(500).json({ error: "Could not send verification email right now." });
  }
});

app.post("/api/otp/verify", (req: Request, res: Response) => {
  try {
    const email = normalizeOtpEmail(req.body?.email);
    const rawAction = String(req.body?.action || "verify_email").trim() as OtpAction;
    const code = String(req.body?.code || "").trim().replace(/\s+/g, "");

    if (!isValidEmailAddress(email) || !VALID_OTP_ACTIONS.has(rawAction)) {
      return res.status(400).json({ error: "Invalid verification request" });
    }
    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: "Enter the 6-digit verification code" });
    }

    const challengeKey = `${email}:${rawAction}`;
    const record = otpChallenges.get(challengeKey);
    if (!record) {
      return res.status(400).json({ error: "No active verification code found. Please request a new code." });
    }
    if (Date.now() > record.expiresAt) {
      otpChallenges.delete(challengeKey);
      return res.status(400).json({ error: "Verification code expired. Please request a new code." });
    }
    if (record.attempts >= OTP_MAX_ATTEMPTS) {
      otpChallenges.delete(challengeKey);
      return res.status(429).json({ error: "Too many incorrect attempts. Please request a new code." });
    }

    const candidateHash = hashOtpCode(email, rawAction, code);
    const a = Buffer.from(record.codeHash, "hex");
    const b = Buffer.from(candidateHash, "hex");
    const matched = a.length === b.length && crypto.timingSafeEqual(a, b);

    if (!matched) {
      record.attempts += 1;
      const remaining = Math.max(0, OTP_MAX_ATTEMPTS - record.attempts);
      return res.status(400).json({
        error: remaining > 0
          ? `Incorrect code (${remaining} attempts remaining).`
          : "Too many incorrect attempts. Please request a new code.",
      });
    }

    otpChallenges.delete(challengeKey);
    const verificationToken = createSignedOtpToken(email, rawAction, record.uid);
    return res.json({
      success: true,
      verified: true,
      verificationToken,
    });
  } catch (error) {
    console.error("OTP verify error:", error);
    return res.status(500).json({ error: "Could not verify code right now." });
  }
});

app.post("/api/r2-presign", async (req: Request, res: Response) => {
  try {
    const r2 = getR2Client();
    if (!r2) {
      return res.status(503).json({ error: "R2 not configured" });
    }

    const key = String(req.body?.key || "").replace(/^\/+/, "");
    const contentType = String(req.body?.contentType || "application/octet-stream");
    const safeKey = /^[A-Za-z0-9/_-]+\/[A-Za-z0-9._-]+$/.test(key) && !key.includes("..");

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
    const uploadUrl = await getSignedUrl(r2.client, command, {
      expiresIn: 900,
      unhoistableHeaders: new Set(["x-amz-checksum-crc32", "x-amz-sdk-checksum-algorithm"]),
    });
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

// Media Upload Endpoint (Streaming disk-backed Cloudflare R2 with Local Disk Fallback)
app.post("/api/upload-r2", upload.single("file"), async (req: Request, res: Response) => {
  const file = req.file;
  const tempPath = file?.path;
  const cleanupTemp = () => {
    if (tempPath && fs.existsSync(tempPath)) {
      fs.promises.unlink(tempPath).catch(() => {});
    }
  };

  try {
    if (!file || !tempPath) {
      return res.status(400).json({ error: "No file uploaded" });
    }

    const pathPrefix = String(req.body?.pathPrefix || "media").replace(/[^a-zA-Z0-9_/-]/g, "").replace(/\.\./g, "").replace(/^\/+|\/+$/g, "") || "media";
    let extension =
      file.originalname && file.originalname.includes(".")
        ? (file.originalname.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "")
        : (file.mimetype?.split("/")[1] || "bin").toLowerCase().replace(/[^a-z0-9]/g, "");

    if (!extension || extension === "blob" || extension === "bin" || extension === "octetstream") {
      if (file.mimetype?.startsWith("video/")) extension = "mp4";
      else if (file.mimetype?.startsWith("audio/")) extension = "m4a";
      else if (file.mimetype?.startsWith("image/")) extension = "jpg";
      else extension = "mp4";
    }

    const key = `${pathPrefix}/${Date.now()}_${Math.random().toString(36).substring(2, 10)}.${extension}`;

    let contentType = file.mimetype || "application/octet-stream";
    if (extension === "mp4") contentType = "video/mp4";
    else if (extension === "webm") contentType = "video/webm";
    else if (extension === "mov") contentType = "video/quicktime";
    else if (extension === "m4a") contentType = "audio/mp4";
    else if (extension === "mp3") contentType = "audio/mpeg";
    else if (extension === "jpg" || extension === "jpeg") contentType = "image/jpeg";
    else if (extension === "png") contentType = "image/png";
    else if (extension === "webp") contentType = "image/webp";

    const r2 = getR2Client();
    if (r2) {
      try {
        await r2.client.send(
          new PutObjectCommand({
            Bucket: r2.bucket,
            Key: key,
            Body: fs.createReadStream(tempPath),
            ContentLength: file.size,
            ContentType: contentType,
          })
        );
        cleanupTemp();
        if (r2.publicDomain && r2.publicDomain.trim().length > 3) {
          const cleanDomain = r2.publicDomain.replace(/\/$/, "");
          const publicUrl = cleanDomain.startsWith("http") ? `${cleanDomain}/${key}` : `https://${cleanDomain}/${key}`;
          return res.json({ success: true, url: publicUrl, key, size: file.size });
        }
      } catch (r2Err) {
        console.warn("Cloudflare R2 streaming upload error, falling back to local file:", r2Err);
      }
    }

    const finalLocalPath = path.join(uploadsDir, key);
    const targetDir = path.dirname(finalLocalPath);
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }
    await fs.promises.copyFile(tempPath, finalLocalPath);
    cleanupTemp();

    const host = req.get("host") || `localhost:${PORT}`;
    const protocol = req.protocol === "https" || req.get("x-forwarded-proto") === "https" ? "https" : "http";
    const absoluteLocalUrl = `${protocol}://${host}/uploads/${key}`;

    return res.json({ success: true, url: absoluteLocalUrl, key, size: file.size });
  } catch (error) {
    cleanupTemp();
    console.error("Upload Error in /api/upload-r2:", error);
    return res.status(500).json({ error: "Failed to upload media" });
  }
});

// Cloudflare R2 & Local Upload Delete Endpoint (supports single url/key or batch urls[])
const handleMediaDelete = async (req: Request, res: Response) => {
  try {
    const { url, key: rawKey, urls } = req.body || {};
    const targets: string[] = [];
    if (typeof rawKey === "string" && rawKey.trim()) targets.push(rawKey.trim());
    if (typeof url === "string" && url.trim()) targets.push(url.trim());
    if (Array.isArray(urls)) {
      for (const item of urls) {
        if (typeof item === "string" && item.trim()) targets.push(item.trim());
      }
    }

    if (targets.length === 0) {
      return res.status(400).json({ error: "Missing key or URL" });
    }

    const r2 = getR2Client();
    const deletedKeys: string[] = [];

    for (const rawTarget of targets.slice(0, 20)) {
      let targetKey = rawTarget;
      let isLocalUpload = false;
      if (/^https?:\/\//i.test(rawTarget)) {
        try {
          const urlObj = new URL(rawTarget);
          const pathname = urlObj.pathname.startsWith("/") ? urlObj.pathname.substring(1) : urlObj.pathname;
          if (pathname.startsWith("uploads/")) {
            targetKey = pathname.substring("uploads/".length);
            isLocalUpload = true;
          } else {
            targetKey = pathname;
          }
        } catch {
          continue;
        }
      }

      targetKey = targetKey.replace(/^\/+/, "");
      if (!targetKey || targetKey.includes("..")) continue;

      if (isLocalUpload) {
        const localFile = path.resolve(uploadsDir, targetKey);
        if (localFile.startsWith(uploadsDir) && fs.existsSync(localFile)) {
          await fs.promises.unlink(localFile).catch(() => {});
          deletedKeys.push(targetKey);
        }
        continue;
      }

      if (r2) {
        try {
          await r2.client.send(
            new DeleteObjectCommand({
              Bucket: r2.bucket,
              Key: targetKey,
            })
          );
          deletedKeys.push(targetKey);
        } catch (err) {
          console.warn("R2 object delete error for key:", targetKey, err);
        }
      }
    }

    return res.json({
      success: true,
      deletedKeys,
      r2Configured: Boolean(r2),
    });
  } catch (error) {
    console.error("Cloudflare R2 Delete Error:", error);
    return res.status(500).json({ error: "Failed to delete media objects" });
  }
};

app.post("/api/delete-r2", handleMediaDelete);
app.post("/api/delete-media", handleMediaDelete);

const walkUploadsStats = (dir: string): { count: number; totalBytes: number; recentFiles: Array<{ path: string; size: number; modifiedAt: string }> } => {
  let count = 0;
  let totalBytes = 0;
  const recentFiles: Array<{ path: string; size: number; modifiedAt: string }> = [];
  if (!fs.existsSync(dir)) return { count, totalBytes, recentFiles };

  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop()!;
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else if (entry.isFile()) {
        try {
          const stat = fs.statSync(fullPath);
          count += 1;
          totalBytes += stat.size;
          const relPath = path.relative(uploadsDir, fullPath).replace(/\\/g, "/");
          recentFiles.push({
            path: `/uploads/${relPath}`,
            size: stat.size,
            modifiedAt: stat.mtime.toISOString(),
          });
        } catch {}
      }
    }
  }
  recentFiles.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
  return { count, totalBytes, recentFiles: recentFiles.slice(0, 50) };
};

app.get("/api/r2-status", (_req: Request, res: Response) => {
  const r2 = getR2Client();
  const stats = walkUploadsStats(uploadsDir);
  return res.json({
    r2Configured: Boolean(r2),
    bucket: r2?.bucket || null,
    publicDomain: r2?.publicDomain || null,
    localUploadsCount: stats.count,
    localUploadsBytes: stats.totalBytes,
  });
});

app.get("/api/admin/uploads", (_req: Request, res: Response) => {
  const r2 = getR2Client();
  const stats = walkUploadsStats(uploadsDir);
  return res.json({
    r2Configured: Boolean(r2),
    bucket: r2?.bucket || null,
    publicDomain: r2?.publicDomain || null,
    ...stats,
  });
});

app.post("/api/admin/clear-uploads", async (_req: Request, res: Response) => {
  try {
    let removedFiles = 0;
    if (fs.existsSync(uploadsDir)) {
      const entries = await fs.promises.readdir(uploadsDir);
      for (const entry of entries) {
        const target = path.join(uploadsDir, entry);
        await fs.promises.rm(target, { recursive: true, force: true });
        removedFiles += 1;
      }
    }
    return res.json({ success: true, removedEntries: removedFiles });
  } catch (err) {
    console.error("Failed clearing local uploads:", err);
    return res.status(500).json({ error: "Failed to clear uploads" });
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

// =========================================================================
// Secret Photo Lab API Proxy (BD default, photos + videos + related + HLS)
// Upstream URL is strictly server-side and never exposed to the client.
// =========================================================================
const PHOTO_LAB_UPSTREAM = (process.env.PHOTO_LAB_UPSTREAM_URL || "https://ennvo-api.vercel.app/api").replace(/\/+$/, "");
const photoLabCache = new Map<string, { expiresAt: number; payload: unknown }>();
const PHOTO_LAB_CACHE_TTL_MS = 3 * 60 * 1000;
const photoLabMediaCache = new Map<string, { expiresAt: number; contentType: string; buffer: Buffer }>();
const PHOTO_LAB_MEDIA_TTL_MS = 5 * 60 * 1000;
const MAX_MEDIA_CACHE_BYTES = 15 * 1024 * 1024;

function setPhotoLabCache(key: string, payload: unknown) {
  if (photoLabCache.size > 80) {
    const firstKey = photoLabCache.keys().next().value;
    if (firstKey) photoLabCache.delete(firstKey);
  }
  photoLabCache.set(key, { expiresAt: Date.now() + PHOTO_LAB_CACHE_TTL_MS, payload });
}

function setPhotoLabMediaCache(key: string, contentType: string, buffer: Buffer) {
  if (buffer.length > MAX_MEDIA_CACHE_BYTES) return;
  if (photoLabMediaCache.size >= 12) {
    const firstKey = photoLabMediaCache.keys().next().value;
    if (firstKey) photoLabMediaCache.delete(firstKey);
  }
  photoLabMediaCache.set(key, { expiresAt: Date.now() + PHOTO_LAB_MEDIA_TTL_MS, contentType, buffer });
}

function sendRangedBuffer(
  req: Request,
  res: Response,
  buffer: Buffer,
  contentType: string,
  cacheControl = "public, max-age=3600"
) {
  res.setHeader("Content-Type", contentType);
  res.setHeader("Cache-Control", cacheControl);
  res.setHeader("Accept-Ranges", "bytes");

  const rawRange = Array.isArray(req.headers.range) ? req.headers.range[0] : req.headers.range;
  const parsed = parseByteRangeHeader(rawRange, buffer.length);
  if (parsed === "unsatisfiable") {
    res.setHeader("Content-Range", `bytes */${buffer.length}`);
    return res.status(416).end();
  }
  if (parsed) {
    res.status(206);
    res.setHeader("Content-Range", `bytes ${parsed.start}-${parsed.end}/${buffer.length}`);
    res.setHeader("Content-Length", String(parsed.length));
    return res.send(buffer.subarray(parsed.start, parsed.end + 1));
  }
  res.setHeader("Content-Length", String(buffer.length));
  return res.status(200).send(buffer);
}

interface RawEnnvoPin {
  id?: string;
  title?: string;
  description?: string;
  image?: string;
  medium?: string;
  small?: string;
  thumbnail?: string;
  width?: number;
  height?: number;
  dominantColor?: string;
  pinUrl?: string;
  sourceUrl?: string | null;
  domain?: string;
  isVideo?: boolean;
  video?: { hls?: string; width?: number; height?: number; durationMs?: number } | null;
  pinner?: { name?: string; username?: string } | null;
  board?: { name?: string } | null;
}

async function fetchPhotoLabUpstream(
  endpointPath: string,
  timeoutMs = 7500
): Promise<Record<string, unknown> | null> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(`${PHOTO_LAB_UPSTREAM}${endpointPath}`, {
        headers: { "Accept": "application/json", "X-Region": PHOTO_LAB_DEFAULT_REGION },
        signal: controller.signal,
      });
      if (resp.ok) {
        return (await resp.json()) as Record<string, unknown>;
      }
    } catch (err) {
      if (attempt === 1) {
        console.warn("Photo Lab upstream notice:", err instanceof Error ? err.message : "timeout");
      }
    } finally {
      clearTimeout(timeout);
    }
  }
  return null;
}

function mapPinList(rawItems: unknown, fallbackCat: Exclude<PhotoLabItem["category"], never>): PhotoLabItem[] {
  if (!Array.isArray(rawItems)) return [];
  const seen = new Set<string>();
  const mapped: PhotoLabItem[] = [];
  for (const raw of rawItems) {
    const item = mapEnnvoLabPin(raw as RawEnnvoPin, fallbackCat);
    if (item && !seen.has(item.id)) {
      seen.add(item.id);
      mapped.push(item);
    }
  }
  return mapped;
}

const PHOTO_INFINITY_SEEDS = [
  "bangladesh street photography",
  "sylhet misty tea garden",
  "dhaka neon night",
  "coxs bazar ocean waves",
  "aesthetic moody portrait",
  "cinematic blue hour",
  "minimal cozy workspace",
  "south asian bridal fashion",
  "rainy window coffee aesthetic",
  "floral macro wallpaper",
  "mountain clouds sunrise",
  "vintage film camera aesthetic",
  "studio purple lighting",
  "architectural minimal sky",
];

app.get("/api/photo-lab/featured", async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "public, max-age=120");
  const category = normalizePhotoCategory(req.query.category);
  const media = normalizePhotoMediaFilter(req.query.media);
  const rawAffinity = sanitizePhotoQuery(req.query.affinity);
  const rawCursor = String(req.query.cursor || "").trim().slice(0, 12000);
  const decoded = decodePhotoLabCursor(rawCursor);
  const isFirstPage = !rawCursor;
  const seedIdx = typeof decoded.si === "number" ? decoded.si : 0;
  const cacheKey = `featured:${PHOTO_LAB_DEFAULT_REGION}:${category}:${media}:${rawAffinity}:${rawCursor}`;
  const cached = photoLabCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json(cached.payload);
  }

  const preset = PHOTO_CATEGORIES.find((c) => c.id === category);
  const effectiveMedia = media !== "all" ? media : preset?.media || "all";
  const fallbackCat = category === "all" || category === "saved" ? "bangladesh" : category;

  if (category === "all" && effectiveMedia === "all") {
    const homeCursor = decoded.hc || (decoded.mc && /^\d+$/.test(decoded.mc) ? decoded.mc : "") || (isFirstPage ? "0" : String(decoded.p || 1));
    const vidCursor = decoded.vc || "";

    if (isFirstPage) {
      const affinitySeed = rawAffinity
        ? `${rawAffinity.split(",").slice(0, 2).join(" ")} aesthetic`
        : "bangladesh aesthetic photography";
      const [bdRes, homeRes, vidRes] = await Promise.all([
        fetchPhotoLabUpstream(`/search?q=${encodeURIComponent(affinitySeed)}&limit=50&media=all`),
        fetchPhotoLabUpstream(`/home?limit=50&cursor=0`),
        fetchPhotoLabUpstream(`/search?q=${encodeURIComponent("aesthetic video")}&limit=30&media=video`),
      ]);
      const bdItems = mapPinList(bdRes?.items, "bangladesh");
      const homeItems = mapPinList(homeRes?.items, "aesthetic");
      const vidItems = mapPinList(vidRes?.items, "videos").filter((x) => x.isVideo);
      const mergedPhotos = interleaveMediaItems(homeItems, bdItems, 3);
      const merged = interleaveMediaItems(mergedPhotos, vidItems, 4);
      const nextCursor = encodePhotoLabCursor({
        hc: String(homeRes?.cursor || "1"),
        vc: vidRes?.cursor ? String(vidRes.cursor) : "",
        si: 0,
        p: 2,
      });
      const payload = {
        items: merged,
        source: merged.length > 0 ? "live" : "empty",
        region: PHOTO_LAB_DEFAULT_REGION,
        cursor: merged.length > 0 ? nextCursor : "",
        hasMore: merged.length > 0,
      };
      if (merged.length > 0) setPhotoLabCache(cacheKey, payload);
      return res.json(payload);
    }

    const nextPageNum = (decoded.p || 2) + 1;
    const rotSeed = PHOTO_INFINITY_SEEDS[seedIdx % PHOTO_INFINITY_SEEDS.length];
    const [homeRes, rotRes, vidRes] = await Promise.all([
      fetchPhotoLabUpstream(`/home?limit=50&cursor=${encodeURIComponent(homeCursor)}`),
      fetchPhotoLabUpstream(`/search?q=${encodeURIComponent(rotSeed)}&limit=36&media=all`),
      fetchPhotoLabUpstream(
        `/search?q=${encodeURIComponent("aesthetic video")}&limit=30&media=video${
          vidCursor ? `&cursor=${encodeURIComponent(vidCursor)}` : ""
        }`
      ),
    ]);
    const homeItems = mapPinList(homeRes?.items, "aesthetic");
    const rotItems = mapPinList(rotRes?.items, "bangladesh");
    const combinedPhotos = interleaveMediaItems(homeItems, rotItems, 3);
    const vidItems = mapPinList(vidRes?.items, "videos").filter((x) => x.isVideo);
    const merged = interleaveMediaItems(combinedPhotos, vidItems, 4);
    const nextHc = homeRes?.cursor ? String(homeRes.cursor) : String(nextPageNum);
    const nextVc = vidRes?.cursor ? String(vidRes.cursor) : "";
    const nextCursor = merged.length > 0 ? encodePhotoLabCursor({ hc: nextHc, vc: nextVc, si: seedIdx + 1, p: nextPageNum }) : "";
    const payload = {
      items: merged,
      source: merged.length > 0 ? "live" : "empty",
      region: PHOTO_LAB_DEFAULT_REGION,
      cursor: nextCursor,
      hasMore: merged.length > 0 && nextPageNum < 60,
    };
    if (merged.length > 0) setPhotoLabCache(cacheKey, payload);
    return res.json(payload);
  }

  if (effectiveMedia === "video") {
    const q1 = category === "videos" ? "aesthetic video" : `${preset?.query || "aesthetic"} video`;
    const q2 = category === "videos" ? "pinterest video" : "short aesthetic clips";
    const c1 = decoded.mc || "";
    const c2 = decoded.vc || "";
    const videoSeeds = ["aesthetic video", "pinterest video", "nature video reel", "short aesthetic clips", "city rain video aesthetic"];
    const useRot = !isFirstPage && !c1 && !c2;
    const rq1 = useRot ? videoSeeds[seedIdx % videoSeeds.length] : q1;
    const rq2 = useRot ? videoSeeds[(seedIdx + 1) % videoSeeds.length] : q2;

    const [r1, r2] = await Promise.all([
      c1 || isFirstPage || useRot
        ? fetchPhotoLabUpstream(`/search?q=${encodeURIComponent(rq1)}&limit=50&media=video${c1 ? `&cursor=${encodeURIComponent(c1)}` : ""}`)
        : Promise.resolve(null),
      c2 || isFirstPage || useRot
        ? fetchPhotoLabUpstream(`/search?q=${encodeURIComponent(rq2)}&limit=50&media=video${c2 ? `&cursor=${encodeURIComponent(c2)}` : ""}`)
        : Promise.resolve(null),
    ]);
    const v1 = mapPinList(r1?.items, "videos").filter((x) => x.isVideo);
    const v2 = mapPinList(r2?.items, "videos").filter((x) => x.isVideo);
    const items = interleaveMediaItems(v1, v2, 2);
    const nextC1 = r1?.cursor ? String(r1.cursor) : "";
    const nextC2 = r2?.cursor ? String(r2.cursor) : "";
    const nextCursor = encodePhotoLabCursor({
      mc: nextC1,
      vc: nextC2,
      si: useRot ? seedIdx + 2 : seedIdx,
      p: (decoded.p || 1) + 1,
    });
    const payload = {
      items,
      source: items.length > 0 ? "live" : "empty",
      region: PHOTO_LAB_DEFAULT_REGION,
      cursor: items.length > 0 ? nextCursor : "",
      hasMore: items.length > 0 && (decoded.p || 1) < 50,
    };
    if (items.length > 0) setPhotoLabCache(cacheKey, payload);
    return res.json(payload);
  }

  const baseQ = preset?.query || "bangladesh aesthetic photography";
  const rotatedQ = `${baseQ} ${PHOTO_INFINITY_SEEDS[seedIdx % PHOTO_INFINITY_SEEDS.length].split(" ")[0]}`;
  const mainCursor = decoded.mc || "";
  const vidCursor = decoded.vc || "";
  const useSeedFallback = !isFirstPage && !mainCursor;
  const activeQ = useSeedFallback ? rotatedQ : baseQ;
  const videoQuery = category === "bangladesh" ? "bangladesh aesthetic video" : "aesthetic video";

  const [mainRes, vidRes] = await Promise.all([
    fetchPhotoLabUpstream(
      `/search?q=${encodeURIComponent(activeQ)}&limit=50&media=${effectiveMedia}${
        mainCursor ? `&cursor=${encodeURIComponent(mainCursor)}` : ""
      }`
    ),
    effectiveMedia === "all" && (isFirstPage || vidCursor || useSeedFallback)
      ? fetchPhotoLabUpstream(
          `/search?q=${encodeURIComponent(videoQuery)}&limit=24&media=video${
            vidCursor ? `&cursor=${encodeURIComponent(vidCursor)}` : ""
          }`
        )
      : Promise.resolve(null),
  ]);

  let mainItems = mapPinList(mainRes?.items, fallbackCat);
  let nextMainCursor = mainRes?.cursor ? String(mainRes.cursor) : "";

  if (isFirstPage && mainItems.length < 28 && nextMainCursor) {
    const extraRes = await fetchPhotoLabUpstream(
      `/search?q=${encodeURIComponent(activeQ)}&limit=50&media=${effectiveMedia}&cursor=${encodeURIComponent(nextMainCursor)}`
    );
    const extraItems = mapPinList(extraRes?.items, fallbackCat);
    mainItems = interleaveMediaItems(mainItems, extraItems, 2);
    nextMainCursor = extraRes?.cursor ? String(extraRes.cursor) : "";
  }

  if (mainItems.length === 0 && isFirstPage && effectiveMedia === "all") {
    const fallbackHome = await fetchPhotoLabUpstream("/home?limit=50&cursor=0");
    mainItems = mapPinList(fallbackHome?.items, fallbackCat);
    nextMainCursor = fallbackHome?.cursor ? String(fallbackHome.cursor) : "";
  }

  const vidItems = mapPinList(vidRes?.items, "videos").filter((x) => x.isVideo);
  const items = effectiveMedia === "all" ? interleaveMediaItems(mainItems, vidItems, 4) : mainItems;
  const nextVc = vidRes?.cursor ? String(vidRes.cursor) : "";
  const nextCursor = encodePhotoLabCursor({
    mc: nextMainCursor,
    vc: nextVc,
    si: !nextMainCursor ? seedIdx + 1 : seedIdx,
    p: (decoded.p || 1) + 1,
  });

  const payload = {
    items,
    source: items.length > 0 ? "live" : "empty",
    region: PHOTO_LAB_DEFAULT_REGION,
    cursor: items.length > 0 ? nextCursor : "",
    hasMore: items.length > 0 && (decoded.p || 1) < 50,
  };
  if (items.length > 0) setPhotoLabCache(cacheKey, payload);
  return res.json(payload);
});

app.get("/api/photo-lab/search", async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "public, max-age=60");
  const query = sanitizePhotoQuery(req.query.q);
  const category = normalizePhotoCategory(req.query.category);
  const media = normalizePhotoMediaFilter(req.query.media);
  const rawCursor = String(req.query.cursor || "").trim().slice(0, 12000);
  const decoded = decodePhotoLabCursor(rawCursor);
  const isFirstPage = !rawCursor;
  const seedIdx = typeof decoded.si === "number" ? decoded.si : 0;

  const preset = PHOTO_CATEGORIES.find((c) => c.id === category);
  const effectiveMedia = media !== "all" ? media : preset?.media || "all";
  const effectiveQuery = query || preset?.query || "bangladesh aesthetic";
  const fallbackCat = category === "all" || category === "saved" ? "aesthetic" : category;

  const cacheKey = `search:${PHOTO_LAB_DEFAULT_REGION}:${effectiveQuery.toLowerCase()}:${effectiveMedia}:${rawCursor}`;
  const cached = photoLabCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json(cached.payload);
  }

  const mainCursor = decoded.mc || "";
  const vidCursor = decoded.vc || "";
  const useRelatedExpansion = !isFirstPage && !mainCursor;
  const suffixes = ["aesthetic", "photography", "wallpaper", "moody", "art", "portrait"];
  const expandedQ = useRelatedExpansion
    ? `${effectiveQuery} ${suffixes[seedIdx % suffixes.length]}`
    : effectiveQuery;

  const [mainRes, vidRes] = await Promise.all([
    fetchPhotoLabUpstream(
      `/search?q=${encodeURIComponent(expandedQ)}&limit=50&media=${effectiveMedia}${
        mainCursor ? `&cursor=${encodeURIComponent(mainCursor)}` : ""
      }`
    ),
    effectiveMedia === "all" && (vidCursor || isFirstPage)
      ? fetchPhotoLabUpstream(
          `/search?q=${encodeURIComponent(effectiveQuery)}&limit=24&media=video${
            vidCursor ? `&cursor=${encodeURIComponent(vidCursor)}` : ""
          }`
        )
      : Promise.resolve(null),
  ]);

  let activeData = mainRes;
  let mainItems = mapPinList(activeData?.items, fallbackCat);
  let activeQuery = expandedQ;

  if (mainItems.length === 0 && isFirstPage && effectiveQuery.includes(" ")) {
    const broadQuery = effectiveQuery.split(" ").slice(0, 2).join(" ");
    if (broadQuery && broadQuery !== effectiveQuery) {
      activeData = await fetchPhotoLabUpstream(`/search?q=${encodeURIComponent(broadQuery)}&limit=50&media=${effectiveMedia}`);
      mainItems = mapPinList(activeData?.items, fallbackCat);
      activeQuery = broadQuery;
    }
  }

  let nextMainCursor = activeData?.cursor ? String(activeData.cursor) : "";

  if (isFirstPage && mainItems.length < 28 && nextMainCursor) {
    const extraRes = await fetchPhotoLabUpstream(
      `/search?q=${encodeURIComponent(activeQuery)}&limit=50&media=${effectiveMedia}&cursor=${encodeURIComponent(nextMainCursor)}`
    );
    const extraItems = mapPinList(extraRes?.items, fallbackCat);
    mainItems = interleaveMediaItems(mainItems, extraItems, 2);
    nextMainCursor = extraRes?.cursor ? String(extraRes.cursor) : "";
  }

  let vidItems = mapPinList(vidRes?.items, "videos").filter((x) => x.isVideo);
  let nextVc = vidRes?.cursor ? String(vidRes.cursor) : "";

  if (isFirstPage && effectiveMedia === "all" && vidItems.length < 4) {
    const altVidRes = await fetchPhotoLabUpstream(
      `/search?q=${encodeURIComponent(`${activeQuery} video`)}&limit=24&media=video`
    );
    const altVids = mapPinList(altVidRes?.items, "videos").filter((x) => x.isVideo);
    vidItems = interleaveMediaItems(vidItems, altVids, 2);
    if (altVidRes?.cursor) nextVc = String(altVidRes.cursor);
  }
  if (isFirstPage && effectiveMedia === "video" && mainItems.length < 15) {
    const supVidRes = await fetchPhotoLabUpstream(
      `/search?q=${encodeURIComponent(`${activeQuery} aesthetic`)}&limit=30&media=video`
    );
    const supVids = mapPinList(supVidRes?.items, "videos").filter((x) => x.isVideo);
    mainItems = interleaveMediaItems(mainItems, supVids, 2);
    if (!nextMainCursor && supVidRes?.cursor) nextMainCursor = String(supVidRes.cursor);
  }

  const items = effectiveMedia === "all" ? interleaveMediaItems(mainItems, vidItems, 4) : mainItems;
  const nextCursor = encodePhotoLabCursor({
    mc: nextMainCursor,
    vc: nextVc,
    si: !nextMainCursor ? seedIdx + 1 : seedIdx,
    p: (decoded.p || 1) + 1,
  });

  const payload = {
    items,
    source: items.length > 0 ? "live" : "empty",
    region: PHOTO_LAB_DEFAULT_REGION,
    query,
    cursor: items.length > 0 ? nextCursor : "",
    hasMore: items.length > 0 && (decoded.p || 1) < 50,
  };
  if (items.length > 0) setPhotoLabCache(cacheKey, payload);
  return res.json(payload);
});

app.get("/api/photo-lab/suggest", async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "public, max-age=120");
  const q = sanitizePhotoQuery(req.query.q);
  if (!q || q.length < 2) {
    return res.json({ suggestions: [] });
  }
  const cacheKey = `suggest:${q.toLowerCase()}`;
  const cached = photoLabCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json(cached.payload);
  }
  const data = await fetchPhotoLabUpstream(`/suggest?q=${encodeURIComponent(q)}&limit=8`, 4000);
  const suggestions = Array.isArray(data?.suggestions)
    ? (data.suggestions as Array<{ text?: string; label?: string; image?: string }>)
        .filter((s) => typeof s?.text === "string" && s.text.trim())
        .slice(0, 8)
        .map((s) => ({ text: s.text!.trim(), label: s.label || "", image: s.image || "" }))
    : [];
  const payload = { suggestions };
  setPhotoLabCache(cacheKey, payload);
  return res.json(payload);
});

app.get("/api/photo-lab/trending", async (_req: Request, res: Response) => {
  res.setHeader("Cache-Control", "public, max-age=300");
  const cacheKey = "trending:BD";
  const cached = photoLabCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json(cached.payload);
  }
  const data = await fetchPhotoLabUpstream("/trending", 4000);
  const bdDefaults = ["bangladesh aesthetic", "dhaka rain", "coxs bazar sunset", "sylhet green hills", "desi street style", "aesthetic video"];
  const raw = Array.isArray(data?.trending) ? (data.trending as string[]).slice(0, 12) : [];
  const merged = Array.from(new Set([...bdDefaults, ...raw])).slice(0, 16);
  const payload = { trending: merged, region: PHOTO_LAB_DEFAULT_REGION };
  setPhotoLabCache(cacheKey, payload);
  return res.json(payload);
});

app.get("/api/photo-lab/related", async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "public, max-age=120");
  const q = sanitizePhotoQuery(req.query.q) || "bangladesh aesthetic";
  const exclude = String(req.query.exclude || "").trim().slice(0, 160);
  const limit = Math.max(6, Math.min(24, Number(req.query.limit || 14) || 14));
  const cacheKey = `related:${q.toLowerCase()}:${exclude}:${limit}`;
  const cached = photoLabCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json(cached.payload);
  }
  const data = await fetchPhotoLabUpstream(
    `/related?q=${encodeURIComponent(q)}${exclude ? `&exclude=${encodeURIComponent(exclude)}` : ""}&limit=${limit}`
  );
  let items = mapPinList(data?.items, "aesthetic");
  if (items.length < 4) {
    const fallback = await fetchPhotoLabUpstream(`/search?q=${encodeURIComponent(q)}&limit=${limit}`);
    items = mapPinList(fallback?.items, "aesthetic").filter((p) => p.id !== exclude);
  }
  const payload = { items, query: q };
  setPhotoLabCache(cacheKey, payload);
  return res.json(payload);
});

app.get("/api/photo-lab/image", async (req: Request, res: Response) => {
  const target = String(req.query.url || "").trim();
  if (!target) return res.status(400).send("Missing url");
  if (target.startsWith("/images/photo-lab/")) {
    const filename = path.basename(target);
    const localFile = path.join(process.cwd(), "public", "images", "photo-lab", filename);
    if (fs.existsSync(localFile)) return res.sendFile(localFile);
    return res.status(404).send("Not found");
  }
  if (!isAllowedPhotoProxyHost(target)) {
    return res.status(403).send("Host not allowed");
  }
  try {
    const upstream = await fetch(target, { headers: { Referer: "https://www.pinterest.com/" } });
    if (!upstream.ok) return res.status(502).send("Upstream error");
    const contentType = upstream.headers.get("content-type") || "image/jpeg";
    if (!contentType.startsWith("image/")) return res.status(400).send("Invalid content");
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "public, max-age=86400");
    const buffer = Buffer.from(await upstream.arrayBuffer());
    return res.send(buffer);
  } catch {
    return res.status(502).send("Could not load image");
  }
});

app.get("/api/photo-lab/download", async (req: Request, res: Response) => {
  const target = String(req.query.url || "").trim();
  const safeName = String(req.query.name || "ennvo-photo").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48) || "ennvo-photo";
  if (!target) return res.status(400).send("Missing url");
  if (target.startsWith("/images/photo-lab/")) {
    const filename = path.basename(target);
    const localFile = path.join(process.cwd(), "public", "images", "photo-lab", filename);
    if (fs.existsSync(localFile)) {
      res.setHeader("Content-Disposition", `attachment; filename="${safeName}.jpg"`);
      return res.sendFile(localFile);
    }
    return res.status(404).send("Not found");
  }
  if (!isAllowedPhotoProxyHost(target)) return res.status(403).send("Host not allowed");
  try {
    const upstream = await fetch(target, { headers: { Referer: "https://www.pinterest.com/" } });
    if (!upstream.ok) return res.status(502).send("Download error");
    const contentType = upstream.headers.get("content-type") || "image/jpeg";
    if (contentType.includes("text/html")) return res.status(400).send("Invalid media");
    const lowerUrl = target.toLowerCase();
    const ext = contentType.includes("mp4") || lowerUrl.includes(".mp4")
      ? "mp4"
      : contentType.includes("webm")
      ? "webm"
      : contentType.includes("png")
      ? "png"
      : contentType.includes("webp")
      ? "webp"
      : contentType.includes("gif")
      ? "gif"
      : "jpg";
    const buffer = Buffer.from(await upstream.arrayBuffer());
    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}.${ext}"`);
    res.setHeader("Content-Length", String(buffer.length));
    res.setHeader("Cache-Control", "public, max-age=3600");
    return res.send(buffer);
  } catch {
    return res.status(502).send("Could not download media");
  }
});

app.get("/api/photo-lab/hls", async (req: Request, res: Response) => {
  const target = String(req.query.url || "").trim();
  if (!target || !isAllowedPhotoProxyHost(target)) {
    return res.status(403).send("Host not allowed");
  }
  try {
    const isPlaylistTarget = target.toLowerCase().includes(".m3u8");
    const cachedMedia = !isPlaylistTarget ? photoLabMediaCache.get(`hls:${target}`) : undefined;
    if (cachedMedia && cachedMedia.expiresAt > Date.now()) {
      return sendRangedBuffer(req, res, cachedMedia.buffer, cachedMedia.contentType);
    }

    const upstream = await fetch(`${PHOTO_LAB_UPSTREAM}/hls?url=${encodeURIComponent(target)}`);
    if (!upstream.ok) return res.status(502).send("Video stream unavailable");
    const contentType = upstream.headers.get("content-type") || "";
    if (contentType.includes("mpegurl") || isPlaylistTarget) {
      const playlist = await upstream.text();
      // Rewrite upstream /api/hls?url= references to our own secret proxy route
      const rewritten = playlist.replace(/(?:https?:\/\/[^/\s"']+)?\/api\/hls\?url=/g, "/api/photo-lab/hls?url=");
      res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
      res.setHeader("Cache-Control", "public, max-age=300");
      return res.send(rewritten);
    }
    const resolvedType = contentType || (target.toLowerCase().includes(".cmfv") || target.toLowerCase().includes(".mp4") ? "video/mp4" : "video/mp2t");
    const buffer = Buffer.from(await upstream.arrayBuffer());
    setPhotoLabMediaCache(`hls:${target}`, resolvedType, buffer);
    return sendRangedBuffer(req, res, buffer, resolvedType);
  } catch {
    return res.status(502).send("Could not stream video");
  }
});

app.get("/api/photo-lab/video", async (req: Request, res: Response) => {
  const target = String(req.query.url || "").trim();
  const safeName = String(req.query.name || "ennvo-video").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48) || "ennvo-video";
  const download = String(req.query.download || "") === "1";
  if (!target || !isAllowedPhotoProxyHost(target)) {
    return res.status(403).send("Host not allowed");
  }
  try {
    const cacheKey = `vid:${target}`;
    const cachedMedia = photoLabMediaCache.get(cacheKey);
    let buffer: Buffer;
    let resolvedType = "video/mp4";

    if (cachedMedia && cachedMedia.expiresAt > Date.now()) {
      buffer = cachedMedia.buffer;
      resolvedType = cachedMedia.contentType;
    } else {
      const upstream = await fetch(`${PHOTO_LAB_UPSTREAM}/video?url=${encodeURIComponent(target)}&name=${encodeURIComponent(safeName)}`);
      if (!upstream.ok) return res.status(502).send("Video unavailable");
      resolvedType = upstream.headers.get("content-type") || "video/mp4";
      buffer = Buffer.from(await upstream.arrayBuffer());
      setPhotoLabMediaCache(cacheKey, resolvedType, buffer);
    }

    if (download) {
      res.setHeader("Content-Type", resolvedType);
      res.setHeader("Content-Disposition", `attachment; filename="${safeName}.mp4"`);
      res.setHeader("Content-Length", String(buffer.length));
      res.setHeader("Cache-Control", "public, max-age=3600");
      return res.status(200).send(buffer);
    }
    res.setHeader("Content-Disposition", "inline");
    return sendRangedBuffer(req, res, buffer, resolvedType);
  } catch {
    return res.status(502).send("Could not load video");
  }
});

// =========================================================================
// Secret Song Lab Full-Length Music Proxy (BD default + pagination + multi-provider fallback)
// =========================================================================
const MUSIC_LAB_UPSTREAM = (process.env.MUSIC_LAB_UPSTREAM_URL || "https://saavn.sumit.co/api").replace(/\/+$/, "");
const songLabCache = new Map<string, { expiresAt: number; items: SongLabTrack[]; source: "live" | "empty"; hasMore: boolean }>();
const SONG_LAB_CACHE_TTL_MS = 10 * 60 * 1000;

const SONG_LAB_ROTATION: Array<{ query: string; cat: Exclude<SongLabCategory, "all" | "saved" | "studio"> }> = [
  { query: "tahsan", cat: "bangla" },
  { query: "arijit singh", cat: "hindi" },
  { query: "pritom hasan", cat: "trending" },
  { query: "habib wahid", cat: "bangla" },
  { query: "atif aslam", cat: "hindi" },
  { query: "anuv jain", cat: "lofi" },
  { query: "minar rahman", cat: "bangla" },
  { query: "shreya ghoshal", cat: "hindi" },
  { query: "coke studio bangla", cat: "acoustic" },
  { query: "the weeknd", cat: "pop" },
  { query: "arnob", cat: "bangla" },
  { query: "imran mahmudul", cat: "bangla" },
  { query: "james nagar baul", cat: "bangla" },
  { query: "artcell", cat: "bangla" },
  { query: "darshan raval", cat: "hindi" },
  { query: "jubin nautiyal", cat: "hindi" },
  { query: "balam", cat: "bangla" },
  { query: "armaan malik", cat: "hindi" },
  { query: "warfaze", cat: "bangla" },
  { query: "shironamhin", cat: "bangla" },
  { query: "coldplay", cat: "pop" },
  { query: "ed sheeran", cat: "pop" },
  { query: "ap dhillon", cat: "trending" },
  { query: "tanveer evan", cat: "lofi" },
];

function normalizeSongPage(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 1) return 1;
  return Math.min(100, Math.floor(num));
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 6500): Promise<Record<string, unknown> | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) return null;
    return (await resp.json()) as Record<string, unknown>;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchFullLengthSongs(
  term: string,
  fallbackCategory: Exclude<SongLabCategory, "all" | "saved" | "studio">,
  limit = 30,
  page = 1
): Promise<{ items: SongLabTrack[]; source: "live" | "empty"; hasMore: boolean }> {
  const safeLimit = Math.min(30, Math.max(8, limit));
  const safePage = normalizeSongPage(page);
  const cacheKey = `full:${SONG_LAB_DEFAULT_REGION}:${fallbackCategory}:${term.toLowerCase()}:${safeLimit}:p${safePage}`;
  const cached = songLabCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { items: cached.items, source: cached.source, hasMore: cached.hasMore };
  }

  // 1. Primary: Saavn full-length (320kbps) with 1 fast retry
  const saavnUrl = `${MUSIC_LAB_UPSTREAM}/search/songs?query=${encodeURIComponent(term)}&limit=${safeLimit}&page=${safePage}`;
  let saavnItems: SongLabTrack[] = [];
  let saavnTotal = 0;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const json = (await fetchJsonWithTimeout(saavnUrl, 7000)) as { data?: { total?: number; results?: Array<Record<string, unknown>> } } | null;
    const rawResults = json?.data?.results || [];
    saavnItems = rawResults
      .map((r) => mapSaavnTrack(r as Parameters<typeof mapSaavnTrack>[0], fallbackCategory))
      .filter((t): t is SongLabTrack => t !== null);
    saavnTotal = Number(json?.data?.total || 0);
    if (saavnItems.length > 0) break;
  }

  // Supplement sparse English/electronic/global results on page 1 with full-length Audius streams
  if (saavnItems.length < 10 && safePage === 1) {
    const audiusUrl = `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(term)}&app_name=ennvo`;
    const auJson = (await fetchJsonWithTimeout(audiusUrl, 5000)) as { data?: Array<Record<string, unknown>> } | null;
    if (Array.isArray(auJson?.data)) {
      const auItems = auJson.data
        .map((r) => mapAudiusTrack(r as Parameters<typeof mapAudiusTrack>[0], fallbackCategory))
        .filter((t): t is SongLabTrack => t !== null)
        .slice(0, 15);
      if (auItems.length > 0) {
        const seen = new Set(saavnItems.map((t) => `${t.title.toLowerCase()}::${t.artist.toLowerCase()}`));
        for (const t of auItems) {
          const k = `${t.title.toLowerCase()}::${t.artist.toLowerCase()}`;
          if (!seen.has(k)) {
            seen.add(k);
            saavnItems.push(t);
          }
        }
      }
    }
  }

  if (saavnItems.length > 0) {
    const hasMore = saavnTotal > safePage * safeLimit || saavnItems.length >= Math.min(10, safeLimit);
    if (songLabCache.size > 140) {
      const firstKey = songLabCache.keys().next().value;
      if (firstKey) songLabCache.delete(firstKey);
    }
    songLabCache.set(cacheKey, { expiresAt: Date.now() + SONG_LAB_CACHE_TTL_MS, items: saavnItems, source: "live", hasMore });
    return { items: saavnItems, source: "live", hasMore };
  }

  // 2. Secondary: Deezer live catalog with offset pagination
  const dzIndex = (safePage - 1) * safeLimit;
  const dzJson = (await fetchJsonWithTimeout(
    `https://api.deezer.com/search?q=${encodeURIComponent(term)}&index=${dzIndex}&limit=${Math.min(25, safeLimit)}`,
    6000
  )) as { data?: Array<Record<string, unknown>>; next?: string } | null;
  if (Array.isArray(dzJson?.data)) {
    const items = dzJson.data
      .map((r) => mapDeezerTrack(r as Parameters<typeof mapDeezerTrack>[0], fallbackCategory))
      .filter((t): t is SongLabTrack => t !== null);
    if (items.length > 0) {
      const hasMore = Boolean(dzJson.next) || items.length >= 12;
      songLabCache.set(cacheKey, { expiresAt: Date.now() + SONG_LAB_CACHE_TTL_MS, items, source: "live", hasMore });
      return { items, source: "live", hasMore };
    }
  }

  // 3. Tertiary: iTunes BD + US fallback
  for (const country of ["BD", "US"]) {
    const offset = (safePage - 1) * safeLimit;
    const itunesUrl = `https://itunes.apple.com/search?media=music&entity=song&country=${country}&offset=${offset}&limit=${Math.min(24, safeLimit)}&term=${encodeURIComponent(term)}`;
    const data = (await fetchJsonWithTimeout(itunesUrl, 5500)) as { results?: Array<Record<string, unknown>> } | null;
    if (Array.isArray(data?.results)) {
      const items = data.results
        .map((r) => mapItunesTrack(r as Parameters<typeof mapItunesTrack>[0], fallbackCategory))
        .filter((t): t is SongLabTrack => t !== null);
      if (items.length > 0) {
        const hasMore = items.length >= 12;
        songLabCache.set(cacheKey, { expiresAt: Date.now() + SONG_LAB_CACHE_TTL_MS, items, source: "live", hasMore });
        return { items, source: "live", hasMore };
      }
    }
  }

  return { items: [], source: "empty", hasMore: false };
}

app.get("/api/song-lab/featured", async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "public, max-age=180");
  const rawCat = normalizeSongLabCategory(req.query.category);
  const rawAffinity = normalizeSongLabQuery(req.query.affinity);
  const category = rawCat === "all" || rawCat === "saved" || rawCat === "studio" ? "bangla" : rawCat;
  const page = normalizeSongPage(req.query.page);

  if (rawCat === "all") {
    const startIdx = ((page - 1) * 3) % SONG_LAB_ROTATION.length;
    const picks = [
      SONG_LAB_ROTATION[startIdx % SONG_LAB_ROTATION.length],
      SONG_LAB_ROTATION[(startIdx + 1) % SONG_LAB_ROTATION.length],
      SONG_LAB_ROTATION[(startIdx + 2) % SONG_LAB_ROTATION.length],
    ];
    if (page === 1 && rawAffinity) {
      const affTerm = rawAffinity.split(",")[0]?.trim();
      if (affTerm && affTerm.length >= 3) {
        picks[0] = { query: affTerm, cat: "bangla" };
      }
    }
    const subPage = Math.max(1, Math.ceil((page * 3) / SONG_LAB_ROTATION.length));
    const results = await Promise.all(
      picks.map((p) => fetchFullLengthSongs(p.query, p.cat, 14, subPage))
    );
    const merged: SongLabTrack[] = [];
    const seen = new Set<string>();
    const maxLen = Math.max(...results.map((r) => r.items.length), 0);
    for (let i = 0; i < maxLen; i += 1) {
      for (const group of results) {
        const candidate = group.items[i];
        if (candidate && !seen.has(candidate.id)) {
          seen.add(candidate.id);
          merged.push(candidate);
        }
      }
    }
    return res.json({
      items: merged,
      source: merged.length > 0 ? "live" : "empty",
      region: SONG_LAB_DEFAULT_REGION,
      category: rawCat,
      page,
      hasMore: page < 80 && merged.length > 0,
    });
  }

  const preset = SONG_LAB_CATEGORIES.find((c) => c.id === rawCat);
  const term = preset?.query || "tahsan";
  const result = await fetchFullLengthSongs(term, category, 30, page);
  return res.json({
    items: result.items,
    source: result.source,
    region: SONG_LAB_DEFAULT_REGION,
    category: rawCat,
    page,
    hasMore: result.hasMore && page < 80,
  });
});

app.get("/api/song-lab/search", async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "public, max-age=120");
  const query = normalizeSongLabQuery(req.query.q);
  const rawCat = normalizeSongLabCategory(req.query.category);
  const category = rawCat === "all" || rawCat === "saved" || rawCat === "studio" ? "bangla" : rawCat;
  const page = normalizeSongPage(req.query.page);
  const preset = SONG_LAB_CATEGORIES.find((c) => c.id === rawCat);
  const term = query || preset?.query || "tahsan";
  let result = await fetchFullLengthSongs(term, category, 30, page);
  if (result.items.length === 0 && page === 1 && term.includes(" ")) {
    const shortTerm = term.split(" ").slice(0, 2).join(" ");
    if (shortTerm && shortTerm !== term) {
      result = await fetchFullLengthSongs(shortTerm, category, 30, 1);
    }
  }
  return res.json({
    items: result.items,
    source: result.source,
    region: SONG_LAB_DEFAULT_REGION,
    query,
    page,
    hasMore: result.hasMore && page < 80,
  });
});

app.get("/api/song-lab/suggest", async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "public, max-age=180");
  const q = normalizeSongLabQuery(req.query.q);
  if (!q || q.length < 2) {
    return res.json({ suggestions: [] });
  }
  const json = (await fetchJsonWithTimeout(
    `${MUSIC_LAB_UPSTREAM}/search/songs?query=${encodeURIComponent(q)}&limit=6&page=1`,
    4500
  )) as { data?: { results?: Array<Record<string, unknown>> } } | null;
  const rawResults = json?.data?.results || [];
  const suggestions = rawResults
    .map((r) => mapSaavnTrack(r as Parameters<typeof mapSaavnTrack>[0], "bangla"))
    .filter((t): t is SongLabTrack => t !== null)
    .slice(0, 6)
    .map((t) => ({ text: t.title, subtitle: t.artist, image: t.coverUrl }));
  return res.json({ suggestions });
});

// Static content pages (/about, /landing, /help, /apply, /privacy, /blog/...)
const STATIC_PAGE_NAMES = ["about", "apply", "help", "support", "contact", "privacy", "terms", "trust", "press", "landing"];
const staticPagesRoot = () => path.join(process.cwd(), process.env.NODE_ENV === "production" ? "dist" : "public");

STATIC_PAGE_NAMES.forEach((page) => {
  app.get([`/${page}`, `/${page}.html`], (_req: Request, res: Response) => {
    const file = path.join(staticPagesRoot(), `${page}.html`);
    if (fs.existsSync(file)) {
      res.setHeader("Cache-Control", "public, max-age=120");
      return res.sendFile(file);
    }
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
