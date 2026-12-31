import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Compass,
  FolderOpen,
  LogIn,
  Menu,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import markstoneLeadSurveyor from '../assets/images/markstone_lead_surveyor_1798721544847.jpg';
import africanSurveyCrew from '../assets/images/african_survey_crew_gnss_1798721524670.jpg';
import geoSubdivisionAerial from '../assets/images/geo_subdivision_aerial_1798719747784.jpg';
import geoTopoDark from '../assets/images/geo_topo_dark_1798719748775.jpg';
import geoWaterfrontParcels from '../assets/images/geo_waterfront_parcels_1798719749560.jpg';
import { LAND_USE_CATEGORIES, LAND_USE_GROUPS } from '../data/landUseCategories';
import {
  CURRENCY_META,
  computePriceSummary,
  getActivePriceVersion,
  loadAuthoritativePackages,
  loadAuthoritativePriceVersions,
  subscribeCommercialCatalogue,
  type CommercialPackageDefinition,
  type PlanLaunchSelection,
  type PriceVersionRecord,
  type SupportedCurrency,
} from '../engine/commercialCatalogue';
import type { PublicPageId } from '../engine/navigationRouter';
import { isFirebaseAuthConfigured, signInWithGoogle } from '../lib/firebase';
import type { WorkspaceExperience } from '../types/parcel';
import { MarkstoneLogo } from './ui/MarkstoneLogo';

interface Props {
  user: User | null;
  activePage?: PublicPageId;
  darkTheme?: boolean;
  onToggleTheme?: () => void;
  onNavigatePage?: (page: PublicPageId) => void;
  onEnterWorkspace: (selection?: WorkspaceExperience | PlanLaunchSelection) => void;
  onOpenPortal: () => void;
}

interface HeroPreset {
  id: string;
  label: string;
  dims: string;
  areaM2: string;
  decimals: string;
  perimeterM: string;
  datum: string;
  standard: string;
}

const PAGE_BACKDROP: Record<
  PublicPageId,
  { src: string; alt: string; scrimClass: string; opacityClass: string; positionClass: string }
> = {
  home: {
    src: markstoneLeadSurveyor,
    alt: 'Chief land surveyor Stephen Ocaya operating an RTK GNSS rover and field controller in East African terraced highlands',
    scrimClass: 'from-[#191F24]/70 via-[#191F24]/48 to-[#191F24]/88',
    opacityClass: 'opacity-100',
    positionClass: 'object-[72%_20%]',
  },
  features: {
    src: geoSubdivisionAerial,
    alt: 'Top-down aerial view of planned residential land subdivisions and connected access roads',
    scrimClass: 'from-[#191F24]/88 via-[#191F24]/74 to-[#191F24]/94',
    opacityClass: 'opacity-90',
    positionClass: 'object-center',
  },
  solutions: {
    src: africanSurveyCrew,
    alt: 'East African land surveying team operating a robotic total station and RTK GNSS rover pole beside boundary stakes',
    scrimClass: 'from-[#191F24]/80 via-[#191F24]/64 to-[#191F24]/92',
    opacityClass: 'opacity-95',
    positionClass: 'object-[65%_22%]',
  },
  pricing: {
    src: geoTopoDark,
    alt: 'Charcoal topographic elevation contour lines rendered in burnt orange',
    scrimClass: 'from-[#191F24]/72 via-[#191F24]/64 to-[#191F24]/92',
    opacityClass: 'opacity-95',
    positionClass: 'object-center',
  },
  mobile: {
    src: africanSurveyCrew,
    alt: 'African field surveying team capturing parcel corner observations on terraced land with GNSS equipment',
    scrimClass: 'from-[#191F24]/82 via-[#191F24]/68 to-[#191F24]/94',
    opacityClass: 'opacity-95',
    positionClass: 'object-[65%_22%]',
  },
  enterprise: {
    src: geoTopoDark,
    alt: 'Dark charcoal topographic elevation network for regional enterprise geomatics',
    scrimClass: 'from-[#191F24]/76 via-[#191F24]/66 to-[#191F24]/94',
    opacityClass: 'opacity-95',
    positionClass: 'object-center',
  },
  signup: {
    src: geoWaterfrontParcels,
    alt: 'Aerial view of surveyed highland estates and road corridors along a dawn lakefront',
    scrimClass: 'from-[#191F24]/84 via-[#191F24]/70 to-[#191F24]/94',
    opacityClass: 'opacity-95',
    positionClass: 'object-center',
  },
  login: {
    src: markstoneLeadSurveyor,
    alt: 'Chief land surveyor operating an RTK GNSS rover overlooking terraced East African highlands',
    scrimClass: 'from-[#191F24]/80 via-[#191F24]/62 to-[#191F24]/92',
    opacityClass: 'opacity-95',
    positionClass: 'object-[72%_20%]',
  },
  contact: {
    src: geoWaterfrontParcels,
    alt: 'Highland estates and parcel corridors seen from above at dawn',
    scrimClass: 'from-[#191F24]/84 via-[#191F24]/72 to-[#191F24]/94',
    opacityClass: 'opacity-95',
    positionClass: 'object-center',
  },
  privacy: {
    src: geoTopoDark,
    alt: 'Charcoal topographic relief backdrop',
    scrimClass: 'from-[#191F24]/84 via-[#191F24]/78 to-[#191F24]/95',
    opacityClass: 'opacity-85',
    positionClass: 'object-center',
  },
  terms: {
    src: geoTopoDark,
    alt: 'Charcoal topographic relief backdrop',
    scrimClass: 'from-[#191F24]/84 via-[#191F24]/78 to-[#191F24]/95',
    opacityClass: 'opacity-85',
    positionClass: 'object-center',
  },
};

const HERO_PARCEL_PRESETS: readonly HeroPreset[] = [
  {
    id: 'ug-50x100',
    label: '50 × 100 ft',
    dims: '15.24 m × 30.48 m',
    areaM2: '464.52 m²',
    decimals: '11.48 decimals',
    perimeterM: '91.44 m',
    datum: 'Arc 1960 / UTM 36N',
    standard: 'East African urban residential plot',
  },
  {
    id: 'ug-100x100',
    label: '100 × 100 ft',
    dims: '30.48 m × 30.48 m',
    areaM2: '929.03 m²',
    decimals: '22.96 decimals',
    perimeterM: '121.92 m',
    datum: 'Arc 1960 / UTM 36N',
    standard: 'Quarter-acre titled residential parcel',
  },
  {
    id: 'ug-acre',
    label: '1.00 Acre',
    dims: '63.61 m × 63.61 m',
    areaM2: '4,046.86 m²',
    decimals: '100.00 decimals',
    perimeterM: '254.46 m',
    datum: 'WGS84 Karney Geodesic',
    standard: 'Subdivision parent block with road reserve',
  },
];

const TOP_NAV_ITEMS: Array<{ id: PublicPageId; label: string }> = [
  { id: 'features', label: 'Platform' },
  { id: 'solutions', label: 'Solutions' },
  { id: 'pricing', label: 'Pricing' },
  { id: 'mobile', label: 'Mobile' },
  { id: 'contact', label: 'Contact' },
];

const HOME_DESTINATIONS: Array<{ id: PublicPageId; title: string; summary: string }> = [
  {
    id: 'features',
    title: 'Platform',
    summary: 'Geodesic capture, COGO traverses, connected subdivisions & CAD/GIS exports.',
  },
  {
    id: 'solutions',
    title: 'Solutions',
    summary: 'Dedicated workflows for landowners, survey practices & regional agencies.',
  },
  {
    id: 'pricing',
    title: 'Pricing',
    summary: 'Live multi-currency packages managed centrally by Platform Admin.',
  },
  {
    id: 'mobile',
    title: 'Mobile Field',
    summary: 'Offline-first capture & shared Android/iOS boundary package architecture.',
  },
];

