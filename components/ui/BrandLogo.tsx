import Image from 'next/image';
import Link from 'next/link';
import { cn } from '@/lib/utils';

export type LogoVariant = 'website' | 'mobile' | 'icon';

export interface BrandLogoProps {
  variant?: LogoVariant;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'custom';
  className?: string;
  imageClassName?: string;
  showText?: boolean;
  href?: string | null;
  glow?: boolean;
  priority?: boolean;
}

const LOGO_SOURCES: Record<LogoVariant, { src: string; alt: string; name: string }> = {
  website: {
    src: '/logos/website-dark.png',
    alt: 'UdyamMitra - Empowering India\'s Businesses',
    name: 'Website',
  },
  icon: {
    src: '/logos/emblem.png',
    alt: 'UdyamMitra Leaf Emblem',
    name: 'UdyamMitra',
  },
  mobile: {
    src: '/logos/Mobile.png',
    alt: 'UdyamMitra Mobile App',
    name: 'Mobile',
  },
};

const SIZE_PRESETS = {
  xs: { icon: 24, height: 26, width: 85 },
  sm: { icon: 32, height: 32, width: 105 },
  md: { icon: 40, height: 38, width: 135 },
  lg: { icon: 48, height: 46, width: 165 },
  xl: { icon: 60, height: 56, width: 205 },
  custom: { icon: 40, height: 38, width: 135 },
};

export function BrandLogo({
  variant = 'website',
  size = 'md',
  className,
  imageClassName,
  showText = true,
  href = '/',
  glow = false,
  priority = false,
}: BrandLogoProps) {
  const currentPreset = SIZE_PRESETS[size] || SIZE_PRESETS.md;
  const config = LOGO_SOURCES[variant] || LOGO_SOURCES.website;

  const content = (
    <div
      className={cn(
        'group inline-flex items-center gap-2.5 transition-transform duration-200 select-none',
        glow && 'relative',
        className
      )}
    >
      {/* Optional ambient background glow */}
      {glow && (
        <div
          className="absolute -inset-1 rounded-2xl bg-gradient-to-r from-emerald-500/20 to-teal-500/10 blur-md opacity-75 group-hover:opacity-100 transition duration-300"
          aria-hidden="true"
        />
      )}

      {/* 1. Transparent Dark-Mode Full Logo (Navbar, Footer, Headers) */}
      {variant === 'website' ? (
        <div className="relative flex items-center">
          <Image
            src={config.src}
            alt={config.alt}
            width={currentPreset.width * 2}
            height={currentPreset.height * 2}
            priority={priority}
            className={cn(
              'object-contain h-8 sm:h-9 md:h-10 w-auto transition-transform duration-200 group-hover:scale-[1.02] drop-shadow-sm',
              imageClassName
            )}
          />
        </div>
      ) : variant === 'icon' ? (
        /* 2. Transparent Dual-Leaf Emblem with Text (Sidebar, Headers) */
        <div className="flex items-center gap-3">
          <div
            className="relative flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105"
            style={{ width: currentPreset.icon, height: currentPreset.icon }}
          >
            <Image
              src={config.src}
              alt={config.alt}
              width={currentPreset.icon * 2}
              height={currentPreset.icon * 2}
              priority={priority}
              className={cn('w-full h-full object-contain drop-shadow-sm', imageClassName)}
            />
          </div>
          {showText && (
            <div className="flex flex-col">
              <span className="font-heading font-bold tracking-tight text-white leading-tight text-lg">
                Udyam<span className="text-emerald-400">Mitra</span>
              </span>
              <span className="font-mono text-[9px] uppercase tracking-widest text-emerald-500 font-bold mt-0.5">
                MSME Enterprise
              </span>
            </div>
          )}
        </div>
      ) : variant === 'mobile' ? (
        /* 3. Squircle App Icon (Mobile / PWA) */
        <div className="flex items-center gap-2.5">
          <div
            className="relative overflow-hidden rounded-xl shadow-md border border-white/10 transition-transform duration-200 group-hover:scale-105 shrink-0"
            style={{ width: currentPreset.icon, height: currentPreset.icon }}
          >
            <Image
              src={config.src}
              alt={config.alt}
              width={currentPreset.icon * 2}
              height={currentPreset.icon * 2}
              priority={priority}
              className={cn('w-full h-full object-cover', imageClassName)}
            />
          </div>
          {showText && (
            <div className="flex flex-col">
              <span className="font-heading font-bold tracking-tight text-white leading-none text-base">
                UdyamMitra
              </span>
              <span className="font-mono text-[9px] uppercase tracking-widest text-emerald-400 font-bold mt-1">
                Mobile App
              </span>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="inline-flex focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded-xl">
        {content}
      </Link>
    );
  }

  return content;
}
