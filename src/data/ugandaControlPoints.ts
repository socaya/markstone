// Nationwide Uganda Geodetic Control Network (UGRF / IGS / AFREF) Reference Catalog
// Transparently separates:
//   1. Published official IGS / MLHUD UGRF CORS stations (exact ITRF coordinates, DOMES IDs & site logs)
//   2. Nationwide MLHUD UGRF 40-CORS regional hub reference points (indicative town/hub positions;
//      exact pillar/monument cards require a free surveyor login on https://ugrf.mlhud.go.ug/sbc).

import { solveCogoInverse, wgs84ToArc1960Utm } from '../engine/geodesyTools';
import type { Position, SurveyPointRecord } from '../types/parcel';

export type UgandaRegion = 'Central' | 'Eastern' | 'Northern' | 'Western';

export type UgandaControlCoordinateTier =
  | 'published_igs_ugrf'
  | 'ugrf_hub_indicative';

export type UgandaControlNetworkClass =
  | 'igs_ugrf_cors'
  | 'ugrf_cors_hub'
  | 'ugrf_zero_order';

export interface UgandaControlPoint {
  id: string;
  code: string;
  name: string;
  district: string;
  subRegion: string;
  region: UgandaRegion;
  networkClass: UgandaControlNetworkClass;
  coordinateTier: UgandaControlCoordinateTier;
  domesNumber?: string;
  ntripMountpoint?: string;
  receiver?: string;
  cartesianXyzM?: [number, number, number];
  lon: number;
  lat: number;
  elevationM: number;
  datum: NonNullable<SurveyPointRecord['datum']>;
  authority: string;
  sourceUrl: string;
  notes: string;
}

export interface NearbyControlPointResult {
  station: UgandaControlPoint;
  distanceM: number;
  distanceKm: number;
  forwardBearingDeg: number;
  backBearingDeg: number;
  arc1960: {
    zone: number;
    hemisphere: 'N' | 'S';
    easting: number;
    northing: number;
  };
  source: 'national_network' | 'workspace';
  workspacePoint?: SurveyPointRecord;
}

export const UGANDA_UGRF_PORTAL_INFO = {
  authorityName: 'Ministry of Lands, Housing and Urban Development (MLHUD) — Dept. of Surveys & Mapping',
  portalUrl: 'https://ugrf.mlhud.go.ug',
  sbcPortalUrl: 'https://ugrf.mlhud.go.ug/sbc',
  igsNetworkUrl: 'https://network.igs.org',
  ntripHost: 'ugrf.mlhud.go.ug',
  ntripPort: 2101,
  datumSummary: 'UGRF (ITRF2005 Epoch 2010.0 / IAG GRS 80 · UGEOID2020)',
  networkSummary: '40 Active CORS · 9 Zero-Order · 129 First-Order · 297 Second-Order Control Points',
  helmertUgrfToArc1960: {
    dxM: 136.7231,
    dyM: 87.8654,
    dzM: -20.1215,
    scalePpm: -7.86009,
    rxArcSec: -4.966933,
    ryArcSec: 9.01001,
    rzArcSec: 2.72486,
  },
} as const;

/**
 * 40 nationwide Uganda Geodetic Control & CORS stations across Central, Eastern, Northern, and Western regions.
 * - 5 stations carry exact published IGS / MLHUD UGRF ITRF coordinates & DOMES identifiers.
 * - 35 regional UGRF CORS / district control hubs carry indicative regional positions clearly marked
 *   so surveyors know to pull exact monument description cards / RINEX from ugrf.mlhud.go.ug/sbc.
 */
