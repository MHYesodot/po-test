export const metadata = {
	title: "About",
};

export default function AboutPage() {
	return (
		<main className="mx-auto w-full max-w-3xl px-4 py-8">
			<header className="mb-6">
				<h1 className="text-2xl font-semibold">About</h1>
				<p className="mt-2 text-sm text-muted-foreground">
					Portfolio Network is an MVP for sharing projects, posts, and connecting
					with other developers.
				</p>
			</header>

			<section className="ui-card ui-card-padded space-y-4">
				<div>
					<h2 className="text-lg font-semibold">What this is</h2>
					<p className="mt-2 text-sm text-muted-foreground">
						The goal is to make it easy to showcase work, discover people and
						projects, and collaborate.
					</p>
				</div>

				<div>
					<h2 className="text-lg font-semibold">Contact</h2>
					<p className="mt-2 text-sm text-muted-foreground">
						For general inquiries, contact:{" "}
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

