import eastGardenRaw from '../../contracts/examples/east-garden.json';
import twoFieldsRaw from '../../contracts/examples/two-fields.json';
import {
  buildLargeEstateBenchmarkParcel,
  buildV15BenchmarkParcel,
} from '../engine/advancedSurvey';
import {
  buildRevisionFromParts,
  normalizeGeometryToParts,
} from '../engine/surveyEngine';
import type { LocalParcelRecord, ParcelRevision, Position } from '../types/parcel';

const eastGardenContract = eastGardenRaw as ParcelRevision;
const twoFieldsContract = twoFieldsRaw as ParcelRevision;

/**
 * Translates a canonical contract revision to a dedicated non-overlapping cadastral block
 * and recomputes exact WGS84 ellipsoidal metrics so portfolio views never stack plots on top of each other.
 */
function placeFixtureInCadastralBlock(
  source: ParcelRevision,
  targetOriginLon: number,
  targetOriginLat: number,
  partOverrides?: Position[][][]
): ParcelRevision {
  const openParts: Position[][][] =
    partOverrides ??
    normalizeGeometryToParts(source.geometry).map((poly) =>
      poly.map((ring) => {
        const open = ring.slice(0, -1);
        return open.map(
          ([lon, lat]) =>
            [
              Number((lon - 32.0 + targetOriginLon).toFixed(7)),
              Number((lat + targetOriginLat).toFixed(7)),
            ] as Position
        );
      })
    );

  const built = buildRevisionFromParts({
    parcelId: source.parcelId,
    baseRevisionId: source.baseRevisionId,
    alias: source.alias,
    methods: source.methods,
    parts: openParts,
  });

  return {
    ...built.revision,
    revisionId: source.revisionId,
    savedAt: source.savedAt,
  };
}

// Cohesive, strictly non-overlapping Kampala Metro Survey Sector (separated by 20–26 m road reserves)
// Block A (West): Ntinda Ridge Estate [32.5812..32.58336, 0.3452..0.34692]
const largeEstate = buildLargeEstateBenchmarkParcel();
// Block B-South (East of 26 m Arterial Road): East Garden [32.5836..32.5846, 0.3452..0.3462]
const eastGarden = placeFixtureInCadastralBlock(eastGardenContract, 32.5836, 0.3452);
// Block B-North (North of 20 m Access Lane): V15 Benchmark [32.5836..32.58415, 0.34638..0.34693]
const v15Benchmark = buildV15BenchmarkParcel([32.5836, 0.34638]);
// Block C (South of 24 m Collector Road): Two Fields — two disjoint parts with a 25 m drainage corridor
const twoFields = placeFixtureInCadastralBlock(twoFieldsContract, 32.5812, 0.34398, [
  [
    [
      [32.5812, 0.34398],
      [32.5822, 0.34398],
      [32.5822, 0.34498],
      [32.5812, 0.34498],
    ],
    [
      [32.58135, 0.34413],
      [32.58135, 0.34458],
      [32.5818, 0.34458],
      [32.5818, 0.34413],
    ],
  ],
  [
    [
      [32.58245, 0.34398],
      [32.58345, 0.34398],
      [32.58345, 0.34498],
      [32.58245, 0.34498],
    ],
  ],
]);

export const SYNTHETIC_PARCELS: LocalParcelRecord[] = [
  {
    id: largeEstate.parcelId,
    origin: 'synthetic-fixture',
    sourceLabel: 'Synthetic Large Estate (4.56 ha)',
    revision: largeEstate,
    history: [largeEstate],
    metadata: {
      reference: 'SYN-EST-456',
      location: 'Kampala Metro Corridor · Block A (UTM 36N)',
      tenure: 'Mailo',
      notes: 'Synthetic 240 × 190 m estate for multi-row subdivision, universal road access, and CAD/GIS boundary API export.',
    },
  },
  {
    id: eastGarden.parcelId,
    origin: 'synthetic-fixture',
    sourceLabel: 'Block B-South · Cadastral Sample',
    revision: eastGarden,
    history: [eastGarden],
    metadata: {
      reference: 'SYN-EG-01',
      location: 'Kampala Metro Corridor · Block B-South (UTM 36N)',
      tenure: 'Freehold',
      notes: '4-corner single polygon plot across the 26 m eastern arterial road reserve from Ntinda Ridge Estate.',
    },
  },
  {
    id: twoFields.parcelId,
    origin: 'synthetic-fixture',
    sourceLabel: 'Block C-South · Multi-Part Reserve Sample',
    revision: twoFields,
    history: [twoFields],
    metadata: {
      reference: 'SYN-TF-02',
      location: 'Kampala Metro Corridor · Block C-South (UTM 36N)',
      tenure: 'Mailo',
      notes: 'Disjoint 2-part parcel south of the 24 m collector road, with one hatched internal utility exclusion cutout.',
    },
  },
  {
    id: v15Benchmark.parcelId,
    origin: 'synthetic-fixture',
    sourceLabel: 'Block B-North · V15 Benchmark (200 × 200 ft)',
    revision: v15Benchmark,
    history: [v15Benchmark],
    metadata: {
      reference: 'SYN-V15-200',
      location: 'Kampala Metro Corridor · Block B-North (UTM 36N)',
      tenure: 'Customary',
      notes: '200 × 200 ft benchmark plot north of the 20 m access lane for subdivision lot & road reserve verification.',
    },
  },
];

