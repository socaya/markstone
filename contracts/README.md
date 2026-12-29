# Publication contract v1

[JSON Schema](parcel-revision.schema.json) defines the allowlisted envelope. [OpenAPI](openapi.yaml) describes the owner-only service that transports it. No endpoint is deployed. The following synthetic examples are shared by mobile, service and web tests.

| File | Expected structure | Net area | Outer perimeter |
|---|---|---:|---:|
| [East Garden](examples/east-garden.json) | Polygon with four distinct corners | 12,309.07 m² | 443.79 m |
| [Two Fields](examples/two-fields.json) | MultiPolygon with two parts and one hole in part one | 21,540.88 m² | 887.58 m |

The examples are deliberately synthetic and independent of land ownership. These files contain a GeoJSON geometry inside a Markstone envelope. For ordinary GIS exchange emit a GeoJSON Feature with geometry and approved properties. An older bare GeoJSON export cannot recover missing sensor evidence. Treat it as an import.

## Rules outside JSON Schema

1. Validate using JSON Schema Draft 2020-12 with format checking enabled. Reject extra fields, invalid UUIDs, malformed timestamps, non-finite values and unsupported versions. Require UTC timestamps for new emissions. The server derives the authenticated owner and publication time. The alias must be an approved public-facing label within the private viewer, free of personal identifiers.
2. Validate exact coordinate order, range, closure, three distinct vertices, exterior and hole winding, self-intersections, holes and part overlap. A small longitude can also be a valid latitude. Use the known fixture extent or an explicit user preview to detect plausible axis swaps. Never silently reverse axes.
3. Recompute geodesic values using the specified WGS84 version. Compare net, gross, excluded areas and both lengths. For the supplied examples use 0.01 m² and 0.01 m absolute tolerances. These are numerical interoperability tolerances, not field accuracy. Reject mismatches instead of silently changing a signed-off shape.
4. First publication has a null base. A subsequent upload supplies the last published revision ID. The revision is unique and immutable. Use a fresh random operation key per intended write, retaining it through retries.
5. Reject a future incompatible major version with a documented error. Never drop unrecognised geometry on import. Save the original locally for inspection. A new method or field needs a compatible contract release or an explicit version migration.

## Negative tests

Change one item at a time. Remove the closing point, invert an exterior, place a hole outside its part, reuse an existing revision with a different alias, set netM2 to zero, add ownerEmail or a raw sample stream, and send the wrong parcel ID in the URL. Record the rejection stage. Schema validation alone cannot check topology, ownership or arithmetic.
