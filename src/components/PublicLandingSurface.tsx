import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Compass,
  Cpu,
  Database,
  FileCheck2,
  Globe,
  KeyRound,
  Landmark,
  Layers,
  Lock,
  LogIn,
  Mail,
  MapPin,
  Menu,
  Moon,
  Radio,
  Route,
  Scale,
  Server,
  ShieldCheck,
  Smartphone,
  Sun,
  UserCheck,
  Webhook,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  AUTHORITATIVE_PACKAGES,
  computePriceSummary,
  getActivePriceVersion,
  loadAuthoritativePriceVersions,
  type PriceVersionRecord,
  type SupportedCurrency,
} from '../engine/commercialCatalogue';
import type { PublicPageId } from '../engine/navigationRouter';
import { isFirebaseAuthConfigured, signInWithGoogle } from '../lib/firebase';
import type { WorkspaceExperience } from '../types/parcel';
import { Badge, Button, InfoHint } from './ui/DesignSystem';
import { MarkstoneLogo } from './ui/MarkstoneLogo';

interface Props {
  user: User | null;
  activePage?: PublicPageId;
  darkTheme?: boolean;
  onToggleTheme?: () => void;
  onNavigatePage?: (page: PublicPageId) => void;
  onEnterWorkspace: (experience?: WorkspaceExperience) => void;
  onOpenPortal: () => void;
}

interface HeroPreset {
  id: string;
  label: string;
  dims: string;
  areaM2: string;
  decimals: string;
  perimeterM: string;
  zone: string;
  standard: string;
}

const HERO_PARCEL_PRESETS: readonly HeroPreset[] = [
  {
    id: 'ug-50x100',
    label: '50 × 100 feet',
    dims: '15.24 meters × 30.48 meters',
    areaM2: '464.52 m²',
    decimals: '11.48 decimals',
    perimeterM: '91.44 meters',
    zone: 'Arc 1960 / UTM 36N',
    standard: 'Uganda Urban Standard Plot',
  },
  {
    id: 'ug-100x100',
    label: '100 × 100 feet',
    dims: '30.48 meters × 30.48 meters',
    areaM2: '929.03 m²',
    decimals: '22.96 decimals',
    perimeterM: '121.92 meters',
    zone: 'Arc 1960 / UTM 36N',
    standard: 'Quarter-Acre Residential Plot',
  },
  {
    id: 'ug-acre',
    label: '1.00 Acre',
    dims: '63.61 meters × 63.61 meters',
    areaM2: '4,046.86 m²',
    decimals: '100.00 decimals',
    perimeterM: '254.46 meters',
    zone: 'WGS84 Karney Geodesic',
    standard: 'Estate Subdivision Parent Block',
  },
];

const TOP_NAV_ITEMS: Array<{ id: PublicPageId; label: string }> = [
  { id: 'features', label: 'Platform' },
  { id: 'solutions', label: 'Solutions' },
  { id: 'pricing', label: 'Pricing' },
  { id: 'mobile', label: 'Mobile Apps' },
  { id: 'enterprise', label: 'Enterprise' },
  { id: 'contact', label: 'Contact' },
];

const COMPARISON_ROWS: Array<{
  feature: string;
  personal: string;
  solo: string;
  practice: string;
  enterprise: string;
}> = [
  {
    feature: 'Offline local capture (no mandatory login)',
    personal: 'Included',
    solo: 'Included',
    practice: 'Included',
    enterprise: 'Included',
  },
  {
    feature: 'Included seats',
    personal: '1 seat',
    solo: '1 seat',
    practice: 'Up to 10 seats',
    enterprise: 'Up to 100+ seats',
  },
  {
    feature: 'Karney WGS84 geodesic area & COGO tools',
    personal: 'Included',
    solo: 'Included',
    practice: 'Included',
    enterprise: 'Included',
  },
  {
    feature: 'Satellite plotting, 50×100 ft presets & road marking',
    personal: 'Included',
    solo: 'Included',
    practice: 'Included',
    enterprise: 'Included',
  },
  {
    feature: 'Connected-graph subdivision & road planner',
    personal: 'Local drafts',
    solo: 'Full engine',
    practice: 'Full engine + QA',
    enterprise: 'Custom rulesets',
  },
  {
    feature: 'Primary Markstones & Survey Control Register',
    personal: 'Basic pins',
    solo: 'Full register',
    practice: 'Shared + audit',
    enterprise: 'Org-wide + API',
  },
  {
    feature: 'Client CRM, Projects, QA Review & Client Portal',
    personal: '—',
    solo: 'Basic',
    practice: 'Full workflow',
    enterprise: 'Multi-branch RBAC',
  },
  {
    feature: 'ESRI Shapefile (.prj), AutoCAD DXF & Print Deed Plans',
    personal: 'GeoJSON / CSV',
    solo: 'DXF + Print A4',
    practice: 'Full CAD / GIS',
    enterprise: 'Automated batches',
  },
  {
    feature: 'REST API v2, Scoped Keys & HMAC Webhooks',
    personal: '—',
    solo: '—',
    practice: 'Included',
    enterprise: 'High-throughput SLA',
  },
];

