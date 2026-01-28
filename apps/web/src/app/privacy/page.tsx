export const metadata = {
	title: "Privacy",
};

export default function PrivacyPage() {
	return (
		<main className="mx-auto w-full max-w-3xl px-4 py-8">
			<header className="mb-6">
				<h1 className="text-2xl font-semibold">Privacy</h1>
				<p className="mt-2 text-sm text-muted-foreground">
					This page is an MVP placeholder. We’ll expand and clarify our privacy
					practices as the product evolves.
				</p>
			</header>

			<section className="ui-card ui-card-padded space-y-4">
				<div>
					<h2 className="text-lg font-semibold">Summary</h2>
					<p className="mt-2 text-sm text-muted-foreground">
						We collect and process information you provide (like your profile and
						content) to operate the service. We also collect basic usage data for
						reliability, security, and product improvement.
					</p>
				</div>

				<div>
					<h2 className="text-lg font-semibold">What you can do</h2>
					<ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
						<li>Review and update your profile details.</li>
						<li>Delete content you created (where the product supports it).</li>
						<li>Contact us with questions, requests, or concerns.</li>
					</ul>
				</div>

				<div>
					<h2 className="text-lg font-semibold">Contact</h2>
					<p className="mt-2 text-sm text-muted-foreground">
						For privacy questions or requests, contact:{" "}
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

