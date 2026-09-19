'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Monitor, 
  Smartphone, 
  Sparkles, 
  Grid3X3, 
  ArrowRight, 
  CheckCircle2, 
  Layers, 
  Zap, 
  ShieldCheck,
  Download
} from 'lucide-react';

export interface DesignEdition {
  id: string;
  name: string;
  badge: string;
  tagline: string;
  subtext: string;
  imageSrc: string;
  category: 'web' | 'android' | 'nothing' | 'ios';
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  accentColor: string;
  glowColor: string;
  borderColor: string;
  specs: { label: string; value: string }[];
  features: string[];
  ctaText: string;
  ctaHref: string;
}

export const DESIGN_EDITIONS: DesignEdition[] = [
  {
    id: 'website',
    name: 'Website',
    badge: 'Enterprise Cloud Portal',
    tagline: 'Finance. Compliance. Growth. Together.',
    subtext: 'Empowering India’s Businesses with real-time double-entry ledgers, automated GST filing, and deep inventory intelligence.',
    imageSrc: '/logos/Website.png',
    category: 'web',
    icon: Monitor,
    accentColor: '#10B981',
    glowColor: 'rgba(16, 185, 129, 0.25)',
    borderColor: 'rgba(16, 185, 129, 0.3)',
    specs: [
      { label: 'Viewport', value: 'Desktop & Ultrawide' },
      { label: 'Engine', value: 'Next.js 15 & React 19' },
      { label: 'Compliance', value: 'GSTIN & E-Way Bill' },
      { label: 'Export Format', value: 'Tally XML, Excel, PDF' },
    ],
    features: [
      'Multi-tab high-speed billing with barcode scanner auto-focus',
      'Unified Cash Flow, P&L, and Balance Sheet live aggregations',
      'Clinic, Retail, and Wholesale multi-industry workspace switches',
      'Centralized Godown and Multi-location inventory management',
    ],
    ctaText: 'Launch Web Workspace',
    ctaHref: '/dashboard',
  },
  {
    id: 'android-expressive-3',
    name: 'Android Expressive 3 Design',
    badge: 'Material 3 Expressive Mobile',
    tagline: 'Fluid Physics · Organic Surfaces · Dynamic Elevation',
    subtext: 'Built on Google Material Design 3 Expressive with high-chroma tonal palettes, tactile spring animations, and glassmorphic depth.',
    imageSrc: '/logos/Android Expressive 3 Design.png',
    category: 'android',
    icon: Sparkles,
    accentColor: '#34D399',
    glowColor: 'rgba(52, 211, 153, 0.3)',
    borderColor: 'rgba(52, 211, 153, 0.35)',
    specs: [
      { label: 'Design System', value: 'Material 3 Expressive' },
      { label: 'Physics', value: 'Fluid Spring Gestures' },
      { label: 'Haptics', value: 'Tactile Micro-vibrations' },
      { label: 'Theming', value: 'Dynamic HCT Tonal Colors' },
    ],
    features: [
      'Thumb-optimized transaction recording and quick customer ledgers',
      'Smooth glassmorphic visual hierarchy with zero ocular fatigue',
      'Micro-animations for payment confirmations and stock warnings',
      'Native thermal Bluetooth bill printing directly from counter',
    ],
    ctaText: 'Explore M3 Expressive',
    ctaHref: '#demo',
  },
  {
    id: 'nothing-os',
    name: 'Nothing OS',
    badge: 'Dot-Matrix Monochrome Edition',
    tagline: 'Simple · Distinctive · Future Ready',
    subtext: 'A high-contrast monochrome dot-matrix interface engineered for hyper-focus, extreme battery conservation, and harsh outdoor sunlight.',
    imageSrc: '/logos/NothingOS.png',
    category: 'nothing',
    icon: Grid3X3,
    accentColor: '#E4E4E7',
    glowColor: 'rgba(255, 255, 255, 0.2)',
    borderColor: 'rgba(255, 255, 255, 0.3)',
    specs: [
      { label: 'Visual Type', value: 'Dot-Matrix Font Stack' },
      { label: 'Display Mode', value: '100% True OLED Black' },
      { label: 'Battery Draw', value: 'Ultra-low < 2% / hr' },
      { label: 'Readability', value: '1200+ Nits High Contrast' },
    ],
    features: [
      'Monochrome dot-matrix charts designed for rapid glanceability',
      'Zero visual clutter — raw financial figures without distraction',
      'Glyph-style light pulse notifications for critical payment receipts',
      'Direct one-tap quick-action widgets for instant sales recording',
    ],
    ctaText: 'View Nothing OS Theme',
    ctaHref: '/dashboard',
  },
  {
    id: 'mobile',
    name: 'Mobile',
    badge: 'Native Pocket POS & Ledger',
    tagline: 'Instant Billing & Ledger in Your Pocket',
    subtext: 'The reliable everyday companion for Indian retailers, shopkeepers, distributors, and field agents on both Android and iOS.',
    imageSrc: '/logos/Mobile.png',
    category: 'ios',
    icon: Smartphone,
    accentColor: '#059669',
    glowColor: 'rgba(5, 150, 105, 0.25)',
    borderColor: 'rgba(5, 150, 105, 0.3)',
    specs: [
      { label: 'App Footprint', value: '< 15MB Lightweight' },
      { label: 'Sync Engine', value: 'Offline-First SQLite' },
      { label: 'Payments', value: 'Dynamic UPI QR Codes' },
      { label: 'Messaging', value: 'Direct WhatsApp Reminders' },
    ],
    features: [
      'Works 100% offline — auto-syncs when internet connection restores',
      'Generates instantaneous dynamic UPI QR codes for every transaction',
      'One-tap payment reminder messages on WhatsApp in regional languages',
      'Integrated contact book with auto-syncing customer & vendor ledgers',
    ],
    ctaText: 'Install Mobile PWA',
    ctaHref: '/login',
  },
];

