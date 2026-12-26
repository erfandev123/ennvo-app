# Ennvo Firestore Database Map

- `users/{uid}` — profiles, status (`active`/`suspended`/`banned`), `isVerified`, `isPremium`, `premiumPlan`, `premiumExpiresAt`, `role`, `isAdmin`
  - Subcollections: `followers`, `following`, `blockedUsers`, `profileViews`, `favorites`, `favoriteSongs`, `reposts`, `saved_stickers`
- `posts/{postId}` — posts & reels (`type: 'reel'`), `status` (`active`/`hidden`), `isPromoted`, `isPinned`, OCR keywords (`searchKeywords`, `autoTags`, `ocrText`)
  - Subcollections: `likes`, `favorites`, `reposts`, `views`, `comments/{commentId}` (`likes`, `replies`), `activityReplies`, `activityLikes`
- `stories/{storyId}` (`views`)
- `conversations/{conversationId}` (`messages`)
- `calls/{callId}` (`callerCandidates`, `calleeCandidates`)
- `notifications/{userId}/items/{itemId}`
- `photo_lab_items/{itemId}` & `song_lab_tracks/{trackId}`
- `searchTrends/{trendId}`
- `reports/{reportId}`, `verification_requests/{reqId}`, `supportTickets/{ticketId}`
- `subscriptionPlans/{planId}`, `subscriptionRecords/{userId}`, `paymentReviews/{paymentId}`
- `cmsPages/{pageId}`, `blogPosts/{slug}`
- `configSnapshots/{snapId}`
- `adminStaff/{staffId}`
- `adminLogs/{logId}` (append-only, immutable: `update, delete: false`)
- `appConfig/{docId}`: `android` (OTA + scoped `maintenance`), `flags` (page pause/stop), `ranking` (live Feed & Reels algorithm weights + boost/downrank), `notices` (popup/banner library), `platform` (upload/auto-flag/registration limits), `songLab` (home picks), `helpFaqs`, `moderation`, `rbac` (granular permissions matrix)
