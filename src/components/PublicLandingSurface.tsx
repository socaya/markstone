import React from 'react';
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
import { signInWithGoogle } from '../lib/firebase';
import { Badge, Button } from './ui/DesignSystem';

interface Props {
  user: User | null;
  onEnterWorkspace: () => void;
  onOpenPortal: () => void;
}

const PRICING_TIERS = [
  {
    name: 'Personal',
    price: '$0',
    period: 'Offline-first forever',
    desc: 'Independent landowners and solo field scouts capturing indicative boundaries without mandatory login.',
    features: [
      'WGS84 ellipsoidal area & perimeter engine',
      'Offline local capture + IndexedDB photo vault',
      'Points & Beacons registry + KML/GeoJSON export',
      'Property titles & proof-of-ownership dossier',
    ],
  },
  {
    name: 'Professional',
    price: '$49',
    period: '/ month · up to 5 seats',
    desc: 'Licensed surveyors producing scale deed plans, subdivisions, and Arc 1960 / UTM CAD deliverables.',
    features: [
      'Universal road-access subdivision planner',
      'COGO Hub: inverse, resection, Arc 1960 CRS & area split',
      'ESRI Shapefile (.shp) + AutoCAD DXF export',
      'QA approval workflows & signed certificates',
    ],
    featured: true,
  },
  {
    name: 'Business',
    price: '$149',
    period: '/ month · up to 12 seats',
    desc: 'Survey practices managing multi-crew jobs, client portals, invoicing, and GIS webhooks.',
    features: [
      'Client directory, project tasks & revision sharing',
      'Job cards, rate cards, partial payment receipts',
      'Scoped Bearer API keys & HMAC webhook subscriptions',
      'PostgreSQL cloud sync with conflict resolution',
    ],
  },
  {
    name: 'Enterprise',
    price: '$399',
    period: '/ month · 50+ seats',
    desc: 'Multi-workspace cadastral authorities, estate developers, and infrastructure corridors.',
    features: [
      'Multi-tenant workspace isolation & Operator Console',
      'Batch subdivision deed-plan booklets & custom seals',
      'Custom WMS/XYZ map layers & offline tile packs',
      'Dedicated PostgreSQL + PostGIS audit SLA',
    ],
  },
];

