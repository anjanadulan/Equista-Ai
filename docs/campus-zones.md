# Campus zones and map

Reports pick a campus zone from a list or by tapping the campus map. Lost reports are written by hand; Found reports can start from a photo instead (see [photo-first reporting](photo-first-reporting.md)).

## Configuring the map

Zone map shapes live in migration `0003_catalogue.sql` and neighbouring zones are scored in `0006_matching.sql`. The original campus SVG is a schematic for orientation. Before using it with students, compare the shapes, labels, and entrances with the real campus layout and adjust the artwork and its interactive hit areas as needed. The shape IDs and bounds in `public/campus-map.svg` must match `components/workspace/campus-map-shapes.ts`. If you add or rename shape IDs, update the database constraint in a subsequent migration.

Under **Admin → Campus zones → Campus map and neighbouring zones**, select a zone, assign one available map shape, and save. A shape can serve one active zone. Report forms keep the zone select available for all assignable zones, including those without a map shape. Retired zones remain readable on existing reports and in administration, and their map shapes can be reused.

Toggle neighbouring zones only after verifying real proximity. Each edit is audited, and each undirected pair is stored once. `score_matching_pairs` immediately uses the new adjacency for subsequent scoring in either direction. Existing published candidates keep their stored scoring factors until recalculated by the matching pipeline.
