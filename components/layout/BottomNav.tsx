'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, BarChart2, ShoppingCart, Package, Menu } from 'lucide-react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { ModulePermissions } from '@/types';

interface BottomNavProps {
  onMenuClick: () => void;
  menuOpen: boolean;
}

const allBottomNavItems: { name: string; href: string; icon: typeof Home; module: keyof ModulePermissions | null }[] = [
  { name: 'Home', href: '/dashboard', icon: Home, module: null },
  { name: 'Sales', href: '/sales', icon: BarChart2, module: 'sales' },
  { name: 'Purchases', href: '/purchases', icon: ShoppingCart, module: 'purchases' },
  { name: 'Items', href: '/inventory', icon: Package, module: 'inventory' },
];

export function BottomNav({ onMenuClick, menuOpen }: BottomNavProps) {
  const pathname = usePathname();
  const { checkPermission } = useAuth();

  const bottomNavItems = allBottomNavItems.filter((item) => {
    if (!item.module) return true;
    return checkPermission(item.module, 'view');
  });

  // Hide bottom tab bar on dedicated creation/editing form routes that dock their own bottom action bars
  const isFormActionPage = 
    pathname.includes('/new') ||
    pathname.includes('/import') ||
    Boolean(pathname.match(/\/(parties|inventory|banking)\/[^/]+$/));

  if (isFormActionPage) {
    return null;
  }

  return (
    <div className="fixed bottom-3 inset-x-3 sm:bottom-5 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[420px] z-40 lg:hidden pointer-events-none">
      <div className="relative w-full">
        {/* Living Human-Centric AI Ambient Aura (Atmospheric, breathing, NO harsh neon light, NO green) */}
        <motion.div
          aria-hidden="true"
          className="absolute -inset-1 rounded-[30px] sm:rounded-full pointer-events-none opacity-40 blur-xl"
          animate={{
            opacity: [0.2, 0.45, 0.2],
            scale: [0.98, 1.015, 0.98],
          }}
          transition={{
            duration: 5.5,
            repeat: Infinity,
            ease: "easeInOut",
          }}
        >
          <div className="w-full h-full bg-gradient-to-r from-blue-500/20 via-indigo-400/25 to-violet-500/20 rounded-[30px] sm:rounded-full" />
        </motion.div>

        {/* Translucent Frosted Glass Capsule with Little Blur */}
        <nav aria-label="Mobile workspace navigation"
          className={cn(
            "pointer-events-auto relative p-1.5 rounded-[26px] sm:rounded-full",
            "bg-neutral-950/40 backdrop-blur-md backdrop-saturate-150",
            "border border-white/[0.12]",
            "shadow-[0_12px_36px_-6px_rgba(0,0,0,0.55),inset_0_1px_1px_rgba(255,255,255,0.18),inset_0_-1px_1px_rgba(255,255,255,0.03)]",
            "flex items-center justify-around select-none overflow-hidden"
          )}
        >
          {/* Subtle Organic AI Shimmer along Top Rim (Natural glass refraction, NOT harsh neon) */}
          <motion.div 
            className="absolute inset-x-10 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/30 to-transparent pointer-events-none rounded-full" 
            animate={{
              opacity: [0.35, 0.7, 0.35],
              x: [-12, 12, -12],
            }}
            transition={{
              duration: 6,
              repeat: Infinity,
              ease: "easeInOut",
            }}
            aria-hidden="true" 
          />

          {bottomNavItems.map((item) => {
            const isActive = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href + '/'));
            const Icon = item.icon;

            return (
              <Link
                key={item.name}
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                className="group relative flex-1 flex flex-col items-center justify-center min-h-[50px] py-1 px-2 rounded-[20px] sm:rounded-full focus:outline-none"
              >
                {/* Translucent Frosted Active Pill (Zero green, humanized subtle glow) */}
                {isActive && (
                  <motion.div
                    layoutId="bottom-nav-active-pill"
                    transition={{
                      type: "spring",
                      stiffness: 380,
                      damping: 32,
                      mass: 0.8,
                    }}
                    className={cn(
                      "absolute inset-0 rounded-[20px] sm:rounded-full",
                      "bg-gradient-to-b from-white/[0.14] via-white/[0.08] to-white/[0.02]",
                      "border border-white/[0.18]",
                      "shadow-[0_2px_14px_rgba(255,255,255,0.06),inset_0_1px_1px_rgba(255,255,255,0.22)]",
                      "backdrop-blur-sm"
                    )}
                  >
                    {/* Delicate inner light catch */}
                    <div className="absolute inset-x-3 top-0.5 h-[1px] bg-gradient-to-r from-transparent via-white/25 to-transparent rounded-full" />
                  </motion.div>
                )}

                {/* Icon & Label with Fluid Spring Animation */}
                <motion.div 
                  whileTap={{ scale: 0.9 }}
                  className="relative z-10 flex flex-col items-center justify-center gap-1 w-full"
                >
                  <motion.div
                    animate={{
                      scale: isActive ? 1.08 : 1,
                      y: isActive ? -1 : 0,
                    }}
                    transition={{ type: "spring", stiffness: 450, damping: 25 }}
                  >
                    <Icon 
                      className={cn(
                        "w-5 h-5 transition-colors duration-200",
                        isActive 
                          ? "text-white drop-shadow-[0_1px_6px_rgba(255,255,255,0.3)]" 
                          : "text-neutral-400 group-hover:text-neutral-200"
                      )} 
                      strokeWidth={isActive ? 2.3 : 1.8} 
                    />
                  </motion.div>

                  <span 
                    className={cn(
                      "text-[10px] font-heading font-medium leading-none tracking-tight transition-colors duration-200",
                      isActive ? "text-white font-semibold" : "text-neutral-400 group-hover:text-neutral-200"
                    )}
                  >
                    {item.name}
                  </span>

                  {/* Human-type micro indicator (Ethereal subtle pearl, NOT a neon dot) */}
                  {isActive && (
                    <motion.div
                      layoutId="active-human-indicator"
                      transition={{ type: "spring", stiffness: 400, damping: 30 }}
                      className="absolute -bottom-1 w-3 h-0.5 rounded-full bg-gradient-to-r from-blue-300/40 via-white/80 to-purple-300/40 shadow-[0_0_6px_rgba(255,255,255,0.35)]"
                    />
                  )}
                </motion.div>
              </Link>
            );
          })}

          {/* More Button (Translucent Glass Tap) */}
          <motion.button
            whileTap={{ scale: 0.9 }}
            onClick={onMenuClick}
            aria-expanded={menuOpen}
            aria-controls="workspace-drawer"
            className="group relative flex-1 flex flex-col items-center justify-center min-h-[50px] py-1 px-2 rounded-[20px] sm:rounded-full text-neutral-400 hover:text-white transition-colors focus:outline-none"
          >
            <div className="relative z-10 flex flex-col items-center justify-center gap-1">
              <Menu className="w-5 h-5 transition-transform duration-200 group-hover:scale-110" strokeWidth={1.8} />
              <span className="text-[10px] font-heading font-medium leading-none tracking-tight">More</span>
            </div>
          </motion.button>
        </nav>
      </div>
    </div>
  );
}