const PLATFORM_PILLARS = [
  {
    kicker: 'Field & Control',
    title: 'Geodesic capture & control points',
    detail:
      'Record immutable GNSS observations offline without mandatory login, lock surveyed vertices, and reference Uganda and global geodetic control stations across Arc 1960, UTM 35N–36N, and WGS84.',
    specs: 'Karney ellipsoid · Vertex locking · Overlap detection · Custom CSV control import',
  },
  {
    kicker: 'Satellite & Subdivision',
    title: 'Remote plotting & connected road planner',
    detail:
      'Digitise parcel boundaries directly over satellite imagery, mark access road reserves, and run connected-graph residential subdivisions guaranteeing legal road frontage for every generated lot.',
    specs: '50×100 ft & 100×100 ft presets · Road reserve validation · Batch parcel commit',
  },
  {
    kicker: 'Geodesy & CAD',
    title: 'COGO traverses, Bowditch & CAD export',
    detail:
      'Compute whole-circle bearings, interior angles, closures, and ellipsoid-exact areas. Export native ESRI Shapefiles (.zip with .prj), AutoCAD DXF drawings, KML, GeoJSON, and A4 print deed plans.',
    specs: 'ESRI Shapefile .zip · AutoCAD DXF · KML / GeoJSON · Printable A4 deed sheets',
  },
  {
    kicker: 'Practice & API',
    title: 'QA review, client portal & REST API v2',
    detail:
      'Manage clients, job cards, crew assignments, title dossiers, QA sign-off, and shareable read-only Client Portal links—backed by scoped Bearer API keys and HMAC-SHA256 webhooks.',
    specs: 'RBAC team seats · Title & proof vault · Scoped REST API · Signed webhooks',
  },
];

const SOLUTION_TRACKS = [
  {
    audience: 'Landowners & Private Estates',
    title: 'Personal offline-first parcel archive',
    summary:
      'Walk boundaries, measure acreage or decimals, log beacon photos, and keep a private local dossier on your device with no mandatory account, CRM overhead, or subscription wall.',
    cta: 'Start Personal Free',
    defaultPackage: 'personal' as CommercialPackageDefinition['code'],
  },
  {
    audience: 'Licensed Surveying Practices',
    title: 'Client-to-deliverable field operations',
    summary:
      'Assign crews to projects, adjust traverses, validate overlaps against neighbouring parcels and road reserves, approve revisions, and issue printable deed sheets, job cards, and invoices.',
    cta: 'Choose Survey Practice',
    defaultPackage: 'practice' as CommercialPackageDefinition['code'],
  },
  {
    audience: 'Developers & Cadastral Agencies',
    title: 'Multi-workspace estate governance',
    summary:
      'Isolate regional estates under role-based access control, stream signed boundary packages into GIS pipelines, and govern commercial tiers from a single Platform Operator Console.',
    cta: 'Configure Enterprise',
    defaultPackage: 'enterprise' as CommercialPackageDefinition['code'],
  },
];

