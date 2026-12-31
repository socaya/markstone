import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Compass,
  Database,
  FileCheck2,
  Globe,
  Layers,
  LogIn,
  ShieldCheck,
  Smartphone,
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
import { signInWithGoogle } from '../lib/firebase';
import { Badge, Button, InfoHint, MarkstoneLogo } from './ui/DesignSystem';

interface Props {
  user: User | null;
  onEnterWorkspace: () => void;
  onOpenPortal: () => void;
}

export const PublicLandingSurface: React.FC<Props> = ({
  user,
  onEnterWorkspace,
  onOpenPortal,
}) => {
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [currency, setCurrency] = useState<SupportedCurrency>('USD');
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark'
  );
  const [priceVersions, setPriceVersions] = useState<PriceVersionRecord[]>(() =>
    loadAuthoritativePriceVersions()
  );

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const update = () => setIsDark(document.documentElement.dataset.theme === 'dark');
    update();
    const obs = new MutationObserver(update);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, []);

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
  const handleSignInAndEnter = async () => {
    try {
      await signInWithGoogle();
      onEnterWorkspace();
    } catch {
      // User cancelled popup
    }
  };

  return (
    <div className="min-h-screen bg-ms-canvas text-ms-ink">
      {/* Top public nav bar */}
      <header className="ms-nav-bar bg-[var(--msb-navigation)] text-[var(--msb-on-navigation)] px-5 h-[66px] flex items-center justify-between">
        <div className="flex items-center gap-3">
          <MarkstoneLogo
            layout="compact"
            treatment="reverse"
            width={176}
            accessibilityLabel="Markstone home"
          />
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" className="text-ms-rail-text hover:bg-ms-rail-hover" onClick={onOpenPortal}>
            Client Portal
          </Button>
          {!user && (
            <Button size="sm" variant="secondary" onClick={() => void handleSignInAndEnter()}>
              <LogIn className="w-3.5 h-3.5" />
              Sign in to sync
            </Button>
          )}
          <Button size="sm" variant="primary" onClick={onEnterWorkspace}>
            Open offline workspace
            <ArrowRight className="w-3.5 h-3.5" />
          </Button>
        </div>
      </header>

      {/* Hero */}
      <section className="max-w-6xl mx-auto px-5 py-10 space-y-8">
        <div className="bg-ms-surface p-6 md:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-7 space-y-3">
            <div className="mb-2">
              <MarkstoneLogo
                layout="primary"
                treatment={isDark ? 'reverse' : 'colour'}
                width={320}
                accessibilityLabel="Markstone — Precise Boundaries"
              />
            </div>
            <div>
              <Badge tone="brand">Offline-First WGS84 Land Mapping &amp; Review</Badge>
            </div>
            <h1 className="text-3xl md:text-4xl font-bold text-ms-ink leading-tight">
              Map land and review boundaries offline.
            </h1>
            <p className="text-[14px] text-ms-secondary leading-relaxed max-w-2xl">
              Capture parcel corners in the field without mandatory login, inspect geodesic areas
              and perimeters, reconcile survey evidence, and export standard GIS and CAD files.
              Measurements are indicative and require licensed verification for statutory filings.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <Button variant="primary" size="md" onClick={onEnterWorkspace}>
                Open offline workspace
                <ArrowRight className="w-4 h-4" />
              </Button>
              {!user && (
                <Button variant="secondary" size="md" onClick={() => void handleSignInAndEnter()}>
                  <LogIn className="w-4 h-4" />
                  Sign in to sync
                </Button>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 grid grid-cols-2 gap-2">
            {[
              {
                icon: <Compass className="w-4 h-4 text-ms-link" />,
                title: 'Karney WGS84 & COGO',
                detail: 'Ellipsoidal area, Arc 1960 ↔ UTM CRS, resection & target-area split.',
              },
              {
                icon: <FileCheck2 className="w-4 h-4 text-ms-link" />,
                title: 'Title & Ownership Vault',
                detail: 'Certificates of title, sales agreements, mutations & area checks.',
              },
              {
                icon: <Layers className="w-4 h-4 text-ms-link" />,
                title: 'CAD, GIS & Webhooks',
                detail: 'ESRI Shapefile .prj reprojection, AutoCAD DXF & HMAC API.',
              },
              {
                icon: <Database className="w-4 h-4 text-ms-link" />,
                title: 'PostgreSQL + Mobile Sync',
                detail: 'Cloud SQL backend + IndexedDB web cache + Room/GRDB mobile spec.',
              },
            ].map((item) => (
              <div key={item.title} className="bg-ms-surface-secondary p-3 space-y-1">
                {item.icon}
                <div className="text-[12px] font-bold text-ms-ink">{item.title}</div>
                <div className="text-[11px] text-ms-secondary leading-snug">{item.detail}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Architecture strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          <div className="bg-ms-surface p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-[13px] font-bold text-ms-ink">
              <Smartphone className="w-4 h-4 text-ms-link" />
              Android & iOS Field Pattern
            </div>
            <p className="text-[12px] text-ms-secondary">
              Immutable GNSS evidence separated from edited boundaries. Designed for Room/SQLDelight
              (Android) & GRDB.swift (iOS) with GeoPackage (`.gpkg`) syncing cleanly into PostgreSQL.
            </p>
          </div>
          <div className="bg-ms-surface p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-[13px] font-bold text-ms-ink">
              <ShieldCheck className="w-4 h-4 text-ms-link" />
              Deterministic QA & Governance
            </div>
            <p className="text-[12px] text-ms-secondary">
              Multi-tenant workspace isolation, RBAC role guards, scope-enforced Bearer API keys,
              signed QA certificates, and zero silent overwrites on multi-device sync conflicts.
            </p>
          </div>
          <div className="bg-ms-surface p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-[13px] font-bold text-ms-ink">
              <Globe className="w-4 h-4 text-ms-link" />
              Indicative Boundary Discipline
            </div>
            <p className="text-[12px] text-ms-secondary">
              GPS clusters and satellite imagery never establish a legal title boundary on their own;
              all parcels preserve provenance, revision lineage, and licensed surveyor endorsement.
            </p>
          </div>
        </div>

        {/* Pricing — Single Authoritative Versioned Commercial Catalogue */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-ms-ink">Plans &amp; Packages</h2>
              <InfoHint
                label="Commercial schedule notice"
                content="Displayed figures come from the shared versioned catalogue. Commercial rates remain staged pending operator publication and live billing provider activation."
              />
            </div>
            <div className="flex items-center gap-2 text-xs">
              <div className="inline-flex bg-ms-surface border border-ms-border p-0.5">
                <button
                  type="button"
                  onClick={() => setBillingCycle('monthly')}
                  className={`px-2.5 py-1 ${billingCycle === 'monthly' ? 'bg-ms-brand text-ms-brand-fg font-semibold font-semibold' : 'text-ms-secondary'}`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle('annual')}
                  className={`px-2.5 py-1 ${billingCycle === 'annual' ? 'bg-ms-brand text-ms-brand-fg font-semibold font-semibold' : 'text-ms-secondary'}`}
                >
                  Annual (Save)
                </button>
              </div>
              <select
                aria-label="Pricing currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as SupportedCurrency)}
                className="h-7 px-2 text-xs text-ms-ink"
              >
                <option value="USD">USD ($)</option>
                <option value="UGX">UGX (0 dec)</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5">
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
                  ? 'Offline-first forever'
                  : billingCycle === 'monthly'
                    ? `/ month · up to ${pkg.seatLimit} seat${pkg.seatLimit > 1 ? 's' : ''}`
                    : `/ mo equiv · billed ${summary?.annualTotalFormatted}/yr (saves ${summary?.annualSavingsFormatted})`;

              return (
                <div
                  key={pkg.code}
                  className={`p-4 flex flex-col justify-between space-y-4 ${
                    featured ? 'bg-ms-rail-bg text-ms-rail-text' : 'bg-ms-surface text-ms-ink'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-display font-bold text-[15px]">{pkg.name}</span>
                      {featured && <Badge tone="brand">Popular</Badge>}
                    </div>
                    <div className="space-y-0.5">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-2xl font-bold font-mono">{displayPrice}</span>
                        <span
                          className={`text-[11px] ${
                            featured ? 'text-ms-rail-muted' : 'text-ms-muted'
                          }`}
                        >
                          {billingCycle === 'monthly' || pkg.code === 'personal' ? '' : '/mo'}
                        </span>
                      </div>
                      <div
                        className={`text-[11px] ${
                          featured ? 'text-ms-rail-muted' : 'text-ms-muted'
                        }`}
                      >
                        {periodLine}
                      </div>
                    </div>
                    <p
                      className={`text-[11.5px] leading-snug ${
                        featured ? 'text-ms-rail-muted' : 'text-ms-secondary'
                      }`}
                    >
                      {pkg.tagline}
                    </p>
                    <ul className="space-y-1.5 pt-2 text-[11.5px]">
                      {pkg.highlights.map((f) => (
                        <li key={f} className="flex items-start gap-1.5">
                          <Check className="w-3.5 h-3.5 text-ms-success shrink-0 mt-0.5" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <Button
                    variant={featured ? 'primary' : 'secondary'}
                    size="sm"
                    className="w-full"
                    onClick={onEnterWorkspace}
                  >
                    Start with {pkg.name}
                  </Button>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
};
