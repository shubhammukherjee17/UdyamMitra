'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, BarChart2, ShoppingCart, Package, Menu } from 'lucide-react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';

interface BottomNavProps {
  onMenuClick: () => void;
}

const bottomNavItems = [
  { name: 'Home', href: '/dashboard', icon: Home },
  { name: 'Sales', href: '/sales', icon: BarChart2 },
  { name: 'Purchases', href: '/purchases', icon: ShoppingCart },
  { name: 'Items', href: '/inventory', icon: Package },
];

export function BottomNav({ onMenuClick }: BottomNavProps) {
  const pathname = usePathname();

  return (
    <div className="fixed bottom-3 inset-x-3 sm:bottom-5 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[420px] z-40 lg:hidden pointer-events-none">
      {/* Floating Apple Liquid Glass Capsule */}
      <nav 
        className={cn(
          "pointer-events-auto relative p-1.5 rounded-[26px] sm:rounded-full",
          "bg-[#111411]/80 backdrop-blur-2xl",
          "border border-white/[0.14]",
          "shadow-[0_16px_40px_-8px_rgba(0,0,0,0.85),inset_0_1px_1px_rgba(255,255,255,0.2),inset_0_-1px_1px_rgba(0,0,0,0.4)]",
          "flex items-center justify-around select-none"
        )}
      >
        {/* Specular Light Beam on Top Rim (Apple Glass Reflection) */}
        <div 
          className="absolute inset-x-6 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/30 to-transparent pointer-events-none rounded-full" 
          aria-hidden="true" 
        />

        {bottomNavItems.map((item) => {
          const isActive = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href));
          const Icon = item.icon;

          return (
            <Link
              key={item.name}
              href={item.href}
              className="relative flex-1 flex flex-col items-center justify-center min-h-[50px] py-1 px-2 rounded-[20px] sm:rounded-full focus:outline-none"
            >
              {/* Liquid Glass Morphing Pill Indicator */}
              {isActive && (
                <motion.div
                  layoutId="bottom-nav-liquid-pill"
                  transition={{
                    type: "spring",
                    stiffness: 420,
                    damping: 30,
                    mass: 0.75,
                  }}
                  className={cn(
                    "absolute inset-0 rounded-[20px] sm:rounded-full",
                    "bg-gradient-to-b from-emerald-500/25 via-emerald-500/15 to-emerald-600/5",
                    "border border-emerald-400/35",
                    "shadow-[0_0_22px_rgba(52,211,153,0.3),inset_0_1px_1px_rgba(255,255,255,0.35)]",
                    "backdrop-blur-md"
                  )}
                >
                  {/* Subtle inner liquid specular highlight */}
                  <div className="absolute inset-x-3 top-0.5 h-[1px] bg-gradient-to-r from-transparent via-white/40 to-transparent rounded-full" />
                </motion.div>
              )}

              {/* Icon & Label with Fluid Spring Animation */}
              <motion.div 
                whileTap={{ scale: 0.88 }}
                className="relative z-10 flex flex-col items-center justify-center gap-1 w-full"
              >
                <motion.div
                  animate={{
                    scale: isActive ? 1.1 : 1,
                    y: isActive ? -1 : 0,
                  }}
                  transition={{ type: "spring", stiffness: 450, damping: 25 }}
                >
                  <Icon 
                    className={cn(
                      "w-5 h-5 transition-colors duration-200",
                      isActive 
                        ? "text-emerald-400 drop-shadow-[0_0_10px_rgba(52,211,153,0.5)]" 
                        : "text-[#9A9C97] group-hover:text-[#EAEAE6]"
                    )} 
                    strokeWidth={isActive ? 2.4 : 1.8} 
                  />
                </motion.div>

                <span 
                  className={cn(
                    "text-[10px] font-heading font-semibold leading-none tracking-tight transition-colors duration-200",
                    isActive ? "text-white" : "text-[#9A9C97]"
                  )}
                >
                  {item.name}
                </span>

                {/* Micro Liquid Dewdrop Indicator */}
                {isActive && (
                  <motion.div
                    layoutId="liquid-dewdrop"
                    transition={{ type: "spring", stiffness: 420, damping: 28 }}
                    className="absolute -bottom-1 w-1 h-1 rounded-full bg-emerald-400 shadow-[0_0_6px_#34D399]"
                  />
                )}
              </motion.div>
            </Link>
          );
        })}

        {/* More Button (Liquid Glass Morph) */}
        <motion.button
          whileTap={{ scale: 0.88 }}
          onClick={onMenuClick}
          className="relative flex-1 flex flex-col items-center justify-center min-h-[50px] py-1 px-2 rounded-[20px] sm:rounded-full text-[#9A9C97] hover:text-white transition-colors focus:outline-none"
        >
          <div className="relative z-10 flex flex-col items-center justify-center gap-1">
            <Menu className="w-5 h-5 transition-transform duration-200 group-hover:scale-110" strokeWidth={1.8} />
            <span className="text-[10px] font-heading font-semibold leading-none tracking-tight">More</span>
          </div>
        </motion.button>
      </nav>
    </div>
  );
}
