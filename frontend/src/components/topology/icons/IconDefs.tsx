/** Degradados compartidos por los íconos (dibujos originales). */
export function IconDefs() {
  return (
    <defs>
      <linearGradient id="nx-gBlue" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#3d8fd6" />
        <stop offset="1" stopColor="#145a9c" />
      </linearGradient>
      <linearGradient id="nx-gBlueTop" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#7fb8ea" />
        <stop offset="1" stopColor="#4a92d4" />
      </linearGradient>
    </defs>
  )
}

export interface IconProps {
  width?: number
  height?: number
}
