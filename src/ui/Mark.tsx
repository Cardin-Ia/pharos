/** The lighthouse of Alexandria had three tiers: square, eight-sided, round. The mark is that tower with its lamp lit. */
export const Mark = ({ size = 26 }: { size?: number }) => (
  <svg className="mark" viewBox="0 0 48 48" width={size} height={size} aria-hidden>
    <path className="mark-beam" d="M22 11.5 48 3v17L22 13.5z" />
    <path className="mark-beam two" d="M18 11.5 0 7v11l18-4.5z" />
    <path d="M9.5 45 12.6 30h14.8l3.1 15zM14.6 27.5l1.3-9.5h8.2l1.3 9.5zM16.8 15.6V9.8h6.4v5.8z" fill="currentColor" />
    <path d="M20 3.2 24.2 8h-8.4z" fill="currentColor" />
  </svg>
)
