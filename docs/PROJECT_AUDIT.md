# Ennvo Project Audit

- **Project Name**: Ennvo (`v2.0.0`)
- **Frontend Stack**: React 19, Vite 8, TypeScript, Tailwind CSS 4, Zustand, Lucide Icons, Motion
- **Backend & Hosting**: Express (`server.ts`) + Vercel Serverless (`api/*`), Cloudflare R2 S3-compatible media storage
- **Firebase Project**: `ennvo-6c01c` (Auth, Firestore)
- **Android Integration**: Capacitor project present under `Ennvo%20apk/` (package `com.ennvo.app`, kept untouched)
- **Admin Console**: Isolated lazy-loaded SPA under `admin-console/src/` served on `/admin`

## Existing Public & Static Routes (`public/`)
- `/` (Main SPA — Reels/Home feed, Search, Messages, Notifications, Create, Profile, Edit Profile, Settings, Photo Lab, Song Lab, `/admin`)
- `/about.html`, `/landing.html`, `/help.html`, `/blog/`, `/contact.html`, `/support.html`, `/privacy.html`, `/terms.html`, `/trust.html`, `/press.html`

## Existing Authentication & Security
- Firebase Auth (Email/Password & Google Sign-In)
- Admin Console supports verified Staff Google Sign-In (`darkerfanx@gmail.com`, `erfanalltime@gmail.com`, `adminStaff`, or `users/{uid}` role) plus server-side salted `scrypt` master passcode (`data/admin_security.json` / env var) with in-memory `Authorization: Bearer` tokens
- Firestore Security Rules (`firestore.rules`) protect privileged collections and enforce strict immutability on `adminLogs`
