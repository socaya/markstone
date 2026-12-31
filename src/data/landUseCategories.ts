export type LandUseGroupId =
  | 'residential'
  | 'commercial_mixed'
  | 'industrial_logistics'
  | 'agriculture_rural'
  | 'institutional_civic'
  | 'recreation_environment'
  | 'transport_special';

export type LandUseCategoryId =
  // Residential & Housing
  | 'residential'
  | 'residential_low_density'
  | 'residential_medium_density'
  | 'residential_high_density'
  | 'informal_settlement'
  // Commercial, Retail & Mixed Use
  | 'commercial'
  | 'mixed_use'
  | 'offices'
  | 'markets'
  | 'hospitality_tourism'
  // Industrial, Logistics & Extraction
  | 'industrial'
  | 'warehousing_logistics'
  | 'mining_extraction'
  // Agriculture, Rural & Natural Production
  | 'agricultural'
  | 'pastoral_livestock'
  | 'aquaculture'
  | 'forestry'
  | 'customary_communal'
  // Institutional, Civic & Community
  | 'institutional'
  | 'education'
  | 'health'
  | 'government_civic'
  | 'community_religious'
  | 'cultural_heritage'
  | 'cemeteries'
  // Recreation, Open Space & Environment
  | 'recreation_sport'
  | 'public_open_space'
  | 'water_bodies'
  | 'wetlands'
  | 'conservation'
  | 'hazard_areas'
  // Transport, Infrastructure & Special Zones
  | 'transport_corridors'
  | 'utilities_infrastructure'
  | 'waste_management'
  | 'special_planning_zone'
  | 'vacant'
  | 'reserved'
  | 'unclassified';

export interface LandUseCategoryDefinition {
  id: LandUseCategoryId;
  catalogueCode: string;
  label: string;
  shortLabel: string;
  groupId: LandUseGroupId;
  groupLabel: string;
  description: string;
}

export interface LandUseGroupDefinition {
  id: LandUseGroupId;
  label: string;
  codeRange: string;
  summary: string;
  categories: LandUseCategoryDefinition[];
}