export interface ValidationSuiteCase {
  id: string;
  name: string;
  ticketRef: string;
  expectedValid: boolean;
  description: string;
  payload: unknown;
}

export const VALIDATION_SUITE_CASES: ValidationSuiteCase[] = [
  {
    id: 'pos-east-garden',
    name: 'East Garden (Single Polygon)',
    ticketRef: 'DATA-01 · V01/V02 Positive',
    expectedValid: true,
    description:
      'Canonical 4-corner exterior ring in WGS84 with CCW winding, explicit closure, and matching ellipsoidal geodesic totals.',
    payload: eastGardenContract,
  },
  {
    id: 'pos-two-fields',
    name: 'Two Fields (MultiPolygon with Hole)',
    ticketRef: 'DATA-01 · V01/V02 Positive',
    expectedValid: true,
    description:
      'Two disjoint exterior parts with one clockwise internal exclusion hole; net area equals gross minus excluded.',
    payload: twoFieldsContract,
  },
  {
    id: 'neg-bowtie',
    name: 'Bow-Tie Self-Intersecting Polygon',
    ticketRef: 'DATA-01 · T03 Negative',
    expectedValid: false,
    description:
      'Crossed edges form a figure-eight self-intersection and must be rejected before measurement or export.',
    payload: {
      ...eastGarden,
      alias: 'Invalid Bow-Tie Fixture',
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [32.0, 0.0],
            [32.001, 0.001],
            [32.001, 0.0],
            [32.0, 0.001],
            [32.0, 0.0],
          ],
        ],
      },
    },
  },
  {
    id: 'neg-invalid-hole',
    name: 'Hole Extending Outside Exterior Ring',
    ticketRef: 'DATA-01 · V07 Negative',
    expectedValid: false,
    description:
      'An exclusion hole crosses and extends beyond its parent exterior ring and must fail topology validation.',
    payload: {
      ...eastGarden,
      alias: 'Invalid Outside Hole Fixture',
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [32.0, 0.0],
            [32.001, 0.0],
            [32.001, 0.001],
            [32.0, 0.001],
            [32.0, 0.0],
          ],
          [
            [32.0005, 0.0005],
            [32.0005, 0.0015],
            [32.0015, 0.0015],
            [32.0015, 0.0005],
            [32.0005, 0.0005],
          ],
        ],
      },
    },
  },
  {
    id: 'neg-swapped-axis',
    name: 'Swapped Latitude / Longitude Axis',
    ticketRef: 'DATA-01 · T07 Negative',
    expectedValid: false,
    description:
      'Latitude value (112.5°) exceeds [-90, 90] bounds, catching accidental [lat, lon] coordinate transposition.',
    payload: {
      ...eastGarden,
      alias: 'Swapped Axis Fixture',
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [0.0, 112.5],
            [0.001, 112.5],
            [0.001, 112.501],
            [0.0, 112.501],
            [0.0, 112.5],
          ],
        ],
      },
    },
  },
  {
    id: 'neg-non-finite',
    name: 'Non-Finite Coordinate Input (NaN)',
    ticketRef: 'DATA-01 · Negative',
    expectedValid: false,
    description:
      'NaN or Infinity values in coordinate positions must be rejected explicitly rather than coerced to zero.',
    payload: {
      ...eastGarden,
      alias: 'Non-Finite Input Fixture',
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [32.0, 0.0],
            [Number.NaN, 0.0],
            [32.001, 0.001],
            [32.0, 0.001],
            [32.0, 0.0],
          ],
        ],
      },
    },
  },
  {
    id: 'neg-unclosed-ring',
    name: 'Unclosed Exterior Ring',
    ticketRef: 'DATA-01 · Negative',
    expectedValid: false,
    description:
      'First and last ring coordinates do not match; canonical interchange requires explicit closure.',
    payload: {
      ...eastGarden,
      alias: 'Unclosed Ring Fixture',
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [32.0, 0.0],
            [32.001, 0.0],
            [32.001, 0.001],
            [32.0, 0.001],
          ],
        ],
      },
    },
  },
  {
    id: 'neg-extra-sensitive-fields',
    name: 'Extra Sensitive Field on Revision Envelope',
    ticketRef: 'V01 · Privacy & Schema Negative',
    expectedValid: false,
    description:
      'Rejects unapproved sensitive fields (such as ownerPhone or titleNumber) on the v1 interchange envelope.',
    payload: {
      ...eastGarden,
      ownerPhone: '+256700000000',
    },
  },
];
