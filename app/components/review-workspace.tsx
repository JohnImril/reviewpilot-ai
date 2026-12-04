"use client";

import { useEffect, useMemo, useState } from "react";
import {
	ArrowUpRight,
	Braces,
	ChevronRight,
	CircleAlert,
	FileCode2,
	GitBranch,
	GitPullRequest,
	Layers,
	Play,
	ScanLine,
} from "lucide-react";
import Link from "next/link";
import {
	recommendationLabels,
	reviewModeLabels,
} from "@/app/components/review-result";
import {
	findingLine,
	type Finding,
	SplitDiff,
} from "@/app/components/workspace-diff";
import { workspaceExample } from "@/data/workspaceExample";
import { exampleDiffs } from "@/data/exampleDiffs";
import type { ReviewProviderName } from "@/lib/ai/getReviewProvider";
import { parseDiff } from "@/lib/diff/parseDiff";
import {
	type ReviewMode,
	type ReviewResponse,
	type Severity,
	reviewResponseSchema,
} from "@/lib/schemas/review";

const providers = { mock: "Mock · Local heuristics", openai: "OpenAI" };
const pageSize = 400;
const maxDiffLength = 120_000;
const severityOptions = ["high", "medium", "low"] as const;

type PreparedReview = (typeof exampleDiffs)[number] & {
	review: ReviewResponse;
};

