/**
 * A quick CSV link (ADR 0104). A plain navigation, not `download`: the CSV comes back as an attachment so the page
 * stays put, and without the email code (ADR 0108) the route answers 303 to the code page, which `download` would
 * have saved as a file instead of showing. Not <Link>: it is an API route, not a page.
 */
export function ExportLink({ href, className, children }: { href: string; className?: string | undefined; children: React.ReactNode }) {
  return (
    <a href={href} className={className}>
      {children}
    </a>
  );
}
