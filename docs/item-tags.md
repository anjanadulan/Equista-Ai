# Belonging tags

Campus members register a belonging in **My tags**. The label appears on the signed-in scan page and becomes the title of a Found listing. Use an item name such as “Blue Lenovo laptop” and keep identifying details in the private note. A printed sheet has 52, 62 and 75 mm stickers with the same QR and manually typeable code. The stickers carry no account information or item label.

## Configuration

Apply migration `0021_item_tags.sql` with the normal migration runner. Set `APP_ORIGIN` to the canonical HTTPS origin before creating tags. Development also accepts loopback HTTP origins. The scan URL must fit the encoder's 106-byte limit. Keep the original hostname reachable for as long as its stickers remain in use.

Set server-only `TAG_CODE_SECRET` to a stable, randomly generated 32-byte base64url key. Generate it with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"` and store the result in the deployment's secret store. Keep a protected backup.

Each tag has a random UUID and a 20-character base32 code. The app derives 100 bits from HMAC-SHA-256 over the UUID and stores only a SHA-256 digest of the code. An authorized owner can reprint an active tag from its UUID and the server secret. A database leak alone does not reveal the scan codes. If the secret is lost or changed, printed codes still resolve by digest, but existing tags cannot be reprinted with the new key. Use **Replace** to issue a new code and deactivate the old one. Avoid recording scan URLs in analytics or access logs where deployment controls allow it.

## Finding and claiming

The scan link verifies tag availability and requires a verified NIBM campus account before showing the label and category. The finder selects a zone and campus time and records who will keep the item. The optional message has phone numbers and email addresses removed and is saved as private report detail. The app limits each account to 20 creations or replacements per day and 10 scan report attempts per hour.

The first successful scan submission creates a normal Found report, links it to the tag and notifies the owner in one transaction. For 24 hours subsequent submissions for the same code reuse that finding. The original finder, event details and custody instruction are retained. The notification opens the safe listing and its normal claim entry. If a tag's category has since retired, the finder can file a normal Found report using an available category.

Owners submit ownership evidence through the normal claim flow. The custodian sees a supporting signal when the claimant is the tag's registered owner. The signal remains available for historical claims after replacement or deactivation and never changes the requirements for approval and handover. Account deletion deactivates the tags and clears their labels and private notes.

The dependency-free QR encoder uses byte mode, error correction M, versions 1–6 and mask 0. Tests compare complete module matrices with Python qrcode 8.2 reference vectors and exercise the workflow in PGlite.
