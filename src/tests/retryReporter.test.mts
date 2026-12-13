import type { TestResult } from "@playwright/test/reporter";
import { expect, test, vi } from "vitest";

import InfrastructureRetries, {
	failedCheck,
	infrastructureErrors,
} from "../../scripts/retryReporter.mts";

// Each error message as Playwright 1.66 gives it to a retry condition and
// to reporters, color codes and all, recorded from real failures with their
// paths shortened: the context's timeout and the closes it cuts off from
// full runs on a busy machine, the rest from temporary tests. A thrown
// Error with the same words isn't the same message, since Playwright colors
// its own timeouts.
const browserLogs =
	"\nBrowser logs:\n\n<launching> /chrome-headless-shell --headless\n<launched> pid=30654\n[pid=30654] <gracefully close start>";

const contextTimeout =
	'\u001B[31mTearing down "context" exceeded the test timeout of 30000ms.\u001B[39m';

const failedExpect =
	'Error: \u001B[2mexpect(\u001B[22m\u001B[31mlocator\u001B[39m\u001B[2m).\u001B[22mtoHaveText\u001B[2m(\u001B[22m\u001B[32mexpected\u001B[39m\u001B[2m)\u001B[22m failed\n\nLocator:  locator(\'p\')\nExpected: \u001B[32m"something else"\u001B[39m\nReceived: \u001B[31m"net::ERR_NETWORK_CHANGED"\u001B[39m\nTimeout:  500ms\n';

// A close that can't save a HAR file where a folder is: the test's own.
const harOnFolder =
	"Error: browserContext.close: EISDIR: illegal operation on a directory, open '/test-results/harDirectory'";

// The errors a context's close ends in when that timeout cuts it off.
const testEnded = `Error: browserContext.close: Test ended.${browserLogs}`;
const cutOffCloses = [
	["a close that ends with the test", testEnded],
	[
		"a close whose browser let go",
		`Error: browserContext.close: Target page, context or browser has been closed${browserLogs}`,
	],
	[
		"a close whose context was gone",
		`Error: browserContext.close: Protocol error (Target.disposeBrowserContext): Failed to find context with id 72C365AF23940C897727192E4C3AF80B${browserLogs}`,
	],
];

test.each([
	["a browser context too slow to close", contextTimeout],
	[
		"a page load cut off when the network changes",
		'Error: page.goto: net::ERR_NETWORK_CHANGED at http://localhost:4173/\nCall log:\n\u001B[2m  - navigating to "http://localhost:4173/", waiting until "load"\u001B[22m\n',
	],
	[
		"a reload cut off when the computer sleeps",
		'Error: page.reload: net::ERR_NETWORK_IO_SUSPENDED\nCall log:\n\u001B[2m  - waiting for navigation until "load"\u001B[22m\n',
	],
])("%s is the machine's error, and is retried", (_name, message) => {
	expect(message).toMatch(infrastructureErrors);
	expect(failedCheck([{ message }])).toBeUndefined();
});

test.each([
	["a failed check whose page shows the network error", failedExpect],
	[
		"a test that runs out of time",
		"\u001B[31mTest timeout of 30000ms exceeded.\u001B[39m",
	],
	[
		"a hook that runs out of time",
		'\u001B[31mTest timeout of 30000ms exceeded while running "beforeEach" hook.\u001B[39m',
	],
	[
		"a page that is too slow to close",
		'\u001B[31mTearing down "page" exceeded the test timeout of 30000ms.\u001B[39m',
	],
	[
		"a server that isn't there",
		'Error: page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:4173/\nCall log:\n\u001B[2m  - navigating to "http://localhost:4173/", waiting until "load"\u001B[22m\n',
	],
])("%s is the site's, and isn't retried", (_name, message) => {
	expect(message).not.toMatch(infrastructureErrors);
	expect(failedCheck([{ message }])).toBe(message);
});

