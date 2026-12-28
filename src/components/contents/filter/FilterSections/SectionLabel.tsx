export function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className='text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3'>
      {children}
    </p>
  );
}
