export const metadata = {
  title: "Accessibility",
};

export default function AccessibilityPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">Accessibility</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          We aim to make this service accessible to as many people as possible.
          This page is an MVP placeholder and will be updated as the product
          evolves.
        </p>
      </header>

      <section className="ui-card ui-card-padded space-y-4">
        <div>
          <h2 className="text-lg font-semibold">Accessibility statement</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            If you experience difficulty using the site (keyboard navigation,
            screen reader issues, contrast, or anything else), please contact us
            and we’ll work to improve.
          </p>
        </div>

        <div>
          <h2 className="text-lg font-semibold">Known limitations</h2>
          <ul className="mt-2 list-disc pl-5 text-sm text-muted-foreground space-y-1">
            <li>Some features may still be improved for keyboard-only use.</li>
            <li>Some UI components may need better screen-reader labels.</li>
            <li>We’re continuously improving color contrast and focus states.</li>
          </ul>
        </div>

        <div>
          <h2 className="text-lg font-semibold">Contact</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            For accessibility requests or assistance, contact: {" "}
            <a className="ui-link" href="mailto:support@example.com">
              support@example.com
            </a>
            .
          </p>
        </div>
      </section>
    </main>
  );
}