export const LAND_USE_CATEGORIES: readonly LandUseCategoryDefinition[] = [
  // 1. Residential & Housing
  {
    id: 'residential',
    catalogueCode: 'LU01',
    label: 'Residential (General)',
    shortLabel: 'Residential',
    groupId: 'residential',
    groupLabel: 'Residential & Housing',
    description: 'General residential plots, family homesteads, and planned urban housing.',
  },
  {
    id: 'residential_low_density',
    catalogueCode: 'LU01-L',
    label: 'Residential — Low Density / Estate',
    shortLabel: 'Low-Density Residential',
    groupId: 'residential',
    groupLabel: 'Residential & Housing',
    description: 'Large single-family residential estates (typically ≥ 100×100 ft or quarter-acre).',
  },
  {
    id: 'residential_medium_density',
    catalogueCode: 'LU01-M',
    label: 'Residential — Medium Density / Urban Plot',
    shortLabel: 'Medium-Density Residential',
    groupId: 'residential',
    groupLabel: 'Residential & Housing',
    description: 'Standard urban residential subdivisions such as 50×100 ft serviced plots.',
  },
  {
    id: 'residential_high_density',
    catalogueCode: 'LU01-H',
    label: 'Residential — High Density / Apartments',
    shortLabel: 'High-Density Residential',
    groupId: 'residential',
    groupLabel: 'Residential & Housing',
    description: 'Multi-storey apartments, townhouses, and high-density urban housing blocks.',
  },
  {
    id: 'informal_settlement',
    catalogueCode: 'LU01-U',
    label: 'Informal / Upgrading Settlement',
    shortLabel: 'Informal Settlement',
    groupId: 'residential',
    groupLabel: 'Residential & Housing',
    description: 'Unplanned or peri-urban settlements designated for regularisation and upgrading.',
  },

  // 2. Commercial, Retail & Mixed Use
  {
    id: 'commercial',
    catalogueCode: 'LU02',
    label: 'Commercial & Retail',
    shortLabel: 'Commercial & Retail',
    groupId: 'commercial_mixed',
    groupLabel: 'Commercial, Retail & Mixed Use',
    description: 'Retail arcades, shopping centres, fuel stations, banks, and town-centre trading plots.',
  },
  {
    id: 'mixed_use',
    catalogueCode: 'LU03',
    label: 'Mixed Use (Commercial + Residential)',
    shortLabel: 'Mixed Use',
    groupId: 'commercial_mixed',
    groupLabel: 'Commercial, Retail & Mixed Use',
    description: 'Integrated ground-floor commercial frontage with upper-floor residences or offices.',
  },
  {
    id: 'offices',
    catalogueCode: 'LU04',
    label: 'Offices & Business Parks',
    shortLabel: 'Offices',
    groupId: 'commercial_mixed',
    groupLabel: 'Commercial, Retail & Mixed Use',
    description: 'Corporate headquarters, professional chambers, and administrative office parks.',
  },
  {
    id: 'markets',
    catalogueCode: 'LU05',
    label: 'Markets & Trading Centres',
    shortLabel: 'Markets',
    groupId: 'commercial_mixed',
    groupLabel: 'Commercial, Retail & Mixed Use',
    description: 'Municipal fresh produce markets, rural trading centres, and auction yards.',
  },
  {
    id: 'hospitality_tourism',
    catalogueCode: 'LU06',
    label: 'Hospitality, Hotels & Tourism',
    shortLabel: 'Hospitality & Tourism',
    groupId: 'commercial_mixed',
    groupLabel: 'Commercial, Retail & Mixed Use',
    description: 'Hotels, eco-lodges, resorts, conference venues, and tourism camps.',
  },

  // 3. Industrial, Logistics & Extraction
  {
    id: 'industrial',
    catalogueCode: 'LU07',
    label: 'Industrial & Manufacturing',
    shortLabel: 'Industrial',
    groupId: 'industrial_logistics',
    groupLabel: 'Industrial, Logistics & Extraction',
    description: 'Light and heavy manufacturing plants, agro-processing factories, and workshops.',
  },
  {
    id: 'warehousing_logistics',
    catalogueCode: 'LU08',
    label: 'Warehousing, Depots & Logistics',
    shortLabel: 'Warehousing & Logistics',
    groupId: 'industrial_logistics',
    groupLabel: 'Industrial, Logistics & Extraction',
    description: 'Inland container depots, cold chains, freight yards, and distribution warehouses.',
  },
  {
    id: 'mining_extraction',
    catalogueCode: 'LU12',
    label: 'Mining, Quarrying & Extraction',
    shortLabel: 'Mining & Quarry',
    groupId: 'industrial_logistics',
    groupLabel: 'Industrial, Logistics & Extraction',
    description: 'Stone quarries, sand mines, clay pits, and licensed mineral extraction concessions.',
  },

  // 4. Agriculture, Rural & Natural Production
  {
    id: 'agricultural',
    catalogueCode: 'LU09',
    label: 'Agriculture & Crop Farming',
    shortLabel: 'Agricultural',
    groupId: 'agriculture_rural',
    groupLabel: 'Agriculture, Rural & Natural Production',
    description: 'Arable crop farms, terraced highland plots, coffee/tea estates, and orchards.',
  },
  {
    id: 'pastoral_livestock',
    catalogueCode: 'LU09-P',
    label: 'Pastoral, Ranching & Livestock',
    shortLabel: 'Pastoral & Livestock',
    groupId: 'agriculture_rural',
    groupLabel: 'Agriculture, Rural & Natural Production',
    description: 'Dairy farms, cattle ranches, paddocks, and managed grazing corridors.',
  },
  {
    id: 'aquaculture',
    catalogueCode: 'LU10',
    label: 'Aquaculture & Fisheries',
    shortLabel: 'Aquaculture',
    groupId: 'agriculture_rural',
    groupLabel: 'Agriculture, Rural & Natural Production',
    description: 'Fish ponds, landing sites, hatcheries, and lakeside aquaculture farms.',
  },
  {
    id: 'forestry',
    catalogueCode: 'LU11',
    label: 'Forestry & Timber Plantation',
    shortLabel: 'Forestry',
    groupId: 'agriculture_rural',
    groupLabel: 'Agriculture, Rural & Natural Production',
    description: 'Commercial eucalyptus/pine woodlots and managed agroforestry estates.',
  },
  {
    id: 'customary_communal',
    catalogueCode: 'LU09-C',
    label: 'Customary / Communal Land',
    shortLabel: 'Customary Communal',
    groupId: 'agriculture_rural',
    groupLabel: 'Agriculture, Rural & Natural Production',
    description: 'Clan, family, or community land held under customary tenure and CCO registers.',
  },

  // 5. Institutional, Civic & Community
  {
    id: 'institutional',
    catalogueCode: 'LU15',
    label: 'Institutional (General)',
    shortLabel: 'Institutional',
    groupId: 'institutional_civic',
    groupLabel: 'Institutional, Civic & Community',
    description: 'General public, non-profit, and institutional campuses.',
  },
  {
    id: 'education',
    catalogueCode: 'LU13',
    label: 'Education (Schools & Universities)',
    shortLabel: 'Education',
    groupId: 'institutional_civic',
    groupLabel: 'Institutional, Civic & Community',
    description: 'Primary/secondary schools, vocational institutes, and university campuses.',
  },
  {
    id: 'health',
    catalogueCode: 'LU14',
    label: 'Health Facilities & Hospitals',
    shortLabel: 'Health',
    groupId: 'institutional_civic',
    groupLabel: 'Institutional, Civic & Community',
    description: 'Referral hospitals, health centres, clinics, and medical research campuses.',
  },
  {
    id: 'government_civic',
    catalogueCode: 'LU15-G',
    label: 'Government, Civic & Security',
    shortLabel: 'Government & Civic',
    groupId: 'institutional_civic',
    groupLabel: 'Institutional, Civic & Community',
    description: 'District headquarters, courts, police stations, and civic administrative reserves.',
  },
  {
    id: 'community_religious',
    catalogueCode: 'LU16',
    label: 'Community & Religious Sites',
    shortLabel: 'Community & Religious',
    groupId: 'institutional_civic',
    groupLabel: 'Institutional, Civic & Community',
    description: 'Churches, mosques, community halls, and cooperative association grounds.',
  },
  {
    id: 'cultural_heritage',
    catalogueCode: 'LU17',
    label: 'Cultural & Heritage Sites',
    shortLabel: 'Cultural & Heritage',
    groupId: 'institutional_civic',
    groupLabel: 'Institutional, Civic & Community',
    description: 'Protected royal tombs, monuments, museums, and archaeological heritage reserves.',
  },
  {
    id: 'cemeteries',
    catalogueCode: 'LU23',
    label: 'Cemeteries & Burial Grounds',
    shortLabel: 'Cemeteries',
    groupId: 'institutional_civic',
    groupLabel: 'Institutional, Civic & Community',
    description: 'Public cemeteries, memorial parks, and designated family burial grounds.',
  },

  // 6. Recreation, Open Space & Environment
  {
    id: 'recreation_sport',
    catalogueCode: 'LU18',
    label: 'Recreation, Parks & Sport',
    shortLabel: 'Recreation & Sport',
    groupId: 'recreation_environment',
    groupLabel: 'Recreation, Open Space & Environment',
    description: 'Stadiums, community playing fields, golf courses, and leisure parks.',
  },
  {
    id: 'public_open_space',
    catalogueCode: 'LU19',
    label: 'Public Open Space & Green Belts',
    shortLabel: 'Public Open Space',
    groupId: 'recreation_environment',
    groupLabel: 'Recreation, Open Space & Environment',
    description: 'Subdivision green space allocations, urban squares, and landscape buffers.',
  },
  {
    id: 'water_bodies',
    catalogueCode: 'LU24',
    label: 'Water Bodies & Shorelines',
    shortLabel: 'Water Bodies',
    groupId: 'recreation_environment',
    groupLabel: 'Recreation, Open Space & Environment',
    description: 'Lakeshore buffers (200 m statutory setback), rivers, dams, and valley reservoirs.',
  },
  {
    id: 'wetlands',
    catalogueCode: 'LU25',
    label: 'Wetlands & Papyrus Swamps',
    shortLabel: 'Wetlands',
    groupId: 'recreation_environment',
    groupLabel: 'Recreation, Open Space & Environment',
    description: 'Protected seasonal and permanent wetlands requiring NEMA environmental buffers.',
  },
  {
    id: 'conservation',
    catalogueCode: 'LU26',
    label: 'Conservation & Forest Reserve',
    shortLabel: 'Conservation',
    groupId: 'recreation_environment',
    groupLabel: 'Recreation, Open Space & Environment',
    description: 'Central forest reserves, wildlife sanctuaries, and ecological catchment zones.',
  },
  {
    id: 'hazard_areas',
    catalogueCode: 'LU27',
    label: 'Hazard Areas (Floodplain / Steep Slope)',
    shortLabel: 'Hazard Area',
    groupId: 'recreation_environment',
    groupLabel: 'Recreation, Open Space & Environment',
    description: 'Flood-prone drainage channels, landslide-prone ridges, and restricted terrain.',
  },

  // 7. Transport, Infrastructure & Special Zones
  {
    id: 'transport_corridors',
    catalogueCode: 'LU20',
    label: 'Transport, Road Reserves & Rail',
    shortLabel: 'Transport & Roads',
    groupId: 'transport_special',
    groupLabel: 'Transport, Infrastructure & Special Zones',
    description: 'Highway reserves, subdivision access roads, bus parks, airstrips, and railway corridors.',
  },
  {
    id: 'utilities_infrastructure',
    catalogueCode: 'LU21',
    label: 'Utilities, Power Wayleaves & Telecoms',
    shortLabel: 'Utilities & Wayleaves',
    groupId: 'transport_special',
    groupLabel: 'Transport, Infrastructure & Special Zones',
    description: 'High-voltage transmission wayleaves, water treatment plants, substations, and masts.',
  },
  {
    id: 'waste_management',
    catalogueCode: 'LU22',
    label: 'Waste Management & Sanitation',
    shortLabel: 'Waste Management',
    groupId: 'transport_special',
    groupLabel: 'Transport, Infrastructure & Special Zones',
    description: 'Engineered landfills, recycling depots, and faecal sludge treatment sites.',
  },
  {
    id: 'special_planning_zone',
    catalogueCode: 'LU28',
    label: 'Special Planning / Industrial Park Zone',
    shortLabel: 'Special Planning Zone',
    groupId: 'transport_special',
    groupLabel: 'Transport, Infrastructure & Special Zones',
    description: 'Gazetted free trade zones, special economic corridors, and master-planned new towns.',
  },
  {
    id: 'vacant',
    catalogueCode: 'LU29',
    label: 'Vacant / Undeveloped Land',
    shortLabel: 'Vacant',
    groupId: 'transport_special',
    groupLabel: 'Transport, Infrastructure & Special Zones',
    description: 'Cleared or fallow surveyed parcels awaiting approved development.',
  },
  {
    id: 'reserved',
    catalogueCode: 'LU30',
    label: 'Reserved / Statutory Holding',
    shortLabel: 'Reserved',
    groupId: 'transport_special',
    groupLabel: 'Transport, Infrastructure & Special Zones',
    description: 'Land reserved for future public infrastructure, acquisition, or statutory planning.',
  },
  {
    id: 'unclassified',
    catalogueCode: 'LU31',
    label: 'Unclassified / Pending Zoning',
    shortLabel: 'Unclassified',
    groupId: 'transport_special',
    groupLabel: 'Transport, Infrastructure & Special Zones',
    description: 'Parcels not yet mapped to an official physical planning scheme.',
  },
];

