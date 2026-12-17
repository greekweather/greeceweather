// Icons of the tools. Decorative: every tool also has its name written next to its icon.
export function SnowIcon({ size = 32 }: { size?: number }) {
	return (
		<svg
			width={size}
			height={size}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth={1.8}
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			focusable="false"
		>
			<path d="M12 2v20M4.2 7l15.6 10M19.8 7L4.2 17" />
			<path d="M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5" />
			<path d="M3 9.8l3.2.8-.8 3.2M21 14.2l-3.2-.8.8-3.2" />
		</svg>
	);
}

export function MapIcon({ size = 32 }: { size?: number }) {
	return (
		<svg
			width={size}
			height={size}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth={1.8}
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			focusable="false"
		>
			<path d="M3 7l6-3 6 3 6-3v13l-6 3-6-3-6 3z" />
			<path d="M9 4v13M15 7v13" />
		</svg>
	);
}