// A close error is the machine's only beside the context's timeout, which
// gets the test retried. On its own it isn't retried, and if --retries
// retries it anyway, it still fails the run.
test.each(cutOffCloses)(
	"%s is the machine's beside the context's timeout",
	(_name, message) => {
		expect(
			failedCheck([{ message: contextTimeout }, { message }]),
		).toBeUndefined();
	},
);

test.each([
	...cutOffCloses,
	["a close that can't save a HAR file where a folder is", harOnFolder],
])("%s isn't the machine's on its own, and isn't retried", (_name, message) => {
	expect(message).not.toMatch(infrastructureErrors);
	expect(failedCheck([{ message }])).toBe(message);
});

// A close that fails on its own, like one that can't save a HAR file, is
// the test's even when the context's timeout cuts something else off too.
test("a close error of the test's own beside the context's timeout is still one", () => {
	expect(
		failedCheck([
			{ message: contextTimeout },
			{ message: testEnded },
			{ message: harOnFolder },
		]),
	).toBe(harOnFolder);
	expect(
		failedCheck([{ message: contextTimeout }, { message: harOnFolder }]),
	).toBe(harOnFolder);
});

test("a failed check beside the machine's errors is still one", () => {
	expect(
		failedCheck([
			{ message: contextTimeout },
			{ message: failedExpect },
			{ message: testEnded },
		]),
	).toBe(failedExpect);
});

// A check that only quotes a close error, in what it received, is a failed
// check even beside the context's timeout.
test("a failed check that quotes a close error is still one", () => {
	const quotesClose = failedExpect.replace(
		"net::ERR_NETWORK_CHANGED",
		"browserContext.close: Test ended.",
	);
	expect(
		failedCheck([{ message: contextTimeout }, { message: quotesClose }]),
	).toBe(quotesClose);
});

/** A test as the reporter reads it, with an attempt ended in each status. */
function testEndingIn(...statuses: Array<TestResult["status"]>) {
	return {
		titlePath: () => ["", "desktop-chrome", "a.spec.mts", "a test"],
		results: statuses.map((status) => ({ status })),
	};
}

// The reporter itself, as Playwright calls it at the end of each attempt
// and of the run: a test the machine failed, then passed, leaves the run
// passed; one that failed a check, then passed, fails it.
test("the reporter fails a run only for a failed check that then passed", async () => {
	const write = vi
		.spyOn(process.stdout, "write")
		.mockImplementation(() => true);
	const machines = new InfrastructureRetries();
	const slow = testEndingIn("timedOut", "passed");
	machines.onTestEnd(slow, {
		status: "timedOut",
		errors: [{ message: contextTimeout }, { message: testEnded }],
	});
	machines.onTestEnd(slow, { status: "passed", errors: [] });
	expect(await machines.onEnd({ status: "passed" })).toBeUndefined();

	const checks = new InfrastructureRetries();
	const har = testEndingIn("failed", "passed");
	checks.onTestEnd(har, {
		status: "failed",
		errors: [{ message: harOnFolder }],
	});
	checks.onTestEnd(har, { status: "passed", errors: [] });
	expect(await checks.onEnd({ status: "passed" })).toEqual({
		status: "failed",
	});
	expect(write).toHaveBeenCalledWith(
		expect.stringContaining(
			"a test failed a check, then passed on a retry",
		),
	);

	// The context's timeout gets the test retried, but the HAR file it
	// couldn't save in the same attempt still fails the run.
	const both = new InfrastructureRetries();
	const slowHar = testEndingIn("timedOut", "passed");
	both.onTestEnd(slowHar, {
		status: "timedOut",
		errors: [{ message: contextTimeout }, { message: harOnFolder }],
	});
	both.onTestEnd(slowHar, { status: "passed", errors: [] });
	expect(await both.onEnd({ status: "passed" })).toEqual({
		status: "failed",
	});
	write.mockRestore();
});
