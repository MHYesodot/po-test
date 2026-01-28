export const metadata = {
	title: "Advertising",
};

export default function AdvertisingPage() {
	return (
		<main className="mx-auto w-full max-w-3xl px-4 py-8">
			<header className="mb-6">
				<h1 className="text-2xl font-semibold">Advertising</h1>
				<p className="mt-2 text-sm text-muted-foreground">
					This page is an MVP placeholder for advertising and sponsorship
					inquiries.
				</p>
			</header>

			<section className="ui-card ui-card-padded space-y-4">
				<div>
					<h2 className="text-lg font-semibold">Work with us</h2>
					<p className="mt-2 text-sm text-muted-foreground">
						If you’re interested in advertising, sponsorships, or partnerships,
						reach out and we’ll share the current options.
					</p>
				</div>

				<div>
					<h2 className="text-lg font-semibold">Contact</h2>
					<p className="mt-2 text-sm text-muted-foreground">
						Advertising inquiries:{" "}
						<a className="ui-link" href="mailto:ads@example.com">
							ads@example.com
						</a>
						.
					</p>
				</div>
			</section>
		</main>
	);
}

