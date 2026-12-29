/**
 * How far into the main story a game is, drawn as an orbit.
 *
 * The track is the whole story, the arc is the part that has been played, and
 * the planet sits where the player is now. Progress is measured against the
 * HowLongToBeat time, so a game without one has no ring at all.
 */
export function OrbitRing({ progress, size = 44, label }: { progress: number; size?: number; label?: string }) {
  const planet = Math.max(1.5, size * 0.07);
  const radius = size / 2 - planet;
  const around = 2 * Math.PI * radius;
  const angle = progress * 2 * Math.PI - Math.PI / 2;
  const centre = size / 2;
  return (
    <svg
      className="orbit-story"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <circle cx={centre} cy={centre} r={radius} className="orbit-story-track" />
      <circle
        cx={centre}
        cy={centre}
        r={radius}
        className="orbit-story-arc"
        strokeDasharray={`${progress * around} ${around}`}
        transform={`rotate(-90 ${centre} ${centre})`}
      />
      <circle cx={centre + radius * Math.cos(angle)} cy={centre + radius * Math.sin(angle)} r={planet} className="orbit-story-planet" />
    </svg>
  );
}
