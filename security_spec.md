# FridgeSnap Security Specification

## Data Invariants
1. Every document under `/users/{userId}` and its subcollections (`scans`, `favorites`) belongs strictly to `userId == request.auth.uid` with `request.auth.token.email_verified == true`.
2. No PII (`email`, `phone`, `address`) is stored in Firestore documents; authentication identity stays in Firebase Auth.
3. Base64 image data is strictly forbidden in Firestore (`samplePath` must be empty or start with `/src/` and be `<= 200` characters).
4. Immutable fields (`uid`, `id`, `createdAt`) cannot be modified after creation.
5. All timestamps (`createdAt`, `updatedAt`) must equal `request.time`.
6. Every list field has a strict maximum size bound and static allowlist/type checks.
7. Every `allow list` check enforces `resource.data.uid == request.auth.uid` directly in rules (no client-side trust).

## Dirty Dozen Adversarial Payloads (all MUST return PERMISSION_DENIED)
1. **Unauthenticated read** of `/users/u1`
2. **Cross-user read** of `/users/u2/scans/s1` while signed in as `u1`
3. **Unverified email write** to `/users/u1` with `email_verified: false`
4. **UID spoofing** creating `/users/u1` with `uid: "u2"`
5. **Shadow field injection** creating `/users/u1` with extra field `isAdmin: true`
6. **ID poisoning** creating `/users/u1/scans/` with a 200-char ID or invalid characters (`scan/../evil`)
7. **Base64 image injection** saving `samplePath: "data:image/jpeg;base64,..."` in `/users/u1/scans/s1`
8. **Forged client timestamp** writing `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`
9. **Immutable field tampering** updating `/users/u1/favorites/f1` to change `createdAt` or `uid`
10. **Oversized array DoS** writing 50 items into `pantryStaples` (max 16) or 100 items into `ingredients` (max 40)
11. **Invalid enum injection** setting `excludedAllergens: ["peanuts_fake"]` or `status: "hacked"`
12. **Cross-user list scraping** listing `/users/u2/favorites` while signed in as `u1`