export function DesignEditionsShowcase() {
  const [activeEditionId, setActiveEditionId] = useState<string>('website');
  const activeEdition = DESIGN_EDITIONS.find((e) => e.id === activeEditionId) || DESIGN_EDITIONS[0];

  return (
    <section id="editions" className="py-28 px-6 relative bg-gradient-to-b from-[#0a0a0a] via-[#101311] to-[#0a0a0a] border-t border-white/[0.06] overflow-hidden">
      {/* Background ambient lighting */}
      <div 
        className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[500px] rounded-full blur-[140px] pointer-events-none opacity-20 transition-colors duration-700"
        style={{ backgroundColor: activeEdition.accentColor }}
      />

      <div className="max-w-6xl mx-auto relative z-10">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-16">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 font-mono text-xs font-semibold uppercase tracking-wider mb-4">
            <Layers className="w-3.5 h-3.5" />
            Adaptive Multi-Platform Identity
          </div>
          <h2 className="font-heading text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight text-white mb-5 leading-tight">
            Engineered for Every Screen & Style.
          </h2>
          <p className="text-zinc-400 text-base sm:text-lg leading-relaxed">
            UdyamMitra provides four purpose-built design editions—each tailored to specific hardware, workflows, and visual aesthetics.
          </p>
        </div>

        {/* Edition Selector Pills */}
        <div className="flex flex-wrap justify-center items-center gap-3 mb-14">
          {DESIGN_EDITIONS.map((edition) => {
            const Icon = edition.icon;
            const isActive = edition.id === activeEditionId;
            return (
              <button
                key={edition.id}
                onClick={() => setActiveEditionId(edition.id)}
                className={`flex items-center gap-2.5 px-5 py-3 rounded-2xl font-heading text-sm font-semibold transition-all duration-200 border ${
                  isActive
                    ? 'bg-zinc-800/90 text-white shadow-lg scale-105'
                    : 'bg-zinc-900/50 text-zinc-400 hover:text-white hover:bg-zinc-900 border-white/[0.06]'
                }`}
                style={{
                  borderColor: isActive ? edition.borderColor : undefined,
                  boxShadow: isActive ? `0 0 20px -5px ${edition.glowColor}` : undefined,
                }}
              >
                <div 
                  className="w-5 h-5 rounded-md flex items-center justify-center shrink-0"
                  style={{ 
                    backgroundColor: isActive ? `${edition.accentColor}20` : 'transparent',
                    color: isActive ? edition.accentColor : 'inherit'
                  }}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <span>{edition.name}</span>
              </button>
            );
          })}
        </div>

        {/* Active Edition Spotlight Showcase */}
        <div className="bg-[#141613]/90 border border-white/[0.08] rounded-3xl p-6 sm:p-10 md:p-12 backdrop-blur-2xl shadow-2xl relative overflow-hidden mb-16">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeEdition.id}
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              transition={{ duration: 0.35, ease: 'easeOut' }}
              className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center"
            >
              {/* Left Column: Visual Logo Card & Artwork */}
              <div className="lg:col-span-5 flex flex-col items-center justify-center">
                <div 
                  className="w-full max-w-[380px] aspect-square rounded-[32px] p-6 sm:p-8 flex flex-col items-center justify-center relative overflow-hidden transition-all duration-500 shadow-2xl group border"
                  style={{
                    backgroundColor: activeEdition.id === 'nothing-os' ? '#000000' : activeEdition.id === 'website' ? '#ffffff' : activeEdition.id === 'android-expressive-3' ? '#0c1a14' : '#f8fdfa',
                    borderColor: activeEdition.borderColor,
                    boxShadow: `0 20px 50px -15px ${activeEdition.glowColor}`,
                  }}
                >
                  {/* Glowing halo behind logo */}
                  <div 
                    className="absolute inset-0 opacity-40 blur-2xl pointer-events-none group-hover:opacity-60 transition duration-500"
                    style={{ backgroundColor: activeEdition.accentColor }}
                  />

                  {/* Logo Image */}
                  <div className="relative z-10 w-full h-full flex items-center justify-center transition-transform duration-300 group-hover:scale-105">
                    <Image
                      src={activeEdition.imageSrc}
                      alt={`${activeEdition.name} Logo - UdyamMitra`}
                      width={520}
                      height={520}
                      priority
                      className="object-contain max-h-full max-w-full drop-shadow-xl"
                    />
                  </div>

                  {/* Micro badge overlay */}
                  <div className="absolute bottom-3 right-3 z-20">
                    <span 
                      className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-full uppercase tracking-wider backdrop-blur-md border"
                      style={{
                        backgroundColor: activeEdition.id === 'website' ? '#111310ee' : '#000000bb',
                        color: activeEdition.accentColor,
                        borderColor: activeEdition.borderColor,
                      }}
                    >
                      {activeEdition.name}
                    </span>
                  </div>
                </div>

                {/* Subtitle tag */}
                <div className="flex items-center gap-2 mt-4 text-xs font-mono text-zinc-500">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: activeEdition.accentColor }} />
                  <span>Official Asset: <code className="text-zinc-400">{activeEdition.imageSrc.split('/').pop()}</code></span>
                </div>
              </div>

              {/* Right Column: Information, Specs & Features */}
              <div className="lg:col-span-7 flex flex-col">
                <div className="inline-flex items-center gap-2 self-start px-3 py-1 rounded-lg text-xs font-mono font-bold uppercase tracking-wider mb-3 bg-white/5 border border-white/10" style={{ color: activeEdition.accentColor }}>
                  {activeEdition.badge}
                </div>

                <h3 className="text-3xl sm:text-4xl font-heading font-extrabold text-white mb-2 tracking-tight">
                  {activeEdition.name}
                </h3>

                <p className="text-lg font-medium mb-4" style={{ color: activeEdition.accentColor }}>
                  {activeEdition.tagline}
                </p>

                <p className="text-zinc-300 text-sm sm:text-base leading-relaxed mb-6 font-light">
                  {activeEdition.subtext}
                </p>

                {/* Specs Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-2xl bg-zinc-900/60 border border-white/[0.06] mb-6">
                  {activeEdition.specs.map((spec, i) => (
                    <div key={i} className="flex flex-col">
                      <span className="text-[10px] font-mono uppercase text-zinc-500 font-semibold tracking-wider">
                        {spec.label}
                      </span>
                      <span className="text-xs sm:text-sm font-heading font-bold text-white mt-0.5 truncate">
                        {spec.value}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Key Features List */}
                <div className="space-y-2.5 mb-8">
                  {activeEdition.features.map((feature, i) => (
                    <div key={i} className="flex items-start gap-3 text-xs sm:text-sm text-zinc-300">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" style={{ color: activeEdition.accentColor }} />
                      <span>{feature}</span>
                    </div>
                  ))}
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center gap-4">
                  <Link
                    href={activeEdition.ctaHref}
                    className="flex items-center gap-2 px-6 py-3 rounded-xl font-heading font-bold text-sm text-zinc-950 transition-all hover:brightness-110 shadow-md active:scale-95"
                    style={{ backgroundColor: activeEdition.accentColor }}
                  >
                    <span>{activeEdition.ctaText}</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>

                  <Link
                    href="#pricing"
                    className="flex items-center gap-2 px-5 py-3 rounded-xl font-heading font-semibold text-sm text-zinc-300 bg-white/5 hover:bg-white/10 border border-white/10 transition-colors"
                  >
                    <span>Compare All Plans</span>
                  </Link>
                </div>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Bottom 4-Card Comparison Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {DESIGN_EDITIONS.map((edition) => {
            const isCurrent = edition.id === activeEditionId;

            return (
              <div
                key={edition.id}
                onClick={() => setActiveEditionId(edition.id)}
                className={`group cursor-pointer p-5 rounded-2xl border transition-all duration-300 flex flex-col justify-between ${
                  isCurrent
                    ? 'bg-zinc-900/90 shadow-xl border-emerald-500/40 -translate-y-1'
                    : 'bg-[#111310]/80 hover:bg-zinc-900/50 border-white/[0.06] hover:border-white/20'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div 
                      className="w-10 h-10 rounded-xl flex items-center justify-center p-2 border"
                      style={{
                        backgroundColor: edition.id === 'nothing-os' ? '#000000' : edition.id === 'website' ? '#ffffff' : '#0e1f18',
                        borderColor: isCurrent ? edition.accentColor : 'rgba(255,255,255,0.1)',
                      }}
                    >
                      <Image
                        src={edition.imageSrc}
                        alt={edition.name}
                        width={40}
                        height={40}
                        className="object-contain w-full h-full"
                      />
                    </div>
                    <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">
                      {edition.category.toUpperCase()}
                    </span>
                  </div>

                  <h4 className="font-heading font-bold text-base text-white group-hover:text-emerald-400 transition-colors">
                    {edition.name}
                  </h4>
                  <p className="text-xs text-zinc-400 mt-1 line-clamp-2 leading-relaxed">
                    {edition.tagline}
                  </p>
                </div>

                <div className="pt-4 mt-4 border-t border-white/[0.05] flex items-center justify-between text-xs font-semibold">
                  <span style={{ color: isCurrent ? edition.accentColor : '#71717a' }}>
                    {isCurrent ? 'Viewing Now' : 'Select Edition'}
                  </span>
                  <ArrowRight className={`w-3.5 h-3.5 transition-transform group-hover:translate-x-1 ${isCurrent ? 'text-white' : 'text-zinc-500'}`} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
