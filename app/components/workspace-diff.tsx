import type {
	ParsedDiffFile,
	ParsedDiffHunk,
	ParsedDiffLine,
} from "@/lib/diff/parseDiff";
import type { ReviewIssue } from "@/lib/schemas/review";

export type Finding = ReviewIssue & { id: number; category: string };

export function findingLine(file: ParsedDiffFile, finding: Finding) {
	const location = finding.location;
	if (!location?.lineNumber || location.filePath !== file.newPath)
		return undefined;

	return file.hunks.some((hunk) =>
		hunk.lines.some(
			(line) =>
				line.newLineNumber === location.lineNumber &&
				(!location.codeSnippet ||
					line.content.trim() === location.codeSnippet.trim()),
		),
	)
		? location.lineNumber
		: undefined;
}

type SplitRow = [ParsedDiffLine | undefined, ParsedDiffLine | undefined];

function splitRows(hunk: ParsedDiffHunk): SplitRow[] {
	const rows: SplitRow[] = [];
	let removed: ParsedDiffLine[] = [];
	let added: ParsedDiffLine[] = [];
	function flush() {
		for (
			let index = 0;
			index < Math.max(removed.length, added.length);
			index++
		) {
			rows.push([removed[index], added[index]]);
		}
		removed = [];
		added = [];
	}
	for (const line of hunk.lines) {
		if (line.type === "delete") removed.push(line);
		else if (line.type === "add") added.push(line);
		else {
			flush();
			rows.push([line, line]);
		}
	}
	flush();
	return rows;
}

const syntaxPattern =
	/("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\/\/.*|\b(?:import|from|export|async|await|function|return|const|let|new|if|else|type|interface|any|unknown|true|false|null|undefined|class|throw)\b|\b\d+(?:\.\d+)?\b)/g;
const highlightedLanguages = new Set([
	"JavaScript",
	"JSX",
	"TypeScript",
	"TSX",
	"JSON",
]);

function DiffCell({
	line,
	side,
	highlight,
}: {
	line?: ParsedDiffLine;
	side: "before" | "after";
	highlight: boolean;
}) {
	const number =
		side === "before" ? line?.oldLineNumber : line?.newLineNumber;
	return (
		<div className={`rw-code-cell ${line?.type ?? "empty"}`}>
			<span className="rw-line-number">{number}</span>
			<span className="rw-sign" aria-hidden="true">
				{line?.type === "add"
					? "+"
					: line?.type === "delete"
						? "−"
						: ""}
			</span>
			<code>
				{highlight
					? line?.content.split(syntaxPattern).map((part, index) =>
							index % 2 ? (
								<span
									className={
										/^[\x22\x27`]/.test(part)
											? "rw-string"
											: part.startsWith("//")
												? "rw-comment"
												: "rw-token"
									}
									key={index}
								>
									{part}
								</span>
							) : (
								part
							),
						)
					: line?.content}
			</code>
		</div>
	);
}

export function SplitDiff({
	file,
	findings,
	onFinding,
	limit,
	onMore,
}: {
	file: ParsedDiffFile;
	findings: Finding[];
	onFinding: (id: number) => void;
	limit: number;
	onMore: () => void;
}) {
	const findingsByLine = new Map<number, Finding[]>();
	for (const finding of findings) {
		const line = findingLine(file, finding);
		if (line !== undefined)
			findingsByLine.set(line, [
				...(findingsByLine.get(line) ?? []),
				finding,
			]);
	}
	const highlight = highlightedLanguages.has(file.language);
	let remaining = limit;
	let hasMore = false;
	const hunks: { hunk: ParsedDiffHunk; index: number; rows: SplitRow[] }[] =
		[];
	for (const [index, hunk] of file.hunks.entries()) {
		if (remaining <= 0) {
			hasMore = true;
			break;
		}
		const rows = splitRows(hunk);
		const visible = rows.slice(0, remaining);
		remaining -= visible.length;
		if (visible.length < rows.length) hasMore = true;
		hunks.push({ hunk, index, rows: visible });
	}

	return (
		<>
			<div className="rw-diff-head">
				<span>Original</span>
				<span>Proposed</span>
			</div>
			{!hunks.length && (
				<p className="rw-empty">This file has no textual diff hunks.</p>
			)}
			{hunks.map(({ hunk, index, rows }) => (
				<div key={index}>
					<div className="rw-hunk">
						@@ -{hunk.oldStart},{hunk.oldLines} +{hunk.newStart},
						{hunk.newLines} @@
					</div>
					{rows.map(([left, right], rowIndex) => (
						<div key={rowIndex}>
							<div
								className="rw-diff-row"
								id={
									right?.newLineNumber
										? `rw-line-${right.newLineNumber}`
										: undefined
								}
							>
								<DiffCell
									line={left}
									side="before"
									highlight={highlight}
								/>
								<DiffCell
									line={right}
									side="after"
									highlight={highlight}
								/>
							</div>
							{(
								findingsByLine.get(
									right?.newLineNumber ?? -1,
								) ?? []
							).map((finding) => (
								<button
									type="button"
									className="rw-inline"
									data-severity={finding.severity}
									key={finding.id}
									onClick={() => onFinding(finding.id)}
								>
									<span
										className="rw-dot"
										aria-hidden="true"
									/>{" "}
									Line {right?.newLineNumber} ·{" "}
									{finding.title}
								</button>
							))}
						</div>
					))}
				</div>
			))}
			{hasMore && (
				<div className="rw-more">
					<button type="button" onClick={onMore}>
						Show 400 more rows
					</button>
				</div>
			)}
		</>
	);
}