export const PublicLandingSurface: React.FC<Props> = ({
  user,
  activePage: controlledPage,
  onNavigatePage,
  onEnterWorkspace,
  onOpenPortal,
}) => {
  const [internalPage, setInternalPage] = useState<PublicPageId>('home');
  const currentPage = controlledPage ?? internalPage;

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('annual');
  const [currency, setCurrency] = useState<SupportedCurrency>('USD');
  const [heroPresetId, setHeroPresetId] = useState<string>(HERO_PARCEL_PRESETS[0].id);

  // Live Platform Admin-driven commercial catalogue (packages + multi-currency tariffs)
  const [packages, setPackages] = useState<CommercialPackageDefinition[]>(() =>
    loadAuthoritativePackages()
  );
  const [priceVersions, setPriceVersions] = useState<PriceVersionRecord[]>(() =>
    loadAuthoritativePriceVersions()
  );

  // Plan-first onboarding state
  const [selectedPackageCode, setSelectedPackageCode] =
    useState<CommercialPackageDefinition['code']>('practice');
  const [workspaceNameInput, setWorkspaceNameInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Contact form state
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactOrg, setContactOrg] = useState('');
  const [contactTopic, setContactTopic] = useState<
    'practice-demo' | 'enterprise-deployment' | 'uganda-cadastre' | 'api-integration'
  >('practice-demo');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSubmitting, setContactSubmitting] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);
  const [contactResult, setContactResult] = useState<{
    referenceId: string;
    submittedAt: string;
  } | null>(null);

  // Live sync with Platform Admin package & price changes + backend /api/v1/catalogue
  useEffect(() => {
    const syncFromLocal = () => {
      setPackages(loadAuthoritativePackages());
      setPriceVersions(loadAuthoritativePriceVersions());
    };
    const unsubscribe = subscribeCommercialCatalogue(syncFromLocal);

    let active = true;
    fetch('/api/v1/catalogue')
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (data: {
          packages?: CommercialPackageDefinition[];
          priceVersions?: PriceVersionRecord[];
        } | null) => {
          if (!active || !data) return;
          const hasLocalPkgOverride =
            typeof localStorage !== 'undefined' &&
            Boolean(localStorage.getItem('markstone_authoritative_packages_v1'));
          const hasLocalPriceOverride =
            typeof localStorage !== 'undefined' &&
            Boolean(localStorage.getItem('markstone_authoritative_price_versions_v1'));

          if (data.packages?.length && !hasLocalPkgOverride) {
            setPackages(data.packages);
          }
          if (data.priceVersions?.length && !hasLocalPriceOverride) {
            setPriceVersions(data.priceVersions);
          }
        }
      )
      .catch(() => {});

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const activePackages = useMemo(() => packages.filter((p) => p.active), [packages]);

  useEffect(() => {
    if (activePackages.length > 0 && !activePackages.some((p) => p.code === selectedPackageCode)) {
      const preferred = activePackages.find((p) => p.featured) ?? activePackages[0];
      setSelectedPackageCode(preferred.code);
    }
  }, [activePackages, selectedPackageCode]);

  const selectedPackage = useMemo(
    () =>
      activePackages.find((p) => p.code === selectedPackageCode) ??
      activePackages.find((p) => p.featured) ??
      activePackages[0] ??
      packages[0],
    [activePackages, packages, selectedPackageCode]
  );

  const goPage = (page: PublicPageId) => {
    setMobileNavOpen(false);
    setAuthError(null);
    if (onNavigatePage) {
      onNavigatePage(page);
    } else {
      setInternalPage(page);
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const openPlanOnboarding = (packageCode: CommercialPackageDefinition['code']) => {
    setSelectedPackageCode(packageCode);
    goPage('signup');
  };

  const buildLaunchSelection = (pkg: CommercialPackageDefinition): PlanLaunchSelection => ({
    packageCode: pkg.code,
    workspaceExperience: pkg.workspaceExperience,
    billingCycle,
    currency,
    workspaceName: workspaceNameInput.trim() || undefined,
  });

  const handleSignInAndEnter = async (selection?: WorkspaceExperience | PlanLaunchSelection) => {
    setAuthError(null);
    if (!isFirebaseAuthConfigured) {
      setAuthError(
        'Cloud Google Sign-In is not configured on this deployment yet. You can resume or launch your offline-first workspace immediately with full local persistence.'
      );
      return;
    }
    setAuthBusy(true);
    try {
      await signInWithGoogle();
      onEnterWorkspace(selection);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Sign-in was cancelled or blocked by the browser.'
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactError(null);
    const cleanName = contactName.trim();
    const cleanEmail = contactEmail.trim();
    const cleanMessage = contactMessage.trim();
    if (cleanName.length < 2) {
      setContactError('Enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setContactError('Enter a valid email address.');
      return;
    }
    if (cleanMessage.length < 10) {
      setContactError('Include a brief summary of your surveying or deployment requirements.');
      return;
    }

    setContactSubmitting(true);
    try {
      const res = await fetch('/api/v1/public/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          email: cleanEmail,
          organisation: contactOrg.trim() || undefined,
          topic: contactTopic,
          message: cleanMessage,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        referenceId?: string;
        submittedAt?: string;
        error?: string;
      } | null;
      if (!res.ok || !data?.referenceId) {
        setContactError(data?.error || 'Could not submit inquiry right now. Please try again.');
      } else {
        setContactResult({
          referenceId: data.referenceId,
          submittedAt: data.submittedAt ?? new Date().toISOString(),
        });
        setContactMessage('');
      }
    } catch {
      setContactError('Network unavailable. Check your connection and try again.');
    } finally {
      setContactSubmitting(false);
    }
  };

  const activePreset =
    HERO_PARCEL_PRESETS.find((p) => p.id === heroPresetId) ?? HERO_PARCEL_PRESETS[0];

  const resolvePriceDisplay = (pkg: CommercialPackageDefinition) => {
    const pv =
      getActivePriceVersion(priceVersions, pkg.code, currency) ??
      getActivePriceVersion(priceVersions, pkg.code, 'USD');
    if (!pv) {
      return {
        primary: 'Custom',
        subline: 'Regional volume & agency terms',
        savings: null as string | null,
        isFree: false,
      };
    }
    const summary = computePriceSummary(pv);
    const isFree = pv.monthlyMinorUnits === 0 && pv.annualTotalMinorUnits === 0;
    if (isFree) {
      return {
        primary: summary.monthlyFormatted,
        subline: 'Free forever · local device storage',
        savings: null as string | null,
        isFree: true,
      };
    }
    const fallbackNote = pv.currency !== currency ? ` (${pv.currency})` : '';
    return {
      primary:
        billingCycle === 'annual'
          ? summary.annualMonthlyEquivalentFormatted
          : summary.monthlyFormatted,
      subline:
        billingCycle === 'annual'
          ? `per month, billed ${summary.annualTotalFormatted}/yr${fallbackNote}`
          : `per month, billed monthly${fallbackNote}`,
      savings:
        billingCycle === 'annual' && summary.annualSavingsMinorUnits > 0
          ? `Save ${summary.annualSavingsFormatted} (${summary.annualDiscountPct}%)`
          : null,
      isFree: false,
    };
  };

  const backdrop = PAGE_BACKDROP[currentPage] ?? PAGE_BACKDROP.home;

  // =========================================================================
  // Page Views — Zero Duplication Across Pages; Every Page Floating Over Its
  // Full-Screen Geospatial Photography Backdrop
  // =========================================================================

  const renderHomePage = () => (
    <div className="max-w-7xl mx-auto px-6 lg:px-10 pt-16 pb-20 lg:pt-24 lg:pb-28 space-y-20">
      {/* Focused Hero */}
      <section className="max-w-3xl space-y-7 pt-4 lg:pt-10">
        <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white leading-[1.06] [text-wrap:balance]">
          Precision land surveying, from field GNSS to titled deed plans.
        </h1>
        <p className="text-base sm:text-lg text-white/85 leading-relaxed max-w-2xl">
          Markstone unifies offline boundary capture, Karney WGS84 and Arc 1960 geodesy,
          connected-road subdivision planning, and client practice operations in one platform.
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => (user ? onEnterWorkspace() : goPage('signup'))}
            className="h-12 px-6 rounded-xl bg-[#FF6500] hover:bg-[#FF812F] text-[#191F24] text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shadow-[0_12px_32px_rgba(255,101,0,0.28)]"
          >
            <span>{user ? 'Open Workspace' : 'Get Started — Choose Plan'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => goPage('login')}
            className="h-12 px-5 rounded-xl bg-white/12 hover:bg-white/20 backdrop-blur-md text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign In</span>
          </button>
          <button
            type="button"
            onClick={onOpenPortal}
            className="h-12 px-4 text-sm font-medium text-white/85 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            Client Portal
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 pt-8 text-xs">
          <div>
            <div className="font-semibold text-white">WGS84 · Arc 1960</div>
            <div className="text-white/70 mt-0.5">Karney ellipsoid &amp; UTM 35N–36N</div>
          </div>
          <div>
            <div className="font-semibold text-white">Offline-First Capture</div>
            <div className="text-white/70 mt-0.5">Immutable GNSS evidence</div>
          </div>
          <div>
            <div className="font-semibold text-white">Shapefile · DXF · A4</div>
            <div className="text-white/70 mt-0.5">Native GIS &amp; deed plans</div>
          </div>
          <div>
            <div className="font-semibold text-white">Practice SaaS</div>
            <div className="text-white/70 mt-0.5">Clients, QA, portal &amp; API</div>
          </div>
        </div>
      </section>

      {/* Home-Exclusive Interactive East African Geodesic Plot Benchmark */}
      <section className="rounded-2xl bg-[#191F24]/70 backdrop-blur-xl p-7 sm:p-10 shadow-[0_24px_64px_rgba(0,0,0,0.35)] ring-1 ring-white/[0.1] grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-5 space-y-4">
          <div className="text-xs font-semibold text-[#FF812F]">Live Geodesic Benchmark</div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
            Validate East African plot standards before field staking.
          </h2>
          <p className="text-sm text-white/75 leading-relaxed">
            Compare standard 50×100 ft, 100×100 ft, and full-acre subdivision blocks against Karney
            WGS84 ellipsoid geometry and Arc 1960 UTM grids.
          </p>
          <div
            role="group"
            aria-label="Standard plot preset"
            className="inline-flex flex-wrap gap-1.5 rounded-xl bg-white/[0.07] p-1.5"
          >
            {HERO_PARCEL_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setHeroPresetId(preset.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-mono font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  heroPresetId === preset.id
                    ? 'bg-[#FF6500] text-[#191F24]'
                    : 'text-white/80 hover:text-white hover:bg-white/[0.08]'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-sm font-semibold text-white">{activePreset.standard}</span>
            <span className="font-mono text-xs text-[#FF812F]">{activePreset.datum}</span>
          </div>
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl bg-white/[0.06] p-4">
              <dt className="text-[11px] text-white/65">Dimensions</dt>
              <dd className="font-mono text-sm font-bold tabular-nums text-white mt-1">
                {activePreset.dims}
              </dd>
            </div>
            <div className="rounded-xl bg-white/[0.06] p-4">
              <dt className="text-[11px] text-white/65">Geodesic Area</dt>
              <dd className="font-mono text-sm font-bold tabular-nums text-white mt-1">
                {activePreset.areaM2}
              </dd>
            </div>
            <div className="rounded-xl bg-white/[0.06] p-4">
              <dt className="text-[11px] text-white/65">Uganda Decimals</dt>
              <dd className="font-mono text-sm font-bold tabular-nums text-[#FF812F] mt-1">
                {activePreset.decimals}
              </dd>
            </div>
            <div className="rounded-xl bg-white/[0.06] p-4">
              <dt className="text-[11px] text-white/65">Perimeter</dt>
              <dd className="font-mono text-sm font-bold tabular-nums text-white mt-1">
                {activePreset.perimeterM}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Clean 4-Destination Gateway (No Duplicated Pricing, Capabilities, or Solutions Content) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {HOME_DESTINATIONS.map((dest) => (
          <button
            key={dest.id}
            type="button"
            onClick={() => goPage(dest.id)}
            className="text-left rounded-2xl bg-[#191F24]/60 hover:bg-[#191F24]/80 backdrop-blur-xl p-6 ring-1 ring-white/[0.1] hover:ring-[#FF6500]/60 transition-all cursor-pointer flex flex-col justify-between gap-4 group"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-base font-bold text-white">{dest.title}</span>
                <ArrowRight className="w-4 h-4 text-[#FF812F] transition-transform group-hover:translate-x-0.5" />
              </div>
              <p className="text-xs text-white/75 leading-relaxed">{dest.summary}</p>
            </div>
          </button>
        ))}
      </section>
    </div>
  );

  const renderFeaturesPage = () => (
    <div className="max-w-7xl mx-auto px-6 lg:px-10 pt-16 pb-24 lg:pt-24 space-y-14">
      <div className="max-w-2xl space-y-5">
        <div className="text-xs font-semibold text-[#FF812F]">Platform Architecture</div>
        <h1 className="font-display text-4xl lg:text-5xl font-bold tracking-tight text-white leading-tight [text-wrap:balance]">
          Geodetic engineering depth, delivered in a clean browser workspace.
        </h1>
        <p className="text-base text-white/80 leading-relaxed">
          Every vertex preserves its capture lineage—GNSS receiver, satellite digitisation, or COGO
          traverse—separating immutable field observations from edited legal drafts.
        </p>
        <div className="pt-2 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => goPage('signup')}
            className="h-11 px-5 rounded-xl bg-[#FF6500] hover:bg-[#FF812F] text-[#191F24] text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <span>Launch Workspace</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => goPage('pricing')}
            className="h-11 px-5 rounded-xl bg-white/12 hover:bg-white/20 backdrop-blur-md text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            See Plans &amp; Tariffs
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {PLATFORM_PILLARS.map((pillar) => (
          <div
            key={pillar.title}
            className="rounded-2xl bg-[#191F24]/72 backdrop-blur-xl p-8 ring-1 ring-white/[0.1] shadow-[0_20px_50px_rgba(0,0,0,0.28)] flex flex-col justify-between gap-6"
          >
            <div className="space-y-3">
              <div className="text-xs font-semibold text-[#FF812F]">{pillar.kicker}</div>
              <h2 className="text-xl font-display font-bold text-white">{pillar.title}</h2>
              <p className="text-sm text-white/80 leading-relaxed">{pillar.detail}</p>
            </div>
            <div className="text-[11px] text-white/60">{pillar.specs}</div>
          </div>
        ))}
      </div>

      {/* Comprehensive Land Use & Zoning Classification Architecture */}
      <section className="rounded-2xl bg-[#191F24]/78 backdrop-blur-xl p-8 lg:p-10 ring-1 ring-white/[0.1] shadow-[0_24px_60px_rgba(0,0,0,0.34)] space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="text-xs font-semibold text-[#FF812F]">
              Physical Planning &amp; Cadastre Taxonomy
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              {LAND_USE_CATEGORIES.length} structured land use &amp; zoning categories built in.
            </h2>
            <p className="text-sm text-white/75 leading-relaxed">
              Classify existing land use, proposed development use, and local planning codes across
              every property dossier and subdivision layout—aligned to Uganda Physical Planning
              standards and extensible to regional schemes.
            </p>
          </div>
          <div className="text-xs font-semibold text-[#FF812F] shrink-0">
            Codes LU01–LU31 · 7 Domains
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {LAND_USE_GROUPS.map((group) => (
            <div
              key={group.id}
              className="rounded-xl bg-white/[0.05] p-5 space-y-2.5"
            >
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-bold text-white">{group.label}</h3>
                <span className="text-[11px] font-semibold text-[#FF812F] shrink-0">
                  {group.codeRange}
                </span>
              </div>
              <p className="text-xs text-white/70 leading-relaxed">{group.summary}</p>
              <div className="text-[11px] text-white/60 leading-relaxed pt-1">
                {group.categories.map((c) => c.shortLabel).join(' · ')}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );

  const renderSolutionsPage = () => (
    <div className="max-w-7xl mx-auto px-6 lg:px-10 pt-16 pb-24 lg:pt-24 space-y-14">
      <div className="max-w-2xl space-y-5">
        <div className="text-xs font-semibold text-[#FF812F]">Tailored Workflows</div>
        <h1 className="font-display text-4xl lg:text-5xl font-bold tracking-tight text-white leading-tight [text-wrap:balance]">
          One platform, tailored to how you survey.
        </h1>
        <p className="text-base text-white/80 leading-relaxed">
          Keep Personal offline land capture effortless without login, or unlock multi-crew
          projects, QA approvals, client portals, and regional estate governance.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {SOLUTION_TRACKS.map((track) => (
          <div
            key={track.title}
            className="rounded-2xl bg-[#191F24]/72 backdrop-blur-xl p-8 lg:p-9 ring-1 ring-white/[0.1] shadow-[0_20px_50px_rgba(0,0,0,0.28)] flex flex-col justify-between gap-8"
          >
            <div className="space-y-3">
              <div className="text-xs font-semibold text-[#FF812F]">{track.audience}</div>
              <h2 className="text-2xl font-display font-bold text-white leading-snug">
                {track.title}
              </h2>
              <p className="text-sm text-white/80 leading-relaxed">{track.summary}</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => openPlanOnboarding(track.defaultPackage)}
                className="h-11 px-5 rounded-xl bg-[#FF6500] hover:bg-[#FF812F] text-[#191F24] text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <span>{track.cta}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => goPage('pricing')}
                className="h-11 px-4 rounded-xl bg-white/10 hover:bg-white/18 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                Compare Plans
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  // Single Authoritative Pricing Page (NOT duplicated on Home or anywhere else)
  const renderPricingPage = () => (
    <div className="max-w-7xl mx-auto px-6 lg:px-10 pt-16 pb-24 lg:pt-24 space-y-14">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="space-y-3 max-w-2xl">
          <div className="text-xs font-semibold text-[#FF812F]">Live Platform Tariffs</div>
          <h1 className="font-display text-4xl lg:text-5xl font-bold tracking-tight text-white [text-wrap:balance]">
            Plans &amp; Live Tariffs
          </h1>
          <p className="text-base text-white/80 leading-relaxed">
            Packages, seat limits, and multi-currency rates are managed directly in the Platform
            Admin Console and synced here in real time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs shrink-0">
          <div
            role="group"
            aria-label="Billing cadence"
            className="inline-flex rounded-xl bg-white/[0.1] backdrop-blur-md p-1"
          >
            <button
              type="button"
              onClick={() => setBillingCycle('monthly')}
              className={`px-4 py-2 rounded-lg font-semibold transition-all cursor-pointer whitespace-nowrap ${
                billingCycle === 'monthly'
                  ? 'bg-[#FF6500] text-[#191F24]'
                  : 'text-white/80 hover:text-white'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle('annual')}
              className={`px-4 py-2 rounded-lg font-semibold transition-all cursor-pointer whitespace-nowrap ${
                billingCycle === 'annual'
                  ? 'bg-[#FF6500] text-[#191F24]'
                  : 'text-white/80 hover:text-white'
              }`}
            >
              Annual
            </button>
          </div>

          <label className="inline-flex items-center">
            <span className="sr-only">Currency</span>
            <select
              aria-label="Pricing currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as SupportedCurrency)}
              className="h-10 px-3.5 rounded-xl text-xs font-mono font-semibold bg-[#191F24]/90 text-white ring-1 ring-white/15 border-0 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#FF6500]"
            >
              {Object.values(CURRENCY_META).map((c) => (
                <option key={c.code} value={c.code} className="bg-[#191F24] text-white">
                  {c.code}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* Borderless Translucent / Elevated Plan Grid floating over full-screen Topo backdrop */}
      <div
        className={`grid grid-cols-1 md:grid-cols-2 ${
          activePackages.length >= 4
            ? 'xl:grid-cols-4'
            : activePackages.length === 3
              ? 'xl:grid-cols-3'
              : 'xl:grid-cols-2'
        } gap-6 items-stretch`}
      >
        {activePackages.map((pkg) => {
          const price = resolvePriceDisplay(pkg);
          const isFeatured = Boolean(pkg.featured);
          return (
            <div
              key={pkg.code}
              className={`rounded-2xl p-7 backdrop-blur-xl flex flex-col justify-between gap-7 transition-transform ${
                isFeatured
                  ? 'bg-white text-[#191F24] shadow-[0_28px_70px_rgba(0,0,0,0.45)] ring-2 ring-[#FF6500]'
                  : 'bg-[#191F24]/75 text-white ring-1 ring-white/[0.12] shadow-[0_18px_48px_rgba(0,0,0,0.3)]'
              }`}
            >
              <div className="space-y-6">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2
                      className={`text-lg font-display font-bold ${
                        isFeatured ? 'text-[#191F24]' : 'text-white'
                      }`}
                    >
                      {pkg.name}
                    </h2>
                    {isFeatured && (
                      <span className="text-[11px] font-semibold tracking-wide text-[#B44200]">
                        Recommended
                      </span>
                    )}
                  </div>
                  <p
                    className={`text-xs leading-relaxed ${
                      isFeatured ? 'text-[#44484E]' : 'text-white/70'
                    }`}
                  >
                    {pkg.audienceLabel || pkg.tagline}
                  </p>
                </div>

                <div className="space-y-1">
                  <div
                    className={`text-4xl font-display font-bold tracking-tight tabular-nums ${
                      isFeatured ? 'text-[#191F24]' : 'text-white'
                    }`}
                  >
                    {price.primary}
                  </div>
                  <div className={`text-xs ${isFeatured ? 'text-[#44484E]' : 'text-white/65'}`}>
                    {price.subline}
                  </div>
                  {price.savings && (
                    <div
                      className={`text-xs font-semibold pt-0.5 ${
                        isFeatured ? 'text-[#B44200]' : 'text-[#FF812F]'
                      }`}
                    >
                      {price.savings}
                    </div>
                  )}
                </div>

                <div
                  className={`rounded-xl p-4 space-y-2 text-xs ${
                    isFeatured ? 'bg-[#F4F5F6]' : 'bg-white/[0.06]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className={isFeatured ? 'text-[#44484E]' : 'text-white/65'}>Seats</span>
                    <span
                      className={`font-semibold tabular-nums whitespace-nowrap ${
                        isFeatured ? 'text-[#191F24]' : 'text-white'
                      }`}
                    >
                      {pkg.seatLimit === 1 ? '1 seat' : `Up to ${pkg.seatLimit} seats`}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className={isFeatured ? 'text-[#44484E]' : 'text-white/65'}>Parcels</span>
                    <span
                      className={`font-medium text-right ${
                        isFeatured ? 'text-[#191F24]' : 'text-white/90'
                      }`}
                    >
                      {pkg.parcelLimitLabel}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span
                      className={`whitespace-nowrap ${
                        isFeatured ? 'text-[#44484E]' : 'text-white/65'
                      }`}
                    >
                      API Quota
                    </span>
                    <span
                      className={`font-mono text-[11px] text-right ${
                        isFeatured ? 'text-[#44484E]' : 'text-white/80'
                      }`}
                    >
                      {pkg.apiQuotaLabel}
                    </span>
                  </div>
                </div>

                <ul
                  className={`space-y-2.5 text-xs ${
                    isFeatured ? 'text-[#44484E]' : 'text-white/80'
                  }`}
                >
                  {pkg.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <Check
                        className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                          isFeatured ? 'text-[#B44200]' : 'text-[#FF812F]'
                        }`}
                      />
                      <span className="leading-relaxed">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => openPlanOnboarding(pkg.code)}
                className={`w-full h-11 px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                  isFeatured
                    ? 'bg-[#FF6500] hover:bg-[#FF812F] text-[#191F24]'
                    : 'bg-white/12 hover:bg-[#FF6500] text-white hover:text-[#191F24]'
                }`}
              >
                <span>
                  {pkg.code === 'personal'
                    ? 'Start Personal Free'
                    : pkg.code === 'enterprise'
                      ? 'Configure Enterprise'
                      : `Choose ${pkg.name}`}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Live Package Entitlements Matrix */}
      {activePackages.length > 0 && (
        <div className="space-y-4 pt-2">
          <h2 className="text-xl font-display font-bold text-white">
            Package entitlements comparison
          </h2>
          <div className="overflow-x-auto rounded-2xl bg-[#191F24]/78 backdrop-blur-xl ring-1 ring-white/[0.1] shadow-[0_20px_50px_rgba(0,0,0,0.3)]">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-white/[0.05] text-white">
                  <th className="py-4 px-5 font-semibold">Capability</th>
                  {activePackages.map((pkg) => (
                    <th key={pkg.code} className="py-4 px-5 font-semibold">
                      {pkg.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="text-white/80">
                {[
                  {
                    label: 'Workspace Mode',
                    render: (pkg: CommercialPackageDefinition) =>
                      pkg.workspaceExperience === 'personal'
                        ? 'Personal Offline-First'
                        : 'Professional Practice',
                  },
                  {
                    label: 'Included Seats',
                    render: (pkg: CommercialPackageDefinition) => String(pkg.seatLimit),
                    mono: true,
                  },
                  {
                    label: 'Parcel Capacity',
                    render: (pkg: CommercialPackageDefinition) => pkg.parcelLimitLabel,
                  },
                  {
                    label: 'REST API Monthly Quota',
                    render: (pkg: CommercialPackageDefinition) => pkg.apiQuotaLabel,
                    mono: true,
                  },
                  {
                    label: 'COGO, Bowditch & Datum Transforms',
                    render: (pkg: CommercialPackageDefinition) =>
                      pkg.entitledModules.includes('cogo-tools') ? 'Full Suite' : 'Basic Geodesic',
                  },
                  {
                    label: 'Client CRM, Projects & Client Portal',
                    render: (pkg: CommercialPackageDefinition) =>
                      pkg.entitledModules.includes('projects-clients')
                        ? 'Included'
                        : 'Personal Archive',
                  },
                  {
                    label: 'ESRI Shapefile (.zip) & AutoCAD DXF',
                    render: (pkg: CommercialPackageDefinition) =>
                      pkg.entitledModules.includes('shapefile-studio')
                        ? 'Full CAD / GIS'
                        : 'GeoJSON / CSV',
                  },
                  {
                    label: 'Entitled Platform Modules',
                    render: (pkg: CommercialPackageDefinition) =>
                      `${pkg.entitledModules.length} modules`,
                    mono: true,
                  },
                ].map((row, idx) => (
                  <tr key={row.label} className={idx % 2 === 1 ? 'bg-white/[0.03]' : ''}>
                    <td className="py-3.5 px-5 font-medium text-white">{row.label}</td>
                    {activePackages.map((pkg) => (
                      <td
                        key={pkg.code}
                        className={`py-3.5 px-5 ${row.mono ? 'font-mono tabular-nums' : ''}`}
                      >
                        {row.render(pkg)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );

  const renderMobilePage = () => (
    <div className="max-w-7xl mx-auto px-6 lg:px-10 pt-16 pb-24 lg:pt-24 space-y-14">
      <div className="max-w-2xl space-y-5">
        <div className="text-xs font-semibold text-[#FF812F]">Offline Field Architecture</div>
        <h1 className="font-display text-4xl lg:text-5xl font-bold tracking-tight text-white [text-wrap:balance]">
          Offline field capture built for low-connectivity terrain.
        </h1>
        <p className="text-base text-white/80 leading-relaxed">
          Markstone runs offline-first on phones, tablets, and desktop browsers, while our shared
          geodetic boundary package specification keeps Android, iOS, and web clients aligned on
          identical geometry fixtures.
        </p>
        <div className="pt-2">
          <button
            type="button"
            onClick={() => openPlanOnboarding('personal')}
            className="h-11 px-5 rounded-xl bg-[#FF6500] hover:bg-[#FF812F] text-[#191F24] text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <span>Start Offline Personal Capture</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-[#191F24]/74 backdrop-blur-xl p-8 lg:p-10 ring-1 ring-white/[0.1] space-y-4">
          <div className="text-xs font-semibold text-[#FF812F]">Web Field Client · Live Now</div>
          <h2 className="text-2xl font-display font-bold text-white">
            Installable offline-first browser workspace
          </h2>
          <p className="text-sm text-white/80 leading-relaxed">
            Capture parcels, walk GPS coordinates, plot on cached satellite basemaps, log markstone
            beacons, and export GeoJSON, DXF, or Shapefile bundles directly from mobile or desktop
            browsers with zero mandatory account wall.
          </p>
        </div>
        <div className="rounded-2xl bg-[#191F24]/74 backdrop-blur-xl p-8 lg:p-10 ring-1 ring-white/[0.1] space-y-4">
          <div className="text-xs font-semibold text-[#FF812F]">Android &amp; iOS Specification</div>
          <h2 className="text-2xl font-display font-bold text-white">
            Shared boundary package &amp; receiver lineage
          </h2>
          <p className="text-sm text-white/80 leading-relaxed">
            External RTK GNSS receiver sessions, NMEA accuracy metadata, and immutable observation
            packages share a single deterministic JSON and WGS84 contract so field teams sync
            cleanly into the office practice workspace for QA approval.
          </p>
        </div>
      </div>
    </div>
  );

  const renderEnterprisePage = () => (
    <div className="max-w-7xl mx-auto px-6 lg:px-10 pt-16 pb-24 lg:pt-24 space-y-14">
      <div className="max-w-2xl space-y-5">
        <div className="text-xs font-semibold text-[#FF812F]">Enterprise Geomatics</div>
        <h1 className="font-display text-4xl lg:text-5xl font-bold tracking-tight text-white [text-wrap:balance]">
          Regional governance, audit ledgers &amp; high-volume GIS APIs.
        </h1>
        <p className="text-base text-white/80 leading-relaxed">
          Tenant-isolated workspaces, role-based access control, immutable audit ledgers, and
          scoped REST API &amp; webhook delivery for estate developers and land agencies.
        </p>
        <div className="pt-2 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => openPlanOnboarding('enterprise')}
            className="h-11 px-5 rounded-xl bg-[#FF6500] hover:bg-[#FF812F] text-[#191F24] text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <span>Configure Enterprise Workspace</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => goPage('contact')}
            className="h-11 px-5 rounded-xl bg-white/12 hover:bg-white/20 backdrop-blur-md text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            Request Architecture Review
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {[
          {
            kicker: 'Isolation',
            title: 'Multi-workspace RBAC',
            detail:
              'Separate regional branches or subsidiary estates with strict workspace boundaries, fieldworker assignment scopes, and Platform Operator governance.',
          },
          {
            kicker: 'Auditability',
            title: 'Signed boundary packages',
            detail:
              'Every revision, QA approval, export, and package tariff change is recorded with actor identity, timestamp, and deterministic checksum verification.',
          },
          {
            kicker: 'Integrations',
            title: 'Scoped REST API & webhooks',
            detail:
              'Generate least-privilege API keys, enforce RFC 7807 error contracts, and stream HMAC-signed events into downstream GIS, ERP, or land registry systems.',
          },
        ].map((row) => (
          <div
            key={row.title}
            className="rounded-2xl bg-[#191F24]/74 backdrop-blur-xl p-8 ring-1 ring-white/[0.1] space-y-3"
          >
            <div className="text-xs font-semibold text-[#FF812F]">{row.kicker}</div>
            <h2 className="font-display text-xl font-bold text-white">{row.title}</h2>
            <p className="text-sm text-white/80 leading-relaxed">{row.detail}</p>
          </div>
        ))}
      </div>
    </div>
  );

  // Dedicated Returning User Sign-In & Direct Platform Access View (`login`)
  const renderLoginPage = () => (
    <div className="max-w-7xl mx-auto px-6 lg:px-10 pt-16 pb-24 lg:pt-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
      <div className="lg:col-span-6 space-y-5">
        <div className="text-xs font-semibold text-[#FF812F]">Workspace Sign In</div>
        <h1 className="font-display text-4xl lg:text-5xl font-bold tracking-tight text-white leading-tight [text-wrap:balance]">
          Return to your Markstone surveying workspace.
        </h1>
        <p className="text-base text-white/80 leading-relaxed max-w-lg">
          Sign in with Google for Cloud PostgreSQL sync across field teams, or resume your local
          offline workspace immediately without a mandatory account.
        </p>
        <div className="pt-2 text-xs text-white/70 max-w-md leading-relaxed">
          <strong className="text-white">Indicative Boundary Notice:</strong> GNSS clusters and
          satellite polygons assist surveying and conveyance preparation; statutory boundaries
          require official land registry verification.
        </div>
      </div>

      <div className="lg:col-span-6">
        <div className="max-w-lg lg:ml-auto rounded-2xl bg-white/95 backdrop-blur-xl text-[#191F24] p-7 sm:p-9 shadow-[0_28px_72px_rgba(0,0,0,0.42)] space-y-6">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-bold text-[#191F24]">
              {user ? `Welcome back, ${user.displayName || user.email}` : 'Sign in to Markstone'}
            </h2>
            <p className="text-xs text-[#44484E]">
              Access cloud-synced Practice operations, your local offline archive, or the read-only
              Client Portal.
            </p>
          </div>

          {authError && (
            <div className="p-3.5 rounded-xl bg-[#F4F5F6] text-xs text-[#191F24]">{authError}</div>
          )}

          <div className="space-y-3">
            {user ? (
              <button
                type="button"
                onClick={() => onEnterWorkspace()}
                className="w-full h-12 px-5 rounded-xl bg-[#FF6500] hover:bg-[#FF812F] text-[#191F24] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>Continue to Active Workspace</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void handleSignInAndEnter('professional')}
                className="w-full h-12 px-5 rounded-xl bg-[#FF6500] hover:bg-[#FF812F] text-[#191F24] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                <LogIn className="w-4 h-4" />
                <span>{authBusy ? 'Signing in…' : 'Sign in with Google (Cloud Sync)'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onEnterWorkspace('professional')}
              className="w-full h-11 px-4 rounded-xl bg-[#191F24] hover:bg-[#282F35] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-[#FF812F]" />
              <span>Open Practice Workspace (Local / Offline)</span>
            </button>

            <button
              type="button"
              onClick={() => onEnterWorkspace('personal')}
              className="w-full h-11 px-4 rounded-xl bg-[#F4F5F6] hover:bg-[#ECEFF1] text-[#191F24] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <FolderOpen className="w-4 h-4 text-[#B44200]" />
              <span>Open Personal Offline Archive (No Login)</span>
            </button>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#44484E]">
            <button
              type="button"
              onClick={onOpenPortal}
              className="text-[#B44200] font-semibold hover:underline cursor-pointer"
            >
              Open Client Portal
            </button>
            <button
              type="button"
              onClick={() => goPage('signup')}
              className="font-medium hover:text-[#191F24] cursor-pointer"
            >
              New workspace? Choose a plan →
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  // Dedicated Plan-First Workspace Launcher (`signup`)
  const renderPlanLaunchPage = () => {
    const activeChoice = selectedPackage ?? activePackages[0];
    const activePrice = activeChoice ? resolvePriceDisplay(activeChoice) : null;

    return (
      <div className="max-w-7xl mx-auto px-6 lg:px-10 pt-14 pb-24 lg:pt-20 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
        <div className="lg:col-span-5 space-y-5 lg:pt-6">
          <div className="text-xs font-semibold text-[#FF812F]">Plan-First Workspace Launch</div>
          <h1 className="font-display text-3xl lg:text-4xl font-bold tracking-tight text-white leading-tight [text-wrap:balance]">
            Choose Personal or a Survey Practice plan to enter Markstone.
          </h1>
          <p className="text-sm md:text-base text-white/80 leading-relaxed">
            Personal stays free and offline-first on your device with no mandatory login.
            Professional plans configure your workspace seats, client projects, CAD/GIS exports, and
            billing directly from Platform Admin tariffs.
          </p>
          <div className="pt-2 flex flex-wrap items-center gap-4 text-xs">
            <button
              type="button"
              onClick={() => goPage('pricing')}
              className="text-[#FF812F] font-semibold hover:underline cursor-pointer"
            >
              View full plan comparison →
            </button>
            <button
              type="button"
              onClick={() => goPage('login')}
              className="text-white/80 hover:text-white cursor-pointer"
            >
              Already have a workspace? Sign in
            </button>
          </div>
        </div>

        <div className="lg:col-span-7">
          <div className="rounded-2xl bg-white/96 backdrop-blur-xl text-[#191F24] p-6 sm:p-8 shadow-[0_28px_72px_rgba(0,0,0,0.42)] space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#191F24]">
                  Select your workspace plan
                </h2>
                <p className="text-xs text-[#44484E] mt-0.5">
                  Live packages and multi-currency rates synced from Platform Admin.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <div className="inline-flex rounded-xl bg-[#F4F5F6] p-1">
                  <button
                    type="button"
                    onClick={() => setBillingCycle('monthly')}
                    className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                      billingCycle === 'monthly'
                        ? 'bg-[#191F24] text-white'
                        : 'text-[#44484E] hover:text-[#191F24]'
                    }`}
                  >
                    Monthly
                  </button>
                  <button
                    type="button"
                    onClick={() => setBillingCycle('annual')}
                    className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                      billingCycle === 'annual'
                        ? 'bg-[#191F24] text-white'
                        : 'text-[#44484E] hover:text-[#191F24]'
                    }`}
                  >
                    Annual
                  </button>
                </div>
                <select
                  aria-label="Onboarding currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as SupportedCurrency)}
                  className="h-9 px-3 rounded-xl font-mono text-xs font-semibold bg-[#F4F5F6] text-[#191F24] border-0 cursor-pointer"
                >
                  {Object.values(CURRENCY_META).map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2.5">
              {activePackages.map((pkg) => {
                const isSelected = activeChoice?.code === pkg.code;
                const pInfo = resolvePriceDisplay(pkg);
                return (
                  <button
                    key={pkg.code}
                    type="button"
                    onClick={() => setSelectedPackageCode(pkg.code)}
                    aria-pressed={isSelected}
                    className={`w-full text-left rounded-xl px-4 py-3.5 transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                      isSelected
                        ? 'bg-[#FFF0E6]/65 ring-2 ring-[#FF6500]'
                        : 'bg-[#F4F5F6] hover:bg-[#ECEFF1]'
                    }`}
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'border-[#FF6500] bg-[#FF6500]'
                              : 'border-[#191F24]/30 bg-white'
                          }`}
                        >
                          {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                        </span>
                        <span className="text-sm font-semibold text-[#191F24]">{pkg.name}</span>
                        <span className="text-[11px] font-mono text-[#44484E]">
                          · {pkg.seatLimit === 1 ? '1 seat' : `${pkg.seatLimit} seats`}
                        </span>
                      </div>
                      <p className="text-xs text-[#44484E] pl-6.5">{pkg.tagline}</p>
                    </div>

                    <div className="pl-6.5 sm:pl-0 sm:text-right shrink-0">
                      <div className="font-mono text-sm font-bold tabular-nums text-[#191F24]">
                        {pInfo.primary}
                        {!pInfo.isFree && pInfo.primary !== 'Custom' && (
                          <span className="text-[11px] font-normal text-[#44484E]">/mo</span>
                        )}
                      </div>
                      {pInfo.savings && (
                        <div className="text-[11px] font-semibold text-[#B44200]">
                          {pInfo.savings}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {activeChoice && (
              <div className="space-y-4">
                {activeChoice.workspaceExperience === 'professional' && (
                  <label className="block space-y-1.5 text-xs">
                    <span className="font-semibold text-[#191F24]">
                      Practice or Organisation Name{' '}
                      <span className="text-[#44484E] font-normal">(optional)</span>
                    </span>
                    <input
                      type="text"
                      value={workspaceNameInput}
                      onChange={(e) => setWorkspaceNameInput(e.target.value)}
                      placeholder="e.g., Meridian Geomatics Associates"
                      className="w-full h-11 px-4 rounded-xl text-sm bg-[#F4F5F6] text-[#191F24] border-0 focus:outline-none focus:ring-2 focus:ring-[#FF6500]"
                    />
                  </label>
                )}

                {authError && (
                  <div className="p-3.5 rounded-xl text-xs bg-[#F4F5F6] text-[#191F24]">
                    {authError}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onEnterWorkspace(buildLaunchSelection(activeChoice))}
                    className="h-12 px-6 rounded-xl bg-[#FF6500] hover:bg-[#FF812F] text-[#191F24] text-sm font-semibold inline-flex items-center justify-center gap-2 flex-1 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>Launch {activeChoice.name} Workspace</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void handleSignInAndEnter(buildLaunchSelection(activeChoice))}
                    className="h-12 px-5 rounded-xl bg-[#191F24] hover:bg-[#282F35] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>
                      {user
                        ? `Continue as ${user.displayName || user.email}`
                        : authBusy
                          ? 'Signing in…'
                          : 'Continue with Google'}
                    </span>
                  </button>
                </div>

                {activePrice && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#44484E]">
                    <span>
                      Selected: <strong className="text-[#191F24]">{activeChoice.name}</strong> ·{' '}
                      {activePrice.primary} ({activePrice.subline})
                    </span>
                    <button
                      type="button"
                      onClick={onOpenPortal}
                      className="text-[#B44200] font-semibold hover:underline cursor-pointer"
                    >
                      Open Client Portal
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderContactPage = () => (
    <div className="max-w-7xl mx-auto px-6 lg:px-10 pt-16 pb-24 lg:pt-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
      <div className="lg:col-span-5 space-y-6 lg:pt-4">
        <div className="text-xs font-semibold text-[#FF812F]">Contact Markstone</div>
        <h1 className="font-display text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
          Talk with our surveying &amp; GIS engineering team.
        </h1>
        <p className="text-sm md:text-base text-white/80 leading-relaxed">
          Request a guided walkthrough for your surveying practice, discuss multi-workspace
          cadastral deployment, or integrate Markstone REST APIs into your GIS stack.
        </p>

        <dl className="pt-4 space-y-3 text-xs">
          <div>
            <dt className="text-white/60">Regional Focus</dt>
            <dd className="text-white font-medium mt-0.5">
              Kampala, Uganda · East Africa &amp; Global Geodesy
            </dd>
          </div>
          <div>
            <dt className="text-white/60">Supported Datums</dt>
            <dd className="font-mono text-white/90 mt-0.5">
              WGS84 · Arc 1960 / UTM 35N–36N · Global ITRF
            </dd>
          </div>
        </dl>
      </div>

      <div className="lg:col-span-7">
        <div className="max-w-xl lg:ml-auto rounded-2xl bg-white/96 backdrop-blur-xl text-[#191F24] p-7 sm:p-9 shadow-[0_28px_72px_rgba(0,0,0,0.42)] space-y-6">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#191F24]">Send an inquiry</h2>
            <p className="text-xs text-[#44484E] mt-1">
              Submissions are recorded directly on the platform inquiry endpoint with a traceable
              reference ID.
            </p>
          </div>

          {contactResult ? (
            <div className="p-6 rounded-xl bg-[#F4F5F6] space-y-3">
              <div className="flex items-center gap-2 text-[#191F24] font-semibold text-sm">
                <CheckCircle2 className="w-4 h-4 text-[#B44200]" />
                Inquiry logged successfully
              </div>
              <p className="text-xs text-[#44484E]">
                Reference ID:{' '}
                <code className="font-mono font-bold text-[#191F24]">
                  {contactResult.referenceId}
                </code>{' '}
                · Submitted {contactResult.submittedAt}
              </p>
              <div className="pt-2 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => goPage('signup')}
                  className="h-10 px-4 rounded-xl bg-[#FF6500] hover:bg-[#FF812F] text-[#191F24] text-xs font-semibold cursor-pointer"
                >
                  Launch Workspace Now
                </button>
                <button
                  type="button"
                  onClick={() => setContactResult(null)}
                  className="h-10 px-4 rounded-xl bg-white text-[#191F24] text-xs font-semibold cursor-pointer"
                >
                  Send Another Inquiry
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleContactSubmit(e)} className="space-y-4 text-xs">
              {contactError && (
                <div className="p-3.5 rounded-xl bg-[#F4F5F6] text-[#191F24]">{contactError}</div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5">
                  <span className="font-semibold text-[#191F24]">Full Name *</span>
                  <input
                    type="text"
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Grace Nabirye"
                    className="w-full h-10 px-3.5 rounded-xl bg-[#F4F5F6] text-[#191F24] border-0 focus:outline-none focus:ring-2 focus:ring-[#FF6500]"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="font-semibold text-[#191F24]">Email Address *</span>
                  <input
                    type="email"
                    required
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="grace@practice.org"
                    className="w-full h-10 px-3.5 rounded-xl bg-[#F4F5F6] text-[#191F24] border-0 focus:outline-none focus:ring-2 focus:ring-[#FF6500]"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5">
                  <span className="font-semibold text-[#191F24]">Organisation / Practice</span>
                  <input
                    type="text"
                    value={contactOrg}
                    onChange={(e) => setContactOrg(e.target.value)}
                    placeholder="Kampala Geomatics Ltd"
                    className="w-full h-10 px-3.5 rounded-xl bg-[#F4F5F6] text-[#191F24] border-0 focus:outline-none focus:ring-2 focus:ring-[#FF6500]"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="font-semibold text-[#191F24]">Topic</span>
                  <select
                    value={contactTopic}
                    onChange={(e) =>
                      setContactTopic(
                        e.target.value as
                          | 'practice-demo'
                          | 'enterprise-deployment'
                          | 'uganda-cadastre'
                          | 'api-integration'
                      )
                    }
                    className="w-full h-10 px-3.5 rounded-xl bg-[#F4F5F6] text-[#191F24] border-0 focus:outline-none focus:ring-2 focus:ring-[#FF6500]"
                  >
                    <option value="practice-demo">Survey Practice Demo</option>
                    <option value="enterprise-deployment">Enterprise Deployment</option>
                    <option value="uganda-cadastre">Uganda Cadastre &amp; Control Data</option>
                    <option value="api-integration">REST API &amp; GIS Integration</option>
                  </select>
                </label>
              </div>

              <label className="block space-y-1.5">
                <span className="font-semibold text-[#191F24]">Project or Deployment Summary *</span>
                <textarea
                  rows={4}
                  required
                  value={contactMessage}
                  onChange={(e) => setContactMessage(e.target.value)}
                  placeholder="Tell us about your team size, GNSS workflow, or target CAD/GIS deliverables..."
                  className="w-full p-3.5 rounded-xl bg-[#F4F5F6] text-[#191F24] border-0 focus:outline-none focus:ring-2 focus:ring-[#FF6500]"
                />
              </label>

              <button
                type="submit"
                disabled={contactSubmitting}
                className="h-11 px-6 rounded-xl bg-[#FF6500] hover:bg-[#FF812F] text-[#191F24] text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                <span>{contactSubmitting ? 'Submitting…' : 'Submit Inquiry'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );

  const renderLegalPage = (kind: 'privacy' | 'terms') => (
    <div className="max-w-3xl mx-auto px-6 pt-16 pb-24 lg:pt-24">
      <div className="rounded-2xl bg-white/96 backdrop-blur-xl text-[#191F24] p-8 sm:p-12 shadow-[0_28px_72px_rgba(0,0,0,0.42)] space-y-8">
        <div className="space-y-2">
          <div className="text-xs font-semibold text-[#B44200]">Legal &amp; Data Governance</div>
          <h1 className="font-display text-3xl font-bold text-[#191F24]">
            {kind === 'privacy'
              ? 'Privacy & Offline Storage Policy'
              : 'Terms of Use & Boundary Notice'}
          </h1>
        </div>

        {kind === 'privacy' ? (
          <div className="space-y-5 text-sm text-[#44484E] leading-relaxed">
            <p>
              Markstone is built offline-first. Personal workspaces store parcel geometry, raw
              observation notes, and local preferences in browser storage on your device without
              requiring account registration.
            </p>
            <p>
              When you explicitly sign in with Google or enable Cloud Sync for a Practice workspace,
              synchronised records are stored within your isolated tenant workspace and governed by
              workspace role permissions.
            </p>
            <p>
              Immutable field evidence is preserved separately from edited boundary drafts so survey
              lineage remains auditable across revisions.
            </p>
          </div>
        ) : (
          <div className="space-y-5 text-sm text-[#44484E] leading-relaxed">
            <p className="font-semibold text-[#191F24]">
              Indicative Measurement &amp; Non-Statutory Boundary Notice: Neither a GNSS point
              cluster, a satellite-digitised polygon, nor a printable summary produced in Markstone
              establishes a legally binding cadastral boundary or statutory land title.
            </p>
            <p>
              Official boundary determination, deed plan authentication, and land registration must
              be conducted by a registered surveyor and verified through the competent statutory
              land registry authority.
            </p>
            <p>
              Subscription packages, seat limits, and multi-currency tariffs displayed on the public
              website reflect the active Platform Operator catalogue and remain subject to
              applicable commercial terms.
            </p>
          </div>
        )}

        <div>
          <button
            type="button"
            onClick={() => goPage('home')}
            className="h-10 px-4 rounded-xl bg-[#F4F5F6] hover:bg-[#ECEFF1] text-[#191F24] text-xs font-semibold transition-colors cursor-pointer"
          >
            Return to Home
          </button>
        </div>
      </div>
    </div>
  );

  const renderPageContent = () => {
    switch (currentPage) {
      case 'features':
        return renderFeaturesPage();
      case 'solutions':
        return renderSolutionsPage();
      case 'pricing':
        return renderPricingPage();
      case 'mobile':
        return renderMobilePage();
      case 'enterprise':
        return renderEnterprisePage();
      case 'contact':
        return renderContactPage();
      case 'login':
        return renderLoginPage();
      case 'signup':
        return renderPlanLaunchPage();
      case 'privacy':
        return renderLegalPage('privacy');
      case 'terms':
        return renderLegalPage('terms');
      case 'home':
      default:
        return renderHomePage();
    }
  };

  return (
    <div className="relative min-h-screen flex flex-col bg-[#191F24] text-white overflow-x-clip">
      {/* Full-Screen Viewport Geospatial Photography Backdrop (Spans Complete Page) */}
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 pointer-events-none select-none overflow-hidden bg-[#191F24]"
      >
        <img
          src={backdrop.src}
          alt={backdrop.alt}
          referrerPolicy="no-referrer"
          className={`w-full h-full object-cover ${backdrop.positionClass} ${backdrop.opacityClass}`}
        />
        <div className={`absolute inset-0 bg-gradient-to-b ${backdrop.scrimClass}`} />
        <div className="absolute inset-0 bg-gradient-to-r from-[#191F24]/82 via-[#191F24]/36 to-transparent" />
      </div>

      {/* 3-Zone Floating Charcoal Top Bar */}
      <header className="sticky top-0 z-40 h-16 bg-[#191F24]/75 backdrop-blur-xl border-b border-white/[0.08] text-white">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-10 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={() => goPage('home')}
            className="flex items-center shrink-0 cursor-pointer focus:outline-none"
            aria-label="Markstone home"
          >
            <MarkstoneLogo layout="compact" background="dark" size="sm" />
          </button>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7">
            {TOP_NAV_ITEMS.map((item) => {
              const isActive = currentPage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => goPage(item.id)}
                  className={`text-xs font-medium whitespace-nowrap transition-colors cursor-pointer py-1 ${
                    isActive
                      ? 'text-white border-b-2 border-[#FF6500]'
                      : 'text-white/75 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {!user && (
              <button
                type="button"
                onClick={() => goPage('login')}
                className="hidden sm:inline-flex items-center text-xs font-medium text-white/85 hover:text-white transition-colors cursor-pointer whitespace-nowrap px-2 py-1"
              >
                Sign In
              </button>
            )}

            <button
              type="button"
              onClick={() => (user ? onEnterWorkspace() : goPage('signup'))}
              className="hidden sm:inline-flex items-center justify-center h-9 px-4 rounded-lg bg-[#FF6500] hover:bg-[#FF812F] text-[#191F24] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              {user ? 'Open Workspace' : 'Get Started'}
            </button>

            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileNavOpen}
              className="md:hidden w-9 h-9 rounded-lg inline-flex items-center justify-center text-white/85 hover:bg-white/10 cursor-pointer"
            >
              {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer Menu */}
        {mobileNavOpen && (
          <div className="md:hidden bg-[#191F24]/96 backdrop-blur-xl border-b border-white/10 px-6 py-4 space-y-2">
            {TOP_NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => goPage(item.id)}
                className={`block w-full text-left py-2 text-sm font-medium ${
                  currentPage === item.id ? 'text-[#FF812F]' : 'text-white/85'
                }`}
              >
                {item.label}
              </button>
            ))}
            <div className="pt-3 border-t border-white/10 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  if (user) {
                    onEnterWorkspace();
                  } else {
                    goPage('signup');
                  }
                }}
                className="w-full h-11 rounded-xl bg-[#FF6500] text-[#191F24] text-xs font-semibold"
              >
                {user ? 'Open Workspace' : 'Get Started — Choose Plan'}
              </button>
              {!user && (
                <button
                  type="button"
                  onClick={() => goPage('login')}
                  className="w-full h-10 rounded-xl bg-white/10 text-white text-xs font-semibold"
                >
                  Sign In
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  onOpenPortal();
                }}
                className="py-2 text-xs text-white/75 text-center"
              >
                Client Portal
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Foreground Content Layer Floating Over Full-Screen Geospatial Backdrop */}
      <main className="relative z-10 flex-1">{renderPageContent()}</main>

      {/* Translucent Charcoal Footer */}
      <footer className="relative z-10 bg-[#191F24]/82 backdrop-blur-xl border-t border-white/[0.08] text-white/80">
        <div className="max-w-7xl mx-auto px-6 lg:px-10 py-14 grid grid-cols-1 md:grid-cols-12 gap-10 border-b border-white/[0.08]">
          <div className="md:col-span-5 space-y-4">
            <MarkstoneLogo layout="compact" background="dark" size="sm" />
            <p className="text-xs text-white/65 leading-relaxed max-w-sm">
              Geodetic land surveying, offline boundary capture, subdivision engineering, and survey
              practice operations. Indicative measurements do not replace statutory land registry
              title surveys.
            </p>
          </div>

          <div className="md:col-span-2 space-y-2.5 text-xs">
            <div className="font-semibold text-white">Product</div>
            <ul className="space-y-2">
              <li>
                <button
                  type="button"
                  onClick={() => goPage('features')}
                  className="hover:text-white cursor-pointer"
                >
                  Platform
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => goPage('solutions')}
                  className="hover:text-white cursor-pointer"
                >
                  Solutions
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => goPage('pricing')}
                  className="hover:text-white cursor-pointer"
                >
                  Pricing
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => goPage('mobile')}
                  className="hover:text-white cursor-pointer"
                >
                  Mobile Field
                </button>
              </li>
            </ul>
          </div>

          <div className="md:col-span-2 space-y-2.5 text-xs">
            <div className="font-semibold text-white">Access</div>
            <ul className="space-y-2">
              <li>
                <button
                  type="button"
                  onClick={() => goPage('signup')}
                  className="hover:text-white cursor-pointer"
                >
                  Choose Plan &amp; Launch
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => goPage('login')}
                  className="hover:text-white cursor-pointer"
                >
                  Sign In
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenPortal}
                  className="hover:text-white cursor-pointer"
                >
                  Client Portal
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => goPage('enterprise')}
                  className="hover:text-white cursor-pointer"
                >
                  Enterprise
                </button>
              </li>
            </ul>
          </div>

          <div className="md:col-span-3 space-y-2.5 text-xs">
            <div className="font-semibold text-white">Company &amp; Legal</div>
            <ul className="space-y-2">
              <li>
                <button
                  type="button"
                  onClick={() => goPage('contact')}
                  className="hover:text-white cursor-pointer"
                >
                  Contact Engineering
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => goPage('privacy')}
                  className="hover:text-white cursor-pointer"
                >
                  Privacy &amp; Offline Storage
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => goPage('terms')}
                  className="hover:text-white cursor-pointer"
                >
                  Terms &amp; Boundary Notice
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-6 lg:px-10 py-5 flex flex-wrap items-center justify-between gap-3 text-[11px] text-white/55">
          <div className="flex items-center gap-2">
            <Compass className="w-3.5 h-3.5 text-[#FF6500]" />
            <span>© {new Date().getFullYear()} Markstone Geomatics. All rights reserved.</span>
          </div>
          <div className="font-mono">WGS84 · Arc 1960 · Offline-First Cadastre Suite</div>
        </div>
      </footer>
    </div>
  );
};
