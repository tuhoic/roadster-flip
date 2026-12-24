# Roadster inverted C-ramp: build notes

## Research (web search, 2026-12)
- Reveal: 2026-10-15 at night, SpaceX McGregor (TX) test site, livestreamed.
- Demo: drove up an inverted half-loop ramp, held by underbody fans (claimed 2 g suction, 4 fans, drop-down skirts),
  left the ramp inverted, cold-gas thrusters rolled it upright, hovered, landed in a white vapor cloud. Car was unoccupied.
- Design: angular wedge (Cybertruck/Cybercab language, SR-71 / F-35 cues), flat faceted hood with V center panel,
  fenders as raised planes, pop-down corner headlights + slim front light bar, no nose logo, windshield far forward,
  butterfly doors, fixed roof, sharp beltline, black lower body, thin-spoke wheels, full-width rear light bar,
  prominent rear wing, four metal nozzles above the rear bumper. White paint.
- Thrusters: reported 10 cold-gas thrusters, ~600 L compressed air (~5,500 psi). Production 2028.
- Network in sandbox is blocked: Three.js loads from CDN at runtime (with fallbacks).

## Physics choices
- Ramp R = 12 m (top at 24 m), entry 25 m/s (90 km/h), braking to 5.2 m/s at the top, stop on a 6.5 m inverted lip.
- Hold 1.0 s inverted (fans 2 g - weight 1 g = 1 g suspension load).
- Release: fans cut. While inverted, the nozzles facing the ground (roof side) give the braking thrust,
  because underbody nozzles would push the car down when it is upside down. Allocation follows attitude.
- Roll 180 deg with short couple pulses (one side dorsal + other side ventral), mirrored stop pulses, PD trim.
- Cushion near ground with underbody jets, thrust taper on contact, 4-corner spring/damper landing.
- Whole timeline precomputed at 600 Hz, recorded at 120 Hz -> deterministic scrubbing.
