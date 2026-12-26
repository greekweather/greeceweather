"use client";

import { useEffect, useState } from "react";
import { PressureMap3D } from "@/components/tools/PressureMap3D";
import { LEVELS, type Level } from "@/lib/pressure-grid";

export function WeatherMap() {
	const [level, setLevel] = useState<Level>("sfc");
	const [show, setShow] = useState({ temp: true, wind: false, pressure: true });

	// old links open the right level
	useEffect(() => {
		const asked = new URLSearchParams(window.location.search).get("level");
		if (asked && asked in LEVELS) setLevel(asked as Level);
	}, []);

	return (
		<>
			<fieldset className="map-choice">
				<legend>Στάθμη</legend>
				{(Object.keys(LEVELS) as Level[]).map((key) => (
					<label key={key}>
						<input
							type="radio"
							name="level"
							checked={level === key}
							onChange={() => setLevel(key)}
						/>
						{LEVELS[key].label}
					</label>
				))}
			</fieldset>
			<fieldset className="map-choice">
				<legend>Τι να φορτωθεί</legend>
				{(
					[
						["temp", "Θερμοκρασία"],
						["wind", "Άνεμος"],
						["pressure", level === "sfc" ? "Πίεση" : "Πίεση και ύψη"],
					] as const
				)
					// no height lines at 250 hPa: the jet is read from the wind itself
					.filter(([key]) => level !== "l250" || key !== "pressure")
					.map(([key, label]) => (
						<label key={key}>
							<input
								type="checkbox"
								checked={show[key]}
								onChange={() =>
									setShow({
										...show,
										[key]: !show[key],
										// the surface shows one of the two: temperature or wind
										...(key === "temp" && !show.temp ? { wind: false } : {}),
										...(key === "wind" && !show.wind ? { temp: false } : {}),
									})
								}
							/>
							{label}
						</label>
					))}
			</fieldset>

			<PressureMap3D
				key={level}
				variable={level}
				show={level === "l250" ? { ...show, pressure: false } : show}
			/>
		</>
	);
}
