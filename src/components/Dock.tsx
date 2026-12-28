import { BookOpen, Lightbulb, Map, Newspaper } from 'lucide-react';

export type Tab = 'timeline' | 'news' | 'atlas' | 'quiz';

const TABS: { id: Tab; label: string; icon: typeof BookOpen }[] = [
  { id: 'timeline', label: '编年卷', icon: BookOpen },
  { id: 'news', label: '晚报', icon: Newspaper },
  { id: 'atlas', label: '地图集', icon: Map },
  { id: 'quiz', label: '自测', icon: Lightbulb },
];

export default function Dock({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  const activeIdx = Math.max(0, TABS.findIndex((t) => t.id === tab));
  return (
    <nav className="dock" aria-label="主导航" style={{ ['--dock-i' as string]: activeIdx }}>
      <span className="dock-pill" aria-hidden="true" />
      {TABS.map(({ id, label, icon: Icon }, i) => {
        const active = tab === id;
        return (
          <button
            key={id}
            type="button"
            className={`dock-item${active ? ' is-active' : ''}`}
            aria-current={active ? 'page' : undefined}
            style={{ ['--dock-d' as string]: Math.abs(i - activeIdx) }}
            onClick={() => onChange(id)}
          >
            <i className="dock-dot" />
            <Icon size={19} strokeWidth={2} />
            <span>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
