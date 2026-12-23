/**
 * Render the app name as a plain text span, styled to match the sidebar brand
 * slot's layout expectations.
 * @param props - the inject face spread flat (section copy).
 * @returns the app name element.
 */
export function SimpleAppName({ t }: { readonly t: (key: 'brandName') => string }) {
  return (
    <span
      style={{
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        fontSize: '15px',
        fontWeight: 600,
        letterSpacing: '-0.01em',
        color: 'var(--dsw-foreground, #1f2937)',
        lineHeight: 1,
        whiteSpace: 'nowrap',
        userSelect: 'none',
      }}
    >
      {t('brandName')}
    </span>
  )
}
