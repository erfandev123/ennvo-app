# Ennvo Admin Console Architecture

```
Admin Action (admin-console/src/)
   -> Auth check (Server Bearer token OR verified Staff Google Auth)
   -> RBAC check (src/utils/adminRbac.ts + firestore.rules)
   -> Firestore mutation (atomic/merged) + immutable adminLogs entry
   -> Real-time onSnapshot listeners (1-3s healthy network propagation)
        |-- Ennvo Web App (src/App.tsx, Home.tsx, Reels.tsx, PlatformNoticeHost.tsx)
        |-- Ennvo Android (Capacitor reading same appConfig docs on startup/resume)
        `-- Admin Console (Dashboard, Live Activity, Audit Trail, Queue Badges)
```

## Security Safeguards
- Admin console code is lazy-loaded only on `/admin`.
- Ephemeral Bearer token stays in JS memory (never `localStorage`/`sessionStorage`).
- Master passcode is salted and `scrypt`-hashed server-side.
- CMS URLs & blog slugs pass through `sanitizeSafeUrl` & `toSafeSlug` (blocks `javascript:` / `data:` schemes).
- `canAssignRole` prevents lower-ranked staff from escalating roles.
- `adminLogs` is strictly immutable in `firestore.rules`.
