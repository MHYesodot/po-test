export const metadata = {
	title: "Business opportunities",
};

export default function BusinessPage() {
	return (
		<main className="mx-auto w-full max-w-3xl px-4 py-8">
			<header className="mb-6">
				<h1 className="text-2xl font-semibold">Business opportunities</h1>
				<p className="mt-2 text-sm text-muted-foreground">
					This page is an MVP placeholder for business development and
					partnership inquiries.
				</p>
			</header>

			<section className="ui-card ui-card-padded space-y-4">
				<div>
					<h2 className="text-lg font-semibold">Partnerships</h2>
					<p className="mt-2 text-sm text-muted-foreground">
						If you’d like to explore partnerships (communities, education,
						hiring, events, or integrations), reach out and we’ll coordinate.
					</p>
				</div>

				<div>
					<h2 className="text-lg font-semibold">Contact</h2>
					<p className="mt-2 text-sm text-muted-foreground">
						Business inquiries:{" "}
						<a className="ui-link" href="mailto:biz@example.com">
							biz@example.com
						</a>
						.
					</p>
				</div>
			</section>
		</main>
	);
}