const GROUP_META: readonly {
  id: LandUseGroupId;
  label: string;
  codeRange: string;
  summary: string;
}[] = [
  {
    id: 'residential',
    label: 'Residential & Housing',
    codeRange: 'LU01',
    summary: 'Low, medium, and high-density estates, serviced 50×100 ft plots, and upgrading settlements.',
  },
  {
    id: 'commercial_mixed',
    label: 'Commercial, Retail & Mixed Use',
    codeRange: 'LU02–LU06',
    summary: 'Town-centre commercial blocks, mixed-use corridors, offices, markets, and hospitality.',
  },
  {
    id: 'industrial_logistics',
    label: 'Industrial, Logistics & Extraction',
    codeRange: 'LU07–LU08, LU12',
    summary: 'Manufacturing plants, agro-processing zones, logistics depots, and quarry concessions.',
  },
  {
    id: 'agriculture_rural',
    label: 'Agriculture, Forestry & Customary',
    codeRange: 'LU09–LU11',
    summary: 'Crop farms, pastoral ranches, aquaculture, timber woodlots, and customary CCO estates.',
  },
  {
    id: 'institutional_civic',
    label: 'Institutional, Civic & Community',
    codeRange: 'LU13–LU17, LU23',
    summary: 'Schools, health facilities, civic offices, cultural heritage, religious sites, and cemeteries.',
  },
  {
    id: 'recreation_environment',
    label: 'Environment, Wetlands & Open Space',
    codeRange: 'LU18–LU19, LU24–LU27',
    summary: 'Parks, green belts, lakeshore buffers, NEMA wetlands, forest reserves, and hazard zones.',
  },
  {
    id: 'transport_special',
    label: 'Transport, Utilities & Special Zones',
    codeRange: 'LU20–LU22, LU28–LU31',
    summary: 'Road reserves, power wayleaves, sanitation plants, special economic zones, and reserved land.',
  },
];

export const LAND_USE_GROUPS: readonly LandUseGroupDefinition[] = GROUP_META.map((group) => ({
  ...group,
  categories: LAND_USE_CATEGORIES.filter((cat) => cat.groupId === group.id),
}));

const CATEGORY_MAP = new Map<string, LandUseCategoryDefinition>(
  LAND_USE_CATEGORIES.map((c) => [c.id, c])
);

export function getLandUseCategory(
  id?: string | null
): LandUseCategoryDefinition | undefined {
  if (!id) return undefined;
  return CATEGORY_MAP.get(id);
}

export function getLandUseLabel(id?: string | null): string {
  const found = getLandUseCategory(id);
  if (found) return `${found.catalogueCode} · ${found.label}`;
  if (!id) return '—';
  return id.replace(/_/g, ' ');
}

export function getLandUseShortLabel(id?: string | null): string {
  const found = getLandUseCategory(id);
  if (found) return found.shortLabel;
  if (!id) return 'Unclassified';
  return id.replace(/_/g, ' ');
}
