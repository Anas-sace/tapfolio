# Tapfolio Security Specification (Phase 0)

## Data Invariants
1. **Profile Ownership**: A profile document `/profiles/{userId}` can only be read, created, updated, or deleted by the authenticated user whose `uid === userId`.
2. **Card Ownership & Publication**: A business card `/business_cards/{cardId}` belongs strictly to `userId`. Only the owner can list, create, update, or delete it. Public unauthenticated `get` access is permitted **only** when `status == 'published'`. Draft and unpublished cards are strictly private.
3. **Master Gate on Card Assets**: Subcollection `/business_cards/{cardId}/sides/{side}`, `/card_designs/{cardId}`, and `/card_qr_codes/{cardId}` derive read/write authorization from the parent `/business_cards/{cardId}` document.
4. **Wallet Privacy & Uniqueness**: `/wallet_contacts/{contactId}` uses deterministic key `{userId}_{savedCardId}` to prevent duplicates. Only the wallet owner can read, list, create, or delete entries, and only `published` cards can be saved to a wallet.
5. **Temporal & Immutable Integrity**: `createdAt` and `userId` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.

## Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Profile Spoofing**: Create `/profiles/victim_uid` while signed in as `attacker_uid`.
2. **Shadow Field Injection on Profile**: Update `/profiles/attacker_uid` with `{ fullName: "Bob", isAdmin: true }`.
3. **Card Ownership Hijack**: Create `/business_cards/card_1` with `userId: "victim_uid"`.
4. **Card List Scraping**: Unauthenticated or non-owner `list` query on `/business_cards` without `where('userId', '==', auth.uid)`.
5. **Unpublished Card Read**: Unauthenticated `get` on `/business_cards/draft_card` where `status == 'draft'`.
6. **Card ID Poisoning**: Create `/business_cards/` with a 1500-char invalid ID containing spaces/symbols.
7. **Timestamp Forgery**: Create `/business_cards/card_1` with backdated client `createdAt`.
8. **Cross-Owner Card Design Tamper**: Update `/card_designs/victim_card` while authenticated as `attacker_uid`.
9. **Wallet Duplicate / Key Forgery**: Create `/wallet_contacts/arbitrary_id` where `id != auth.uid + '_' + savedCardId`.
10. **Wallet Unpublished Card Exfiltration**: Save a `draft` or `unpublished` card into `/wallet_contacts/{uid}_{draftCardId}`.
11. **Wallet List Scraping**: List `/wallet_contacts` for another user's `userId`.
12. **Side Image Overflow / Invalid Side**: Write `/business_cards/card_1/sides/malicious_side` with unallowed side name or >900KB payload.
