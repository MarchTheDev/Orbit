import { Globe } from 'lucide-react';
import { siEpicgames, siFandom, siGogdotcom, siIgdb, siLutris, siMetacritic, siPcgamingwiki, siProtondb, siRetroarch, siSteam, siSteamdb, siWikipedia } from 'simple-icons';

function resolveSourceKey(id: string, label?: string, url?: string): string {
  const raw = `${id} ${label ?? ''} ${url ?? ''}`.toLowerCase();
  if (id === 'steam' || (raw.includes('steampowered') && !raw.includes('steamgriddb') && !raw.includes('steamdb'))) return 'steam';
  if (id === 'steamgriddb' || raw.includes('steamgriddb')) return 'steamgriddb';
  if (id === 'steamdb' || raw.includes('steamdb')) return 'steamdb';
  if (id === 'hltb' || raw.includes('howlongtobeat') || raw.includes('hltb')) return 'hltb';
  if (id === 'lutris' || raw.includes('lutris')) return 'lutris';
  if (id === 'libretro' || raw.includes('libretro') || raw.includes('retroarch')) return 'libretro';
  if (id === 'protondb' || raw.includes('protondb')) return 'protondb';
  if (id === 'igdb' || raw.includes('igdb')) return 'igdb';
  if (id === 'pcgamingwiki' || raw.includes('pcgamingwiki')) return 'pcgamingwiki';
  if (id === 'wikipedia' || raw.includes('wikipedia')) return 'wikipedia';
  if (id === 'metacritic' || raw.includes('metacritic')) return 'metacritic';
  if (id === 'gog' || raw.includes('gog.com')) return 'gog';
  if (id === 'epic' || raw.includes('epicgames')) return 'epic';
  if (id === 'fandom' || raw.includes('fandom.com')) return 'fandom';
  if (id === 'vndb' || raw.includes('vndb')) return 'vndb';
  if (id === 'web') return 'web';
  return id;
}

/** The mark of the site a detail comes from. */
export function SourceIcon({ id, label, url }: { id: string; label?: string; url?: string }) {
  const key = resolveSourceKey(id, label, url);
  const simple: Record<string, { bg: string; fg: string; title: string; path: string }> = {
    steam: { bg: '#171d25', fg: '#66c0f4', title: 'Steam', path: siSteam.path },
    steamdb: { bg: '#131b26', fg: '#66c0f4', title: 'SteamDB', path: siSteamdb.path },
    lutris: { bg: '#221910', fg: '#ff9900', title: 'Lutris', path: siLutris.path },
    libretro: { bg: '#171a24', fg: '#e2e8f0', title: 'Libretro', path: siRetroarch.path },
    protondb: { bg: '#231320', fg: '#f56565', title: 'ProtonDB', path: siProtondb.path },
    igdb: { bg: '#1b1430', fg: '#9147ff', title: 'IGDB', path: siIgdb.path },
    pcgamingwiki: { bg: '#131d2e', fg: '#6892d5', title: 'PCGamingWiki', path: siPcgamingwiki.path },
    wikipedia: { bg: '#181a1f', fg: '#f8fafc', title: 'Wikipedia', path: siWikipedia.path },
    metacritic: { bg: '#201c0e', fg: '#ffcc34', title: 'Metacritic', path: siMetacritic.path },
    gog: { bg: '#1e1328', fg: '#c084fc', title: 'GOG', path: siGogdotcom.path },
    epic: { bg: '#17181c', fg: '#f8fafc', title: 'Epic Games', path: siEpicgames.path },
    fandom: { bg: '#24111a', fg: '#fa005a', title: 'Fandom', path: siFandom.path },
  };
  const brand = simple[key];
  if (brand) {
    return (
      <span
        className="orbit-sourceicon"
        style={{ background: brand.bg, color: brand.fg }}
        aria-label={brand.title}
        title={brand.title}
      >
        <svg viewBox="0 0 24 24" className="size-3.5 fill-current" aria-hidden>
          <path d={brand.path} />
        </svg>
      </span>
    );
  }
  if (key === 'steamgriddb') {
    return (
      <span
        className="orbit-sourceicon"
        style={{ background: '#0f1c2e', color: '#6cb6ff' }}
        aria-label="SteamGridDB"
        title="SteamGridDB"
      >
        <svg viewBox="0 0 24 24" className="size-3.5 fill-current" aria-hidden>
          <rect x="3" y="3" width="7.8" height="11" rx="1.7" />
          <rect x="13.2" y="3" width="7.8" height="6.2" rx="1.7" opacity=".88" />
          <rect x="3" y="16" width="7.8" height="5" rx="1.5" opacity=".72" />
          <rect x="13.2" y="11.2" width="7.8" height="9.8" rx="1.7" />
        </svg>
      </span>
    );
  }
  if (key === 'hltb') {
    return (
      <span
        className="orbit-sourceicon"
        style={{ background: '#112230', color: '#2ec4b6' }}
        aria-label="HowLongToBeat"
        title="HowLongToBeat"
      >
        <svg viewBox="0 0 24 24" className="size-3.5" fill="none" aria-hidden>
          <path d="M9.5 2.75h5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <circle cx="12" cy="13" r="7.5" stroke="currentColor" strokeWidth="2" />
          <path d="M12 9.2v4.1l2.8 1.7" stroke="#ff7f2a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    );
  }
  if (key === 'vndb') {
    return (
      <span
        className="orbit-sourceicon text-xs font-semibold tracking-tight"
        style={{ background: '#101d2c', color: '#7dd3fc' }}
        aria-label="VNDB"
        title="VNDB"
      >
        VN
      </span>
    );
  }
  return (
    <span
      className="orbit-sourceicon"
      style={{ background: '#0f1c2e', color: '#60a5fa' }}
      aria-label={label || 'Web'}
      title={label || 'Web'}
    >
      <Globe className="size-3.5" aria-hidden />
    </span>
  );
}
