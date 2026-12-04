import type { Metadata } from "next";
import { ReviewWorkspace } from "@/app/components/review-workspace";
import { exampleDiffs } from "@/data/exampleDiffs";
import { MockAIProvider } from "@/lib/ai/mockReview";
import "../workspace.css";

export const metadata: Metadata = {
	title: "Examples | ReviewPilot AI",
	description:
		"Explore prepared mock reviews for React, TypeScript, frontend performance, and dependency changes.",
};

export default async function ExamplesPage() {
	const provider = new MockAIProvider();
	const preparedReviews = await Promise.all(
		exampleDiffs.map(async (example) => {
			const diff = example.diff.trim();
			return {
				...example,
				diff,
				review: await provider.reviewDiff(diff, example.mode),
			};
		}),
	);

	return (
		<ReviewWorkspace
			configuredProvider="mock"
			preparedReviews={preparedReviews}
		/>
	);
}
