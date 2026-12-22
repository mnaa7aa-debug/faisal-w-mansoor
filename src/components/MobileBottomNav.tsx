import { Bookmark, Camera, ListChecks, ShoppingBag, UtensilsCrossed } from 'lucide-react';

interface MobileBottomNavProps {
  activeSection: string;
  favoriteCount: number;
  shoppingCount: number;
  onNavigate: (sectionId: string) => void;
}

export function MobileBottomNav({
  activeSection,
  favoriteCount,
  shoppingCount,
  onNavigate,
}: MobileBottomNavProps) {
  const items = [
    { id: 'meals', label: 'Meals', icon: UtensilsCrossed, count: 0 },
    { id: 'scanner', label: 'Scan', icon: Camera, count: 0 },
    { id: 'ingredients', label: 'Items', icon: ListChecks, count: 0 },
    { id: 'favorites', label: 'Saved', icon: Bookmark, count: favoriteCount },
    { id: 'shopping', label: 'List', icon: ShoppingBag, count: shoppingCount },
  ];

  return (
    <nav
      aria-label="Mobile quick navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/92 backdrop-blur-md pb-safe md:hidden"
    >
      <div className="mx-auto grid max-w-lg grid-cols-5 px-1 pt-1">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-medium transition-colors ${
                active ? 'text-accent' : 'text-ink-subtle hover:text-ink'
              }`}
            >
              <span className="relative">
                <Icon className="h-[19px] w-[19px]" aria-hidden="true" />
                {item.count > 0 && (
                  <span className="absolute -right-2 -top-1 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-accent px-1 font-mono text-[9px] font-bold text-white tabular-nums">
                    {item.count > 9 ? '9+' : item.count}
                  </span>
                )}
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
