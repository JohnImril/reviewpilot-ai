import { ReviewWorkspace } from "@/app/components/review-workspace";
import { getReviewProviderName } from "@/lib/ai/getReviewProvider";
import "./workspace.css";

export const dynamic = "force-dynamic";

export default function Home() {
	return <ReviewWorkspace configuredProvider={getReviewProviderName()} />;
}