export function ReviewWorkspace({
	configuredProvider,
	preparedReviews,
}: {
	configuredProvider: ReviewProviderName;
	preparedReviews?: PreparedReview[];
}) {
	const initial = preparedReviews?.[0];
	const [selectedExample, setSelectedExample] = useState(0);
	const [diff, setDiff] = useState(initial?.diff ?? "");
	const [mode, setMode] = useState<ReviewMode>(initial?.mode ?? "general");
	const [repository, setRepository] = useState(
		initial ? "reviewpilot / examples" : "",
	);
	const [pullRequest, setPullRequest] = useState(initial?.title ?? "");
	const [review, setReview] = useState<ReviewResponse | null>(
		initial?.review ?? null,
	);
	const [provider, setProvider] = useState<ReviewProviderName | null>(
		initial ? "mock" : null,
	);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState("");
	const [fileIndex, setFileIndex] = useState(0);
	const [view, setView] = useState<"changes" | "summary">("changes");
	const [editing, setEditing] = useState(false);
	const [severity, setSeverity] = useState<Severity | "all">("all");
	const [expanded, setExpanded] = useState<number | null>(initial ? 0 : null);
	const [limit, setLimit] = useState(pageSize);
	const [jump, setJump] = useState<number | null>(null);
	const [exampleIndex, setExampleIndex] = useState(0);

	const { files } = useMemo(
		() => parseDiff(diff.length <= maxDiffLength ? diff.trim() : ""),
		[diff],
	);
	const file = files[fileIndex];
	const fileRisk = review?.changedFiles.find(
		(item) => item.filePath === file?.newPath,
	)?.riskLevel;
	const findings: Finding[] = [
		...(review?.possibleBugs ?? []).map((issue, id) => ({
			...issue,
			id,
			category: "Possible bug",
		})),
		...(review?.refactoringSuggestions ?? []).map((issue, index) => ({
			...issue,
			id: (review?.possibleBugs.length ?? 0) + index,
			category: "Refactor",
		})),
	];
	const filtered = findings.filter(
		(finding) => severity === "all" || finding.severity === severity,
	);
	const additions = files.reduce((sum, item) => sum + item.additions, 0);
	const deletions = files.reduce((sum, item) => sum + item.deletions, 0);

	useEffect(() => {
		if (jump !== null) {
			const line = document.getElementById(`rw-line-${jump}`);
			line?.scrollIntoView({ block: "center" });
		}
	}, [jump, fileIndex, view, limit]);

	function resetReview() {
		setReview(null);
		setProvider(null);
		setError("");
		setExpanded(null);
		setJump(null);
	}

	function updateDiff(value: string) {
		setDiff(value);
		setFileIndex(0);
		setLimit(pageSize);
		setView("changes");
		resetReview();
	}

	async function analyze(input = diff, reviewMode = mode) {
		resetReview();
		const patch = input.trim();
		const hasReviewableChanges =
			patch.length <= maxDiffLength &&
			(parseDiff(patch).files.some((item) =>
				item.hunks.some((hunk) => hunk.lines.length > 0),
			) ||
				(/^diff --git .+/m.test(patch) &&
					/^(?:Binary files .+ differ|GIT binary patch|rename from .+|copy from .+|old mode \d+|new file mode \d+|deleted file mode \d+)$/m.test(
						patch,
					)));
		if (!patch || patch.length > maxDiffLength || !hasReviewableChanges) {
			setError(
				!patch
					? "Paste a git diff or run the synthetic example."
					: patch.length > maxDiffLength
						? "The diff exceeds the 120,000 character limit."
						: "Invalid diff. Paste a unified git diff with a diff --git header.",
			);
			setEditing(true);
			return;
		}
		setLoading(true);
		setEditing(false);
		try {
			const response = await fetch("/api/review", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ diff: patch, mode: reviewMode }),
			});
			const payload = await response.json().catch(() => null);
			if (!response.ok) {
				throw new Error(
					typeof payload?.error === "string"
						? payload.error
						: "The review service returned an error.",
				);
			}
			const activeProvider = response.headers.get(
				"X-ReviewPilot-Provider",
			);
			const parsed = reviewResponseSchema.safeParse(payload);
			if (!parsed.success)
				throw new Error(
					"The review service returned an invalid response.",
				);
			setReview(parsed.data);
			setProvider(
				activeProvider === "mock" || activeProvider === "openai"
					? activeProvider
					: null,
			);
			setExpanded(0);
		} catch (caughtError) {
			setError(
				caughtError instanceof Error
					? caughtError.message
					: "Unable to analyze this diff.",
			);
		} finally {
			setLoading(false);
		}
	}

	function runExample() {
		updateDiff(workspaceExample);
		setRepository("reviewpilot / examples");
		setPullRequest("Search panel updates");
		setMode("general");
		setSeverity("all");
		void analyze(workspaceExample, "general");
	}

	function loadExample() {
		const example = exampleDiffs[exampleIndex % exampleDiffs.length];
		updateDiff(example.diff.trim());
		setRepository("reviewpilot / examples");
		setPullRequest(example.title);
		setMode(example.mode);
		setExampleIndex(exampleIndex + 1);
	}

	function selectPreparedReview(index: number) {
		const example = preparedReviews?.[index];
		if (!example) return;
		updateDiff(example.diff);
		setSelectedExample(index);
		setPullRequest(example.title);
		setMode(example.mode);
		setReview(example.review);
		setProvider("mock");
		setSeverity("all");
		setExpanded(0);
	}

	function openFinding(id: number) {
		setExpanded(id);
		const button = document.getElementById(`rw-finding-${id}`);
		button?.focus({ preventScroll: true });
		button?.scrollIntoView({ block: "nearest" });
	}

	function showFinding(finding: Finding) {
		const index = files.findIndex(
			(item) => findingLine(item, finding) !== undefined,
		);
		const line = finding.location?.lineNumber;
		if (index < 0 || !line) return;
		setFileIndex(index);
		setView("changes");
		setEditing(false);
		let rowsThroughLine = 0;
		for (const hunk of files[index].hunks) {
			const offset = hunk.lines.findIndex(
				(item) => item.newLineNumber === line,
			);
			rowsThroughLine += offset < 0 ? hunk.lines.length : offset + 1;
			if (offset >= 0) break;
		}
		setLimit(
			Math.max(
				pageSize,
				Math.ceil(rowsThroughLine / pageSize) * pageSize,
			),
		);
		setJump(line);
		document
			.getElementById(`rw-line-${line}`)
			?.scrollIntoView({ block: "center" });
	}

	return (
		<div className="rw">
			<header className="rw-top">
				<Link href="/" className="rw-brand">
					<span>
						<GitPullRequest size={18} />
					</span>{" "}
					ReviewPilot <b>AI</b>
				</Link>
				<nav aria-label="Primary">
					<Link
						href="/"
						aria-current={preparedReviews ? undefined : "page"}
					>
						Workspace
					</Link>
					<Link
						href="/examples"
						aria-current={preparedReviews ? "page" : undefined}
					>
						Examples <ArrowUpRight size={13} />
					</Link>
				</nav>
				<span className="rw-provider">
					<i />
					{review
						? provider
							? providers[provider]
							: "Provider unreported"
						: providers[configuredProvider]}
				</span>
			</header>
			<main className="rw-main">
				<div className="rw-hero">
					<div>
						<div className="rw-context">
							<GitBranch size={15} />
							<span>{repository || "Local repository"}</span>
							<ChevronRight size={14} />
							<GitPullRequest size={15} />
							<span>
								{pullRequest || "Unassigned pull request"}
							</span>
						</div>
						<h1>
							{preparedReviews
								? "Review examples"
								: "Review code changes"}
						</h1>
						<p>
							{preparedReviews?.[selectedExample]?.description ??
								"Inspect changes, review findings, and assess merge risk."}
						</p>
					</div>
					{preparedReviews ? (
						<label className="rw-example-select">
							<small>Prepared example</small>
							<select
								aria-label="Prepared example"
								value={selectedExample}
								onChange={(event) =>
									selectPreparedReview(
										Number(event.target.value),
									)
								}
							>
								{preparedReviews.map((example, index) => (
									<option key={example.title} value={index}>
										{example.title}
									</option>
								))}
							</select>
						</label>
					) : (
						<div className="rw-actions">
							<button
								type="button"
								disabled={loading}
								onClick={runExample}
							>
								<Play size={15} /> Run synthetic example
							</button>
							<button
								type="button"
								className="rw-primary"
								disabled={loading}
								onClick={() =>
									diff.trim()
										? void analyze()
										: setEditing(true)
								}
							>
								<ScanLine size={16} />
								{loading
									? "Analyzing…"
									: diff.trim()
										? "Analyze diff"
										: "Paste diff"}
							</button>
						</div>
					)}
				</div>

				<div className="rw-metrics">
					<label className="rw-metric">
						<small>Review mode</small>
						<select
							aria-label="Review mode"
							value={mode}
							disabled={loading || Boolean(preparedReviews)}
							onChange={(event) => {
								setMode(event.target.value as ReviewMode);
								resetReview();
							}}
						>
							{Object.entries(reviewModeLabels).map(
								([value, label]) => (
									<option key={value} value={value}>
										{label}
									</option>
								),
							)}
						</select>
						<span>Analysis focus</span>
					</label>
					<div className="rw-metric">
						<small>Changed files</small>
						<strong>{files.length}</strong>
						<span>
							<b className="rw-add">+{additions}</b>{" "}
							<b className="rw-delete">−{deletions}</b> lines
						</span>
					</div>
					<div className="rw-metric">
						<small>Risk score</small>
						<strong>
							{review ? (
								<>
									{review.riskScore} <em>/ 100</em>
								</>
							) : (
								"—"
							)}
						</strong>
						<span>
							{review
								? `${review.overallRisk[0].toUpperCase()}${review.overallRisk.slice(1)} risk`
								: "Awaiting review"}
						</span>
					</div>
					<div className="rw-metric">
						<small>Findings</small>
						<strong>{review ? findings.length : "—"}</strong>
						<span>Possible bugs and refactors</span>
					</div>
				</div>

				{editing && (
					<section
						className="rw-panel rw-input"
						aria-label="Diff input"
					>
						<div className="rw-pane">
							<h2>Diff input</h2>
							<div className="rw-actions">
								<button type="button" onClick={loadExample}>
									Load example diff
								</button>
								<button
									type="button"
									onClick={() => {
										updateDiff("");
										setRepository("");
										setPullRequest("");
									}}
								>
									Clear
								</button>
								<button
									type="button"
									onClick={() => setEditing(false)}
								>
									Close
								</button>
							</div>
						</div>
						<div className="rw-input-body">
							<div className="rw-context-fields">
								<label>
									Repository{" "}
									<input
										value={repository}
										onChange={(event) =>
											setRepository(event.target.value)
										}
										placeholder="owner / repository"
									/>
								</label>
								<label>
									Pull request{" "}
									<input
										value={pullRequest}
										onChange={(event) =>
											setPullRequest(event.target.value)
										}
										placeholder="#42 or pull request title"
									/>
								</label>
							</div>
							<label>
								Unified git diff{" "}
								<textarea
									spellCheck={false}
									value={diff}
									onChange={(event) =>
										updateDiff(event.target.value)
									}
									placeholder="Paste a git diff here…"
								/>
							</label>
							<button
								className="rw-primary"
								type="button"
								onClick={() => void analyze()}
							>
								Analyze diff
							</button>
						</div>
					</section>
				)}

				<div aria-live="polite" className="rw-status">
					{loading && (
						<p role="status">
							Analyzing changes with{" "}
							{providers[configuredProvider]}…
						</p>
					)}
					{error && (
						<p role="alert">
							<CircleAlert size={17} /> {error}
						</p>
					)}
				</div>

				<div className="rw-workspace" aria-busy={loading}>
					<aside
						className="rw-panel rw-files"
						aria-label="Changed files"
					>
						<div className="rw-pane">
							<h2>
								<Layers size={16} /> Files
							</h2>
							<span>{files.length}</span>
						</div>
						{files.length > 0 ? (
							<ul>
								{files.map((item, index) => (
									<li key={`${item.newPath}-${index}`}>
										<button
											type="button"
											aria-current={
												index === fileIndex &&
												view === "changes"
													? "true"
													: undefined
											}
											onClick={() => {
												setFileIndex(index);
												setView("changes");
												setLimit(pageSize);
												setJump(null);
											}}
										>
											<FileCode2 size={15} />
											<span title={item.newPath}>
												{item.newPath}
											</span>
											<span className="rw-file-count">
												<b className="rw-add">
													+{item.additions}
												</b>{" "}
												<b className="rw-delete">
													−{item.deletions}
												</b>
											</span>
										</button>
									</li>
								))}
							</ul>
						) : (
							<p className="rw-empty">No files loaded</p>
						)}
						{!preparedReviews && (
							<button
								type="button"
								className="rw-edit"
								disabled={loading}
								onClick={() => setEditing(!editing)}
							>
								{editing
									? "Hide diff input"
									: "Edit diff & context"}
							</button>
						)}
					</aside>
					<section
						className="rw-panel rw-editor"
						aria-label="Review workspace"
					>
						<div className="rw-work-tabs" aria-label="Review view">
							<button
								type="button"
								aria-pressed={view === "changes"}
								onClick={() => setView("changes")}
							>
								Split diff
							</button>
							<button
								type="button"
								aria-pressed={view === "summary"}
								onClick={() => setView("summary")}
							>
								Review summary
							</button>
						</div>
						{view === "summary" ? (
							<Summary review={review} />
						) : file ? (
							<>
								<div className="rw-pane rw-path">
									<h2>
										<FileCode2 size={16} />
										<span>{file.newPath}</span>
									</h2>
									<span>
										{file.language}
										{fileRisk ? ` · ${fileRisk} risk` : ""}
									</span>
								</div>
								<SplitDiff
									file={file}
									findings={filtered}
									onFinding={openFinding}
									limit={limit}
									onMore={() => setLimit(limit + pageSize)}
								/>
							</>
						) : (
							<div className="rw-empty-editor">
								<Braces size={30} />
								<h2>Load a diff to start reviewing</h2>
								<p>
									Paste a unified git diff or run the
									synthetic example to explore the workspace.
								</p>
							</div>
						)}
					</section>
					<aside
						className="rw-panel rw-findings"
						aria-label="Review findings"
					>
						<div className="rw-pane">
							<h2>Review findings</h2>
							<select
								aria-label="Filter by severity"
								value={severity}
								onChange={(event) =>
									setSeverity(
										event.target.value as Severity | "all",
									)
								}
							>
								<option value="all">All severities</option>
								{severityOptions.map((item) => (
									<option key={item} value={item}>
										{item[0].toUpperCase() + item.slice(1)}
									</option>
								))}
							</select>
						</div>
						{filtered.length ? (
							filtered.map((finding) => {
								const located = files.some(
									(item) =>
										findingLine(item, finding) !==
										undefined,
								);
								return (
									<article
										className="rw-finding"
										key={finding.id}
									>
										<button
											type="button"
											className="rw-finding-title"
											id={`rw-finding-${finding.id}`}
											aria-expanded={
												expanded === finding.id
											}
											onClick={() =>
												setExpanded(
													expanded === finding.id
														? null
														: finding.id,
												)
											}
										>
											<span
												className="rw-severity"
												data-severity={finding.severity}
											>
												{finding.severity}
											</span>
											<strong>{finding.title}</strong>
										</button>
										{expanded === finding.id && (
											<div className="rw-detail">
												<small>
													{finding.category}
												</small>
												{finding.location && (
													<div className="rw-location">
														{located ? (
															<button
																type="button"
																onClick={() =>
																	showFinding(
																		finding,
																	)
																}
															>
																View line{" "}
																{
																	finding
																		.location
																		.lineNumber
																}{" "}
																<ArrowUpRight
																	size={13}
																/>
															</button>
														) : (
															<span>
																{
																	finding
																		.location
																		.filePath
																}
																{finding
																	.location
																	.lineNumber
																	? `:${finding.location.lineNumber} · outside displayed lines`
																	: ""}
															</span>
														)}
													</div>
												)}
												<p>{finding.description}</p>
												<h3>Suggested change</h3>
												<p>{finding.suggestedFix}</p>
											</div>
										)}
									</article>
								);
							})
						) : (
							<p className="rw-empty">
								{loading
									? "Waiting for review results…"
									: !review
										? "Findings appear after analysis."
										: findings.length
											? "No findings match this severity."
											: "No findings in this review."}
							</p>
						)}
					</aside>
				</div>
			</main>
		</div>
	);
}

