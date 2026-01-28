export const metadata = {
	title: "Terms",
};

export default function TermsPage() {
	return (
		<main className="mx-auto w-full max-w-3xl px-4 py-8">
			<header className="mb-6">
				<h1 className="text-2xl font-semibold">Terms</h1>
				<p className="mt-2 text-sm text-muted-foreground">
					This page is an MVP placeholder and is not a complete terms of service
					document yet.
				</p>
			</header>

			<section className="ui-card ui-card-padded space-y-4">
				<div>
					<h2 className="text-lg font-semibold">Using the service</h2>
					<p className="mt-2 text-sm text-muted-foreground">
						By using this service, you agree to use it responsibly and comply
						with applicable laws. We may update or change features while the MVP
						evolves.
					</p>
				</div>

				<div>
					<h2 className="text-lg font-semibold">Content</h2>
					<p className="mt-2 text-sm text-muted-foreground">
						You are responsible for the content you post. Please avoid posting
						unlawful, infringing, or harmful material.
					</p>
				</div>

				<div>
					<h2 className="text-lg font-semibold">Contact</h2>
					<p className="mt-2 text-sm text-muted-foreground">
						For questions about these terms, contact:{" "}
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