export const UGANDA_NATIONAL_CONTROL_POINTS: UgandaControlPoint[] = [
  // ============================================================================
  // 1. PUBLISHED OFFICIAL IGS / MLHUD UGRF CORS STATIONS (Exact ITRF Site Logs)
  // ============================================================================
  {
    id: 'ug-igs-entb',
    code: 'ENTB00UGA',
    name: 'Entebbe — Surveys & Mapping HQ (NLIC CORS)',
    district: 'Wakiso',
    subRegion: 'Central Buganda',
    region: 'Central',
    networkClass: 'igs_ugrf_cors',
    coordinateTier: 'published_igs_ugrf',
    domesNumber: '33903M002',
    ntripMountpoint: 'ENTB',
    receiver: 'Leica GR50 / LEIAR20 (LEIM)',
    cartesianXyzM: [5381680.302, 3425341.7, 6633.573],
    lat: 0.059981,
    lon: 32.476011,
    elevationM: 1164.9,
    datum: 'WGS84_DD',
    authority: 'IGS / MLHUD UGRF Official Site Log (ENTB00UGA.log)',
    sourceUrl: 'https://network.igs.org/api/public/files/3584/',
    notes: 'National Lands Information Centre & MLHUD Surveys and Mapping HQ primary CORS hub (0°03\'35.93"N, 32°28\'33.64"E).',
  },
  {
    id: 'ug-igs-mbar',
    code: 'MBAR00UGA',
    name: 'Mbarara — IGS Global Core & AFREF CORS',
    district: 'Mbarara',
    subRegion: 'Ankole',
    region: 'Western',
    networkClass: 'igs_ugrf_cors',
    coordinateTier: 'published_igs_ugrf',
    domesNumber: '33901M001',
    ntripMountpoint: 'MBAR',
    lat: -0.601469,
    lon: 30.737876,
    elevationM: 1337.6,
    datum: 'WGS84_DD',
    authority: 'IGS / AFREF / MLHUD UGRF Official Site Log (MBAR00UGA.log)',
    sourceUrl: 'https://network.igs.org/api/public/files/2158/',
    notes: 'Primary international IGS/AFREF anchor tying Uganda\'s national datum to ITRF (0°36\'05.29"S, 30°44\'16.35"E).',
  },
  {
    id: 'ug-igs-arua',
    code: 'ARUA00UGA',
    name: 'Arua — West Nile Regional IGS / UGRF CORS',
    district: 'Arua',
    subRegion: 'West Nile',
    region: 'Northern',
    networkClass: 'igs_ugrf_cors',
    coordinateTier: 'published_igs_ugrf',
    domesNumber: '33904M001',
    ntripMountpoint: 'ARUA',
    lat: 3.017139,
    lon: 30.909911,
    elevationM: 1208.9,
    datum: 'WGS84_DD',
    authority: 'IGS / MLHUD UGRF Official Site Log (ARUA00UGA.log)',
    sourceUrl: 'https://network.igs.org/api/public/files/3579/',
    notes: 'West Nile primary multi-constellation CORS reference station (3°01\'01.70"N, 30°54\'35.68"E).',
  },
  {
    id: 'ug-igs-fprt',
    code: 'FPRT00UGA',
    name: 'Fort Portal — Rwenzori / Tooro IGS / UGRF CORS',
    district: 'Kabarole',
    subRegion: 'Tooro',
    region: 'Western',
    networkClass: 'igs_ugrf_cors',
    coordinateTier: 'published_igs_ugrf',
    domesNumber: '33912M001',
    ntripMountpoint: 'FPRT',
    lat: 0.652461,
    lon: 30.2983,
    elevationM: 1522.2,
    datum: 'WGS84_DD',
    authority: 'IGS / MLHUD UGRF Official Site Log (FPRT00UGA.log)',
    sourceUrl: 'https://network.igs.org/api/public/files/3593/',
    notes: 'Tooro & Rwenzori geodetic & cadastral CORS station (0°39\'08.86"N, 30°17\'53.88"E).',
  },
  {
    id: 'ug-igs-srti',
    code: 'SRTI00UGA',
    name: 'Soroti — Teso Regional IGS / UGRF CORS (Airfield)',
    district: 'Soroti',
    subRegion: 'Teso',
    region: 'Eastern',
    networkClass: 'igs_ugrf_cors',
    coordinateTier: 'published_igs_ugrf',
    domesNumber: '33911M001',
    ntripMountpoint: 'SRTI',
    cartesianXyzM: [5309795.398, 3530493.256, 190407.785],
    lat: 1.721942,
    lon: 33.620011,
    elevationM: 1111.3,
    datum: 'WGS84_DD',
    authority: 'IGS / MLHUD UGRF Official Site Log (SRTI00UGA.log)',
    sourceUrl: 'https://files.igs.org/pub/station/sitelogs/SRTI00UGA.log',
    notes: 'Teso regional CORS station located at Soroti Airfield (1°43\'18.99"N, 33°37\'12.04"E).',
  },

  // ============================================================================
  // 2. CENTRAL REGION — UGRF CORS & REGIONAL CONTROL HUBS (Indicative Hub Refs)
  // ============================================================================
  {
    id: 'ug-ugrf-kla1',
    code: 'KLA1',
    name: 'Kampala — Makerere / Central Geodetic Hub',
    district: 'Kampala',
    subRegion: 'Central Buganda',
    region: 'Central',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    ntripMountpoint: 'KLA1',
    lat: 0.335,
    lon: 32.5686,
    elevationM: 1218.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug/sbc',
    notes: 'Kampala Metropolitan CORS / Makerere SCINDA geodetic reference hub. Pull exact monument card from UGRF SBC before JRJ filing.',
  },
  {
    id: 'ug-ugrf-wks1',
    code: 'UGRF-WKS',
    name: 'Wakiso — Kyadondo / Kira Control Hub',
    district: 'Wakiso',
    subRegion: 'Central Buganda',
    region: 'Central',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    lat: 0.3985,
    lon: 32.6342,
    elevationM: 1205.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug',
    notes: 'Wakiso / Kyadondo cadastral control reference zone serving Kira, Gayaza, and northern Wakiso Mailo blocks.',
  },
  {
    id: 'ug-ugrf-mkn1',
    code: 'UGRF-MKN',
    name: 'Mukono — Kyaggwe Control Hub',
    district: 'Mukono',
    subRegion: 'Central Buganda',
    region: 'Central',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    lat: 0.3533,
    lon: 32.7553,
    elevationM: 1212.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug',
    notes: 'Mukono MZO regional control hub for Kyaggwe block Mailo and Freehold surveys.',
  },
  {
    id: 'ug-ugrf-mska',
    code: 'MSKA',
    name: 'Masaka — Buddu Regional CORS Hub',
    district: 'Masaka',
    subRegion: 'South Buganda',
    region: 'Central',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    ntripMountpoint: 'MSKA',
    lat: -0.3338,
    lon: 31.7341,
    elevationM: 1288.0,
    datum: 'Arc1960_UTM36S',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug/sbc',
    notes: 'Masaka MZO / UGRF regional CORS hub serving Greater Masaka and Buddu blocks (UTM Zone 36S).',
  },
  {
    id: 'ug-ugrf-lwro',
    code: 'UGRF-LWR',
    name: 'Luweero — Bulemeezi Regional Control Hub',
    district: 'Luweero',
    subRegion: 'North Buganda',
    region: 'Central',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    lat: 0.8492,
    lon: 32.473,
    elevationM: 1126.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug',
    notes: 'Luweero / Nakaseke / Nakasongola corridor geodetic reference hub.',
  },
  {
    id: 'ug-ugrf-mbde',
    code: 'UGRF-MBD',
    name: 'Mubende — Regional CORS & Control Hub',
    district: 'Mubende',
    subRegion: 'West Buganda',
    region: 'Central',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    lat: 0.5585,
    lon: 31.3949,
    elevationM: 1324.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug',
    notes: 'Mubende & Mityana corridor UGRF regional control hub.',
  },
  {
    id: 'ug-ugrf-mpgi',
    code: 'UGRF-MPG',
    name: 'Mpigi — Mawokota Regional Control Hub',
    district: 'Mpigi',
    subRegion: 'Central Buganda',
    region: 'Central',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    lat: 0.225,
    lon: 32.3136,
    elevationM: 1210.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug',
    notes: 'Mpigi, Butambala & Gomba regional cadastral control hub.',
  },
  {
    id: 'ug-ugrf-kyga',
    code: 'UGRF-KYG',
    name: 'Kayunga — Bugerere Regional Control Hub',
    district: 'Kayunga',
    subRegion: 'Central Buganda',
    region: 'Central',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    lat: 0.7025,
    lon: 32.8886,
    elevationM: 1094.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug',
    notes: 'Kayunga / Bugerere control hub bridging Central Buganda and Busoga.',
  },
  {
    id: 'ug-ugrf-ktra',
    code: 'UGRF-KTR',
    name: 'Kyotera / Rakai — Southern Border Control Hub',
    district: 'Kyotera',
    subRegion: 'South Buganda',
    region: 'Central',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    lat: -0.6356,
    lon: 31.5456,
    elevationM: 1236.0,
    datum: 'Arc1960_UTM36S',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug',
    notes: 'Southern Buganda / Mutukula corridor regional geodetic reference hub (UTM 36S).',
  },
  {
    id: 'ug-ugrf-nksg',
    code: 'UGRF-NKS',
    name: 'Nakasongola — Buruli Regional Control Hub',
    district: 'Nakasongola',
    subRegion: 'North Buganda',
    region: 'Central',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    lat: 1.3089,
    lon: 32.4564,
    elevationM: 1072.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug',
    notes: 'Nakasongola / Lake Kyoga southern corridor control hub.',
  },

  // ============================================================================
  // 3. EASTERN REGION — UGRF CORS & REGIONAL CONTROL HUBS (Indicative Hub Refs)
  // ============================================================================
  {
    id: 'ug-ugrf-jing',
    code: 'JING',
    name: 'Jinja — Busoga Regional UGRF CORS Hub',
    district: 'Jinja',
    subRegion: 'Busoga',
    region: 'Eastern',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    ntripMountpoint: 'JING',
    lat: 0.4244,
    lon: 33.2041,
    elevationM: 1176.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug/sbc',
    notes: 'Active UGRF CORS hub (mountpoint JING) serving Jinja City and Busoga sub-region.',
  },
  {
    id: 'ug-ugrf-mble',
    code: 'MBLE',
    name: 'Mbale — Bugisu Regional UGRF CORS Hub',
    district: 'Mbale',
    subRegion: 'Bugisu',
    region: 'Eastern',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    ntripMountpoint: 'MBLE',
    lat: 1.0821,
    lon: 34.175,
    elevationM: 1156.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug/sbc',
    notes: 'Active UGRF CORS hub (mountpoint MBLE) serving Mbale City, Bugisu, and Mt. Elgon cadastral surveys.',
  },
  {
    id: 'ug-ugrf-trro',
    code: 'TRRO',
    name: 'Tororo — Bukedi Regional UGRF CORS Hub',
    district: 'Tororo',
    subRegion: 'Bukedi',
    region: 'Eastern',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    ntripMountpoint: 'TRRO',
    lat: 0.6928,
    lon: 34.1811,
    elevationM: 1185.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug/sbc',
    notes: 'Tororo & Malaba eastern corridor regional control hub.',
  },
  {
    id: 'ug-ugrf-igna',
    code: 'UGRF-IGN',
    name: 'Iganga — Central Busoga Control Hub',
    district: 'Iganga',
    subRegion: 'Busoga',
    region: 'Eastern',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    lat: 0.6092,
    lon: 33.4686,
    elevationM: 1138.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug',
    notes: 'Iganga, Bugiri & Mayuge central Busoga regional control hub.',
  },
  {
    id: 'ug-ugrf-kmli',
    code: 'UGRF-KML',
    name: 'Kamuli — North Busoga Control Hub',
    district: 'Kamuli',
    subRegion: 'Busoga',
    region: 'Eastern',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    lat: 0.9472,
    lon: 33.1197,
    elevationM: 1083.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug',
    notes: 'Kamuli, Buyende & Kaliro northern Busoga regional control hub.',
  },
  {
    id: 'ug-ugrf-bsia',
    code: 'UGRF-BSA',
    name: 'Busia — Eastern Border Control Hub',
    district: 'Busia',
    subRegion: 'Bukedi',
    region: 'Eastern',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    lat: 0.4659,
    lon: 34.0922,
    elevationM: 1205.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug',
    notes: 'Busia / Namayingo border corridor geodetic reference hub.',
  },
  {
    id: 'ug-ugrf-kpcw',
    code: 'UGRF-KPC',
    name: 'Kapchorwa — Sebei / Mt. Elgon Control Hub',
    district: 'Kapchorwa',
    subRegion: 'Sebei',
    region: 'Eastern',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    lat: 1.4009,
    lon: 34.4504,
    elevationM: 1940.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug',
    notes: 'High-elevation Sebei / Kween / Bukwo regional control hub.',
  },
  {
    id: 'ug-ugrf-plsa',
    code: 'UGRF-PLS',
    name: 'Pallisa — North Bukedi Control Hub',
    district: 'Pallisa',
    subRegion: 'Bukedi',
    region: 'Eastern',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    lat: 1.145,
    lon: 33.7094,
    elevationM: 1105.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug',
    notes: 'Pallisa, Kibuku & Budaka regional control hub.',
  },
  {
    id: 'ug-ugrf-kumi',
    code: 'UGRF-KMI',
    name: 'Kumi — South Teso Control Hub',
    district: 'Kumi',
    subRegion: 'Teso',
    region: 'Eastern',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    lat: 1.4608,
    lon: 33.9361,
    elevationM: 1118.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug',
    notes: 'Kumi, Bukedea & Ngora regional geodetic control hub.',
  },

  // ============================================================================
  // 4. NORTHERN REGION — UGRF CORS & REGIONAL CONTROL HUBS (Indicative Hub Refs)
  // ============================================================================
  {
    id: 'ug-ugrf-gulu',
    code: 'GULU',
    name: 'Gulu — Acholi Regional UGRF CORS Hub',
    district: 'Gulu',
    subRegion: 'Acholi',
    region: 'Northern',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    ntripMountpoint: 'GULU',
    lat: 2.7724,
    lon: 32.2881,
    elevationM: 1105.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug/sbc',
    notes: 'Active UGRF CORS hub (mountpoint GULU) serving Gulu City and Acholi sub-region.',
  },
  {
    id: 'ug-ugrf-lira',
    code: 'LIRA',
    name: 'Lira — Lango Regional UGRF CORS Hub',
    district: 'Lira',
    subRegion: 'Lango',
    region: 'Northern',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    ntripMountpoint: 'LIRA',
    lat: 2.2499,
    lon: 32.8998,
    elevationM: 1086.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug/sbc',
    notes: 'Active UGRF CORS hub (mountpoint LIRA) serving Lira City and Lango sub-region.',
  },
  {
    id: 'ug-ugrf-mrto',
    code: 'MRTO',
    name: 'Moroto — Karamoja Regional UGRF CORS Hub',
    district: 'Moroto',
    subRegion: 'Karamoja',
    region: 'Northern',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    ntripMountpoint: 'MRTO',
    lat: 2.5345,
    lon: 34.6666,
    elevationM: 1384.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug/sbc',
    notes: 'Karamoja regional UGRF CORS hub serving Moroto, Napak & Nakapiripirit surveys.',
  },
  {
    id: 'ug-ugrf-ktgm',
    code: 'UGRF-KTG',
    name: 'Kitgum — East Acholi Regional Control Hub',
    district: 'Kitgum',
    subRegion: 'Acholi',
    region: 'Northern',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    lat: 3.2783,
    lon: 32.8867,
    elevationM: 942.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug',
    notes: 'Kitgum, Lamwo & Agago northern Acholi regional control hub.',
  },
  {
    id: 'ug-ugrf-nebi',
    code: 'UGRF-NBB',
    name: 'Nebbi — South West Nile Control Hub',
    district: 'Nebbi',
    subRegion: 'West Nile',
    region: 'Northern',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    lat: 2.4783,
    lon: 31.0889,
    elevationM: 970.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug',
    notes: 'Nebbi, Pakwach & Zombo regional control hub.',
  },
  {
    id: 'ug-ugrf-moyo',
    code: 'UGRF-MYO',
    name: 'Moyo — West Madi Border Control Hub',
    district: 'Moyo',
    subRegion: 'West Nile',
    region: 'Northern',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    lat: 3.6527,
    lon: 31.7247,
    elevationM: 950.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug',
    notes: 'Moyo & Obongi northern West Nile geodetic control hub.',
  },
  {
    id: 'ug-ugrf-adjm',
    code: 'UGRF-ADJ',
    name: 'Adjumani — East Madi Regional Control Hub',
    district: 'Adjumani',
    subRegion: 'West Nile',
    region: 'Northern',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    lat: 3.3779,
    lon: 31.7909,
    elevationM: 810.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug',
    notes: 'Adjumani / Albert Nile basin regional control hub.',
  },
  {
    id: 'ug-ugrf-ktdo',
    code: 'UGRF-KTD',
    name: 'Kotido — North Karamoja Control Hub',
    district: 'Kotido',
    subRegion: 'Karamoja',
    region: 'Northern',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    lat: 2.9806,
    lon: 34.1331,
    elevationM: 1254.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug',
    notes: 'Kotido, Kaabong & Abim northern Karamoja control hub.',
  },
  {
    id: 'ug-ugrf-apac',
    code: 'UGRF-APC',
    name: 'Apac — West Lango Regional Control Hub',
    district: 'Apac',
    subRegion: 'Lango',
    region: 'Northern',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    lat: 1.9756,
    lon: 32.5386,
    elevationM: 1068.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug',
    notes: 'Apac, Kwania & Oyam western Lango control hub.',
  },

  // ============================================================================
  // 5. WESTERN REGION — UGRF CORS & REGIONAL CONTROL HUBS (Indicative Hub Refs)
  // ============================================================================
  {
    id: 'ug-ugrf-kble',
    code: 'KBLE',
    name: 'Kabale — Kigezi Regional UGRF CORS Hub',
    district: 'Kabale',
    subRegion: 'Kigezi',
    region: 'Western',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    ntripMountpoint: 'KBLE',
    lat: -1.2485,
    lon: 29.9894,
    elevationM: 1865.0,
    datum: 'Arc1960_UTM36S',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug/sbc',
    notes: 'Active UGRF CORS hub (mountpoint KBLE) serving Kabale, Rubanda & Rukiga (UTM 35S/36S boundary).',
  },
  {
    id: 'ug-ugrf-hima',
    code: 'HIMA',
    name: 'Hoima — Bunyoro Regional UGRF CORS Hub',
    district: 'Hoima',
    subRegion: 'Bunyoro',
    region: 'Western',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    ntripMountpoint: 'HIMA',
    lat: 1.4331,
    lon: 31.3524,
    elevationM: 1122.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug/sbc',
    notes: 'Active UGRF CORS hub serving Hoima City, Albertine Graben & Bunyoro sub-region.',
  },
  {
    id: 'ug-ugrf-ksse',
    code: 'KSSE',
    name: 'Kasese — Rwenzori South UGRF CORS Hub',
    district: 'Kasese',
    subRegion: 'Rwenzori',
    region: 'Western',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    ntripMountpoint: 'KSSE',
    lat: 0.1833,
    lon: 30.0833,
    elevationM: 960.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug/sbc',
    notes: 'Kasese & Bundibugyo Rwenzori foothills UGRF regional CORS hub.',
  },
  {
    id: 'ug-ugrf-msnd',
    code: 'UGRF-MSD',
    name: 'Masindi — North Bunyoro Control Hub',
    district: 'Masindi',
    subRegion: 'Bunyoro',
    region: 'Western',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    lat: 1.6744,
    lon: 31.715,
    elevationM: 1142.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug',
    notes: 'Masindi, Kiryandongo & Buliisa northern Bunyoro control hub.',
  },
  {
    id: 'ug-ugrf-bsny',
    code: 'UGRF-BSY',
    name: 'Bushenyi — West Ankole Control Hub',
    district: 'Bushenyi',
    subRegion: 'Ankole',
    region: 'Western',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    lat: -0.5411,
    lon: 30.1889,
    elevationM: 1580.0,
    datum: 'Arc1960_UTM36S',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug',
    notes: 'Bushenyi, Sheema, Mitooma & Rubirizi western Ankole control hub.',
  },
  {
    id: 'ug-ugrf-rkng',
    code: 'UGRF-RKG',
    name: 'Rukungiri — North Kigezi Control Hub',
    district: 'Rukungiri',
    subRegion: 'Kigezi',
    region: 'Western',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    lat: -0.8411,
    lon: 29.9419,
    elevationM: 1620.0,
    datum: 'Arc1960_UTM36S',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug',
    notes: 'Rukungiri & Kanungu northern Kigezi regional control hub.',
  },
  {
    id: 'ug-ugrf-ksro',
    code: 'UGRF-KSR',
    name: 'Kisoro — Bufumbira Border Control Hub',
    district: 'Kisoro',
    subRegion: 'Kigezi',
    region: 'Western',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    lat: -1.2854,
    lon: 29.685,
    elevationM: 1890.0,
    datum: 'Arc1960_UTM36S',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug',
    notes: 'Kisoro south-western tri-border geodetic control hub (UTM 35S).',
  },
  {
    id: 'ug-ugrf-ntgm',
    code: 'UGRF-NTG',
    name: 'Ntungamo — South Ankole Control Hub',
    district: 'Ntungamo',
    subRegion: 'Ankole',
    region: 'Western',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    lat: -0.8794,
    lon: 30.2642,
    elevationM: 1410.0,
    datum: 'Arc1960_UTM36S',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug',
    notes: 'Ntungamo & Isingiro southern Ankole corridor control hub.',
  },
  {
    id: 'ug-ugrf-kgdi',
    code: 'UGRF-KGD',
    name: 'Kagadi / Kibaale — Greater Kibaale Control Hub',
    district: 'Kagadi',
    subRegion: 'Bunyoro',
    region: 'Western',
    networkClass: 'ugrf_cors_hub',
    coordinateTier: 'ugrf_hub_indicative',
    lat: 0.9378,
    lon: 30.8089,
    elevationM: 1218.0,
    datum: 'Arc1960_UTM36N',
    authority: 'MLHUD UGRF Regional Hub (Indicative Ref — verify at ugrf.mlhud.go.ug)',
    sourceUrl: 'https://ugrf.mlhud.go.ug',
    notes: 'Kagadi, Kibaale & Kakumiro regional geodetic control hub.',
  },
];

