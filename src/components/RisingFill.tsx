type RisingFillProps = {
	/**
	 * More states that keep the fill up. A `<summary>` has no
	 * aria-expanded, so its fill follows the open `<details>` instead.
	 */
	className?: string;
	/** Espresso, or cream for a control on a dark photo. */
	tone?: "espresso" | "primary";
};

const tones = { espresso: "bg-espresso", primary: "bg-primary" } as const;

/**
 * Espresso, or cream, that rises up into a control on hover or keyboard focus, and
 * stays up while a control it belongs to is expanded. The control needs
 * `group/fill relative isolate overflow-hidden` and a rounded shape.
 */
export function RisingFill({
	className = "",
	tone = "espresso",
}: RisingFillProps) {
	return (
		<span
			aria-hidden="true"
			className={`absolute inset-0 -z-10 translate-y-full rounded-full ${tones[tone]} transition-[translate] duration-500 ease-glide group-hover/fill:translate-y-0 group-focus-visible/fill:translate-y-0 group-aria-expanded/fill:translate-y-0 motion-reduce:transition-none ${className}`}
		/>
	);
}
