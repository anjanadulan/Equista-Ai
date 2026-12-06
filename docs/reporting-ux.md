# Photo-first reporting and campus zones

On a new or editable report, choose an image or use **Take photo**. Use **Suggest details** only for a photo showing the item alone. The button authorizes a one-time request to OpenAI with the selected photo and is separate from the Jina AI matching checkbox. A retained report photo can stay private without being sent for suggestions.

The server checks the upload, strips image metadata, and sends an in-memory WebP with a longest edge of at most 768 pixels. The request includes fixed instructions and the active category names. Account data, report fields, photo filenames, and private details stay out of the provider request. The Responses API call uses `store: false`. Set `OPENAI_API_KEY` on the web server and optionally set `OPENAI_VISION_MODEL`. The default is [GPT-5.4 mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini), which supports image input and structured outputs.

The app validates the category against active categories and limits public wording to generic item vocabulary. If the provider flags visible personal information, the app asks for a photo without it and applies no suggestion. Only blank item names, categories, and public summaries can be filled. Review the suggestion before publishing. Dismissing it clears the original suggested values while keeping any fields you edited. The normal private photo upload and matching consent still apply on save.

Suggestions are limited to 15 requests per account per hour. Missing configuration or provider errors leave the manual form available. Application logs contain outcome codes and timing only.

## Measuring acceptance

Use `equista.report_autofill_counts` in aggregate evaluation. The backing table contains a random suggestion ID and at most one terminal outcome. It holds no account ID, report ID, timestamp, photo, or text. The signed receipt used to record the outcome expires after 24 hours.

| Metric | Meaning |
| --- | --- |
| `suggested` | A valid suggestion was returned and its metrics row was recorded. |
| `accepted_unchanged` | A report was saved with every field filled by that suggestion unchanged. |
| `edited` | A report was saved after changing at least one field filled by the suggestion. |
| `rejected` | The suggestion was dismissed or all applicable fields were filled before it could be applied. |

Abandoned forms retain their suggested count and have no terminal outcome. For the unchanged acceptance rate across recorded suggestions, divide `accepted_unchanged` by `suggested`. Metrics writes are best-effort and retrying the same receipt cannot count the outcome twice.

## Configuring the map

Apply migration `0018_reporting_ux.sql` before using the reporting or zone administration screens. The original campus SVG is a schematic for orientation. Before using it with students, compare the shapes, labels, and entrances with the real campus layout and adjust the artwork and its interactive hit areas as needed. The shape IDs and bounds in `public/campus-map.svg` must match `components/workspace/campus-map-shapes.ts`. If you add or rename shape IDs, update the database constraint in a subsequent migration.

Under **Admin → Campus zones → Campus map and neighbouring zones**, select a zone, assign one available map shape, and save. A shape can serve one active zone. Report forms keep the zone select available for all assignable zones, including those without a map shape. Retired zones remain readable on existing reports and in administration, and their map shapes can be reused.

Toggle neighbouring zones only after verifying real proximity. Each edit is audited, and each undirected pair is stored once. `score_matching_pairs` immediately uses the new adjacency for subsequent scoring in either direction. Existing published candidates keep their stored scoring factors until recalculated by the matching pipeline.
