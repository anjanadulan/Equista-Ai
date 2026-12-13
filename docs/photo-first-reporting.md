
# Photo-first reporting
- **Lost:** the owner writes the title, description, category, location and time. A private photo is optional; the form does not offer any OpenAI suggestions.
- **Found:** a photo and explicit approval to use it for matching are enough. Do not upload faces, ID cards, contact details or unrelated personal information. The image stays private in Equista: only the finder and the owners of Lost reports it matches can see it. It is sent for embedding only after approval. The place is not inferred. The timestamp is the submission time, and the finder can add details later.
- **Matching:** the worker compares the Found image embedding with the owner's Lost description embedding in Jina's shared vector space. Placeholder text is not embedded. The existing text/category ranker remains in place for standard reports. This is the existing Jina Omni model, not the historical CLIP service. The cross-modal path excludes same-owner pairs, out-of-window reports, hidden/closed revisions and photos without current consent. A match is a suggestion, not ownership verification.
- **Validation:** four synthetic item photos ranked their own descriptions first in a real provider comparison (pairs .626–.665, unrelated .348–.489); the provisional threshold is .58. This is a smoke check, not a campus-wide accuracy estimate.

## Rollout
1. Verify the matching Worker is attached to the intended Neon database, the scheduled dispatcher and queue are running, and Jina and the private Blob store are configured in that same environment. Do not use the repo's dev Worker name to assume it serves live Equista.
2. Deploy the compatible worker change before database migration 0013. In this order, existing reports keep working while the app's photo-only path is still disabled.
3. Apply migration 0013 on the intended database. The form remains on manual Found intake unless the reserved photo-only category and unknown-location zone are both present and active.
4. Verify with two approved accounts and synthetic data in an isolated environment: manually create a Lost description, add a Found photo with consent, wait for both background jobs to finish, then check **My reports → Possible matches** on both accounts. Revoke photo approval and confirm the old suggestion is removed. Only then enable it on the live database.
