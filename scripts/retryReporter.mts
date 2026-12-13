// Keeps the browser tests' retries to the machine's own errors.
// playwright.config.ts retries a test once when an error of its failed
// attempt is one of infrastructureErrors, and Playwright retries whenever
// any one error of the attempt is. So a test that failed a check and then
// also hit one of these, like a browser context too slow to close, could
// pass on its retry as merely flaky; so could any failed check when
// --retries on the command line retries everything. This reporter fails
// the run instead, unless the run was interrupted or timed out, which
// keep their own status.

import type {
	FullResult,
	Reporter,
	TestCase,
	TestError,
	TestResult,
} from "@playwright/test/reporter";

import { stripVTControlCharacters } from "node:util";

/** A browser context too slow to close, which cuts its close off. */
const contextTimeout =
	// oxlint-disable-next-line no-control-regex -- the color codes start with an escape character
	/^(?:\u001B\[\d+m)*Tearing down "context" exceeded/u;

/** A page or request cut off when the network drops or the computer sleeps, as in "page.goto: net::ERR_NETWORK_CHANGED". */
const networkDrop =
	// oxlint-disable-next-line no-control-regex -- the color codes start with an escape character
	/^(?:\u001B\[\d+m)*(?:Error: )?[\w.]+: net::ERR_NETWORK_(?:CHANGED|IO_SUSPENDED)\b/u;

/**
 * Errors the machine causes, not the site, as the error starts: a network
 * drop, or a browser context too slow to close. Playwright colors its
 * timeout messages, even when nothing shows the colors, so one can start
 * with color codes. A failed check that only quotes one of these, in what
 * it received, starts with "expect(" and isn't.
 * src/tests/retryReporter.test.mts holds the messages as Playwright 1.66
 * writes them.
 */
export const infrastructureErrors = new RegExp(
	`${networkDrop.source}|${contextTimeout.source}`,
	"u",
);

/**
 * The errors a browser context's close ends in when that timeout cuts it
 * off, as Playwright 1.66 gives them: the test ends, or Playwright closes
 * the browser, under it. They're the machine's only beside that timeout.
 * Any other close error, like one that can't save a HAR file where a
 * folder is, is the test's, even beside it.
 */
const closeCutOff =
	/^(?:Error: )?browserContext\.close: (?:Test ended\.|Target page, context or browser has been closed|Protocol error \(Target\.disposeBrowserContext\): Failed to find context with id )/u;

/**
 * The first of a failed attempt's errors that the machine didn't cause:
 * not one of infrastructureErrors, and not a close that the context's
 * timeout in the same attempt cut off.
 */
export function failedCheck(errors: readonly TestError[]) {
	const messages = errors.map((error) => error.message ?? error.value ?? "");
	const timedOut = messages.some((message) => contextTimeout.test(message));
	return messages.find(
		(message) =>
			!infrastructureErrors.test(message) &&
			!(timedOut && closeCutOff.test(message)),
	);
}

/** What the reporter reads of a test: its titles, and how each attempt ended. */
type Test = Pick<TestCase, "titlePath"> & {
	readonly results: ReadonlyArray<Pick<TestResult, "status">>;
};

/** Fails the run when a test failed a check and then passed, or was skipped, on a retry. */
export default class InfrastructureRetries implements Reporter {
	/** The first failed check of each test that failed one. */
	readonly #failedChecks = new Map<Test, string>();

	onTestEnd(test: Test, result: Pick<TestResult, "errors" | "status">) {
		const check = failedCheck(result.errors);
		if (
			result.status !== "passed" &&
			result.status !== "skipped" &&
			check !== undefined &&
			!this.#failedChecks.has(test)
		) {
			this.#failedChecks.set(test, check);
		}
	}

	onEnd(result: Pick<FullResult, "status">) {
		const retriedPast = [...this.#failedChecks].flatMap(([test, check]) => {
			const last = test.results.at(-1)?.status;
			return last === "passed" || last === "skipped"
				? [{ test, check, last }]
				: [];
		});
		for (const { test, check, last } of retriedPast) {
			process.stdout.write(
				`\n${test.titlePath().filter(Boolean).join(" › ")} failed a check, then ${last === "passed" ? "passed" : "was skipped"} on a retry: ${stripVTControlCharacters(check.split("\n")[0] ?? "")}\n`,
			);
		}
		// Playwright takes a changed status only through a promise. An
		// interrupted or timed-out run keeps its own.
		return Promise.resolve(
			retriedPast.length > 0 && result.status === "passed"
				? { status: "failed" as const }
				: undefined,
		);
	}
}