function Summary({ review }: { review: ReviewResponse | null }) {
	if (!review)
		return (
			<p className="rw-empty">
				Run a review to see its summary and risk breakdown.
			</p>
		);
	return (
		<div className="rw-summary">
			<h2>Summary</h2>
			<p>{review.summary}</p>
			<div className="rw-summary-stats">
				<div>
					<small>Merge recommendation</small>
					<strong>
						{recommendationLabels[review.mergeRecommendation]}
					</strong>
				</div>
				<div>
					<small>Confidence</small>
					<strong>{Math.round(review.confidence * 100)}%</strong>
				</div>
			</div>
			<h3>Risk breakdown</h3>
			<div className="rw-risk">
				<progress
					max={100}
					value={review.riskScore}
					aria-label="Risk score"
				/>
				<strong>{review.riskScore} / 100</strong>
			</div>
			{review.riskFactors.length ? (
				<ul>
					{review.riskFactors.map((factor, index) => (
						<li key={index}>
							<b>
								{factor.label} (+{factor.impact})
							</b>{" "}
							· {factor.reason}
						</li>
					))}
				</ul>
			) : (
				<p>No risk factors reported.</p>
			)}
			<h3>Test suggestions</h3>
			<ul>
				{review.testSuggestions.map((item, index) => (
					<li key={index}>{item}</li>
				))}
			</ul>
		</div>
	);
}
