/** Statement Desk mark — navy tile, ledger page, green accent. */
export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden>
      <rect width="32" height="32" rx="8" fill="#17324D" />
      <rect x="7" y="6" width="18" height="20" rx="2.5" fill="#F7FAFC" />
      <rect x="10" y="10" width="12" height="2" rx="1" fill="#2CA01C" />
      <rect x="10" y="14.5" width="12" height="1.75" rx="0.875" fill="#C5CDD6" />
      <rect x="10" y="18" width="9" height="1.75" rx="0.875" fill="#C5CDD6" />
      <rect x="10" y="21.5" width="7" height="1.75" rx="0.875" fill="#C5CDD6" />
    </svg>
  );
}
