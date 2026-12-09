/**
 * The small cream card that drops from a button and lists both studios,
 * each name in its own script. The social buttons and the Book buttons
 * share its look, so these are its fixed classes; each keeps its own
 * placement, width and open and closed states.
 */
export const card = {
	shell: "absolute z-10 w-max rounded-2xl border border-espresso/10 bg-primary px-5 py-1.5 text-espresso",
	row: "border-espresso/10 not-first:border-t",
	link: "group/row flex items-center justify-between rounded-sm py-3.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-espresso",
	name: "text-[1.75rem] leading-none underline decoration-transparent decoration-1 underline-offset-8 transition-colors duration-300 ease-glide group-hover/row:decoration-espresso motion-reduce:transition-none",
	icon: "text-mocha transition-colors duration-300 ease-glide group-hover/row:text-espresso motion-reduce:transition-none [&>svg]:size-4",
};
