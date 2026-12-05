import type { OperatorConfig } from '../types/station';

export function OperatorLogo({
  operator,
  size = 'md',
}: {
  operator?: Partial<OperatorConfig> | null;
  size?: 'sm' | 'md' | 'lg';
}) {
  const short = operator?.shortName || 'DB';
  const color = operator?.color || '#EC0016';
  const type = operator?.logoSvgType || 'db';

  const dims =
    size === 'sm'
      ? 'h-5 px-1.5 text-[10px]'
      : size === 'lg'
        ? 'h-9 px-2.5 text-sm'
        : 'h-6 px-2 text-xs';

  if (type === 's-bahn') {
    return (
      <span
        className={`inline-flex items-center justify-center rounded-full font-bold text-white tabular-nums ${
          size === 'sm' ? 'h-5 w-5 text-[11px]' : size === 'lg' ? 'h-9 w-9 text-base' : 'h-6 w-6 text-xs'
        }`}
        style={{ backgroundColor: color }}
        aria-label={operator?.name || 'S-Bahn'}
      >
        S
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center justify-center rounded-[3px] border-2 font-extrabold tracking-tight tabular-nums ${dims}`}
      style={{
        borderColor: color,
        color: color,
        backgroundColor: 'rgba(255,255,255,0.92)',
      }}
      aria-label={operator?.name || short}
    >
      {short.slice(0, 6)}
    </span>
  );
}
