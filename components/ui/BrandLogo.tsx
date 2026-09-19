import Image from 'next/image';
import Link from 'next/link';
import { cn } from '@/lib/utils';

export type LogoVariant = 'website' | 'mobile' | 'nothingos' | 'expressive' | 'icon' | 'badge';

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
    src: '/logos/Website.png',
    alt: 'UdyamMitra - Empowering India\'s Businesses',
    name: 'Website',
  },
  mobile: {
    src: '/logos/Mobile.png',
    alt: 'UdyamMitra Mobile Edition',
    name: 'Mobile',
  },
  nothingos: {
    src: '/logos/NothingOS.png',
    alt: 'UdyamMitra Nothing OS Edition',
    name: 'Nothing OS',
  },
  expressive: {
    src: '/logos/Android Expressive 3 Design.png',
    alt: 'UdyamMitra Android Expressive 3 Design Edition',
    name: 'Android Expressive 3 Design',
  },
  icon: {
    src: '/logos/Mobile.png',
    alt: 'UdyamMitra Icon',
    name: 'UdyamMitra',
  },
  badge: {
    src: '/logos/Android Expressive 3 Design.png',
    alt: 'UdyamMitra Badge',
    name: 'UdyamMitra Badge',
  },
};

const SIZE_PRESETS = {
  xs: { icon: 24, height: 20, width: 70 },
  sm: { icon: 32, height: 26, width: 95 },
  md: { icon: 40, height: 34, width: 130 },
  lg: { icon: 52, height: 42, width: 165 },
  xl: { icon: 68, height: 56, width: 220 },
  custom: { icon: 40, height: 36, width: 140 },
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

      {/* Renders specific variant */}
      {variant === 'website' ? (
        <div className="relative flex items-center">
          <div className="relative overflow-hidden rounded-xl bg-white/95 p-1.5 shadow-sm border border-white/20 transition-all duration-200 group-hover:shadow-md group-hover:bg-white">
            <Image
              src={config.src}
              alt={config.alt}
              width={currentPreset.width}
              height={currentPreset.height}
              priority={priority}
              className={cn('object-contain h-auto max-h-[44px] w-auto', imageClassName)}
            />
          </div>
        </div>
      ) : variant === 'icon' || variant === 'mobile' || variant === 'expressive' || variant === 'badge' ? (
        <div className="flex items-center gap-2.5">
          <div
            className={cn(
              'relative overflow-hidden rounded-xl shadow-md border border-white/10 transition-transform duration-200 group-hover:scale-105 shrink-0',
              variant === 'expressive' || variant === 'badge' ? 'bg-[#0f1d16]' : 'bg-white'
            )}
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
                {variant === 'expressive' ? 'M3 Expressive' : variant === 'mobile' ? 'Mobile Edition' : 'FinTech Platform'}
              </span>
            </div>
          )}
        </div>
      ) : variant === 'nothingos' ? (
        <div className="flex items-center gap-2.5">
          <div
            className="relative overflow-hidden rounded-xl bg-black border border-white/20 shadow-md transition-transform duration-200 group-hover:scale-105 shrink-0"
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
              <span className="font-mono font-bold tracking-wider text-white leading-none text-sm uppercase">
                U D Y A M M I T R A
              </span>
              <span className="font-mono text-[8px] uppercase tracking-widest text-zinc-400 mt-1">
                Nothing OS Style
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
