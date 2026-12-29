import eastGardenRaw from '../../contracts/examples/east-garden.json';
import twoFieldsRaw from '../../contracts/examples/two-fields.json';
import {
  buildLargeEstateBenchmarkParcel,
  buildV15BenchmarkParcel,
} from '../engine/advancedSurvey';
import type { LocalParcelRecord, ParcelRevision } from '../types/parcel';

const eastGarden = eastGardenRaw as ParcelRevision;
const twoFields = twoFieldsRaw as ParcelRevision;
const v15Benchmark = buildV15BenchmarkParcel();
const largeEstate = buildLargeEstateBenchmarkParcel();

export const SYNTHETIC_PARCELS: LocalParcelRecord[] = [
  {
    id: largeEstate.parcelId,
    origin: 'synthetic-fixture',
    sourceLabel: 'Synthetic Large Estate (4.56 ha)',
    revision: largeEstate,
    history: [largeEstate],
    metadata: {
      reference: 'SYN-EST-456',
      location: 'Kampala Metro Corridor (UTM 36N)',
      tenure: 'Mailo',
      notes: 'Synthetic 240 × 190 m estate for multi-row subdivision, universal road access, and CAD/GIS boundary API export.',
    },
  },
  {
    id: eastGarden.parcelId,
    origin: 'synthetic-fixture',
    sourceLabel: 'contracts/examples/east-garden.json',
    revision: eastGarden,
    history: [eastGarden],
    metadata: {
      reference: 'SYN-EG-01',
      location: 'Equatorial Synthetic Datum (UTM 36N)',
      tenure: 'Freehold',
      notes: 'Canonical 4-corner single polygon interoperability fixture.',
    },
  },
  {
    id: twoFields.parcelId,
    origin: 'synthetic-fixture',
    sourceLabel: 'contracts/examples/two-fields.json',
    revision: twoFields,
    history: [twoFields],
    metadata: {
      reference: 'SYN-TF-02',
      location: 'Equatorial Synthetic Datum (UTM 36N)',
      tenure: 'Mailo',
      notes: 'Disjoint 2-part MultiPolygon with one clockwise internal exclusion hole.',
    },
  },
  {
    id: v15Benchmark.parcelId,
    origin: 'synthetic-fixture',
    sourceLabel: 'docs/verification.md (V15)',
    revision: v15Benchmark,
    history: [v15Benchmark],
    metadata: {
      reference: 'SYN-V15-200',
      location: 'Equatorial Synthetic Datum (UTM 36N)',
      tenure: 'Customary',
      notes: '200 × 200 ft benchmark parcel for subdivision lot & road reserve verification.',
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
    payload: eastGarden,
  },
  {
    id: 'pos-two-fields',
    name: 'Two Fields (MultiPolygon with Hole)',
    ticketRef: 'DATA-01 · V01/V02 Positive',
    expectedValid: true,
    description:
      'Two disjoint exterior parts with one clockwise internal exclusion hole; net area equals gross minus excluded.',
    payload: twoFields,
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