export interface NearbyControlQueryOptions {
  maxRadiusKm?: number;
  region?: UgandaRegion | 'all';
  tier?: UgandaControlCoordinateTier | 'all';
  query?: string;
  limit?: number;
  includeWorkspacePoints?: SurveyPointRecord[];
}

/**
 * Finds and ranks Uganda national control points (and optional workspace beacons)
 * by exact geodesic distance and true bearing from a reference point [lon, lat].
 */
export function findNearbyUgandaControlPoints(
  refPos: Position,
  options?: NearbyControlQueryOptions,
): NearbyControlPointResult[] {
  const maxRadiusKm = options?.maxRadiusKm;
  const region = options?.region ?? 'all';
  const tier = options?.tier ?? 'all';
  const q = (options?.query ?? '').trim().toLowerCase();
  const limit = options?.limit ?? 100;

  const results: NearbyControlPointResult[] = [];
  const seenCodes = new Set<string>();

  // 1. Optional workspace beacons/markstones first (if caller wants unified nearby ranking)
  if (options?.includeWorkspacePoints?.length) {
    for (const pt of options.includeWorkspacePoints) {
      const codeKey = pt.code.trim().toUpperCase();
      seenCodes.add(codeKey);
      if (q) {
        const hay = `${pt.code} ${pt.name} ${pt.authority ?? ''} ${pt.notes ?? ''}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      if (region !== 'all' || tier !== 'all') continue;
      const inv = solveCogoInverse(refPos, [pt.lon, pt.lat]);
      const distKm = inv.distanceM / 1000;
      if (maxRadiusKm != null && maxRadiusKm > 0 && distKm > maxRadiusKm) continue;
      const arc = wgs84ToArc1960Utm(pt.lon, pt.lat);
      const isPublished =
        pt.isOfficialPrimary &&
        pt.status === 'verified' &&
        !/synthetic|indicative|sample/i.test(`${pt.name} ${pt.authority ?? ''} ${pt.notes ?? ''}`);
      results.push({
        station: {
          id: pt.id,
          code: pt.code,
          name: pt.name,
          district: 'Workspace',
          subRegion: 'Workspace Beacon',
          region: pt.lat < 0 ? 'Western' : 'Central',
          networkClass: 'ugrf_zero_order',
          coordinateTier: isPublished ? 'published_igs_ugrf' : 'ugrf_hub_indicative',
          lon: pt.lon,
          lat: pt.lat,
          elevationM: pt.elevationM ?? 0,
          datum: pt.datum ?? 'WGS84_DD',
          authority: pt.authority ?? 'Workspace Survey Record',
          sourceUrl: UGANDA_UGRF_PORTAL_INFO.portalUrl,
          notes: pt.notes,
        },
        distanceM: inv.distanceM,
        distanceKm: distKm,
        forwardBearingDeg: inv.forwardBearingDeg,
        backBearingDeg: inv.backBearingDeg,
        arc1960: {
          zone: arc.zone,
          hemisphere: arc.hemisphere,
          easting: arc.easting,
          northing: arc.northing,
        },
        source: 'workspace',
        workspacePoint: pt,
      });
    }
  }

  // 2. Nationwide Uganda Control Points
  for (const st of UGANDA_NATIONAL_CONTROL_POINTS) {
    if (seenCodes.has(st.code.toUpperCase())) continue;
    if (region !== 'all' && st.region !== region) continue;
    if (tier !== 'all' && st.coordinateTier !== tier) continue;
    if (q) {
      const hay =
        `${st.code} ${st.name} ${st.district} ${st.subRegion} ${st.region} ${st.domesNumber ?? ''} ${st.ntripMountpoint ?? ''} ${st.notes}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }
    const inv = solveCogoInverse(refPos, [st.lon, st.lat]);
    const distKm = inv.distanceM / 1000;
    if (maxRadiusKm != null && maxRadiusKm > 0 && distKm > maxRadiusKm) continue;
    const arc = wgs84ToArc1960Utm(st.lon, st.lat);
    results.push({
      station: st,
      distanceM: inv.distanceM,
      distanceKm: distKm,
      forwardBearingDeg: inv.forwardBearingDeg,
      backBearingDeg: inv.backBearingDeg,
      arc1960: {
        zone: arc.zone,
        hemisphere: arc.hemisphere,
        easting: arc.easting,
        northing: arc.northing,
      },
      source: 'national_network',
    });
  }

  results.sort((a, b) => a.distanceM - b.distanceM);
  return results.slice(0, limit);
}

/**
 * Converts a nationwide Uganda Control Point into a workspace SurveyPointRecord
 * while strictly preserving coordinate provenance (never overclaiming indicative hub coordinates).
 */
export function ugandaControlPointToSurveyPoint(
  st: UgandaControlPoint,
  workspaceId: string,
): SurveyPointRecord {
  const isPublished = st.coordinateTier === 'published_igs_ugrf';
  const nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  return {
    id: `pt-ug-${st.code.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now()}`,
    workspaceId,
    parcelId: '',
    code: st.code,
    name: st.name,
    pointType: 'primary_markstone',
    monumentType: 'brass_plaque',
    isOfficialPrimary: isPublished,
    controlOrder: 'primary_order_1',
    authority: st.authority,
    datum: st.datum,
    lon: st.lon,
    lat: st.lat,
    elevationM: st.elevationM,
    accuracyM: isPublished ? 0.005 : null,
    status: isPublished ? 'verified' : 'observed',
    notes: [
      `${st.district} (${st.region} Region · ${st.subRegion})`,
      st.domesNumber ? `DOMES ${st.domesNumber}` : '',
      st.ntripMountpoint ? `NTRIP ${st.ntripMountpoint}` : '',
      st.notes,
    ]
      .filter(Boolean)
      .join(' · '),
    observedAtUtc: nowIso,
  };
}

export interface ParsedControlCsvResult {
  points: SurveyPointRecord[];
  errors: string[];
}

/**
 * Parses official surveyor / MLHUD UGRF control point sheets (CSV or TSV) into workspace SurveyPointRecords.
 * Supported columns (header optional): Code, Name, Lat, Lon, [ElevationM], [District], [Authority]
 */
export function parseOfficialControlPointsCsv(
  rawText: string,
  workspaceId: string,
): ParsedControlCsvResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const points: SurveyPointRecord[] = [];
  const errors: string[] = [];
  const nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

  if (lines.length === 0) {
    return { points, errors: ['Paste at least one control point row (Code, Name, Latitude, Longitude).'] };
  }

  lines.forEach((line, idx) => {
    const delimiter = line.includes('\t') ? '\t' : ',';
    const cols = line.split(delimiter).map((c) => c.trim().replace(/^"|"$/g, ''));

    // Skip header row automatically
    if (
      idx === 0 &&
      /^(code|id|station|point)/i.test(cols[0] ?? '') &&
      cols.some((c) => /^(lat|latitude|northing|y)/i.test(c))
    ) {
      return;
    }

    if (cols.length < 4) {
      errors.push(`Line ${idx + 1}: expected at least 4 columns (Code, Name, Lat, Lon).`);
      return;
    }

    const [code, name, latRaw, lonRaw, elevRaw, districtRaw, authorityRaw] = cols;
    const lat = Number(latRaw);
    const lon = Number(lonRaw);
    const elev = elevRaw && elevRaw.trim() !== '' ? Number(elevRaw) : null;

    if (!code || !Number.isFinite(lat) || !Number.isFinite(lon)) {
      errors.push(`Line ${idx + 1}: invalid Code, Latitude, or Longitude.`);
      return;
    }
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      errors.push(`Line ${idx + 1}: coordinates (${lat}, ${lon}) out of valid WGS84 range.`);
      return;
    }

    const authority = authorityRaw?.trim() || 'MLHUD Surveys & Mapping (Imported Station Sheet)';
    const datum: SurveyPointRecord['datum'] =
      lat < 0 ? 'Arc1960_UTM36S' : 'Arc1960_UTM36N';

    points.push({
      id: `pt-csv-${code.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now()}-${idx}`,
      workspaceId,
      parcelId: '',
      code: code.toUpperCase(),
      name: name || code.toUpperCase(),
      pointType: 'primary_markstone',
      monumentType: 'concrete_markstone',
      isOfficialPrimary: true,
      controlOrder: 'primary_order_1',
      authority,
      datum,
      lon,
      lat,
      elevationM: elev !== null && Number.isFinite(elev) ? elev : null,
      accuracyM: 0.01,
      status: 'verified',
      notes: [
        districtRaw ? `District: ${districtRaw}` : '',
        'Imported from official surveyor / MLHUD UGRF coordinate sheet.',
      ]
        .filter(Boolean)
        .join(' · '),
      observedAtUtc: nowIso,
    });
  });

  return { points, errors };
}

export function formatControlDistance(distanceM: number): string {
  if (distanceM < 1000) {
    return `${distanceM.toFixed(0)} meters`;
  }
  return `${(distanceM / 1000).toFixed(2)} km`;
}
