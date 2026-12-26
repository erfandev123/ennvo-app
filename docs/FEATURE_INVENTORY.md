# Ennvo Feature Inventory & Admin Mapping

| Feature | Existing Source | Firestore / Backend | Admin Control Module | Realtime Sync |
|---|---|---|---|---|
| Home Posts Feed | `src/pages/Home.tsx` | `posts` | Content & Reels, Algorithm & Ranking | `onSnapshot` + live `appConfig/ranking` |
| Reels Vertical Feed | `src/pages/Reels.tsx` | `posts` (`type: 'reel'`) | Content & Reels, Algorithm & Ranking | `onSnapshot` + live `appConfig/ranking` |
| Stories | `src/services/storyService.ts` | `stories` | Content & Reels, Feature Controls | `onSnapshot` |
| Photo Lab | `src/pages/PhotoLab.tsx` | `photo_lab_items` + R2/API | Photo & Song Lab | `onSnapshot` |
| Song Lab | `src/pages/SongLab.tsx` | `song_lab_tracks` + `appConfig/songLab` | Photo & Song Lab | `onSnapshot` |
| Users & Profiles | `src/pages/Profile.tsx`, `EditProfile.tsx` | `users` | Users & Accounts | `onSnapshot` |
| Verification Badges | `users/{uid}` + `verification_requests` | `verification_requests` | Care & Verification | `onSnapshot` |
| Support Tickets | `supportTickets` | `supportTickets` | Care & Verification | `onSnapshot` |
| Messages & Calls | `src/pages/Messages.tsx`, `callService.ts` | `conversations`, `calls` | Legal & Calls Audit (stats/reports) | `onSnapshot` |
| Reports & Safety | `reports` | `reports`, `appConfig/moderation` | Reports Queue, Safety & Filters | `onSnapshot` |
| Store & Premium | `subscriptionPlans`, `subscriptionRecords`, `paymentReviews` | Firestore | Store & Premium | `onSnapshot` -> `users/{uid}.isPremium` |
| Public Website & Blog | `public/*.html`, `cmsPages`, `blogPosts` | Firestore | Website & Blog CMS | `onSnapshot` |
| Notices & Popups | `src/components/PlatformNoticeHost.tsx` | `appConfig/notices` | Notices & Broadcast | `onSnapshot` |
| Feature Pause / Stop | `src/App.tsx` | `appConfig/flags` | Feature Controls | `onSnapshot` |
| Scoped Maintenance | `src/App.tsx`, `AppStatusModals.tsx` | `appConfig/android.maintenance` | Settings & Backups | `onSnapshot` |
| Platform Limits | `src/services/appConfigService.ts` | `appConfig/platform` | Settings & Backups | `onSnapshot` |
| OTA Android Version | `appConfig/android` | Firestore | App Config & OTA | `onSnapshot` |
| RBAC & Staff | `adminStaff`, `appConfig/rbac` | Firestore + server auth | Staff & Roles (10 roles, 35 perms) | `onSnapshot` / fetch |
| Config Backups | `configSnapshots` | Firestore | Settings & Backups | `onSnapshot` |
| Live Telemetry | `src/utils/analyticsTracker.ts`, `api/telemetry/track.js` | Server JSON + memory | Live Overview, Live Activity, Analytics | Live polling (2s–10s) |
| Audit Logs | `adminLogs` | Firestore (immutable) | Audit Trail | `onSnapshot` |