export const PublicLandingSurface: React.FC<Props> = ({
  user,
  activePage: controlledPage,
  darkTheme,
  onToggleTheme,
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
  const [priceVersions, setPriceVersions] = useState<PriceVersionRecord[]>(() =>
    loadAuthoritativePriceVersions(),
  );
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof darkTheme === 'boolean') return darkTheme;
    return typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';
  });

  // Auth / onboarding form states
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [signupExperience, setSignupExperience] = useState<WorkspaceExperience>('professional');
  const [signupOrgName, setSignupOrgName] = useState('');

  // Contact / demo form states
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

  useEffect(() => {
    if (typeof darkTheme === 'boolean') {
      setIsDark(darkTheme);
      return;
    }
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const obs = new MutationObserver(() => {
      setIsDark(document.documentElement.dataset.theme === 'dark');
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, [darkTheme]);

  useEffect(() => {
    fetch('/api/v1/catalogue')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { priceVersions?: PriceVersionRecord[] } | null) => {
        if (data?.priceVersions && data.priceVersions.length > 0) {
          setPriceVersions(data.priceVersions);
        }
      })
      .catch(() => {});
  }, []);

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

  const handleToggleThemeClick = () => {
    if (onToggleTheme) {
      onToggleTheme();
      return;
    }
    if (typeof document !== 'undefined') {
      const next = !isDark;
      document.documentElement.dataset.theme = next ? 'dark' : 'light';
      try {
        window.localStorage.setItem('markstone_theme', next ? 'dark' : 'light');
      } catch {
        // ignore
      }
      setIsDark(next);
    }
  };

  const handleSignInAndEnter = async (preferredExperience?: WorkspaceExperience) => {
    setAuthError(null);
    if (!isFirebaseAuthConfigured) {
      setAuthError(
        'Cloud Google Sign-In is not enabled on this deployment yet. You can enter the offline-first workspace immediately with full local persistence.',
      );
      return;
    }
    setAuthBusy(true);
    try {
      await signInWithGoogle();
      onEnterWorkspace(preferredExperience);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Sign-in was cancelled or blocked by the browser.',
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
      setContactError('Enter a valid work or personal email address.');
      return;
    }
    if (cleanMessage.length < 10) {
      setContactError('Please include a brief summary of your surveying or deployment needs.');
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

  const renderPricingCards = (compact = false) => (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {compact ? (
            <h2 className="text-xl md:text-2xl font-display font-bold text-ms-ink">
              Plans &amp; Packages
            </h2>
          ) : (
            <h1 className="text-2xl md:text-3xl font-display font-bold text-ms-ink">
              Plans &amp; Packages
            </h1>
          )}
          <InfoHint
            label="Commercial schedule notice"
            content="Rates are served from the shared versioned catalogue (/api/v1/catalogue). Personal offline mapping remains free without mandatory login."
          />
        </div>
        <div className="flex items-center gap-2 text-xs">
          <div className="inline-flex bg-ms-surface border border-ms-border p-0.5 ">
            <button
              type="button"
              onClick={() => setBillingCycle('monthly')}
              className={`px-3 py-1 cursor-pointer ${
                billingCycle === 'monthly'
                  ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                  : 'text-ms-secondary hover:text-ms-ink'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle('annual')}
              className={`px-3 py-1 cursor-pointer ${
                billingCycle === 'annual'
                  ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                  : 'text-ms-secondary hover:text-ms-ink'
              }`}
            >
              Annual (Save)
            </button>
          </div>
          <select
            aria-label="Pricing currency"
            value={currency}
            onChange={(e) => setCurrency(e.target.value as SupportedCurrency)}
            className="h-8 px-2.5 text-xs text-ms-ink"
          >
            <option value="USD">USD ($)</option>
            <option value="UGX">UGX</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
        {AUTHORITATIVE_PACKAGES.map((pkg) => {
          const pv =
            getActivePriceVersion(priceVersions, pkg.code, currency) ??
            getActivePriceVersion(priceVersions, pkg.code, 'USD');
          const summary = pv ? computePriceSummary(pv) : null;
          const featured = pkg.code === 'practice';
          const displayPrice = !summary
            ? '$0'
            : billingCycle === 'monthly'
              ? summary.monthlyFormatted
              : summary.annualMonthlyEquivalentFormatted;
          const periodLine =
            pkg.code === 'personal'
              ? 'Offline-first forever · No login required'
              : billingCycle === 'monthly'
                ? `/ month · up to ${pkg.seatLimit} seat${pkg.seatLimit > 1 ? 's' : ''}`
                : `/ mo equiv · billed ${summary?.annualTotalFormatted}/yr`;

          return (
            <div
              key={pkg.code}
              className={`p-5 border flex flex-col justify-between space-y-5 ${
                featured
                  ? 'bg-ms-rail-bg text-ms-rail-text border-ms-brand'
                  : 'bg-ms-surface text-ms-ink border-ms-border'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-bold text-[16px]">{pkg.name}</span>
                  {featured && <Badge tone="brand">Most Popular</Badge>}
                </div>
                <div className="space-y-1">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-3xl font-bold font-mono tabular-nums">
                      {displayPrice}
                    </span>
                    <span
                      className={`text-[11px] ${
                        featured ? 'text-ms-rail-muted' : 'text-ms-muted'
                      }`}
                    >
                      {billingCycle === 'monthly' || pkg.code === 'personal' ? '' : '/mo'}
                    </span>
                  </div>
                  <div
                    className={`text-[12px] ${
                      featured ? 'text-ms-rail-muted' : 'text-ms-muted'
                    }`}
                  >
                    {periodLine}
                  </div>
                </div>
                <p
                  className={`text-[13px] leading-snug ${
                    featured ? 'text-ms-rail-muted' : 'text-ms-secondary'
                  }`}
                >
                  {pkg.tagline}
                </p>
                <ul className="space-y-2 pt-2 border-t border-ms-border/40 text-[12px]">
                  {(compact ? pkg.highlights.slice(0, 4) : pkg.highlights).map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check
                        className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                          featured ? 'text-[#B9E5A8]' : 'text-ms-success'
                        }`}
                      />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <Button
                variant={featured ? 'primary' : 'secondary'}
                size="sm"
                className="w-full"
                onClick={() => {
                  if (pkg.code === 'enterprise') {
                    goPage('contact');
                  } else if (pkg.code === 'personal') {
                    onEnterWorkspace('personal');
                  } else {
                    setSignupExperience('professional');
                    goPage('signup');
                  }
                }}
              >
                {pkg.code === 'enterprise'
                  ? 'Contact Enterprise Sales'
                  : pkg.code === 'personal'
                    ? 'Open Personal Workspace'
                    : `Start ${pkg.name}`}
              </Button>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-ms-canvas text-ms-ink flex flex-col">
      {/* Persistent SaaS Navigation Header (Charcoal #191F24 in both light & dark modes) */}
      <header className="ms-nav-bar sticky top-0 z-40 bg-ms-rail-bg text-ms-rail-text border-b border-ms-rail-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6 min-w-0">
            <button
              type="button"
              onClick={() => goPage('home')}
              aria-label="Markstone home"
              className="flex items-center shrink-0 cursor-pointer"
            >
              <MarkstoneLogo
                layout="compact"
                treatment="reverse"
                background="dark"
                width={156}
                height={32}
                accessibilityLabel="Markstone"
              />
            </button>

            <nav
              aria-label="Primary SaaS navigation"
              className="hidden lg:flex items-center gap-1"
            >
              {TOP_NAV_ITEMS.map((item) => {
                const active = currentPage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => goPage(item.id)}
                    className={`px-3 py-1.5 text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      active
                        ? 'bg-ms-rail-surface text-white font-semibold'
                        : 'text-ms-rail-muted hover:text-white hover:bg-ms-rail-hover'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleThemeClick}
              title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex items-center justify-center w-8 h-8 text-ms-rail-muted hover:text-white hover:bg-ms-rail-hover cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onOpenPortal}
              className="hidden md:inline-flex items-center px-2.5 h-8 text-[13px] font-medium text-ms-rail-muted hover:text-white hover:bg-ms-rail-hover whitespace-nowrap cursor-pointer"
            >
              Client Portal
            </button>

            {!user && (
              <button
                type="button"
                onClick={() => goPage('login')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 h-8 text-[13px] font-medium text-ms-rail-text border border-ms-rail-border hover:bg-ms-rail-hover whitespace-nowrap cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In
              </button>
            )}

            <button
              type="button"
              onClick={() => (user ? onEnterWorkspace() : goPage('signup'))}
              className="ms-btn-action inline-flex items-center gap-1.5 px-3.5 h-8 text-[13px] whitespace-nowrap cursor-pointer"
            >
              <span>{user ? 'Open Workspace' : 'Start Free'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="lg:hidden inline-flex items-center justify-center w-8 h-8 text-ms-rail-text hover:bg-ms-rail-hover cursor-pointer"
            >
              {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Navigation */}
        {mobileNavOpen && (
          <div className="lg:hidden border-t border-ms-rail-border bg-ms-rail-bg px-4 py-3 space-y-1">
            {TOP_NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => goPage(item.id)}
                className={`w-full text-left px-3 py-2 text-[14px] font-medium cursor-pointer ${
                  currentPage === item.id
                    ? 'bg-ms-rail-surface text-white font-semibold'
                    : 'text-ms-rail-muted hover:text-white hover:bg-ms-rail-hover'
                }`}
              >
                {item.label}
              </button>
            ))}
            <div className="pt-2 mt-2 border-t border-ms-rail-border flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onOpenPortal}
                className="flex-1 px-3 py-2 text-[13px] font-medium text-ms-rail-text bg-ms-rail-surface cursor-pointer"
              >
                Client Portal
              </button>
              <button
                type="button"
                onClick={() => goPage('login')}
                className="flex-1 px-3 py-2 text-[13px] font-medium text-ms-rail-text border border-ms-rail-border cursor-pointer"
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => onEnterWorkspace()}
                className="w-full ms-btn-action px-3 py-2 text-[13px] cursor-pointer"
              >
                Launch Offline Workspace
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Page Router */}
      <main className="flex-1">
        {/* ==================== PAGE 1: HOME ==================== */}
        {currentPage === 'home' && (
          <div>
            {/* Full-Bleed Architectural Charcoal Hero */}
            <section className="bg-ms-rail-bg text-ms-rail-text border-b border-ms-rail-border">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 md:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-7 space-y-5">
                  <div className="text-[12px] font-mono uppercase tracking-wider text-ms-rail-muted">
                    WGS84 Geodesic · Arc 1960 / UTM · Web, Android &amp; iOS
                  </div>
                  <h1 className="font-display font-bold text-white leading-[1.12] tracking-tight text-[clamp(2rem,4vw,3.25rem)]">
                    Precision land surveying, subdivision planning, and cadastral records built for the field.
                  </h1>
                  <p className="text-[14px] text-ms-rail-muted leading-relaxed max-w-2xl">
                    Capture boundary observations offline without a login, run exact ellipsoidal
                    calculations and connected-graph subdivisions, tie surveys to Primary
                    Markstones, and deliver verified DXF, Shapefile, and Deed Plan dossiers.
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => onEnterWorkspace()}
                      className="ms-btn-action inline-flex items-center gap-2 px-5 h-11 text-[14px] cursor-pointer"
                    >
                      <span>Launch Offline Workspace</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => goPage('pricing')}
                      className="inline-flex items-center gap-2 px-5 h-11 text-[14px] font-semibold text-white border border-ms-rail-border hover:bg-ms-rail-hover cursor-pointer"
                    >
                      View Plans &amp; Pricing
                    </button>
                    <button
                      type="button"
                      onClick={() => goPage('contact')}
                      className="inline-flex items-center gap-1.5 px-3 h-11 text-[13px] font-medium text-ms-rail-muted hover:text-white cursor-pointer"
                    >
                      Book Practice Demo
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-4 pt-4 border-t border-ms-rail-border max-w-xl">
                    <div>
                      <div className="font-mono font-bold text-white text-[15px] tabular-nums">
                        Karney WGS84
                      </div>
                      <div className="text-[12px] text-ms-rail-muted">
                        Exact ellipsoidal area &amp; bearings
                      </div>
                    </div>
                    <div>
                      <div className="font-mono font-bold text-white text-[15px] tabular-nums">
                        Offline-First
                      </div>
                      <div className="text-[12px] text-ms-rail-muted">
                        Zero mandatory login in the field
                      </div>
                    </div>
                    <div>
                      <div className="font-mono font-bold text-white text-[15px] tabular-nums">
                        CAD + GIS
                      </div>
                      <div className="text-[12px] text-ms-rail-muted">
                        DXF, Shapefile .prj, GeoJSON, PDF
                      </div>
                    </div>
                  </div>
                </div>

                {/* Interactive Live Geodesic Spec Plate (Real Calculation Reference) */}
                <div className="lg:col-span-5">
                  <div className="bg-ms-rail-surface border border-ms-rail-border p-5 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[12px] font-mono uppercase tracking-wider text-ms-rail-muted">
                        Live Parcel Geometry Reference
                      </div>
                      <span className="text-[11px] font-mono text-[#B9E5A8]">
                        0.0 m² Overlap Guard
                      </span>
                    </div>

                    <div className="flex gap-1 bg-ms-rail-bg p-1 ">
                      {HERO_PARCEL_PRESETS.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setHeroPresetId(p.id)}
                          className={`flex-1 py-1.5 px-2 text-[12px] font-mono cursor-pointer ${
                            heroPresetId === p.id
                              ? 'bg-ms-brand text-ms-brand-fg font-bold'
                              : 'text-ms-rail-muted hover:text-white'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>

                    {/* Technical SVG parcel footprint */}
                    <div className="bg-ms-rail-bg border border-ms-rail-border p-4">
                      <svg
                        viewBox="0 0 320 140"
                        className="w-full h-32"
                        role="img"
                        aria-label={`Synthetic parcel geometry diagram for ${activePreset.label}`}
                      >
                        <defs>
                          <pattern
                            id="ms-hero-grid"
                            width="20"
                            height="20"
                            patternUnits="userSpaceOnUse"
                          >
                            <path
                              d="M 20 0 L 0 0 0 20"
                              fill="none"
                              stroke="#30373F"
                              strokeWidth="0.7"
                            />
                          </pattern>
                        </defs>
                        <rect width="320" height="140" fill="url(#ms-hero-grid)" />
                        {/* Road reserve corridor */}
                        <rect
                          x="20"
                          y="108"
                          width="280"
                          height="20"
                          fill="#252C33"
                          stroke="#646C75"
                          strokeDasharray="4 3"
                        />
                        <text
                          x="160"
                          y="121"
                          textAnchor="middle"
                          fill="#D2D5D8"
                          fontSize="8.5"
                          fontFamily="DM Mono, monospace"
                        >
                          ACCESS ROAD RESERVE · 9.0 m
                        </text>
                        {/* Parcel polygon */}
                        <polygon
                          points="70,22 250,22 250,104 70,104"
                          fill="rgba(255,101,0,0.16)"
                          stroke="#FF6500"
                          strokeWidth="2"
                        />
                        {/* Corner beacons */}
                        {[
                          { x: 70, y: 22, l: 'M1' },
                          { x: 250, y: 22, l: 'M2' },
                          { x: 250, y: 104, l: 'M3' },
                          { x: 70, y: 104, l: 'M4' },
                        ].map((c) => (
                          <g key={c.l}>
                            <circle
                              cx={c.x}
                              cy={c.y}
                              r="4"
                              fill="#FF6500"
                              stroke="#191F24"
                              strokeWidth="1.5"
                            />
                            <text
                              x={c.x + (c.x < 160 ? -18 : 8)}
                              y={c.y + 4}
                              fill="#FFFFFF"
                              fontSize="9"
                              fontFamily="DM Mono, monospace"
                            >
                              {c.l}
                            </text>
                          </g>
                        ))}
                        {/* Primary Markstone tie line */}
                        <line
                          x1="28"
                          y1="26"
                          x2="70"
                          y2="22"
                          stroke="#BBD3FF"
                          strokeWidth="1.2"
                          strokeDasharray="3 2"
                        />
                        <polygon points="28,19 34,30 22,30" fill="#BBD3FF" />
                        <text
                          x="14"
                          y="42"
                          fill="#BBD3FF"
                          fontSize="8"
                          fontFamily="DM Mono, monospace"
                        >
                          PM-01
                        </text>
                        <text
                          x="160"
                          y="60"
                          textAnchor="middle"
                          fill="#FFFFFF"
                          fontSize="11"
                          fontWeight="700"
                          fontFamily="DM Mono, monospace"
                        >
                          {activePreset.areaM2}
                        </text>
                        <text
                          x="160"
                          y="76"
                          textAnchor="middle"
                          fill="#D2D5D8"
                          fontSize="9.5"
                          fontFamily="DM Mono, monospace"
                        >
                          {activePreset.dims} · {activePreset.decimals}
                        </text>
                      </svg>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 text-[12px]">
                      <div className="bg-ms-rail-bg p-2.5 border border-ms-rail-border">
                        <div className="text-[11px] text-ms-rail-muted">Standard</div>
                        <div className="font-semibold text-white truncate">
                          {activePreset.standard}
                        </div>
                      </div>
                      <div className="bg-ms-rail-bg p-2.5 border border-ms-rail-border">
                        <div className="text-[11px] text-ms-rail-muted">Perimeter · CRS</div>
                        <div className="font-mono text-white truncate tabular-nums">
                          {activePreset.perimeterM} · {activePreset.zone}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Two Distinct Workspaces Band */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-6">
              <div className="max-w-2xl space-y-2">
                <div className="text-[12px] font-mono uppercase tracking-wider text-ms-link font-semibold">
                  Two Purpose-Built Workspaces
                </div>
                <h2 className="text-2xl md:text-3xl font-display font-bold text-ms-ink">
                  Start privately on one parcel or run a multi-surveyor practice.
                </h2>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-5 bg-ms-surface border border-ms-border p-6 flex flex-col justify-between space-y-5">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-mono uppercase tracking-wider text-ms-muted">
                        01 · Personal Workspace
                      </span>
                      <Badge tone="neutral">Free Offline</Badge>
                    </div>
                    <h3 className="text-xl font-display font-bold text-ms-ink">
                      Landowners, farmers &amp; estate managers
                    </h3>
                    <p className="text-[13px] text-ms-secondary leading-relaxed">
                      Map plots from satellite imagery or walk boundaries with GNSS, compute exact
                      areas in acres, decimals, hectares, and square metres, and store local records
                      with zero mandatory clients or projects.
                    </p>
                    <ul className="space-y-2 text-[13px] text-ms-ink pt-1">
                      <li className="flex items-center gap-2">
                        <Check className="w-4 h-4 text-ms-success shrink-0" />
                        <span>Direct New Survey → Capture → Save → My Land → Export</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="w-4 h-4 text-ms-success shrink-0" />
                        <span>Uganda 50×100 ft standard plot templates &amp; overlap warnings</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="w-4 h-4 text-ms-success shrink-0" />
                        <span>Local browser &amp; mobile storage without creating an account</span>
                      </li>
                    </ul>
                  </div>
                  <Button
                    variant="secondary"
                    size="md"
                    onClick={() => onEnterWorkspace('personal')}
                  >
                    Open Personal Workspace
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                </div>

                <div className="lg:col-span-7 bg-ms-surface border border-ms-border p-6 flex flex-col justify-between space-y-5">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-mono uppercase tracking-wider text-ms-link font-semibold">
                        02 · Professional Workspace
                      </span>
                      <Badge tone="brand">Survey Firms &amp; Developers</Badge>
                    </div>
                    <h3 className="text-xl font-display font-bold text-ms-ink">
                      Licensed surveyors, geomatics teams &amp; land developers
                    </h3>
                    <p className="text-[13px] text-ms-secondary leading-relaxed">
                      Run complete engagements from Client → Project → Survey Assignment → Field
                      Capture → Computations → Quality Review → Approval → Client Portal Delivery,
                      backed by PostgreSQL Cloud SQL and role-based permissions.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-[13px]">
                      <div className="p-3 bg-ms-surface-secondary border border-ms-border">
                        <div className="font-semibold text-ms-ink">
                          Survey Control &amp; Primary Markstones
                        </div>
                        <div className="text-[12px] text-ms-secondary mt-0.5">
                          Arc 1960 UTM 36N/36S ties, JRJ &amp; District Land Board readiness checks.
                        </div>
                      </div>
                      <div className="p-3 bg-ms-surface-secondary border border-ms-border">
                        <div className="font-semibold text-ms-ink">
                          Connected-Graph Subdivision
                        </div>
                        <div className="text-[12px] text-ms-secondary mt-0.5">
                          Zero-landlocked lot layouts, road reserves, set-backs, and title area
                          reconciliation.
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Button
                      variant="primary"
                      size="md"
                      onClick={() => onEnterWorkspace('professional')}
                    >
                      Open Professional Workspace
                      <ArrowRight className="w-4 h-4" />
                    </Button>
                    <Button variant="secondary" size="md" onClick={() => goPage('features')}>
                      Explore All Modules
                    </Button>
                  </div>
                </div>
              </div>
            </section>

            {/* Asymmetric Capabilities Strip */}
            <section className="border-y border-ms-border bg-ms-surface">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="text-[12px] font-mono uppercase tracking-wider text-ms-muted">
                      Core Engineering Architecture
                    </div>
                    <h2 className="text-2xl font-display font-bold text-ms-ink">
                      Deterministic math, immutable field evidence, zero silent overwrites.
                    </h2>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => goPage('features')}>
                    Full technical breakdown
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                  <div className="md:col-span-7 p-5 bg-ms-surface-secondary border border-ms-border space-y-2.5">
                    <div className="flex items-center gap-2 text-ms-ink font-display font-bold text-[15px]">
                      <Compass className="w-4 h-4 text-ms-link" />
                      <span>01. Satellite GIS, Boundary Editor &amp; Overlap Protection</span>
                    </div>
                    <p className="text-[13px] text-ms-secondary leading-relaxed">
                      Lock map panning while editing vertices, snap magnetically to neighbouring
                      boundaries, protect fixed monument pins, mark road corridors, and run exact
                      polygon-clipping overlap checks before saving a new immutable revision.
                    </p>
                  </div>
                  <div className="md:col-span-5 p-5 bg-ms-surface-secondary border border-ms-border space-y-2.5">
                    <div className="flex items-center gap-2 text-ms-ink font-display font-bold text-[15px]">
                      <Smartphone className="w-4 h-4 text-ms-link" />
                      <span>02. Native Android &amp; iOS Field Apps</span>
                    </div>
                    <p className="text-[13px] text-ms-secondary leading-relaxed">
                      Built for offline capture with Room/SQLite on Android and GRDB/FieldBook on
                      iOS, keeping raw GNSS evidence separated from edited boundaries.
                    </p>
                  </div>
                  <div className="md:col-span-5 p-5 bg-ms-surface-secondary border border-ms-border space-y-2.5">
                    <div className="flex items-center gap-2 text-ms-ink font-display font-bold text-[15px]">
                      <Landmark className="w-4 h-4 text-ms-link" />
                      <span>03. Uganda MLHUD &amp; Land Board Alignment</span>
                    </div>
                    <p className="text-[13px] text-ms-secondary leading-relaxed">
                      Track Instruction to Survey (IS), Job Record Jacket (JRJ), SRB surveyor
                      registration, ALC witnessing, and Arc 1960 Primary Markstone ties.
                    </p>
                  </div>
                  <div className="md:col-span-7 p-5 bg-ms-surface-secondary border border-ms-border space-y-2.5">
                    <div className="flex items-center gap-2 text-ms-ink font-display font-bold text-[15px]">
                      <Database className="w-4 h-4 text-ms-link" />
                      <span>04. PostgreSQL Sync, REST API v2 &amp; Signed Deliverables</span>
                    </div>
                    <p className="text-[13px] text-ms-secondary leading-relaxed">
                      Multi-tenant PostgreSQL persistence with per-operation sync acknowledgements,
                      scoped Bearer API keys, HMAC webhooks, AutoCAD DXF, ESRI Shapefile, and A4
                      printable Deed Plans &amp; QA Certificates.
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Pricing Preview */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-6">
              {renderPricingCards(true)}
              <div className="text-center">
                <Button variant="secondary" size="md" onClick={() => goPage('pricing')}>
                  Compare All Plan Features &amp; Limits
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </div>
            </section>
          </div>
        )}

        {/* ==================== PAGE 2: PLATFORM & FEATURES ==================== */}
        {currentPage === 'features' && (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-8">
            <div className="bg-ms-surface border border-ms-border p-6 md:p-8 flex flex-wrap items-center justify-between gap-6">
              <div className="max-w-2xl space-y-2">
                <div className="text-[12px] font-mono uppercase tracking-wider text-ms-link font-semibold">
                  Markstone Platform Capabilities
                </div>
                <h1 className="text-2xl md:text-3xl font-display font-bold text-ms-ink">
                  Every surveying, mapping, planning, and cadastral tool in one coherent system.
                </h1>
                <p className="text-[14px] text-ms-secondary leading-relaxed">
                  Designed around real field workflows: raw GNSS observations stay immutable,
                  revisions are versioned and diffable, and every area calculation runs on Karney
                  WGS84 geodesy.
                </p>
              </div>
              <Button variant="primary" size="md" onClick={() => onEnterWorkspace()}>
                Open Map Explorer
                <ArrowRight className="w-4 h-4" />
              </Button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                {
                  num: '01',
                  icon: <Globe className="w-5 h-5 text-ms-link" />,
                  title: 'Satellite GIS, Remote Plotting & Road Reserves',
                  points: [
                    'Compact GIS Ribbon with Satellite, Hybrid, Terrain, Roadmap & offline CAD Vector modes.',
                    '3-mode satellite plotting: freehand Trace Plot, Uganda 50×100 ft / custom ft presets with bearing rotation, and buffered Mark Road corridors.',
                    'Exact polygon-clipping overlap detection and one-click Auto-Trim protecting locked monuments.',
                  ],
                },
                {
                  num: '02',
                  icon: <Compass className="w-5 h-5 text-ms-link" />,
                  title: 'Karney WGS84 Geodesy, COGO & CRS Transforms',
                  points: [
                    'Ellipsoidal area, perimeter, bearings, reverse bearings, and multi-unit reporting (m², ha, acres, decimals, ft²).',
                    'Coordinate transformations between WGS84 (DD/DMS), UTM, and Arc 1960 UTM 36N/36S.',
                    'Bowditch traverse adjustment, bearing-distance resection, radiation, and target-area splits.',
                  ],
                },
                {
                  num: '03',
                  icon: <Route className="w-5 h-5 text-ms-link" />,
                  title: 'Connected-Graph Subdivision & Land Planning',
                  points: [
                    'Configurable country & district planning rulesets (minimum plot width/depth, road widths, setbacks, open space).',
                    'Connected-graph access validation guaranteeing zero landlocked plots with public road frontage.',
                    'Exportable Subdivision Concept Reports and lot-by-lot schedule tables.',
                  ],
                },
                {
                  num: '04',
                  icon: <MapPin className="w-5 h-5 text-ms-link" />,
                  title: 'Survey Control Register & Primary Markstones',
                  points: [
                    'Register official Primary Markstones, concrete beacons, iron pins, and trig stations with datum & accuracy provenance.',
                    'Automatic geodesic tie-line calculation from Primary Markstones to parcel corners.',
                    '32-column CSV control register import/export and synthetic provenance guards.',
                  ],
                },
                {
                  num: '05',
                  icon: <Lock className="w-5 h-5 text-ms-link" />,
                  title: 'Map-Locked Boundary Editor & Revision Lineage',
                  points: [
                    'Dedicated Edit Lock mode prevents accidental map panning while moving vertices or inserting points.',
                    'Pin/lock fixed physical monuments so parallel edge offsets and auto-trims never shift verified beacons.',
                    'Full undo/redo history, local recovery drafts, and side-by-side revision comparison.',
                  ],
                },
                {
                  num: '06',
                  icon: <FileCheck2 className="w-5 h-5 text-ms-link" />,
                  title: 'CAD, GIS & Print Deed Plan Deliverables',
                  points: [
                    'Export ESRI Shapefile (.zip with .shp/.shx/.dbf/.prj), AutoCAD DXF (UTM), GeoJSON, KML, and CSV.',
                    'Print-ready A4 Deed Plans and deterministic QA Certificates with title-area reconciliation.',
                    'Share controlled read-only dossiers directly through the Client Portal.',
                  ],
                },
              ].map((mod) => (
                <div
                  key={mod.num}
                  className="bg-ms-surface border border-ms-border p-5 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      {mod.icon}
                      <h2 className="font-display font-bold text-[16px] text-ms-ink">
                        {mod.title}
                      </h2>
                    </div>
                    <span className="font-mono text-xs text-ms-muted">{mod.num}</span>
                  </div>
                  <ul className="space-y-2 text-[13px] text-ms-secondary">
                    {mod.points.map((pt) => (
                      <li key={pt} className="flex items-start gap-2">
                        <Check className="w-3.5 h-3.5 text-ms-success shrink-0 mt-0.5" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ==================== PAGE 3: SOLUTIONS & WORKFLOWS ==================== */}
        {currentPage === 'solutions' && (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-8">
            <div className="max-w-3xl space-y-2">
              <div className="text-[12px] font-mono uppercase tracking-wider text-ms-link font-semibold">
                Solutions by Role &amp; Practice
              </div>
              <h1 className="text-2xl md:text-3xl font-display font-bold text-ms-ink">
                Structured workflows from field capture to signed land deliverables.
              </h1>
              <p className="text-[14px] text-ms-secondary leading-relaxed">
                Markstone adapts its navigation and governance controls to match whether you are
                managing personal family land or running an accredited surveying firm.
              </p>
            </div>

            <div className="space-y-4">
              {[
                {
                  icon: <UserCheck className="w-5 h-5 text-ms-link" />,
                  audience: 'Independent Landowners & Agribusiness',
                  workspace: 'Personal Workspace',
                  flow: 'New Survey → Satellite / GNSS Capture → Area & Perimeter → Save to My Land → Print / Export',
                  summary:
                    'Keep a clean private archive of your plots, title documents, purchase agreements, and mutation records without CRM overhead or mandatory cloud accounts.',
                  ctaLabel: 'Launch Personal Workspace',
                  onCta: () => onEnterWorkspace('personal'),
                },
                {
                  icon: <Building2 className="w-5 h-5 text-ms-link" />,
                  audience: 'Licensed Survey Practices & Engineering Consultancies',
                  workspace: 'Professional Workspace',
                  flow: 'Client → Project → Survey Assignment → Field Capture → Computations → QA Review → Approval → Client Portal',
                  summary:
                    'Assign fieldworkers cleanly, separate reviewer sign-off from field edits, reconcile declared title area against observed geometry, and track job cards and invoicing.',
                  ctaLabel: 'Launch Professional Workspace',
                  onCta: () => onEnterWorkspace('professional'),
                },
                {
                  icon: <Layers className="w-5 h-5 text-ms-link" />,
                  audience: 'Real Estate & Subdivision Developers',
                  workspace: 'Subdivision & Road Planner',
                  flow: 'Parent Block → Road Reserve Corridor → Standard Plot Presets (50×100 ft) → Overlap Guard → Lot Schedule & DXF',
                  summary:
                    'Plan estate layouts with guaranteed road access, automatic overlap prevention against roads and neighbouring blocks, and instant net-sellable area breakdowns.',
                  ctaLabel: 'Explore Subdivision Tools',
                  onCta: () => onEnterWorkspace('professional'),
                },
                {
                  icon: <Landmark className="w-5 h-5 text-ms-link" />,
                  audience: 'Uganda MLHUD, NLIS & District Land Board Preparation',
                  workspace: 'Cadastral Compliance Panel',
                  flow: 'Primary Markstone Tie (Arc 1960) → IS & JRJ Metadata → ALC Demarcation → 6-Point Readiness Audit → Indicative Deed Plan Summary',
                  summary:
                    'Organise cadastral attributes aligned with Uganda Survey Act (Cap 232) and Land Act (Cap 227) processes while preserving clear indicative vs. official survey boundaries.',
                  ctaLabel: 'Talk to Our Geomatics Team',
                  onCta: () => goPage('contact'),
                },
              ].map((sol) => (
                <div
                  key={sol.audience}
                  className="bg-ms-surface border border-ms-border p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center"
                >
                  <div className="lg:col-span-9 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {sol.icon}
                      <h2 className="font-display font-bold text-lg text-ms-ink">{sol.audience}</h2>
                      <Badge tone="neutral">{sol.workspace}</Badge>
                    </div>
                    <div className="font-mono text-[12px] text-ms-link bg-ms-brand-subtle px-3 py-1.5 inline-block">
                      {sol.flow}
                    </div>
                    <p className="text-[13px] text-ms-secondary leading-relaxed">{sol.summary}</p>
                  </div>
                  <div className="lg:col-span-3 flex lg:justify-end">
                    <Button variant="secondary" size="md" onClick={sol.onCta}>
                      {sol.ctaLabel}
                      <ArrowRight className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ==================== PAGE 4: PRICING ==================== */}
        {currentPage === 'pricing' && (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-10">
            {renderPricingCards(false)}

            {/* Concrete Feature Comparison Matrix */}
            <div className="bg-ms-surface border border-ms-border overflow-hidden">
              <div className="px-5 py-4 border-b border-ms-border">
                <h2 className="font-display font-bold text-lg text-ms-ink">
                  Detailed Capability Comparison
                </h2>
                <p className="text-[13px] text-ms-secondary mt-0.5">
                  Every tier preserves offline local capture and Karney WGS84 geodetic precision.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="bg-ms-surface-secondary border-b border-ms-border text-ms-ink">
                      <th className="py-3 px-4 font-semibold">Capability</th>
                      <th className="py-3 px-4 font-semibold">Personal</th>
                      <th className="py-3 px-4 font-semibold">Solo Surveyor</th>
                      <th className="py-3 px-4 font-semibold text-ms-link">Survey Practice</th>
                      <th className="py-3 px-4 font-semibold">Enterprise</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ms-border">
                    {COMPARISON_ROWS.map((row) => (
                      <tr key={row.feature} className="hover:bg-ms-surface-hover/50">
                        <td className="py-2.5 px-4 font-medium text-ms-ink">{row.feature}</td>
                        <td className="py-2.5 px-4 text-ms-secondary">{row.personal}</td>
                        <td className="py-2.5 px-4 text-ms-secondary">{row.solo}</td>
                        <td className="py-2.5 px-4 font-semibold text-ms-ink">{row.practice}</td>
                        <td className="py-2.5 px-4 text-ms-secondary">{row.enterprise}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Pricing FAQ */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-ms-surface border border-ms-border p-5 space-y-1.5">
                <h3 className="font-display font-bold text-[14px] text-ms-ink">
                  Can I use Markstone completely offline without paying?
                </h3>
                <p className="text-[13px] text-ms-secondary leading-relaxed">
                  Yes. The Personal workspace stores parcels locally in your browser or mobile
                  device with zero mandatory login and full WGS84 measurement accuracy.
                </p>
              </div>
              <div className="bg-ms-surface border border-ms-border p-5 space-y-1.5">
                <h3 className="font-display font-bold text-[14px] text-ms-ink">
                  How are UGX and USD rates managed?
                </h3>
                <p className="text-[13px] text-ms-secondary leading-relaxed">
                  Pricing is governed by a single versioned commercial catalogue served from the
                  backend API so quotes, subscriptions, and operator invoices stay consistent.
                </p>
              </div>
              <div className="bg-ms-surface border border-ms-border p-5 space-y-1.5">
                <h3 className="font-display font-bold text-[14px] text-ms-ink">
                  Do you support private cloud or institutional deployments?
                </h3>
                <p className="text-[13px] text-ms-secondary leading-relaxed">
                  Yes. Enterprise plans include dedicated PostgreSQL Cloud SQL instances, custom
                  district planning rulesets, and onboarding for surveying teams.
                </p>
              </div>
            </div>
          </section>
        )}

        {/* ==================== PAGE 5: MOBILE FIELD APPS ==================== */}
        {currentPage === 'mobile' && (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-8">
            <div className="bg-ms-rail-bg text-ms-rail-text p-6 md:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-8 space-y-3">
                <div className="text-[12px] font-mono uppercase tracking-wider text-ms-rail-muted">
                  Native Field Capture · Android &amp; iOS
                </div>
                <h1 className="text-2xl md:text-3xl font-display font-bold text-white">
                  Built for real field conditions where cellular coverage ends.
                </h1>
                <p className="text-[14px] text-ms-rail-muted leading-relaxed max-w-2xl">
                  Markstone Android (Kotlin + Jetpack Compose) and iOS (SwiftUI + SurveyCore) run
                  the same deterministic WGS84 geodesic engine and planning rulesets as the Web
                  platform, keeping immutable observation logs separate from edited parcel rings.
                </p>
              </div>
              <div className="lg:col-span-4 flex flex-wrap lg:justify-end gap-2">
                <Button variant="primary" size="md" onClick={() => goPage('contact')}>
                  Request Field App Beta
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-ms-surface border border-ms-border p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-display font-bold text-lg text-ms-ink">
                    <Smartphone className="w-5 h-5 text-ms-link" />
                    <span>Android Field App</span>
                  </div>
                  <Badge tone="neutral">Kotlin · Compose · Room</Badge>
                </div>
                <ul className="space-y-2 text-[13px] text-ms-secondary">
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-ms-success shrink-0 mt-0.5" />
                    <span>
                      5-tab field navigation: Field, Plots, Markstones, Review, and Settings.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-ms-success shrink-0 mt-0.5" />
                    <span>
                      Offline local SQLite/Room database with zero login gate and external Bluetooth
                      GNSS / RTK NMEA-0183 ingestion.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-ms-success shrink-0 mt-0.5" />
                    <span>
                      On-device Survey Control Register, Planning Settings, and Divide Land engine.
                    </span>
                  </li>
                </ul>
              </div>

              <div className="bg-ms-surface border border-ms-border p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-display font-bold text-lg text-ms-ink">
                    <Radio className="w-5 h-5 text-ms-link" />
                    <span>iOS Field App</span>
                  </div>
                  <Badge tone="neutral">SwiftUI · SurveyCore · FieldBook</Badge>
                </div>
                <ul className="space-y-2 text-[13px] text-ms-secondary">
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-ms-success shrink-0 mt-0.5" />
                    <span>4-tab native interface: Field, Plots, Review, and Settings.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-ms-success shrink-0 mt-0.5" />
                    <span>
                      6-fix / 5-second GNSS stability gate with accuracy indicators and immutable
                      fieldbook evidence capture.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-ms-success shrink-0 mt-0.5" />
                    <span>
                      Shared GeoPackage (.gpkg) and REST v2 joint field pack synchronization with
                      the web workspace.
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          </section>
        )}

        {/* ==================== PAGE 6: ENTERPRISE, API & SECURITY ==================== */}
        {currentPage === 'enterprise' && (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-8">
            <div className="max-w-3xl space-y-2">
              <div className="text-[12px] font-mono uppercase tracking-wider text-ms-link font-semibold">
                Enterprise, API &amp; Governance
              </div>
              <h1 className="text-2xl md:text-3xl font-display font-bold text-ms-ink">
                Built for regulated land records, auditability, and GIS integration.
              </h1>
              <p className="text-[14px] text-ms-secondary leading-relaxed">
                Integrate Markstone directly into municipal GIS servers, banking collateral systems,
                or enterprise ERP pipelines with strict workspace isolation and cryptographic audit
                trails.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                {
                  icon: <KeyRound className="w-5 h-5 text-ms-link" />,
                  title: 'Scoped Bearer API v2',
                  body: 'Provision fine-grained API tokens (parcels:read, parcels:write, exports:read, webhooks:manage) with SHA-256 hash storage and instant revocation.',
                },
                {
                  icon: <Webhook className="w-5 h-5 text-ms-link" />,
                  title: 'HMAC-SHA256 Webhooks',
                  body: 'Receive signed real-time notifications whenever boundaries are published, approved, or subdivided, with secret rotation and delivery logs.',
                },
                {
                  icon: <Server className="w-5 h-5 text-ms-link" />,
                  title: 'PostgreSQL Cloud SQL',
                  body: 'Multi-tenant relational storage with conflict-safe revision syncing, explicit per-operation acknowledgements, and downloadable evidence blobs.',
                },
                {
                  icon: <ShieldCheck className="w-5 h-5 text-ms-link" />,
                  title: 'RBAC & Review Separation',
                  body: 'Enforce Owner, Admin, Reviewer, Fieldworker, and Client Viewer roles so field capture cannot silently bypass licensed surveyor QA review.',
                },
                {
                  icon: <Scale className="w-5 h-5 text-ms-link" />,
                  title: 'Indicative Boundary Discipline',
                  body: 'Every parcel record preserves source provenance, coordinate system metadata, and explicit notice that GPS/imagery does not establish legal title.',
                },
                {
                  icon: <Cpu className="w-5 h-5 text-ms-link" />,
                  title: 'Shared Synthetic Verification',
                  body: 'Continuous automated verification across Karney WGS84 geodesy, polygon overlap clipping, DXF/Shapefile exports, and WCAG 2.2 AA contrast.',
                },
              ].map((card) => (
                <div
                  key={card.title}
                  className="bg-ms-surface border border-ms-border p-5 space-y-2.5"
                >
                  {card.icon}
                  <h2 className="font-display font-bold text-[15px] text-ms-ink">{card.title}</h2>
                  <p className="text-[13px] text-ms-secondary leading-relaxed">{card.body}</p>
                </div>
              ))}
            </div>

            <div className="bg-ms-surface border border-ms-border p-6 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="font-display font-bold text-lg text-ms-ink">
                  Need dedicated hosting or institutional land-registry integration?
                </h2>
                <p className="text-[13px] text-ms-secondary">
                  Our engineering team deploys private PostgreSQL instances, custom district
                  rulesets, and API onboarding.
                </p>
              </div>
              <Button variant="primary" size="md" onClick={() => goPage('contact')}>
                Schedule Architecture Review
                <ArrowRight className="w-4 h-4" />
              </Button>
            </div>
          </section>
        )}

        {/* ==================== PAGE 7: CONTACT & BOOK DEMO ==================== */}
        {currentPage === 'contact' && (
          <section className="max-w-5xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 space-y-4">
              <div className="text-[12px] font-mono uppercase tracking-wider text-ms-link font-semibold">
                Contact &amp; Onboarding
              </div>
              <h1 className="text-2xl md:text-3xl font-display font-bold text-ms-ink">
                Talk to the Markstone team.
              </h1>
              <p className="text-[14px] text-ms-secondary leading-relaxed">
                Book a live walkthrough for your survey practice, request Android/iOS field app
                access, or discuss Enterprise PostgreSQL and Uganda cadastral deployment.
              </p>

              <div className="bg-ms-surface border border-ms-border p-4 space-y-3 text-[13px]">
                <div className="flex items-start gap-2.5">
                  <Mail className="w-4 h-4 text-ms-link shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-ms-ink">Direct Engineering &amp; Sales</div>
                    <div className="text-ms-secondary font-mono">markstone@vitalworks.africa</div>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Globe className="w-4 h-4 text-ms-link shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-ms-ink">Primary Deployment</div>
                    <div className="text-ms-secondary font-mono">markstone.vitalworks.africa</div>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-ms-link shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-ms-ink">Zero-Barrier Trial</div>
                    <div className="text-ms-secondary">
                      Prefer to test immediately? Open the offline workspace without waiting for a
                      call.
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 bg-ms-surface border border-ms-border p-6">
              {contactResult ? (
                <div className="py-6 space-y-4">
                  <div className="inline-flex items-center gap-2 text-ms-success font-semibold text-sm">
                    <CheckCircle2 className="w-5 h-5" />
                    <span>Inquiry received</span>
                  </div>
                  <h2 className="font-display font-bold text-xl text-ms-ink">
                    Thank you, {contactName}. Your request is logged.
                  </h2>
                  <p className="text-[13px] text-ms-secondary">
                    Reference ID:{' '}
                    <span className="font-mono font-bold text-ms-ink">
                      {contactResult.referenceId}
                    </span>{' '}
                    · Submitted at {new Date(contactResult.submittedAt).toLocaleString()}.
                  </p>
                  <div className="flex flex-wrap gap-2 pt-2">
                    <Button variant="primary" size="md" onClick={() => onEnterWorkspace()}>
                      Open Workspace Now
                      <ArrowRight className="w-4 h-4" />
                    </Button>
                    <Button
                      variant="secondary"
                      size="md"
                      onClick={() => setContactResult(null)}
                    >
                      Send Another Message
                    </Button>
                  </div>
                </div>
              ) : (
                <form onSubmit={(e) => void handleContactSubmit(e)} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block space-y-1 text-xs">
                      <span className="font-semibold text-ms-ink">Full Name *</span>
                      <input
                        type="text"
                        required
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder="e.g. Sarah Namukasa"
                        className="w-full h-9 px-3 text-[13px]"
                      />
                    </label>
                    <label className="block space-y-1 text-xs">
                      <span className="font-semibold text-ms-ink">Work Email *</span>
                      <input
                        type="email"
                        required
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        placeholder="name@practice.africa"
                        className="w-full h-9 px-3 text-[13px]"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block space-y-1 text-xs">
                      <span className="font-semibold text-ms-ink">Organisation / Practice</span>
                      <input
                        type="text"
                        value={contactOrg}
                        onChange={(e) => setContactOrg(e.target.value)}
                        placeholder="Survey firm, estate developer, or individual"
                        className="w-full h-9 px-3 text-[13px]"
                      />
                    </label>
                    <label className="block space-y-1 text-xs">
                      <span className="font-semibold text-ms-ink">Inquiry Topic</span>
                      <select
                        value={contactTopic}
                        onChange={(e) =>
                          setContactTopic(
                            e.target.value as
                              | 'practice-demo'
                              | 'enterprise-deployment'
                              | 'uganda-cadastre'
                              | 'api-integration',
                          )
                        }
                        className="w-full h-9 px-3 text-[13px]"
                      >
                        <option value="practice-demo">Survey Practice Demo</option>
                        <option value="enterprise-deployment">Enterprise &amp; Private Cloud</option>
                        <option value="uganda-cadastre">Uganda Cadastre &amp; Land Board</option>
                        <option value="api-integration">API, Webhooks &amp; Mobile Apps</option>
                      </select>
                    </label>
                  </div>

                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-ms-ink">How can we help? *</span>
                    <textarea
                      required
                      rows={4}
                      value={contactMessage}
                      onChange={(e) => setContactMessage(e.target.value)}
                      placeholder="Tell us about your team size, GNSS receivers, region, or target workflows…"
                      className="w-full p-3 text-[13px]"
                    />
                  </label>

                  {contactError && (
                    <div className="p-2.5 bg-ms-error-subtle text-ms-error text-xs font-medium">
                      {contactError}
                    </div>
                  )}

                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    disabled={contactSubmitting}
                    className="w-full sm:w-auto"
                  >
                    {contactSubmitting ? 'Submitting…' : 'Submit Inquiry'}
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                </form>
              )}
            </div>
          </section>
        )}

        {/* ==================== PAGE 8: SIGN IN & START FREE ==================== */}
        {(currentPage === 'login' || currentPage === 'signup') && (
          <section className="max-w-lg mx-auto px-4 sm:px-6 py-12">
            <div className="bg-ms-surface border border-ms-border p-6 md:p-8 space-y-5">
              <div className="space-y-1.5">
                <div className="text-[11px] font-mono uppercase tracking-wider text-ms-link font-semibold">
                  {currentPage === 'login' ? 'Account Access' : 'Workspace Onboarding'}
                </div>
                <h1 className="text-2xl font-display font-bold text-ms-ink">
                  {currentPage === 'login'
                    ? 'Sign in to Markstone'
                    : 'Choose your Markstone workspace'}
                </h1>
                <p className="text-[13px] text-ms-secondary">
                  {currentPage === 'login'
                    ? 'Sync multi-device surveys and team workspaces with PostgreSQL, or continue offline locally.'
                    : 'Start privately with offline land mapping or launch a full professional surveying practice.'}
                </p>
              </div>

              {currentPage === 'signup' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setSignupExperience('personal')}
                      className={`p-3 border text-left cursor-pointer ${
                        signupExperience === 'personal'
                          ? 'bg-ms-brand-subtle border-ms-brand text-ms-ink'
                          : 'bg-ms-surface-secondary border-ms-border text-ms-secondary'
                      }`}
                    >
                      <div className="font-semibold text-[13px] text-ms-ink">Personal</div>
                      <div className="text-[11px] text-ms-secondary mt-0.5">
                        Simplified land mapping, no clients/projects
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSignupExperience('professional')}
                      className={`p-3 border text-left cursor-pointer ${
                        signupExperience === 'professional'
                          ? 'bg-ms-brand-subtle border-ms-brand text-ms-ink'
                          : 'bg-ms-surface-secondary border-ms-border text-ms-secondary'
                      }`}
                    >
                      <div className="font-semibold text-[13px] text-ms-ink">Professional</div>
                      <div className="text-[11px] text-ms-secondary mt-0.5">
                        Clients, Projects, QA Review &amp; Deliverables
                      </div>
                    </button>
                  </div>

                  {signupExperience === 'professional' && (
                    <label className="block space-y-1 text-xs">
                      <span className="font-semibold text-ms-ink">
                        Practice or Organisation Name (optional)
                      </span>
                      <input
                        type="text"
                        value={signupOrgName}
                        onChange={(e) => setSignupOrgName(e.target.value)}
                        placeholder="e.g. Meridian Geomatics Ltd"
                        className="w-full h-9 px-3 text-[13px]"
                      />
                    </label>
                  )}
                </div>
              )}

              {authError && (
                <div className="p-3 bg-ms-warning-subtle border border-ms-warning/40 text-ms-ink text-xs">
                  {authError}
                </div>
              )}

              <div className="space-y-2.5">
                <Button
                  variant="primary"
                  size="md"
                  className="w-full"
                  onClick={() =>
                    onEnterWorkspace(currentPage === 'signup' ? signupExperience : undefined)
                  }
                >
                  {currentPage === 'signup'
                    ? `Launch ${signupExperience === 'personal' ? 'Personal' : 'Professional'} Workspace (Offline-First)`
                    : 'Continue Offline Without Login'}
                  <ArrowRight className="w-4 h-4" />
                </Button>

                <Button
                  variant="secondary"
                  size="md"
                  className="w-full"
                  disabled={authBusy}
                  onClick={() =>
                    void handleSignInAndEnter(
                      currentPage === 'signup' ? signupExperience : undefined,
                    )
                  }
                >
                  <LogIn className="w-4 h-4" />
                  {authBusy
                    ? 'Connecting to Google…'
                    : isFirebaseAuthConfigured
                      ? 'Continue with Google Account (Cloud Sync)'
                      : 'Sign in with Google (Cloud Sync)'}
                </Button>
              </div>

              <div className="pt-3 border-t border-ms-border flex items-center justify-between text-xs text-ms-secondary">
                <span>
                  {currentPage === 'login' ? 'New to Markstone?' : 'Already have an account?'}
                </span>
                <button
                  type="button"
                  onClick={() => goPage(currentPage === 'login' ? 'signup' : 'login')}
                  className="font-semibold text-ms-link hover:underline cursor-pointer"
                >
                  {currentPage === 'login' ? 'Create workspace' : 'Sign in instead'}
                </button>
              </div>
            </div>
          </section>
        )}

        {/* ==================== PAGE 9: PRIVACY & TERMS ==================== */}
        {(currentPage === 'privacy' || currentPage === 'terms') && (
          <section className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
            <div className="bg-ms-surface border border-ms-border p-6 md:p-8 space-y-5">
              <div className="flex items-center justify-between gap-2 border-b border-ms-border pb-4">
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-ms-muted">
                    Legal &amp; Geodetic Notice
                  </div>
                  <h1 className="text-2xl font-display font-bold text-ms-ink mt-1">
                    {currentPage === 'privacy' ? 'Privacy Policy' : 'Terms of Service'}
                  </h1>
                </div>
                <div className="flex gap-1.5">
                  <Button
                    size="sm"
                    variant={currentPage === 'privacy' ? 'primary' : 'secondary'}
                    onClick={() => goPage('privacy')}
                  >
                    Privacy
                  </Button>
                  <Button
                    size="sm"
                    variant={currentPage === 'terms' ? 'primary' : 'secondary'}
                    onClick={() => goPage('terms')}
                  >
                    Terms
                  </Button>
                </div>
              </div>

              {currentPage === 'privacy' ? (
                <div className="space-y-4 text-[13px] text-ms-secondary leading-relaxed">
                  <p>
                    <strong className="text-ms-ink">1. Offline-First Local Ownership.</strong>{' '}
                    Markstone is engineered so landowners and surveyors can capture, measure, and
                    export parcels locally without creating an account. Local records stay in your
                    browser or device storage unless you explicitly sign in and trigger cloud sync.
                  </p>
                  <p>
                    <strong className="text-ms-ink">2. Multi-Tenant Workspace Isolation.</strong>{' '}
                    When Cloud SQL sync is enabled, parcels, client records, survey control points,
                    and attachments are isolated per workspace ID and governed by role-based access
                    control (RBAC).
                  </p>
                  <p>
                    <strong className="text-ms-ink">3. Location Data.</strong> Browser and device
                    GNSS coordinates are only requested when you explicitly activate location or
                    field capture features and are never sold to third parties.
                  </p>
                </div>
              ) : (
                <div className="space-y-4 text-[13px] text-ms-secondary leading-relaxed">
                  <p>
                    <strong className="text-ms-ink">
                      1. Indicative Boundary &amp; Legal Cadastre Notice.
                    </strong>{' '}
                    GPS clusters, handheld GNSS walks, and satellite imagery alone never establish a
                    legally binding property boundary or certificate of title. Official legal
                    boundaries require ground monumentation, licensed surveyor verification, and
                    registration with the competent land authority (such as Uganda MLHUD / District
                    Land Boards).
                  </p>
                  <p>
                    <strong className="text-ms-ink">2. Immutable Observation Provenance.</strong>{' '}
                    Markstone maintains separation between raw field observations and edited parcel
                    revisions. Users remain responsible for verifying control station datums (WGS84
                    vs. Arc 1960) before filing statutory plans.
                  </p>
                  <p>
                    <strong className="text-ms-ink">3. Subscriptions &amp; API Usage.</strong>{' '}
                    Commercial plans, seat limits, and API rate quotas are governed by the published
                    Markstone commercial schedule.
                  </p>
                </div>
              )}
            </div>
          </section>
        )}
      </main>

      {/* Quiet Multi-Column SaaS Footer */}
      <footer className="bg-ms-rail-bg text-ms-rail-text border-t border-ms-rail-border mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-2 md:grid-cols-12 gap-8 text-[13px]">
          <div className="col-span-2 md:col-span-4 space-y-3">
            <MarkstoneLogo
              layout="compact"
              treatment="reverse"
              background="dark"
              width={148}
              height={30}
              accessibilityLabel="Markstone"
            />
            <p className="text-ms-rail-muted leading-relaxed max-w-xs">
              Offline-first WGS84 land surveying, parcel mapping, subdivision planning, and
              cadastral record platform by VitalWorks Africa.
            </p>
            <div className="text-[11px] font-mono text-ms-rail-muted">
              Indicative boundaries require licensed ground verification for legal cadastre.
            </div>
          </div>

          <div className="md:col-span-2 space-y-2">
            <div className="font-semibold text-white">Product</div>
            <div className="flex flex-col items-start gap-1.5 text-ms-rail-muted">
              <button type="button" onClick={() => goPage('features')} className="hover:text-white cursor-pointer">
                Platform &amp; Features
              </button>
              <button type="button" onClick={() => goPage('solutions')} className="hover:text-white cursor-pointer">
                Solutions
              </button>
              <button type="button" onClick={() => goPage('pricing')} className="hover:text-white cursor-pointer">
                Pricing &amp; Packages
              </button>
              <button type="button" onClick={() => goPage('mobile')} className="hover:text-white cursor-pointer">
                Android &amp; iOS Apps
              </button>
            </div>
          </div>

          <div className="md:col-span-3 space-y-2">
            <div className="font-semibold text-white">Platform Surfaces</div>
            <div className="flex flex-col items-start gap-1.5 text-ms-rail-muted">
              <button type="button" onClick={() => onEnterWorkspace('personal')} className="hover:text-white cursor-pointer">
                Personal Workspace (Offline)
              </button>
              <button type="button" onClick={() => onEnterWorkspace('professional')} className="hover:text-white cursor-pointer">
                Professional Survey Workspace
              </button>
              <button type="button" onClick={onOpenPortal} className="hover:text-white cursor-pointer">
                Client Portal
              </button>
              <button type="button" onClick={() => goPage('enterprise')} className="hover:text-white cursor-pointer">
                Enterprise &amp; API v2
              </button>
            </div>
          </div>

          <div className="md:col-span-3 space-y-2">
            <div className="font-semibold text-white">Company &amp; Legal</div>
            <div className="flex flex-col items-start gap-1.5 text-ms-rail-muted">
              <button type="button" onClick={() => goPage('contact')} className="hover:text-white cursor-pointer">
                Contact &amp; Book Demo
              </button>
              <button type="button" onClick={() => goPage('privacy')} className="hover:text-white cursor-pointer">
                Privacy Policy
              </button>
              <button type="button" onClick={() => goPage('terms')} className="hover:text-white cursor-pointer">
                Terms of Service
              </button>
              <span className="text-[11px] font-mono pt-1">markstone.vitalworks.africa</span>
            </div>
          </div>
        </div>
        <div className="border-t border-ms-rail-border">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-2 text-[12px] text-ms-rail-muted">
            <span>© {new Date().getFullYear()} Markstone · VitalWorks Africa. All rights reserved.</span>
            <span className="font-mono">WGS84 Karney · Arc 1960 UTM · Offline-First</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
