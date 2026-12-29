// PROTOTYPE (Mike 12/29, brief item 2): a small icon before each layer's name saying what kind of layer it is, so two
// layers from the same table ("state demographics" points and boundaries) can be told apart when collapsed.
// Placeholder artwork drawn here (24 x 24, $accent #006c8e), for a designer to replace. Each icon's ink is centered
// in the 24 x 24 box (Mike 12/29). Points and pins keep their drawn size (scaling them up looked worse -- Mike);
// Texas is scaled to a 2px margin, keeping its 1.5px outline (non-scaling-stroke). The icon is decorative to
// assistive tech; the layer's name gets the type as visually hidden text instead.

export type LayerKind = "points" | "boundaries" | "pins"

const kKindText: Record<LayerKind, string> = {
  points: "points",
  boundaries: "boundaries",
  pins: "pins"
}

export function LayerTypeIcon({ kind }: { kind: LayerKind }) {
  return (
    <svg aria-hidden="true" className={`layer-type-icon ${kind}`} focusable="false" height="24" viewBox="0 0 24 24"
      width="24">
      {kind === "points" && (
        // ink 15.5 x 12.5 centered at (12.25, 11.75): moved to the box's center
        <g fill="#006c8e" transform="translate(-0.25 0.25)">
          <circle cx="7" cy="15.5" r="2.5"/>
          <circle cx="12.5" cy="8" r="2.5"/>
          <circle cx="17.5" cy="15" r="2.5"/>
        </g>
      )}
      {kind === "boundaries" && (
        // a simplified Texas: a shape people recognize as a boundary (Mike 12/29)
        // shape 20 x 20.5 centered at (11.5, 12.25); scale (20 - 1.5 stroke) / 20.5
        <polygon fill="#bbefff" stroke="#006c8e" strokeLinejoin="round" strokeWidth="1.5"
          transform="translate(12 12) scale(0.902439) translate(-11.5 -12.25)" vectorEffect="non-scaling-stroke"
          points="6 2 10 2 10 8.5 13 9 16 9.5 19 9.8 21.5 10.5 21.5 15.5 19.5 16.5 16.5 18.5 14.5 20 14 22.5
            12 18.5 10 15.5 8 16.5 6 15 4 13.5 1.5 10.5 6 10.5"/>
      )}
      {kind === "pins" && (
        // ink 11 x 16.5 centered at (12, 11.75): moved to the box's center
        <path fill="#006c8e" transform="translate(0 0.25)"
          d="M12 3.5a5.5 5.5 0 0 0-5.5 5.5c0 4.1 5.5 11 5.5 11s5.5-6.9 5.5-11A5.5 5.5 0 0 0 12 3.5Z
            m0 7.75a2.25 2.25 0 1 1 0-4.5 2.25 2.25 0 0 1 0 4.5Z"/>
      )}
    </svg>
  )
}

// ", points" etc., read after the layer's name; hidden on screen (the icon says it there)
export function LayerTypeText({ kind }: { kind: LayerKind }) {
  return <span className="codap-visually-hidden">, {kKindText[kind]}</span>
}
