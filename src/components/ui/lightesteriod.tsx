"use client"

import * as React from "react"
import AsteroidBeltPlanet, {
  BELT_PLANET_DEFAULTS,
  type AsteroidBeltPlanetProps,
  type BeltPlanetParams,
} from "./asteroid-belt-planet"

/**
 * Light-mode settings layered over AsteroidBeltPlanet.
 * Keeps the WebGL scene mounted across theme switches so sunrise & sunset
 * animate smoothly at 60fps without rebuilding geometry or losing orbit state.
 */
export const LIGHT_ASTEROID_DEFAULTS: Partial<BeltPlanetParams> = {
  background: "#faf8fc",
  ink: "#2d243b",
  lightAngle: 42,
  lightFront: 0.32,
  stars: BELT_PLANET_DEFAULTS.stars,
  exposure: 1.22,
  grain: 0.55,
  beltShadow: 0.85,
  haze: 0.85,
}

export const LIGHT_SUN_COLOR = "#ffd678"

export type LightAsteroidPlanetProps = Omit<
  AsteroidBeltPlanetProps,
  "daylight" | "sunColor" | "darkInk" | "darkBackground" | "darkLightAngle"
> & {
  isLight?: boolean
  sunColor?: string
}

export default function LightAsteroidPlanet({
  isLight = true,
  params,
  sunColor = LIGHT_SUN_COLOR,
  ...rest
}: LightAsteroidPlanetProps) {
  const mergedParams = React.useMemo<Partial<BeltPlanetParams>>(
    () => ({
      ...LIGHT_ASTEROID_DEFAULTS,
      ...(params ?? {}),
    }),
    [params],
  )

  return (
    <AsteroidBeltPlanet
      {...rest}
      params={mergedParams}
      daylight={isLight}
      sunColor={sunColor}
      darkInk={BELT_PLANET_DEFAULTS.ink}
      darkBackground={BELT_PLANET_DEFAULTS.background}
      darkLightAngle={BELT_PLANET_DEFAULTS.lightAngle}
    />
  )
}