export const PublicLandingSurface: React.FC<Props> = ({
  user,
  onEnterWorkspace,
  onOpenPortal,
}) => {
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
      <header className="bg-ms-rail-bg text-ms-rail-text px-5 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 bg-ms-brand text-white flex items-center justify-center">
            <Compass className="w-4 h-4" />
          </div>
          <div>
            <div className="font-display font-bold text-[15px] leading-none tracking-tight">
              Markstone
            </div>
            <div className="text-[10px] font-mono text-ms-rail-muted uppercase tracking-wider mt-0.5">
              Geomatics & Land Survey Platform
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" className="text-ms-rail-text hover:bg-ms-rail-hover" onClick={onOpenPortal}>
            Client Portal
          </Button>
          {!user && (
            <Button size="sm" variant="secondary" onClick={() => void handleSignInAndEnter()}>
              <LogIn className="w-3.5 h-3.5" />
              Sign in with Google
            </Button>
          )}
          <Button size="sm" variant="primary" onClick={onEnterWorkspace}>
            Open Workspace
            <ArrowRight className="w-3.5 h-3.5" />
          </Button>
        </div>
      </header>

      {/* Hero */}
      <section className="max-w-6xl mx-auto px-5 py-10 space-y-8">
        <div className="bg-ms-surface p-6 md:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-7 space-y-3">
            <Badge tone="brand">WGS84 Geodesic · PostgreSQL + Offline Field Architecture</Badge>
            <h1 className="text-2xl md:text-3xl font-bold text-ms-ink leading-tight">
              Precision land surveying, cadastral title dossiers, and universal-access subdivisions — offline first, PostgreSQL synced.
            </h1>
            <p className="text-[13px] text-ms-secondary leading-relaxed max-w-2xl">
              Built for practicing land surveyors, geomatics teams, and estate developers. Capture
              GNSS observations without mandatory login, reconcile declared title areas, design
              zero-landlocked subdivisions, and export verified Shapefile, AutoCAD DXF, and signed
              REST boundary packages.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <Button variant="primary" size="md" onClick={onEnterWorkspace}>
                Launch Offline Workspace
                <ArrowRight className="w-4 h-4" />
              </Button>
              {!user && (
                <Button variant="secondary" size="md" onClick={() => void handleSignInAndEnter()}>
                  <LogIn className="w-4 h-4" />
                  Sign in for PostgreSQL Sync
                </Button>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 grid grid-cols-2 gap-2">
            {[
              {
                icon: <Compass className="w-4 h-4 text-ms-brand" />,
                title: 'Karney WGS84 & COGO',
                detail: 'Ellipsoidal area, Arc 1960 ↔ UTM CRS, resection & target-area split.',
              },
              {
                icon: <FileCheck2 className="w-4 h-4 text-ms-brand" />,
                title: 'Title & Ownership Vault',
                detail: 'Certificates of title, sales agreements, mutations & area checks.',
              },
              {
                icon: <Layers className="w-4 h-4 text-ms-brand" />,
                title: 'CAD, GIS & Webhooks',
                detail: 'ESRI Shapefile .prj reprojection, AutoCAD DXF & HMAC API.',
              },
              {
                icon: <Database className="w-4 h-4 text-ms-brand" />,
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
              <Smartphone className="w-4 h-4 text-ms-brand" />
              Android & iOS Field Pattern
            </div>
            <p className="text-[12px] text-ms-secondary">
              Immutable GNSS evidence separated from edited boundaries. Designed for Room/SQLDelight
              (Android) & GRDB.swift (iOS) with GeoPackage (`.gpkg`) syncing cleanly into PostgreSQL.
            </p>
          </div>
          <div className="bg-ms-surface p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-[13px] font-bold text-ms-ink">
              <ShieldCheck className="w-4 h-4 text-ms-brand" />
              Deterministic QA & Governance
            </div>
            <p className="text-[12px] text-ms-secondary">
              Multi-tenant workspace isolation, RBAC role guards, scope-enforced Bearer API keys,
              signed QA certificates, and zero silent overwrites on multi-device sync conflicts.
            </p>
          </div>
          <div className="bg-ms-surface p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-[13px] font-bold text-ms-ink">
              <Globe className="w-4 h-4 text-ms-brand" />
              Indicative Boundary Discipline
            </div>
            <p className="text-[12px] text-ms-secondary">
              GPS clusters and satellite imagery never establish a legal title boundary on their own;
              all parcels preserve provenance, revision lineage, and licensed surveyor endorsement.
            </p>
          </div>
        </div>

        {/* Pricing */}
        <div className="space-y-3">
          <div className="flex items-end justify-between">
            <div>
              <h2 className="text-lg font-bold text-ms-ink">Transparent Practice Pricing</h2>
              <p className="text-[12px] text-ms-secondary">
                Start offline with zero login. Upgrade anytime for multi-seat PostgreSQL workspaces and GIS API automation.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {PRICING_TIERS.map((tier) => (
              <div
                key={tier.name}
                className={`p-4 flex flex-col justify-between space-y-4 ${
                  tier.featured ? 'bg-ms-rail-bg text-ms-rail-text' : 'bg-ms-surface text-ms-ink'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-display font-bold text-[15px]">{tier.name}</span>
                    {tier.featured && <Badge tone="brand">Popular</Badge>}
                  </div>
                  <div className="flex items-baseline gap-1">
                    <span className="text-2xl font-bold font-mono">{tier.price}</span>
                    <span
                      className={`text-[11px] ${
                        tier.featured ? 'text-ms-rail-muted' : 'text-ms-muted'
                      }`}
                    >
                      {tier.period}
                    </span>
                  </div>
                  <p
                    className={`text-[11.5px] leading-snug ${
                      tier.featured ? 'text-ms-rail-muted' : 'text-ms-secondary'
                    }`}
                  >
                    {tier.desc}
                  </p>
                  <ul className="space-y-1.5 pt-2 text-[11.5px]">
                    {tier.features.map((f) => (
                      <li key={f} className="flex items-start gap-1.5">
                        <Check className="w-3.5 h-3.5 text-ms-success shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Button
                  variant={tier.featured ? 'primary' : 'secondary'}
                  size="sm"
                  className="w-full"
                  onClick={onEnterWorkspace}
                >
                  Start with {tier.name}
                </Button>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
