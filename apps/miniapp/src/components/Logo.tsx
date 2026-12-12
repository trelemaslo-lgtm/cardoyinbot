export function Logo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const cls = size === 'lg' ? 'text-4xl' : size === 'sm' ? 'text-lg' : 'text-2xl';
  return (
    <span className={`${cls} font-black tracking-[0.14em] select-none`}>
      <span className="text-gradient">CARD</span> <span className="text-ink">ARENA</span>
    </span>
  );
}
